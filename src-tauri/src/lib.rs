mod cli;
mod commands;
mod error;
mod io;
mod protocol;
mod watcher;

use commands::InitialFiles;
use serde::Serialize;
use std::sync::Mutex;
use tauri::{Emitter, Manager};

#[derive(Clone, Serialize)]
struct OpenFiles {
    paths: Vec<String>,
}

pub fn run() {
    let result = tauri::Builder::default()
        // Must be registered first so a second launch exits before doing any work.
        .plugin(tauri_plugin_single_instance::init(|app, argv, cwd| {
            let paths = cli::file_args(&argv, std::path::Path::new(&cwd));
            if let Some(w) = app.get_webview_window("main") {
                if let Err(e) = w.unminimize().and_then(|_| w.set_focus()) {
                    eprintln!("[single-instance] focus failed: {e}");
                }
            }
            if !paths.is_empty() {
                if let Err(e) = app.emit("open-files", OpenFiles { paths }) {
                    eprintln!("[single-instance] emit failed: {e}");
                }
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(watcher::Watchers::default())
        .manage(protocol::AllowedDirs::default())
        .setup(|app| {
            let argv: Vec<String> = std::env::args().collect();
            let cwd = std::env::current_dir().unwrap_or_default();
            app.manage(InitialFiles(Mutex::new(cli::file_args(&argv, &cwd))));
            Ok(())
        })
        .register_asynchronous_uri_scheme_protocol(protocol::SCHEME, |ctx, request, responder| {
            let app = ctx.app_handle().clone();
            let path = request.uri().path().to_string();
            // Disk reads off the webview thread.
            std::thread::spawn(move || {
                let allowed = app.state::<protocol::AllowedDirs>();
                responder.respond(protocol::handle(&allowed, &path));
            });
        })
        .invoke_handler(tauri::generate_handler![
            commands::read_file,
            commands::read_text,
            commands::write_file,
            commands::write_text,
            commands::watch_file,
            commands::unwatch_file,
            commands::initial_files,
            commands::load_store,
            commands::save_store,
        ])
        .run(tauri::generate_context!());
    if let Err(e) = result {
        eprintln!("fatal: {e}");
        std::process::exit(1);
    }
}
