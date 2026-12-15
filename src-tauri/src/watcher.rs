use crate::error::{AppError, AppResult};
use notify::{RecommendedWatcher, RecursiveMode, Watcher};
use serde::Serialize;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::SystemTime;
use tauri::{AppHandle, Emitter};

#[derive(Clone, Serialize)]
pub struct FileChanged {
    pub path: String,
}

#[derive(Clone, Copy, PartialEq, Eq)]
struct Fingerprint {
    len: u64,
    modified: Option<SystemTime>,
}

fn fingerprint(path: &Path) -> Option<Fingerprint> {
    std::fs::metadata(path).ok().map(|m| Fingerprint {
        len: m.len(),
        modified: m.modified().ok(),
    })
}

/// One watcher per parent directory: editors often save by replacing the file,
/// which would silently end a watch placed on the file itself.
#[derive(Default)]
pub struct Watchers {
    inner: Mutex<Inner>,
}

#[derive(Default)]
struct Inner {
    dirs: HashMap<PathBuf, RecommendedWatcher>,
    files: HashMap<PathBuf, usize>,
    own_writes: Arc<Mutex<HashMap<PathBuf, Fingerprint>>>,
}

impl Watchers {
    pub fn watch(&self, app: &AppHandle, file: &Path) -> AppResult<()> {
        let mut inner = self
            .inner
            .lock()
            .map_err(|_| AppError::Watch("lock poisoned".into()))?;
        *inner.files.entry(file.to_path_buf()).or_insert(0) += 1;
        let Some(dir) = file.parent().map(Path::to_path_buf) else {
            return Ok(());
        };
        if inner.dirs.contains_key(&dir) {
            return Ok(());
        }
        let app = app.clone();
        let own = inner.own_writes.clone();
        let mut w = notify::recommended_watcher(move |res: notify::Result<notify::Event>| {
            let ev = match res {
                Ok(ev) => ev,
                Err(e) => {
                    eprintln!("[watcher] {e}");
                    return;
                }
            };
            if !(ev.kind.is_modify() || ev.kind.is_create()) {
                return;
            }
            for p in ev.paths {
                let skip = own
                    .lock()
                    .ok()
                    .and_then(|m| m.get(&p).copied())
                    .is_some_and(|fp| Some(fp) == fingerprint(&p));
                if skip {
                    continue;
                }
                let payload = FileChanged {
                    path: p.display().to_string(),
                };
                if let Err(e) = app.emit("file-changed", payload) {
                    eprintln!("[watcher] emit failed: {e}");
                }
            }
        })
        .map_err(|e| AppError::Watch(e.to_string()))?;
        w.watch(&dir, RecursiveMode::NonRecursive)
            .map_err(|e| AppError::Watch(e.to_string()))?;
        inner.dirs.insert(dir, w);
        Ok(())
    }

    pub fn unwatch(&self, file: &Path) -> AppResult<()> {
        let mut inner = self
            .inner
            .lock()
            .map_err(|_| AppError::Watch("lock poisoned".into()))?;
        if let Some(n) = inner.files.get_mut(file) {
            *n -= 1;
            if *n == 0 {
                inner.files.remove(file);
            }
        }
        if let Some(dir) = file.parent() {
            let still_used = inner.files.keys().any(|f| f.parent() == Some(dir));
            if !still_used {
                inner.dirs.remove(dir);
            }
        }
        Ok(())
    }

    /// Records our own write so the resulting notification is not reported as
    /// an external change.
    pub fn note_own_write(&self, file: &Path) {
        if let Ok(inner) = self.inner.lock() {
            if let (Ok(mut m), Some(fp)) = (inner.own_writes.lock(), fingerprint(file)) {
                m.insert(file.to_path_buf(), fp);
            }
        }
    }
}
