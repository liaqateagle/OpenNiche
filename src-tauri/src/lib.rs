mod ai;
mod cache;
mod chat;
mod commands;
mod db;
mod engine;
mod error;
mod mcp;
mod net;
mod quota;
mod records;
mod secrets;
mod settings;
mod watch;
mod youtube;

use tauri::Manager;
use tauri_plugin_deep_link::DeepLinkExt;

pub use mcp::run as run_mcp;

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
        // Used only from Rust. The UI has no permission for either.
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_deep_link::init())
        .setup(|app| {
            let folder = app.path().app_local_data_dir()?;
            app.manage(commands::App::open(folder));
            engine::keep_fresh(app.handle().clone());

            // The installer registers openniche:// addresses. Without one, the
            // app does it itself; a refusal only means the extension cannot be used.
            #[cfg(all(debug_assertions, any(windows, target_os = "linux")))]
            let _ = app.deep_link().register_all();
            for url in app.deep_link().get_current()?.unwrap_or_default() {
                app.state::<commands::App>().receive(url.as_str());
            }
            let handle = app.handle().clone();
            app.deep_link().on_open_url(move |event| {
                for url in event.urls() {
                    handle.state::<commands::App>().receive(url.as_str());
                }
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::app_info,
            commands::settings_get,
            commands::settings_set,
            commands::connections_get,
            commands::quota_get,
            commands::youtube_connect,
            commands::youtube_test,
            commands::youtube_disconnect,
            commands::search_estimate,
            commands::search_run,
            commands::channel_uploads,
            commands::videos_load,
            commands::job_cancel,
            commands::details_known,
            commands::videos_match,
            commands::project_videos,
            commands::stats_history,
            commands::uploads_many,
            commands::comments_load,
            commands::channels_check,
            commands::records_list,
            commands::records_change,
            commands::project_import,
            commands::file_save,
            commands::file_open,
            commands::notify,
            commands::youtube_open,
            commands::sent_take,
            commands::ai_connect,
            commands::ai_ask,
            commands::ai_disconnect,
            commands::data_backup,
            commands::data_restore,
            commands::data_clear_youtube,
            commands::data_erase,
            commands::link_open,
        ])
        .run(tauri::generate_context!())
        .expect("the app window could not start");
}
