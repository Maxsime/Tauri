use crate::error::{AppError, AppResult};
use crate::io::atomic::write_atomic;
use crate::io::encoding::{self, DecodedText, LineEnding, TextEncoding};
use crate::protocol::AllowedDirs;
use crate::watcher::Watchers;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::ipc::{InvokeBody, Request, Response};
use tauri::{AppHandle, Manager, State};

/// Paths given on the command line of the first instance.
pub struct InitialFiles(pub Mutex<Vec<String>>);

/// A hostile or broken file must not exhaust memory: PDFs above this size are
/// refused, and text above `MAX_TEXT_BYTES` (Markdown is parsed in one go).
pub const MAX_FILE_BYTES: u64 = 512 * 1024 * 1024;
pub const MAX_TEXT_BYTES: u64 = 32 * 1024 * 1024;

fn read_bytes(path: &Path, limit: u64) -> AppResult<Vec<u8>> {
    let size = std::fs::metadata(path)
        .map_err(|e| AppError::io(path, e))?
        .len();
    if size > limit {
        return Err(AppError::TooLarge {
            path: path.display().to_string(),
            size,
            limit,
        });
    }
    std::fs::read(path).map_err(|e| AppError::io(path, e))
}

#[tauri::command]
pub fn read_file(path: String, allowed: State<'_, AllowedDirs>) -> AppResult<Response> {
    let p = PathBuf::from(&path);
    let bytes = read_bytes(&p, MAX_FILE_BYTES)?;
    allowed.allow_parent_of(&p);
    Ok(Response::new(bytes))
}

#[tauri::command]
pub fn read_text(path: String, allowed: State<'_, AllowedDirs>) -> AppResult<DecodedText> {
    let p = PathBuf::from(&path);
    let bytes = read_bytes(&p, MAX_TEXT_BYTES)?;
    allowed.allow_parent_of(&p);
    Ok(encoding::decode(&bytes))
}

/// Raw body = file bytes; the target path travels in the `x-path` header,
/// percent-encoded because HTTP headers cannot carry arbitrary Unicode.
#[tauri::command]
pub fn write_file(request: Request<'_>, watchers: State<'_, Watchers>) -> AppResult<()> {
    let InvokeBody::Raw(data) = request.body() else {
        return Err(AppError::InvalidRequest("expected a raw body".into()));
    };
    let header = request
        .headers()
        .get("x-path")
        .and_then(|v| v.to_str().ok())
        .ok_or_else(|| AppError::InvalidRequest("missing x-path header".into()))?;
    let path = PathBuf::from(percent_decode(header)?);
    write_atomic(&path, data, |written| {
        watchers.note_own_write(&path, written)
    })
}

#[tauri::command]
pub fn write_text(
    path: String,
    text: String,
    encoding: TextEncoding,
    line_ending: LineEnding,
    watchers: State<'_, Watchers>,
) -> AppResult<()> {
    let p = PathBuf::from(path);
    let bytes = encoding::encode(&text, encoding, line_ending);
    write_atomic(&p, &bytes, |written| watchers.note_own_write(&p, written))
}

#[tauri::command]
pub fn watch_file(path: String, app: AppHandle, watchers: State<'_, Watchers>) -> AppResult<()> {
    watchers.watch(&app, Path::new(&path))
}

#[tauri::command]
pub fn unwatch_file(path: String, watchers: State<'_, Watchers>) -> AppResult<()> {
    watchers.unwatch(Path::new(&path))
}

#[tauri::command]
pub fn initial_files(state: State<'_, InitialFiles>) -> Vec<String> {
    state
        .0
        .lock()
        .map(|mut v| std::mem::take(&mut *v))
        .unwrap_or_default()
}

fn store_path(app: &AppHandle, name: &str) -> AppResult<PathBuf> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| AppError::Session(e.to_string()))?;
    std::fs::create_dir_all(&dir).map_err(|e| AppError::io(&dir, e))?;
    Ok(dir.join(name))
}

fn store_name(key: &str) -> AppResult<String> {
    if key.is_empty() || !key.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') {
        return Err(AppError::InvalidRequest(format!("bad store key: {key}")));
    }
    Ok(format!("{key}.json"))
}

/// Small JSON documents kept in the app data folder (session, settings,
/// signatures). The UI owns the schema; Rust only stores text atomically.
#[tauri::command]
pub fn load_store(key: String, app: AppHandle) -> AppResult<Option<String>> {
    let p = store_path(&app, &store_name(&key)?)?;
    match std::fs::read_to_string(&p) {
        Ok(s) => Ok(Some(s)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(AppError::io(&p, e)),
    }
}

#[tauri::command]
pub fn save_store(key: String, json: String, app: AppHandle) -> AppResult<()> {
    let p = store_path(&app, &store_name(&key)?)?;
    write_atomic(&p, json.as_bytes(), |_| ())
}

pub fn percent_decode(s: &str) -> AppResult<String> {
    let bytes = s.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' {
            let hex = s
                .get(i + 1..i + 3)
                .and_then(|h| u8::from_str_radix(h, 16).ok())
                .ok_or_else(|| AppError::InvalidRequest("bad percent-encoding".into()))?;
            out.push(hex);
            i += 3;
        } else {
            out.push(bytes[i]);
            i += 1;
        }
    }
    String::from_utf8(out).map_err(|_| AppError::InvalidRequest("path is not UTF-8".into()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn percent_decoding() {
        assert_eq!(
            percent_decode("C%3A%5CUsers%5C%C3%89t%C3%A9.md").unwrap(),
            "C:\\Users\\Été.md"
        );
        assert!(percent_decode("%Z1").is_err());
        assert!(percent_decode("%").is_err());
    }

    #[test]
    fn store_keys_are_restricted() {
        assert!(store_name("session").is_ok());
        assert!(store_name("../x").is_err());
        assert!(store_name("").is_err());
    }

    #[test]
    fn oversized_files_are_refused() {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("big.md");
        std::fs::write(&p, vec![b'a'; 2048]).unwrap();
        assert!(matches!(
            read_bytes(&p, 1024),
            Err(AppError::TooLarge { size: 2048, .. })
        ));
        assert_eq!(read_bytes(&p, 4096).unwrap().len(), 2048);
    }
}
