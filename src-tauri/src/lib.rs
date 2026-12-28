mod db;
mod error;
mod settings;

use std::collections::BTreeMap;
use std::path::PathBuf;
use std::sync::{Mutex, MutexGuard};

use rusqlite::Connection;
use serde::Serialize;
use tauri::{Manager, State};

use error::{AppError, Result};

/// Holds the database, or the reason it could not be opened. The app still
/// starts in that case, so the user sees an explanation instead of a crash.
struct Database {
    folder: PathBuf,
    connection: Result<Mutex<Connection>>,
}

impl Database {
    fn open(folder: PathBuf) -> Self {
        let connection = db::open(&folder.join("openniche.db")).map(Mutex::new);
        Self { folder, connection }
    }

    fn lock(&self) -> Result<MutexGuard<'_, Connection>> {
        self.connection
            .as_ref()
            .map_err(Clone::clone)?
            .lock()
            .map_err(|_| AppError::new("database", "an earlier operation failed"))
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct AppInfo {
    version: String,
    data_folder: String,
}

// `async` runs these outside the main thread, so the window never freezes.

#[tauri::command(async)]
fn app_info(app: tauri::AppHandle, database: State<Database>) -> AppInfo {
    AppInfo {
        version: app.package_info().version.to_string(),
        data_folder: database.folder.display().to_string(),
    }
}

#[tauri::command(async)]
fn settings_get(database: State<Database>) -> Result<BTreeMap<String, String>> {
    settings::all(&*database.lock()?)
}

#[tauri::command(async)]
fn settings_set(database: State<Database>, key: String, value: String) -> Result<()> {
    settings::set(&*database.lock()?, &key, &value)
}

pub fn run() {
    tauri::Builder::default()
        // Must be first: a second start focuses the open window instead.
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .setup(|app| {
            let folder = app.path().app_local_data_dir()?;
            app.manage(Database::open(folder));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            app_info,
            settings_get,
            settings_set
        ])
        .run(tauri::generate_context!())
        .expect("the app window could not start");
}
