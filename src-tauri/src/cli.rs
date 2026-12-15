use std::path::{Path, PathBuf};

/// Extracts the file paths from a command line (first item is the executable).
/// Relative paths are resolved against `cwd` because a second instance may be
/// launched from another directory than the running one.
pub fn file_args(argv: &[String], cwd: &Path) -> Vec<String> {
    argv.iter()
        .skip(1)
        .filter(|a| !a.starts_with('-'))
        .map(|a| {
            let p = PathBuf::from(a);
            if p.is_absolute() {
                p
            } else {
                cwd.join(p)
            }
        })
        .filter(|p| p.is_file())
        .map(|p| p.display().to_string())
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_existing_files_and_resolves_relative() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(dir.path().join("a.md"), b"x").unwrap();
        let argv = vec![
            "liseuse.exe".to_string(),
            "--flag".to_string(),
            "a.md".to_string(),
            "missing.pdf".to_string(),
        ];
        let out = file_args(&argv, dir.path());
        assert_eq!(out, vec![dir.path().join("a.md").display().to_string()]);
    }
}
