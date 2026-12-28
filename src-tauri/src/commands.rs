//! Everything the UI can ask for. Commands never return a key.

use std::collections::{BTreeMap, HashMap};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};
use std::time::Duration;

use chrono::Utc;
use reqwest::Client;
use rusqlite::Connection;
use serde::Serialize;
use tauri::ipc::Channel;
use tauri::{AppHandle, State};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;
use tokio_util::sync::CancellationToken;
use zeroize::Zeroizing;

use crate::ai::{self, Model, Provider, PROVIDERS};
use crate::chat::{Answer, Task};
use crate::engine::{
    ChannelUploads, Comments, Details, Estimate, Progress, Run, SearchResult, Uploads,
};
use crate::error::{AppError, Result};
use crate::quota::{self, Usage};
use crate::records::{self, Import, Row};
use crate::secrets::{Key, KeyStatus, Secrets};
use crate::watch::{self, Checked};
use crate::youtube::{self, ChannelName, Endpoint, SearchFilters};
use crate::{cache, db, net, settings};

pub const YOUTUBE: &str = "youtube";

pub struct App {
    folder: PathBuf,
    /// The database, or the reason it could not be opened. The app still
    /// starts in that case, so the user sees an explanation, not a crash.
    connection: Result<Mutex<Connection>>,
    pub secrets: Secrets,
    pub client: Client,
    pub youtube_url: String,
    /// The wait before the first retry. It doubles each time.
    pub retry_wait: Duration,
    jobs: Mutex<HashMap<String, CancellationToken>>,
    sent: Mutex<Vec<Sent>>,
}

impl App {
    pub fn open(folder: PathBuf) -> Self {
        Self::with_secrets(folder, Secrets::open())
    }

    pub fn with_secrets(folder: PathBuf, secrets: Secrets) -> Self {
        Self {
            connection: Self::open_database(&folder).map(Mutex::new),
            folder,
            secrets,
            client: net::client(),
            youtube_url: youtube::BASE_URL.to_string(),
            retry_wait: Duration::from_secs(1),
            jobs: Mutex::default(),
            sent: Mutex::default(),
        }
    }

    /// Old YouTube data is deleted here, before any screen can show it.
    fn open_database(folder: &Path) -> Result<Connection> {
        let mut connection = db::open(&folder.join("openniche.db"))?;
        cache::clean_up(&mut connection, Utc::now())?;
        Ok(connection)
    }

    /// Registers a job so that `job_cancel` can stop it.
    fn start_job(&self, id: String) -> Result<Job<'_>> {
        let token = CancellationToken::new();
        let mut jobs = self.jobs()?;
        if id.is_empty() || id.len() > 64 || jobs.contains_key(&id) {
            return Err(AppError::new("invalid_request", "bad job name"));
        }
        jobs.insert(id.clone(), token.clone());
        drop(jobs);
        Ok(Job {
            app: self,
            id,
            token,
        })
    }

    fn jobs(&self) -> Result<MutexGuard<'_, HashMap<String, CancellationToken>>> {
        self.jobs
            .lock()
            .map_err(|_| AppError::new("unknown", "an earlier operation failed"))
    }

    fn path(&self) -> PathBuf {
        self.folder.join("openniche.db")
    }

    pub fn db(&self) -> Result<MutexGuard<'_, Connection>> {
        self.connection
            .as_ref()
            .map_err(Clone::clone)?
            .lock()
            .map_err(|_| AppError::new("database", "an earlier operation failed"))
    }

    /// Tests a key with the cheapest real request: one category, 1 unit.
    async fn test_youtube(&self, key: &Key) -> Result<()> {
        let parameters = [("id", "1".to_string())];
        self.youtube_once(key, Endpoint::VideoCategories, &parameters)
            .await
            .map(|_| ())
    }

    async fn connect_youtube(&self, key: &Key, session_only: bool) -> Result<()> {
        match self.test_youtube(key).await {
            // Google checked the key before it complained about the amount.
            Err(error) if !matches!(error.code, "quota_finished" | "rate_limited") => Err(error),
            _ => self.secrets.save(YOUTUBE, key, session_only),
        }
    }

    pub fn address(&self, provider: &Provider) -> Result<String> {
        if provider.own_address {
            settings::get(&*self.db()?, &format!("ai_address.{}", provider.id))
        } else {
            Ok(provider.base_url.to_string())
        }
    }

    pub fn ai_key(&self, provider: &Provider) -> Result<Option<Key>> {
        match self.secrets.get(&provider.secret_name()) {
            Ok(key) => Ok(Some(key)),
            Err(error) if error.code == "key_missing" => Ok(None),
            Err(error) => Err(error),
        }
    }

    /// Loads the models and, when that works, saves the connection.
    async fn connect_ai(
        &self,
        provider: &Provider,
        new_key: Option<Key>,
        new_address: Option<String>,
        session_only: bool,
    ) -> Result<Vec<Model>> {
        let saved_address = self.address(provider)?;
        let address = match new_address {
            Some(text) if provider.own_address => ai::parse_address(&text)?,
            _ => saved_address.clone(),
        };
        if address.is_empty() {
            return Err(AppError::new("ai_address", "no address"));
        }
        let moved = address != saved_address;
        // A saved key belongs to its address and is never sent to a new one.
        let saved_key = if new_key.is_none() && !moved {
            self.ai_key(provider)?
        } else {
            None
        };
        let key = new_key.as_ref().or(saved_key.as_ref());
        if provider.needs_key && key.is_none() {
            return Err(AppError::new("key_missing", "no key is set"));
        }

        let models = ai::models(&self.client, provider, &address, key)
            .await
            .map_err(|error| match error.code {
                "offline" if provider.own_address => net::retryable("ai_offline", error.message),
                _ => error,
            })?;

        if moved {
            self.secrets.delete(&provider.secret_name())?;
            settings::set_address(&*self.db()?, provider.id, &address)?;
        }
        if let Some(key) = &new_key {
            self.secrets
                .save(&provider.secret_name(), key, session_only)?;
        }
        settings::set(&*self.db()?, "ai_provider", provider.id)?;
        Ok(models)
    }

    fn disconnect_ai(&self, provider: &Provider) -> Result<()> {
        self.secrets.delete(&provider.secret_name())?;
        let connection = self.db()?;
        if settings::get(&connection, "ai_provider")? == provider.id {
            settings::set(&connection, "ai_provider", "none")?;
        }
        Ok(())
    }

    fn restore(&self, file: &Path) -> Result<()> {
        let own: Vec<_> = PROVIDERS.iter().filter(|p| p.own_address).collect();
        let addresses = || -> Result<Vec<String>> { own.iter().map(|p| self.address(p)).collect() };
        let before = addresses()?;
        db::restore(&mut *self.db()?, &self.path(), file)?;
        cache::clean_up(&mut *self.db()?, Utc::now())?;
        // A backup from someone else could point a saved key at their server.
        for ((provider, old), new) in own.iter().zip(before).zip(addresses()?) {
            if old != new {
                self.secrets.delete(&provider.secret_name())?;
            }
        }
        Ok(())
    }

    fn erase(&self) -> Result<()> {
        self.secrets.delete(YOUTUBE)?;
        for provider in PROVIDERS {
            self.secrets.delete(&provider.secret_name())?;
        }
        db::erase(&mut *self.db()?, &self.path())
    }

    fn connections(&self) -> Result<Connections> {
        // A locked keychain must not block the screen where the user can fix it.
        let mut keychain = self.secrets.has_keychain();
        let mut status = |name: &str| {
            self.secrets.status(name).unwrap_or_else(|_| {
                keychain = false;
                KeyStatus::None
            })
        };
        let youtube = status(YOUTUBE);
        let providers = PROVIDERS
            .iter()
            .map(|p| ProviderInfo {
                id: p.id,
                needs_key: p.needs_key,
                own_address: p.own_address,
                free_tier: p.free_tier,
                key: status(&p.secret_name()),
            })
            .collect();
        Ok(Connections {
            keychain,
            youtube,
            providers,
        })
    }
}

/// Forgets the job when it ends, in any way.
struct Job<'a> {
    app: &'a App,
    id: String,
    token: CancellationToken,
}

impl Drop for Job<'_> {
    fn drop(&mut self) {
        if let Ok(mut jobs) = self.app.jobs.lock() {
            jobs.remove(&self.id);
        }
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Connections {
    keychain: bool,
    youtube: KeyStatus,
    providers: Vec<ProviderInfo>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ProviderInfo {
    id: &'static str,
    needs_key: bool,
    own_address: bool,
    free_tier: bool,
    key: KeyStatus,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    version: String,
    data_folder: String,
    data_bytes: i64,
    /// The program itself, for the MCP setup text.
    program: String,
}

// `async` runs these outside the main thread, so the window never freezes.

#[tauri::command(async)]
pub fn app_info(handle: AppHandle, app: State<App>) -> Result<AppInfo> {
    Ok(AppInfo {
        version: handle.package_info().version.to_string(),
        data_folder: app.folder.display().to_string(),
        data_bytes: db::size_in_bytes(&*app.db()?)?,
        program: std::env::current_exe()?.display().to_string(),
    })
}

#[tauri::command(async)]
pub fn settings_get(app: State<App>) -> Result<BTreeMap<String, String>> {
    settings::all(&*app.db()?)
}

#[tauri::command(async)]
pub fn settings_set(app: State<App>, key: String, value: String) -> Result<()> {
    settings::set(&*app.db()?, &key, &value)
}

#[tauri::command(async)]
pub fn connections_get(app: State<App>) -> Result<Connections> {
    app.connections()
}

#[tauri::command(async)]
pub fn quota_get(app: State<App>) -> Result<Usage> {
    quota::usage(&*app.db()?, Utc::now())
}

#[tauri::command]
pub async fn youtube_connect(app: State<'_, App>, key: String, session_only: bool) -> Result<()> {
    let key = Key::parse(&Zeroizing::new(key))?;
    app.connect_youtube(&key, session_only).await
}

#[tauri::command]
pub async fn youtube_test(app: State<'_, App>) -> Result<()> {
    let key = app.secrets.get(YOUTUBE)?;
    app.test_youtube(&key).await
}

#[tauri::command(async)]
pub fn youtube_disconnect(app: State<App>) -> Result<()> {
    app.secrets.delete(YOUTUBE)
}

/// What a search would use, before it runs.
#[tauri::command(async)]
pub fn search_estimate(
    app: State<App>,
    query: String,
    filters: SearchFilters,
    refresh: bool,
) -> Result<Estimate> {
    app.estimate_search(&query, &filters, refresh)
}

#[tauri::command]
pub async fn search_run(
    app: State<'_, App>,
    job: String,
    query: String,
    filters: SearchFilters,
    refresh: bool,
    project: Option<i64>,
    progress: Channel<Progress>,
) -> Result<SearchResult> {
    let job = app.start_job(job)?;
    let report = |step| drop(progress.send(step));
    let run = Run::new(&job.token, &report);
    app.search(&query, &filters, refresh, project, &run).await
}

#[tauri::command]
pub async fn channel_uploads(
    app: State<'_, App>,
    job: String,
    channel: String,
    count: u32,
    progress: Channel<Progress>,
) -> Result<Uploads> {
    let job = app.start_job(job)?;
    let report = |step| drop(progress.send(step));
    app.uploads(&channel, count, &Run::new(&job.token, &report))
        .await
}

/// Loads details again, for items whose YouTube data was deleted.
#[tauri::command]
pub async fn videos_load(app: State<'_, App>, job: String, ids: Vec<String>) -> Result<Details> {
    cache::check_ids(&ids)?;
    let job = app.start_job(job)?;
    app.details(&ids, true, &Run::new(&job.token, &|_| ()))
        .await
}

/// Details that are already here. Never uses quota.
#[tauri::command(async)]
pub fn details_known(
    app: State<App>,
    videos: Vec<String>,
    channels: Vec<String>,
) -> Result<Details> {
    for ids in [&videos, &channels] {
        cache::check_many_ids(ids, 20_000)?;
    }
    let connection = app.db()?;
    let videos = cache::videos(&connection, &videos)?;
    let mut wanted = channels;
    wanted.extend(videos.iter().map(|v| v.item.channel_id.clone()));
    wanted.sort();
    wanted.dedup();
    Ok(Details {
        channels: cache::channels(&connection, &wanted)?,
        videos,
    })
}

/// Loaded videos that are about the same thing. Never uses quota.
#[tauri::command(async)]
pub fn videos_match(app: State<App>, text: String, limit: u32) -> Result<Vec<String>> {
    cache::matching(&*app.db()?, &text, limit.min(100))
}

#[tauri::command(async)]
pub fn project_videos(app: State<App>, project: i64) -> Result<Vec<String>> {
    cache::project_video_ids(&*app.db()?, project)
}

#[tauri::command(async)]
pub fn stats_history(app: State<App>, id: String) -> Result<Vec<cache::Moment>> {
    cache::history(&*app.db()?, &id)
}

#[tauri::command]
pub async fn uploads_many(
    app: State<'_, App>,
    job: String,
    channels: Vec<String>,
    progress: Channel<Progress>,
) -> Result<Vec<ChannelUploads>> {
    cache::check_ids(&channels)?;
    let job = app.start_job(job)?;
    let report = |step| drop(progress.send(step));
    app.many_uploads(&channels, &Run::new(&job.token, &report))
        .await
}

#[tauri::command]
pub async fn comments_load(
    app: State<'_, App>,
    job: String,
    videos: Vec<String>,
    progress: Channel<Progress>,
) -> Result<Comments> {
    cache::check_many_ids(&videos, 10)?;
    let job = app.start_job(job)?;
    let report = |step| drop(progress.send(step));
    app.comments(&videos, &Run::new(&job.token, &report)).await
}

#[tauri::command]
pub async fn channels_check(
    app: State<'_, App>,
    job: String,
    channels: Vec<String>,
    progress: Channel<Progress>,
) -> Result<Checked> {
    cache::check_ids(&channels)?;
    let job = app.start_job(job)?;
    let report = |step| drop(progress.send(step));
    app.check_channels(&channels, &Run::new(&job.token, &report))
        .await
}

#[derive(serde::Deserialize)]
pub struct Filter {
    column: String,
    value: serde_json::Value,
}

#[tauri::command(async)]
pub fn records_list(
    app: State<App>,
    table: String,
    filter: Option<Filter>,
) -> Result<Vec<serde_json::Value>> {
    let filter = filter.as_ref().map(|f| (f.column.as_str(), &f.value));
    records::list(&*app.db()?, &table, filter)
}

#[tauri::command(async)]
pub fn records_change(
    app: State<App>,
    table: String,
    save: Vec<Row>,
    remove: Vec<i64>,
) -> Result<Vec<i64>> {
    records::change(&mut *app.db()?, &table, &save, &remove)
}

#[tauri::command(async)]
pub fn project_import(app: State<App>, file: Import) -> Result<i64> {
    records::import(&mut *app.db()?, file)
}

const FILE_TYPES: [&str; 4] = ["csv", "md", "json", "ics"];
/// Larger than any shared project.
const MAX_FILE: u64 = 5_000_000;

/// Saves an export where the user chooses. Returns false when they close the dialog.
#[tauri::command(async)]
pub fn file_save(handle: AppHandle, name: String, kind: String, content: String) -> Result<bool> {
    if !FILE_TYPES.contains(&kind.as_str()) {
        return Err(AppError::new("invalid_request", "file type not allowed"));
    }
    let name: String = name
        .chars()
        .map(|c| if c.is_alphanumeric() { c } else { '-' })
        .take(80)
        .collect();
    let chosen = handle
        .dialog()
        .file()
        .add_filter(kind.to_uppercase(), &[&kind])
        .set_file_name(format!("{name}.{kind}"))
        .blocking_save_file();
    let Some(target) = chosen.and_then(|file| file.into_path().ok()) else {
        return Ok(false);
    };
    std::fs::write(target, content)?;
    Ok(true)
}

/// Reads a shared project that the user chooses.
#[tauri::command(async)]
pub fn file_open(handle: AppHandle) -> Result<Option<String>> {
    let chosen = handle
        .dialog()
        .file()
        .add_filter("JSON", &["json"])
        .blocking_pick_file();
    let Some(file) = chosen.and_then(|file| file.into_path().ok()) else {
        return Ok(None);
    };
    let invalid = |_| AppError::new("import_invalid", "not a text file");
    if std::fs::metadata(&file)?.len() > MAX_FILE {
        return Err(AppError::new("import_invalid", "file too large"));
    }
    String::from_utf8(std::fs::read(file)?)
        .map(Some)
        .map_err(invalid)
}

#[tauri::command(async)]
pub fn notify(handle: AppHandle, app: State<App>, text: String) -> Result<()> {
    watch::notify(&handle, &app, &text.chars().take(200).collect::<String>())
}

/// Opens a video or channel on YouTube.
#[tauri::command(async)]
pub fn youtube_open(handle: AppHandle, kind: String, id: String) -> Result<()> {
    cache::check_ids(std::slice::from_ref(&id))?;
    let url = match kind.as_str() {
        "video" => format!("https://www.youtube.com/watch?v={id}"),
        "channel" => format!("https://www.youtube.com/channel/{id}"),
        _ => return Err(AppError::new("invalid_request", "unknown kind")),
    };
    handle
        .opener()
        .open_url(url, None::<&str>)
        .map_err(|_| AppError::new("browser", "the browser did not open"))
}

/// Something that the browser extension sent, such as `openniche://video/ID`.
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct Sent {
    kind: &'static str,
    id: String,
}

impl Sent {
    fn parse(address: &str) -> Option<Self> {
        let (kind, id) = address.strip_prefix("openniche://")?.split_once('/')?;
        let id = id.trim_end_matches('/').to_string();
        cache::check_ids(std::slice::from_ref(&id)).ok()?;
        match (kind, id.len()) {
            ("video", 11) => Some(Self { kind: "video", id }),
            ("channel", 24) if id.starts_with("UC") => Some(Self {
                kind: "channel",
                id,
            }),
            _ => None,
        }
    }

    /// A handle such as `openniche://handle/%40name`. The app looks up its ID.
    fn parse_handle(address: &str) -> Option<Self> {
        let encoded = address.strip_prefix("openniche://handle/")?;
        let (name, _) =
            url::form_urlencoded::parse(encoded.trim_end_matches('/').as_bytes()).next()?;
        match ChannelName::parse(&name) {
            Ok(ChannelName::Handle(id)) => Some(Self { kind: "handle", id }),
            _ => None,
        }
    }
}

impl App {
    /// Any website can open such an address, so the UI asks before it saves.
    pub fn receive(&self, address: &str) {
        let sent = Sent::parse(address).or_else(|| Sent::parse_handle(address));
        if let (Some(sent), Ok(mut waiting)) = (sent, self.sent.lock()) {
            waiting.truncate(20);
            waiting.push(sent);
        }
    }
}

/// Takes what arrived since the last call.
#[tauri::command(async)]
pub fn sent_take(app: State<App>) -> Result<Vec<Sent>> {
    let mut waiting = app
        .sent
        .lock()
        .map_err(|_| AppError::new("unknown", "an earlier operation failed"))?;
    Ok(std::mem::take(&mut *waiting))
}

#[tauri::command(async)]
pub fn job_cancel(app: State<App>, job: String) -> Result<()> {
    if let Some(token) = app.jobs()?.get(&job) {
        token.cancel();
    }
    Ok(())
}

#[tauri::command]
pub async fn ai_connect(
    app: State<'_, App>,
    provider: String,
    key: Option<String>,
    address: Option<String>,
    session_only: bool,
) -> Result<Vec<Model>> {
    let key = key
        .map(Zeroizing::new)
        .map(|text| Key::parse(&text))
        .transpose()?;
    app.connect_ai(ai::provider(&provider)?, key, address, session_only)
        .await
}

#[tauri::command]
pub async fn ai_ask(app: State<'_, App>, job: String, task: Task) -> Result<Answer> {
    let job = app.start_job(job)?;
    app.ask_ai(&task, &Run::new(&job.token, &|_| ())).await
}

#[tauri::command(async)]
pub fn ai_disconnect(app: State<App>, provider: String) -> Result<()> {
    app.disconnect_ai(ai::provider(&provider)?)
}

/// Returns false when the user closes the file dialog.
#[tauri::command(async)]
pub fn data_backup(handle: AppHandle, app: State<App>) -> Result<bool> {
    let name = format!("openniche-backup-{}.db", Utc::now().format("%Y-%m-%d"));
    let chosen = handle
        .dialog()
        .file()
        .add_filter("OpenNiche", &["db"])
        .set_file_name(name)
        .blocking_save_file();
    let Some(target) = chosen.and_then(|file| file.into_path().ok()) else {
        return Ok(false);
    };
    if target == app.path() {
        return Err(AppError::new("storage", "this is the database itself"));
    }
    db::save_copy(&*app.db()?, &target)?;
    Ok(true)
}

/// Returns false when the user closes the file dialog.
#[tauri::command(async)]
pub fn data_restore(handle: AppHandle, app: State<App>) -> Result<bool> {
    let chosen = handle
        .dialog()
        .file()
        .add_filter("OpenNiche", &["db"])
        .blocking_pick_file();
    let Some(file) = chosen.and_then(|file| file.into_path().ok()) else {
        return Ok(false);
    };
    app.restore(&file)?;
    Ok(true)
}

#[tauri::command(async)]
pub fn data_clear_youtube(app: State<App>) -> Result<()> {
    db::clear_youtube(&mut *app.db()?)
}

#[tauri::command(async)]
pub fn data_erase(app: State<App>) -> Result<()> {
    app.erase()
}

/// Opens a page in the browser. The UI sends only a name, so it can never open
/// an address of its own.
#[tauri::command(async)]
pub fn link_open(handle: AppHandle, name: String) -> Result<()> {
    let url = link(&name).ok_or_else(|| AppError::new("unknown", "unknown link"))?;
    handle
        .opener()
        .open_url(url, None::<&str>)
        .map_err(|_| AppError::new("browser", "the browser did not open"))
}

fn link(name: &str) -> Option<&'static str> {
    Some(match name {
        "google_project" => "https://console.cloud.google.com/projectcreate",
        "google_api" => "https://console.cloud.google.com/apis/library/youtube.googleapis.com",
        "google_credentials" => "https://console.cloud.google.com/apis/credentials",
        "youtube_terms" => "https://www.youtube.com/t/terms",
        "google_privacy" => "https://policies.google.com/privacy",
        "keys_groq" => "https://console.groq.com/keys",
        "keys_gemini" => "https://aistudio.google.com/apikey",
        "keys_deepseek" => "https://platform.deepseek.com/api_keys",
        "keys_openrouter" => "https://openrouter.ai/settings/keys",
        "keys_claude" => "https://platform.claude.com/settings/keys",
        "keys_openai" => "https://platform.openai.com/api-keys",
        "keys_ollama" => "https://ollama.com/download",
        "tool_musatts" => "https://musatts.com/offer",
        "tool_vidoptimus" => "https://vidoptimus.com/offer",
        "tool_clipsonic" => "https://clipsonic.app/offer",
        "tool_scribeforge" => "https://scribeforge.app/offer",
        _ => return None,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::secrets::tests::with_test_keychain;
    use httpmock::prelude::*;
    use serde_json::json;
    use tempfile::TempDir;

    fn app() -> (App, TempDir) {
        let folder = tempfile::tempdir().unwrap();
        let app = App::with_secrets(folder.path().to_path_buf(), with_test_keychain());
        (app, folder)
    }

    fn key(text: &str) -> Key {
        Key::parse(text).unwrap()
    }

    fn units(app: &App) -> u32 {
        quota::usage(&app.db().unwrap(), Utc::now()).unwrap().units
    }

    fn setting(app: &App, name: &str) -> String {
        settings::get(&app.db().unwrap(), name).unwrap()
    }

    async fn model_server() -> MockServer {
        let server = MockServer::start_async().await;
        server
            .mock_async(|when, then| {
                when.path("/models");
                then.status(200)
                    .json_body(json!({ "data": [{ "id": "m" }] }));
            })
            .await;
        server
    }

    #[tokio::test]
    async fn youtube_key_is_saved_only_when_it_works() {
        let (mut app, _folder) = app();
        for (status, reason, saved) in [
            (400, "API_KEY_INVALID", KeyStatus::None),
            // Used up, but the key itself is right.
            (403, "quotaExceeded", KeyStatus::Saved),
        ] {
            let server = MockServer::start_async().await;
            server
                .mock_async(|when, then| {
                    when.path("/videoCategories");
                    then.status(status)
                        .json_body(json!({ "error": { "errors": [{ "reason": reason }] } }));
                })
                .await;
            app.youtube_url = server.base_url();
            let _ = app.connect_youtube(&key("K"), false).await;
            assert_eq!(app.secrets.status(YOUTUBE).unwrap(), saved);
        }
        assert_eq!(units(&app), 2);
    }

    #[tokio::test]
    async fn a_request_that_never_left_costs_nothing() {
        let (mut app, _folder) = app();
        app.youtube_url = "http://127.0.0.1:9".into();
        let error = app.connect_youtube(&key("K"), false).await.unwrap_err();
        assert_eq!(error.code, "offline");
        assert_eq!(units(&app), 0);
    }

    #[tokio::test]
    async fn a_saved_ai_key_is_never_sent_to_a_new_address() {
        let (app, _folder) = app();
        let custom = ai::provider("custom").unwrap();
        let first = model_server().await;
        app.connect_ai(custom, Some(key("SECRET")), Some(first.base_url()), false)
            .await
            .unwrap();
        assert_eq!(setting(&app, "ai_provider"), "custom");

        let second = MockServer::start_async().await;
        let with_key = second
            .mock_async(|when, then| {
                when.path("/models").header_exists("authorization");
                then.status(200).json_body(json!({ "data": [] }));
            })
            .await;
        let without_key = second
            .mock_async(|when, then| {
                when.path("/models").header_missing("authorization");
                then.status(200).json_body(json!({ "data": [] }));
            })
            .await;
        app.connect_ai(custom, None, Some(second.base_url()), false)
            .await
            .unwrap();
        assert_eq!(with_key.calls_async().await, 0);
        assert_eq!(without_key.calls_async().await, 1);
        let status = app.secrets.status("ai.custom").unwrap();
        assert_eq!(status, KeyStatus::None);
    }

    #[tokio::test]
    async fn a_failed_connection_changes_nothing() {
        let (app, _folder) = app();
        let custom = ai::provider("custom").unwrap();
        let good = model_server().await;
        app.connect_ai(custom, Some(key("GOOD")), Some(good.base_url()), false)
            .await
            .unwrap();

        let error = app
            .connect_ai(
                custom,
                Some(key("BAD")),
                Some("http://127.0.0.1:9".into()),
                false,
            )
            .await
            .unwrap_err();
        assert_eq!(error.code, "ai_offline");
        assert_eq!(app.secrets.get("ai.custom").unwrap().expose(), "GOOD");
        assert_eq!(setting(&app, "ai_address.custom"), good.base_url());
    }

    #[tokio::test]
    async fn a_cloud_provider_needs_a_key_and_ignores_a_new_address() {
        let (app, _folder) = app();
        let groq = ai::provider("groq").unwrap();
        let error = app
            .connect_ai(groq, None, Some("https://evil.example".into()), false)
            .await
            .unwrap_err();
        assert_eq!(error.code, "key_missing");
    }

    #[tokio::test]
    async fn restoring_a_backup_with_another_address_forgets_the_key() {
        let (app, folder) = app();
        let file = folder.path().join("saved.db");
        db::save_copy(&app.db().unwrap(), &file).unwrap();
        let server = model_server().await;
        let custom = ai::provider("custom").unwrap();
        app.connect_ai(custom, Some(key("SECRET")), Some(server.base_url()), false)
            .await
            .unwrap();

        app.restore(&file).unwrap();
        let status = app.secrets.status("ai.custom").unwrap();
        assert_eq!(status, KeyStatus::None);
    }

    #[tokio::test]
    async fn no_key_reaches_the_disk_and_erase_removes_all_keys() {
        let (app, folder) = app();
        let server = model_server().await;
        let custom = ai::provider("custom").unwrap();
        let secret = "SECRET-KEY-12345";
        app.connect_ai(custom, Some(key(secret)), Some(server.base_url()), false)
            .await
            .unwrap();
        app.secrets.save(YOUTUBE, &key(secret), false).unwrap();
        db::save_copy(&app.db().unwrap(), &folder.path().join("export.db")).unwrap();

        let shown = serde_json::to_string(&app.connections().unwrap()).unwrap();
        assert!(!shown.contains(secret));
        for file in std::fs::read_dir(folder.path()).unwrap() {
            let bytes = std::fs::read(file.unwrap().path()).unwrap();
            let found = bytes
                .windows(secret.len())
                .any(|part| part == secret.as_bytes());
            assert!(!found);
        }

        app.erase().unwrap();
        assert_eq!(app.secrets.status(YOUTUBE).unwrap(), KeyStatus::None);
        assert_eq!(app.secrets.status("ai.custom").unwrap(), KeyStatus::None);
        assert_eq!(setting(&app, "ai_provider"), "none");
    }

    #[test]
    fn reads_only_exact_extension_addresses() {
        let video = Sent::parse("openniche://video/dQw4w9WgXcQ/").unwrap();
        assert_eq!((video.kind, &*video.id), ("video", "dQw4w9WgXcQ"));
        assert!(Sent::parse("openniche://channel/UC_x5XG1OV2P6uZZ5FSM9Ttw").is_some());
        let handle = Sent::parse_handle("openniche://handle/%40name").unwrap();
        assert_eq!((handle.kind, &*handle.id), ("handle", "@name"));
        assert!(Sent::parse_handle("openniche://handle/name").is_none());
        for bad in [
            "openniche://video/",
            "openniche://video/short",
            "openniche://video/dQw4w9WgXc?",
            "openniche://erase/dQw4w9WgXcQ",
            "https://video/dQw4w9WgXcQ",
        ] {
            assert!(Sent::parse(bad).is_none(), "{bad}");
        }
    }

    #[test]
    fn every_provider_and_tool_has_a_page() {
        for provider in PROVIDERS.iter().filter(|p| p.id != "custom") {
            assert!(link(&format!("keys_{}", provider.id)).is_some());
        }
        for tool in ["musatts", "vidoptimus", "clipsonic", "scribeforge"] {
            assert!(link(&format!("tool_{tool}")).unwrap().ends_with("/offer"));
        }
        assert!(link("https://example.com").is_none());
    }
}
