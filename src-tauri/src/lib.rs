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

/// Whatever a document contains, the webview never leaves the app: any
/// navigation to another origin (link, redirect, injected script) is refused.
fn navigation_guard<R: tauri::Runtime>() -> tauri::plugin::TauriPlugin<R> {
    tauri::plugin::Builder::new("navigation-guard")
        .on_navigation(|_, url| is_app_url(url))
        .build()
}

fn is_app_url(url: &tauri::Url) -> bool {
    let host = url.host_str();
    matches!(url.scheme(), "tauri" | "blob" | "about")
        || (matches!(url.scheme(), "http" | "https")
            && (host == Some("tauri.localhost") || (cfg!(dev) && host == Some("localhost"))))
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
        .plugin(navigation_guard())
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

#[cfg(test)]
mod tests {
    use super::is_app_url;

    fn url(s: &str) -> tauri::Url {
        tauri::Url::parse(s).unwrap()
    }

    #[test]
    fn navigation_stays_inside_the_app() {
        assert!(is_app_url(&url("http://tauri.localhost/index.html")));
        assert!(is_app_url(&url("tauri://localhost/")));
        assert!(is_app_url(&url("about:blank")));
        assert!(!is_app_url(&url("https://evil.example/")));
        assert!(!is_app_url(&url("http://tauri.localhost.evil.example/")));
        assert!(!is_app_url(&url("file:///C:/Windows/System32/calc.exe")));
        assert!(!is_app_url(&url("ms-msdt:/id%20PCWDiagnostic")));
        assert!(!is_app_url(&url("javascript:alert(1)")));
    }
}
