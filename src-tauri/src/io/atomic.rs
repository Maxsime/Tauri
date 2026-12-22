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
///
/// `before_rename` receives the finished temp file, whose size and dates the
/// target takes over: watchers can be told before the system notifies them.
pub fn write_atomic(
    target: &Path,
    data: &[u8],
    before_rename: impl FnOnce(&Path),
) -> AppResult<()> {
    write_atomic_with(target, data, before_rename, FailPoint::None)
}

pub fn write_atomic_with(
    target: &Path,
    data: &[u8],
    before_rename: impl FnOnce(&Path),
    fail: FailPoint,
) -> AppResult<()> {
    let dir = target
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .ok_or_else(|| {
            AppError::InvalidRequest(format!("no parent directory: {}", target.display()))
        })?;
    if !dir.is_dir() {
        return Err(AppError::NotFound(dir.display().to_string()));
    }
    // Renaming over a symbolic link would replace the link and leave the real
    // file untouched: write next to the file it points to.
    let resolved = match fs::symlink_metadata(target) {
        Ok(m) if m.file_type().is_symlink() => {
            fs::canonicalize(target).map_err(|e| AppError::io(target, e))?
        }
        _ => target.to_path_buf(),
    };
    let target = resolved.as_path();
    let dir = target.parent().unwrap_or(dir);
    let permissions = fs::metadata(target).ok().map(|m| m.permissions());
    if permissions.as_ref().is_some_and(|p| p.readonly()) {
        return Err(AppError::PermissionDenied(target.display().to_string()));
    }
    let tmp = temp_path(dir, target);
    let result = write_verify_rename(&tmp, target, data, permissions, before_rename, fail);
    if result.is_err() {
        // Best effort: the temp file may not exist if creation itself failed.
        let _ = fs::remove_file(&tmp);
    }
    result
}

fn write_verify_rename(
    tmp: &Path,
    target: &Path,
    data: &[u8],
    permissions: Option<fs::Permissions>,
    before_rename: impl FnOnce(&Path),
    fail: FailPoint,
) -> AppResult<()> {
    {
        let mut f = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(tmp)
            .map_err(|e| AppError::io(tmp, e))?;
        // Before the content: a private file must not be readable, even briefly.
        if let Some(p) = permissions {
            f.set_permissions(p).map_err(|e| AppError::io(tmp, e))?;
        }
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
    before_rename(tmp);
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
        write_atomic(&p, b"one", |_| ()).unwrap();
        assert_eq!(fs::read(&p).unwrap(), b"one");
        write_atomic(&p, b"two, longer", |_| ()).unwrap();
        assert_eq!(fs::read(&p).unwrap(), b"two, longer");
        assert!(leftovers(dir.path()).is_empty());
    }

    #[test]
    fn interruption_keeps_original_and_cleans_temp() {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("doc.pdf");
        fs::write(&p, b"original").unwrap();
        for fp in [FailPoint::AfterTempWrite, FailPoint::BeforeRename] {
            assert!(write_atomic_with(&p, b"new content", |_| (), fp).is_err());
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
        let err = write_atomic(&p, b"x", |_| ()).unwrap_err();
        assert_eq!(err.code(), "permission_denied");
        assert_eq!(fs::read(&p).unwrap(), b"keep");
        #[allow(clippy::permissions_set_readonly_false)]
        perm.set_readonly(false);
        fs::set_permissions(&p, perm).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn keeps_permissions_and_follows_symlinks() {
        use std::os::unix::fs::PermissionsExt;
        let dir = tempfile::tempdir().unwrap();
        let real = dir.path().join("real.md");
        let link = dir.path().join("link.md");
        fs::write(&real, b"old").unwrap();
        fs::set_permissions(&real, fs::Permissions::from_mode(0o600)).unwrap();
        std::os::unix::fs::symlink(&real, &link).unwrap();
        write_atomic(&link, b"new", |_| ()).unwrap();
        assert_eq!(fs::read(&real).unwrap(), b"new");
        assert!(fs::symlink_metadata(&link)
            .unwrap()
            .file_type()
            .is_symlink());
        let mode = fs::metadata(&real).unwrap().permissions().mode();
        assert_eq!(mode & 0o777, 0o600);
    }

    #[test]
    fn missing_directory_is_reported() {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("nope").join("a.md");
        assert_eq!(
            write_atomic(&p, b"x", |_| ()).unwrap_err().code(),
            "not_found"
        );
    }

    #[test]
    fn unicode_paths_work() {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("Été 漢字.md");
        write_atomic(&p, "ok".as_bytes(), |_| ()).unwrap();
        assert_eq!(fs::read(&p).unwrap(), b"ok");
    }
}
