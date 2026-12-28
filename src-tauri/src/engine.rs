//! Collects YouTube data: counts quota, retries, uses fresh data again, and
//! keeps the 30-day rule.

use std::collections::HashSet;
use std::future::Future;
use std::time::Duration;

use chrono::Utc;
use serde::Serialize;
use serde_json::Value;
use tauri::{AppHandle, Manager};
use tokio_util::sync::CancellationToken;

use crate::cache::{self, Kind, Stored};
use crate::commands::{App, YOUTUBE};
use crate::error::{AppError, Result};
use crate::quota;
use crate::secrets::Key;
use crate::watch;
use crate::youtube::{self, Channel, ChannelName, Comment, Endpoint, SearchFilters, Video, BATCH};

const ATTEMPTS: u32 = 3;
const MAX_QUERY: usize = 200;

#[derive(Debug, Clone, Serialize)]
pub struct Progress {
    pub step: Step,
    pub done: usize,
    pub total: usize,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Step {
    Searching,
    Videos,
    Channels,
    Comments,
}

/// How a running job is stopped and how it reports back.
pub struct Run<'a> {
    token: &'a CancellationToken,
    report: &'a (dyn Fn(Progress) + Send + Sync),
}

impl<'a> Run<'a> {
    pub fn new(token: &'a CancellationToken, report: &'a (dyn Fn(Progress) + Send + Sync)) -> Self {
        Self { token, report }
    }

    pub fn report(&self, progress: Progress) {
        (self.report)(progress);
    }

    pub async fn or_cancel<T>(&self, work: impl Future<Output = T>) -> Result<T> {
        self.token
            .run_until_cancelled(work)
            .await
            .ok_or_else(|| AppError::new("cancelled", "stopped by the user"))
    }
}

#[derive(Debug, Serialize, PartialEq, Eq)]
pub struct Estimate {
    pub searches: u32,
    /// The most that will be used. Known details make it less.
    pub units: u32,
}

#[derive(Debug, Serialize)]
pub struct Details {
    pub videos: Vec<Stored<Video>>,
    pub channels: Vec<Stored<Channel>>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchResult {
    pub search_id: i64,
    pub searched_at: String,
    /// An earlier search was used again, so no search was spent.
    pub reused: bool,
    /// Why later pages are missing, as an error code.
    pub incomplete: Option<&'static str>,
    #[serde(flatten)]
    pub details: Details,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChannelUploads {
    pub channel_id: String,
    pub videos: Vec<Stored<Video>>,
}

#[derive(Debug, Default, Serialize)]
pub struct Comments {
    pub comments: Vec<Comment>,
    /// Videos with comments turned off, or that no longer exist.
    pub unavailable: Vec<String>,
}

#[derive(Debug, Serialize)]
pub struct Uploads {
    pub channel: Stored<Channel>,
    pub videos: Vec<Stored<Video>>,
}

impl App {
    /// One counted request. Every attempt that may have reached Google counts.
    pub async fn youtube_once(
        &self,
        key: &Key,
        endpoint: Endpoint,
        parameters: &[(&str, String)],
    ) -> Result<Value> {
        let reservation = quota::reserve(&mut *self.db()?, Utc::now(), endpoint.cost())?;
        let result = youtube::get(&self.client, &self.youtube_url, key, endpoint, parameters).await;
        if result.as_ref().is_err_and(|error| error.code == "offline") {
            quota::refund(&*self.db()?, reservation)?;
        }
        result
    }

    /// Like `youtube_once`, but tries again after a short problem.
    async fn youtube(
        &self,
        endpoint: Endpoint,
        parameters: &[(&str, String)],
        run: &Run<'_>,
    ) -> Result<Value> {
        let key = self.secrets.get(YOUTUBE)?;
        let mut wait = self.retry_wait;
        for attempt in 1.. {
            let request = self.youtube_once(&key, endpoint, parameters);
            match run.or_cancel(request).await? {
                Err(error) if error.retryable && attempt < ATTEMPTS => {
                    run.or_cancel(tokio::time::sleep(wait)).await?;
                    wait *= 2;
                }
                result => return result,
            }
        }
        unreachable!("the loop returns on the last attempt")
    }

    pub fn estimate_search(
        &self,
        query: &str,
        filters: &SearchFilters,
        refresh: bool,
    ) -> Result<Estimate> {
        let (query, saved_filters) = prepare(query, filters)?;
        let now = Utc::now();
        let connection = self.db()?;
        let known = if refresh {
            None
        } else {
            cache::recent_search(&connection, &query, &saved_filters, now)?
        };
        let batches = |count: usize| count.div_ceil(BATCH) as u32;
        Ok(match known {
            None => Estimate {
                searches: filters.pages,
                units: filters.pages * 2,
            },
            Some(search) => {
                let ids = cache::search_video_ids(&connection, search.id)?;
                let old = cache::outdated(&connection, Kind::Videos, &ids, now)?;
                let channels = channel_ids(&cache::videos(&connection, &ids)?);
                let old_channels = cache::outdated(&connection, Kind::Channels, &channels, now)?;
                Estimate {
                    searches: 0,
                    // Each video not loaded yet can bring one more channel.
                    units: batches(old.len()) + batches(old_channels.len() + old.len()),
                }
            }
        })
    }

    pub async fn search(
        &self,
        query: &str,
        filters: &SearchFilters,
        refresh: bool,
        project: Option<i64>,
        run: &Run<'_>,
    ) -> Result<SearchResult> {
        let (query, saved_filters) = prepare(query, filters)?;
        if !refresh {
            let known = cache::recent_search(&*self.db()?, &query, &saved_filters, Utc::now())?;
            if let Some(search) = known {
                let ids = cache::search_video_ids(&*self.db()?, search.id)?;
                self.attach(search.id, project)?;
                return Ok(SearchResult {
                    search_id: search.id,
                    searched_at: search.created_at,
                    reused: true,
                    incomplete: None,
                    details: self.details(&ids, false, run).await?,
                });
            }
        }

        let (ids, pages, incomplete) = self.search_pages(&query, filters, run).await?;
        // Saved before the details, so a problem there does not waste the search.
        let search = cache::save_search(
            &mut *self.db()?,
            &query,
            &saved_filters,
            pages,
            incomplete.is_none(),
            &ids,
            Utc::now(),
        )?;
        self.attach(search.id, project)?;
        Ok(SearchResult {
            search_id: search.id,
            searched_at: search.created_at,
            reused: false,
            incomplete,
            details: self.details(&ids, refresh, run).await?,
        })
    }

    fn attach(&self, search: i64, project: Option<i64>) -> Result<()> {
        match project {
            Some(project) => cache::attach_search(&mut *self.db()?, search, project),
            None => Ok(()),
        }
    }

    /// The IDs without repeats, the pages loaded, and why it stopped early.
    async fn search_pages(
        &self,
        query: &str,
        filters: &SearchFilters,
        run: &Run<'_>,
    ) -> Result<(Vec<String>, u32, Option<&'static str>)> {
        let mut parameters = filters.parameters(query, Utc::now());
        let base = parameters.len();
        let mut ids = Vec::new();
        let total = filters.pages as usize;
        for page in 0..filters.pages {
            run.report(Progress {
                step: Step::Searching,
                done: page as usize,
                total,
            });
            let body = match self.youtube(Endpoint::Search, &parameters, run).await {
                Ok(body) => body,
                // Searches are scarce, so pages that worked are kept.
                Err(error) if page > 0 && error.code != "cancelled" => {
                    return Ok((unique(ids), page, Some(error.code)));
                }
                Err(error) => return Err(error),
            };
            ids.extend(youtube::read_search(&body));
            let Some(next) = youtube::next_page(&body) else {
                return Ok((unique(ids), page + 1, None));
            };
            parameters.truncate(base);
            parameters.push(("pageToken", next));
        }
        Ok((unique(ids), filters.pages, None))
    }

    /// Videos and their channels, loading only what is missing or old.
    pub async fn details(&self, ids: &[String], refresh: bool, run: &Run<'_>) -> Result<Details> {
        let ids = unique(ids.to_vec());
        self.load(Kind::Videos, &ids, refresh, run).await?;
        let videos = cache::videos(&*self.db()?, &ids)?;
        let channels = channel_ids(&videos);
        self.load(Kind::Channels, &channels, refresh, run).await?;
        let channels = cache::channels(&*self.db()?, &channels)?;
        Ok(Details { videos, channels })
    }

    pub async fn load(&self, kind: Kind, ids: &[String], all: bool, run: &Run<'_>) -> Result<()> {
        let wanted = if all {
            ids.to_vec()
        } else {
            cache::outdated(&*self.db()?, kind, ids, Utc::now())?
        };
        let (endpoint, step) = match kind {
            Kind::Videos => (Endpoint::Videos, Step::Videos),
            Kind::Channels => (Endpoint::Channels, Step::Channels),
        };
        for (index, batch) in wanted.chunks(BATCH).enumerate() {
            run.report(Progress {
                step,
                done: index * BATCH,
                total: wanted.len(),
            });
            let parameters = [("id", batch.join(",")), ("maxResults", BATCH.to_string())];
            let body = self.youtube(endpoint, &parameters, run).await?;
            // An answer without a list says nothing about deleted items.
            if !body["items"].is_array() {
                return Err(AppError::new("youtube_refused", "no list in the answer"));
            }
            let now = Utc::now();
            let connection = &mut *self.db()?;
            match kind {
                Kind::Videos => {
                    cache::save_videos(connection, batch, &youtube::read_videos(&body), now)?;
                }
                Kind::Channels => {
                    cache::save_channels(connection, batch, &youtube::read_channels(&body), now)?;
                }
            }
        }
        Ok(())
    }

    /// The newest uploads of a channel. Uses its uploads list, never a search.
    pub async fn uploads(&self, channel: &str, count: u32, run: &Run<'_>) -> Result<Uploads> {
        if ![50, 100, 200].contains(&count) {
            return Err(AppError::new("invalid_request", "count not allowed"));
        }
        let name = ChannelName::parse(channel)?;
        run.report(Progress {
            step: Step::Channels,
            done: 0,
            total: 1,
        });
        let body = self
            .youtube(Endpoint::Channels, &[name.parameter()], run)
            .await?;
        let found = youtube::read_channels(&body);
        let Some(channel) = found.first() else {
            return Err(AppError::new("channel_not_found", "no such channel"));
        };
        cache::save_channels(&mut *self.db()?, &[], &found[..1], Utc::now())?;

        let ids = match &channel.uploads_playlist {
            Some(playlist) => self.playlist(playlist, count as usize, run).await?,
            None => Vec::new(),
        };
        self.load(Kind::Videos, &ids, false, run).await?;
        let connection = self.db()?;
        let id = [channel.id.clone()];
        let channel = cache::channels(&connection, &id)?
            .pop()
            .ok_or_else(|| AppError::new("channel_not_found", "no such channel"))?;
        Ok(Uploads {
            channel,
            videos: cache::videos(&connection, &ids)?,
        })
    }

    /// The newest upload IDs of a channel whose details are known.
    pub async fn upload_ids(&self, id: &str, count: usize, run: &Run<'_>) -> Result<Vec<String>> {
        let known = cache::channels(&*self.db()?, &[id.to_string()])?;
        let Some(channel) = known.first() else {
            return Err(AppError::new("channel_not_found", "no such channel"));
        };
        match &channel.item.uploads_playlist {
            Some(playlist) => self.playlist(playlist, count, run).await,
            None => Ok(Vec::new()),
        }
    }

    /// The last 50 uploads of several channels: about 2 units each.
    pub async fn many_uploads(
        &self,
        channels: &[String],
        run: &Run<'_>,
    ) -> Result<Vec<ChannelUploads>> {
        let channels = unique(channels.to_vec());
        self.load(Kind::Channels, &channels, false, run).await?;
        let mut result = Vec::new();
        for (index, id) in channels.iter().enumerate() {
            run.report(Progress {
                step: Step::Channels,
                done: index,
                total: channels.len(),
            });
            let ids = match self.upload_ids(id, BATCH, run).await {
                // A channel can disappear between two requests.
                Err(error) if error.code == "channel_not_found" => Vec::new(),
                other => other?,
            };
            let quiet = Run::new(run.token, &|_| ());
            self.load(Kind::Videos, &ids, false, &quiet).await?;
            result.push(ChannelUploads {
                channel_id: id.clone(),
                videos: cache::videos(&*self.db()?, &ids)?,
            });
        }
        Ok(result)
    }

    /// The most relevant comments, up to 100 for each video and 1 unit each.
    pub async fn comments(&self, videos: &[String], run: &Run<'_>) -> Result<Comments> {
        let mut result = Comments::default();
        for (index, video) in videos.iter().enumerate() {
            run.report(Progress {
                step: Step::Comments,
                done: index,
                total: videos.len(),
            });
            let known = cache::comments(&*self.db()?, video, Utc::now())?;
            if !known.is_empty() {
                result.comments.extend(known);
                continue;
            }
            let parameters = [
                ("videoId", video.clone()),
                ("order", "relevance".to_string()),
                ("maxResults", "100".to_string()),
                ("textFormat", "plainText".to_string()),
            ];
            match self
                .youtube(Endpoint::CommentThreads, &parameters, run)
                .await
            {
                Ok(body) => {
                    let found = youtube::read_comments(&body, video);
                    cache::save_comments(&mut *self.db()?, video, &found, Utc::now())?;
                    result.comments.extend(found);
                }
                Err(error) if matches!(error.code, "comments_off" | "youtube_not_found") => {
                    result.unavailable.push(video.clone());
                }
                Err(error) => return Err(error),
            }
        }
        Ok(result)
    }

    async fn playlist(&self, playlist: &str, count: usize, run: &Run<'_>) -> Result<Vec<String>> {
        let mut ids = Vec::new();
        let mut page: Option<String> = None;
        while ids.len() < count {
            let mut parameters = vec![
                ("playlistId", playlist.to_string()),
                ("maxResults", BATCH.to_string()),
            ];
            parameters.extend(page.take().map(|token| ("pageToken", token)));
            let body = match self
                .youtube(Endpoint::PlaylistItems, &parameters, run)
                .await
            {
                Ok(body) => body,
                // A channel without public videos has no uploads list.
                Err(error) if error.code == "youtube_not_found" => break,
                Err(error) => return Err(error),
            };
            ids.extend(youtube::read_playlist(&body));
            page = youtube::next_page(&body);
            if page.is_none() {
                break;
            }
        }
        let mut ids = unique(ids);
        ids.truncate(count);
        Ok(ids)
    }

    /// Refreshes what the user's work depends on, then deletes what is too old.
    async fn maintain(&self) -> Result<()> {
        let token = CancellationToken::new();
        let run = Run::new(&token, &|_| ());
        let mut refreshed = Ok(());
        for kind in [Kind::Videos, Kind::Channels] {
            let due = cache::due_for_refresh(&*self.db()?, kind, Utc::now())?;
            if refreshed.is_ok() && !due.is_empty() {
                refreshed = self.load(kind, &due, true, &run).await;
            }
        }
        // Also without a key or internet: the 30 days do not wait.
        cache::clean_up(&mut *self.db()?, Utc::now())?;
        refreshed
    }
}

/// Checks the input and gives the texts under which a search is saved.
fn prepare(query: &str, filters: &SearchFilters) -> Result<(String, String)> {
    let query = query.split_whitespace().collect::<Vec<_>>().join(" ");
    if query.is_empty() || query.chars().count() > MAX_QUERY {
        return Err(AppError::new("search_text", "empty or too long"));
    }
    filters.check()?;
    let filters = serde_json::to_string(filters)
        .map_err(|_| AppError::new("invalid_request", "filter not allowed"))?;
    Ok((query, filters))
}

fn unique(mut ids: Vec<String>) -> Vec<String> {
    let mut seen = HashSet::new();
    ids.retain(|id| seen.insert(id.clone()));
    ids
}

fn channel_ids(videos: &[Stored<Video>]) -> Vec<String> {
    unique(videos.iter().map(|v| v.item.channel_id.clone()).collect())
}

/// Checks every hour while the app is open. It costs quota only when something
/// is close to 30 days old.
pub fn keep_fresh(handle: AppHandle) {
    tauri::async_runtime::spawn(async move {
        loop {
            // A failure, such as no internet, is tried again in the next hour.
            let app = handle.state::<App>();
            let _ = app.maintain().await;
            if let Ok(count @ 1..) = app.check_followed().await {
                let _ = watch::notify(&handle, &app, &watch::new_alerts_text(count));
            }
            tokio::time::sleep(Duration::from_secs(3600)).await;
        }
    });
}

#[cfg(test)]
mod tests;
