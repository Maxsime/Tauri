use serde::Serialize;

/// Errors surfaced to the UI. `code` lets the front end pick a French message;
/// `message` carries technical detail for the log.
#[derive(Debug, thiserror::Error)]
pub enum AppError {
    #[error("file not found: {0}")]
    NotFound(String),
    #[error("permission denied: {0}")]
    PermissionDenied(String),
    #[error("i/o error on {path}: {source}")]
    Io {
        path: String,
        #[source]
        source: std::io::Error,
    },
    #[error("verification failed after writing {0}")]
    VerifyFailed(String),
    #[error("invalid request: {0}")]
    InvalidRequest(String),
    #[error("watcher error: {0}")]
    Watch(String),
    #[error("session error: {0}")]
    Session(String),
    #[error("file too large: {path} ({size} bytes, limit {limit})")]
    TooLarge { path: String, size: u64, limit: u64 },
}

impl AppError {
    pub fn io(path: &std::path::Path, source: std::io::Error) -> Self {
        let p = path.display().to_string();
        match source.kind() {
            std::io::ErrorKind::NotFound => AppError::NotFound(p),
            std::io::ErrorKind::PermissionDenied => AppError::PermissionDenied(p),
            _ => AppError::Io { path: p, source },
        }
    }

    pub fn code(&self) -> &'static str {
        match self {
            AppError::NotFound(_) => "not_found",
            AppError::PermissionDenied(_) => "permission_denied",
            AppError::Io { .. } => "io",
            AppError::VerifyFailed(_) => "verify_failed",
            AppError::InvalidRequest(_) => "invalid_request",
            AppError::Watch(_) => "watch",
            AppError::Session(_) => "session",
            AppError::TooLarge { .. } => "too_large",
        }
    }
}

#[derive(Serialize)]
struct WireError<'a> {
    code: &'a str,
    message: String,
}

impl Serialize for AppError {
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        WireError {
            code: self.code(),
            message: self.to_string(),
        }
        .serialize(serializer)
    }
}

pub type AppResult<T> = Result<T, AppError>;
