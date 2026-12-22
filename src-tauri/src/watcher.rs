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
    known: Arc<Known>,
}

/// Each file as it was last opened, written by us or reported as changed.
#[derive(Default)]
struct Known(Mutex<HashMap<PathBuf, Fingerprint>>);

impl Known {
    /// Notes that `file` now looks like `like`: itself, or what will replace it.
    fn note(&self, file: &Path, like: &Path) {
        if let (Ok(mut known), Some(now)) = (self.0.lock(), fingerprint(like)) {
            known.insert(file.to_path_buf(), now);
        }
    }

    /// Whether an event on `path` is a change to report. The system sends several
    /// for a single write, and some that leave the content alone.
    fn changed(&self, path: &Path) -> bool {
        let Some(now) = fingerprint(path) else {
            return false; // already replaced or deleted
        };
        let Ok(mut known) = self.0.lock() else {
            return true;
        };
        match known.get_mut(path) {
            Some(last) if *last == now => false,
            Some(last) => {
                *last = now;
                true
            }
            None => true,
        }
    }
}

impl Watchers {
    pub fn watch(&self, app: &AppHandle, file: &Path) -> AppResult<()> {
        let mut inner = self
            .inner
            .lock()
            .map_err(|_| AppError::Watch("lock poisoned".into()))?;
        *inner.files.entry(file.to_path_buf()).or_insert(0) += 1;
        inner.known.note(file, file);
        let Some(dir) = file.parent().map(Path::to_path_buf) else {
            return Ok(());
        };
        if inner.dirs.contains_key(&dir) {
            return Ok(());
        }
        let app = app.clone();
        let known = inner.known.clone();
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
                if !known.changed(&p) {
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
    /// an external change. Called with the temp file before it replaces `file`:
    /// the notification can come before the write returns.
    pub fn note_own_write(&self, file: &Path, written: &Path) {
        if let Ok(inner) = self.inner.lock() {
            inner.known.note(file, written);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::io::atomic::write_atomic;
    use std::fs;

    #[test]
    fn our_own_write_is_known_before_it_shows() {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("doc.pdf");
        fs::write(&p, b"old").unwrap();
        let watchers = Watchers::default();
        write_atomic(&p, b"longer than before", |written| {
            assert_eq!(fs::read(&p).unwrap(), b"old");
            watchers.note_own_write(&p, written);
        })
        .unwrap();
        assert!(!watchers.inner.lock().unwrap().known.changed(&p));
    }

    #[test]
    fn a_change_by_another_program_is_reported_once() {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("doc.pdf");
        fs::write(&p, b"old").unwrap();
        let known = Known::default();
        known.note(&p, &p);
        assert!(!known.changed(&p));
        fs::write(&p, b"rewritten elsewhere").unwrap();
        assert!(known.changed(&p));
        assert!(!known.changed(&p));
        fs::remove_file(&p).unwrap();
        assert!(!known.changed(&p));
    }
}
