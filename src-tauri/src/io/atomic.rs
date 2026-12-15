use crate::error::{AppError, AppResult};
use std::fs::{self, File, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};

static COUNTER: AtomicU64 = AtomicU64::new(0);

/// Points where a test can make the write fail, to prove the original survives.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FailPoint {
    None,
    AfterTempWrite,
    BeforeRename,
}

/// Writes `data` to `target` atomically: temp file in the same directory (same
/// volume, so the rename cannot degrade into a copy), flush to disk, read back
/// and compare, then rename over the target. On any failure the target is
/// untouched and the temp file is removed.
pub fn write_atomic(target: &Path, data: &[u8]) -> AppResult<()> {
    write_atomic_with(target, data, FailPoint::None)
}

pub fn write_atomic_with(target: &Path, data: &[u8], fail: FailPoint) -> AppResult<()> {
    let dir = target
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .ok_or_else(|| {
            AppError::InvalidRequest(format!("no parent directory: {}", target.display()))
        })?;
    if !dir.is_dir() {
        return Err(AppError::NotFound(dir.display().to_string()));
    }
    if let Ok(meta) = fs::metadata(target) {
        if meta.permissions().readonly() {
            return Err(AppError::PermissionDenied(target.display().to_string()));
        }
    }
    let tmp = temp_path(dir, target);
    let result = write_verify_rename(&tmp, target, data, fail);
    if result.is_err() {
        // Best effort: the temp file may not exist if creation itself failed.
        let _ = fs::remove_file(&tmp);
    }
    result
}

fn write_verify_rename(tmp: &Path, target: &Path, data: &[u8], fail: FailPoint) -> AppResult<()> {
    {
        let mut f = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(tmp)
            .map_err(|e| AppError::io(tmp, e))?;
        f.write_all(data).map_err(|e| AppError::io(tmp, e))?;
        f.sync_all().map_err(|e| AppError::io(tmp, e))?;
    }
    if fail == FailPoint::AfterTempWrite {
        return Err(AppError::Io {
            path: tmp.display().to_string(),
            source: std::io::Error::other("simulated interruption"),
        });
    }
    let back = fs::read(tmp).map_err(|e| AppError::io(tmp, e))?;
    if back != data {
        return Err(AppError::VerifyFailed(target.display().to_string()));
    }
    if fail == FailPoint::BeforeRename {
        return Err(AppError::Io {
            path: tmp.display().to_string(),
            source: std::io::Error::other("simulated interruption"),
        });
    }
    // On Windows std::fs::rename uses MoveFileExW(MOVEFILE_REPLACE_EXISTING).
    fs::rename(tmp, target).map_err(|e| AppError::io(target, e))?;
    if let Ok(d) = File::open(target.parent().unwrap_or(Path::new("."))) {
        // Directory fsync is unsupported on Windows; harmless elsewhere.
        let _ = d.sync_all();
    }
    Ok(())
}

fn temp_path(dir: &Path, target: &Path) -> PathBuf {
    let name = target
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_else(|| "file".into());
    let n = COUNTER.fetch_add(1, Ordering::Relaxed);
    dir.join(format!(".{name}.{}-{n}.liseuse-tmp", std::process::id()))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn leftovers(dir: &Path) -> Vec<String> {
        fs::read_dir(dir)
            .unwrap()
            .filter_map(|e| e.ok())
            .map(|e| e.file_name().to_string_lossy().into_owned())
            .filter(|n| n.ends_with(".liseuse-tmp"))
            .collect()
    }

    #[test]
    fn creates_and_replaces() {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("a.md");
        write_atomic(&p, b"one").unwrap();
        assert_eq!(fs::read(&p).unwrap(), b"one");
        write_atomic(&p, b"two, longer").unwrap();
        assert_eq!(fs::read(&p).unwrap(), b"two, longer");
        assert!(leftovers(dir.path()).is_empty());
    }

    #[test]
    fn interruption_keeps_original_and_cleans_temp() {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("doc.pdf");
        fs::write(&p, b"original").unwrap();
        for fp in [FailPoint::AfterTempWrite, FailPoint::BeforeRename] {
            assert!(write_atomic_with(&p, b"new content", fp).is_err());
            assert_eq!(fs::read(&p).unwrap(), b"original");
            assert!(leftovers(dir.path()).is_empty(), "{fp:?}");
        }
    }

    #[test]
    fn read_only_target_is_refused() {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("ro.md");
        fs::write(&p, b"keep").unwrap();
        let mut perm = fs::metadata(&p).unwrap().permissions();
        perm.set_readonly(true);
        fs::set_permissions(&p, perm.clone()).unwrap();
        let err = write_atomic(&p, b"x").unwrap_err();
        assert_eq!(err.code(), "permission_denied");
        assert_eq!(fs::read(&p).unwrap(), b"keep");
        #[allow(clippy::permissions_set_readonly_false)]
        perm.set_readonly(false);
        fs::set_permissions(&p, perm).unwrap();
    }

    #[test]
    fn missing_directory_is_reported() {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("nope").join("a.md");
        assert_eq!(write_atomic(&p, b"x").unwrap_err().code(), "not_found");
    }

    #[test]
    fn unicode_paths_work() {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("Été 漢字.md");
        write_atomic(&p, "ok".as_bytes()).unwrap();
        assert_eq!(fs::read(&p).unwrap(), b"ok");
    }
}
