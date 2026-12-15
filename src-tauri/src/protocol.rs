use crate::commands::percent_decode;
use std::collections::HashSet;
use std::path::{Component, Path, PathBuf};
use std::sync::Mutex;
use tauri::http::{header, Response, StatusCode};

pub const SCHEME: &str = "liseuse-img";

/// Directories of opened documents. Images are served only from these
/// directories and their subdirectories (MD-07).
#[derive(Default)]
pub struct AllowedDirs(Mutex<HashSet<PathBuf>>);

impl AllowedDirs {
    pub fn allow_parent_of(&self, file: &Path) {
        if let (Some(dir), Ok(mut set)) = (file.parent(), self.0.lock()) {
            set.insert(normalise(dir));
        }
    }

    fn permits(&self, file: &Path) -> bool {
        let f = normalise(file);
        self.0
            .lock()
            .map(|set| set.iter().any(|d| f.starts_with(d)))
            .unwrap_or(false)
    }
}

/// Lexical normalisation: rejects nothing, but resolves `.` and `..` so that
/// `starts_with` cannot be fooled by traversal. Case-folded for Windows.
fn normalise(p: &Path) -> PathBuf {
    let mut out = PathBuf::new();
    for c in p.components() {
        match c {
            Component::ParentDir => {
                out.pop();
            }
            Component::CurDir => {}
            other => out.push(other.as_os_str()),
        }
    }
    PathBuf::from(out.to_string_lossy().to_lowercase())
}

pub fn mime_for(path: &Path) -> Option<&'static str> {
    let ext = path.extension()?.to_str()?.to_ascii_lowercase();
    Some(match ext.as_str() {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "svg" => "image/svg+xml",
        "bmp" => "image/bmp",
        "avif" => "image/avif",
        "ico" => "image/x-icon",
        _ => return None,
    })
}

/// URL shape: http://liseuse-img.localhost/<percent-encoded absolute path>
pub fn handle(allowed: &AllowedDirs, uri_path: &str) -> Response<Vec<u8>> {
    let encoded = uri_path.trim_start_matches('/');
    let decoded = match percent_decode(encoded) {
        Ok(s) => s,
        Err(_) => return status(StatusCode::BAD_REQUEST),
    };
    let path = PathBuf::from(decoded);
    let Some(mime) = mime_for(&path) else {
        return status(StatusCode::FORBIDDEN);
    };
    if !path.is_absolute() || !allowed.permits(&path) {
        return status(StatusCode::FORBIDDEN);
    }
    match std::fs::read(&path) {
        Ok(bytes) => Response::builder()
            .header(header::CONTENT_TYPE, mime)
            // SVG may embed script: forbid it even inside the sandboxed <img>.
            .header(
                header::CONTENT_SECURITY_POLICY,
                "default-src 'none'; style-src 'unsafe-inline'",
            )
            .header("X-Content-Type-Options", "nosniff")
            .body(bytes)
            .unwrap_or_else(|_| status(StatusCode::INTERNAL_SERVER_ERROR)),
        Err(e) => {
            eprintln!("[img] {}: {e}", path.display());
            status(StatusCode::NOT_FOUND)
        }
    }
}

fn status(code: StatusCode) -> Response<Vec<u8>> {
    let mut r = Response::new(Vec::new());
    *r.status_mut() = code;
    r
}

#[cfg(test)]
mod tests {
    use super::*;

    fn enc(p: &Path) -> String {
        p.display()
            .to_string()
            .bytes()
            .map(|b| {
                if b.is_ascii_alphanumeric() || b"-_.~".contains(&b) {
                    (b as char).to_string()
                } else {
                    format!("%{b:02X}")
                }
            })
            .collect()
    }

    #[test]
    fn serves_only_images_inside_allowed_dirs() {
        let dir = tempfile::tempdir().unwrap();
        let sub = dir.path().join("img");
        std::fs::create_dir(&sub).unwrap();
        std::fs::write(sub.join("a.png"), b"png").unwrap();
        std::fs::write(sub.join("a.txt"), b"txt").unwrap();
        let outside = tempfile::tempdir().unwrap();
        std::fs::write(outside.path().join("b.png"), b"png").unwrap();

        let allowed = AllowedDirs::default();
        allowed.allow_parent_of(&dir.path().join("doc.md"));

        let ok = handle(&allowed, &format!("/{}", enc(&sub.join("a.png"))));
        assert_eq!(ok.status(), StatusCode::OK);
        assert_eq!(ok.body(), b"png");
        let txt = handle(&allowed, &format!("/{}", enc(&sub.join("a.txt"))));
        assert_eq!(txt.status(), StatusCode::FORBIDDEN);
        let out = handle(
            &allowed,
            &format!("/{}", enc(&outside.path().join("b.png"))),
        );
        assert_eq!(out.status(), StatusCode::FORBIDDEN);
        let trav = sub
            .join("..")
            .join("..")
            .join(outside.path().file_name().unwrap())
            .join("b.png");
        assert_eq!(
            handle(&allowed, &format!("/{}", enc(&trav))).status(),
            StatusCode::FORBIDDEN
        );
    }
}
