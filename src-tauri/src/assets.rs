use std::{
    ffi::OsStr,
    fs,
    path::{Component, Path, PathBuf},
    sync::Mutex,
};

use tauri::{
    http::{header, Request, Response, StatusCode},
    AppHandle, Manager,
};
use url::Url;

pub const MAX_IMAGE_BYTES: u64 = 24 * 1024 * 1024;

#[derive(Default)]
pub struct CurrentDocumentDirectory(Mutex<Option<PathBuf>>);

impl CurrentDocumentDirectory {
    pub fn set(&self, path: Option<PathBuf>) {
        let mut current = lock(&self.0);
        *current = path;
    }

    pub fn get(&self) -> Option<PathBuf> {
        let current = lock(&self.0);
        current.clone()
    }
}

#[derive(Debug, PartialEq, Eq)]
pub enum AssetError {
    InvalidPath,
    NotFound,
    NotAFile,
    TooLarge,
    UnsupportedType,
    Access,
}

pub fn mime_type_for_extension(extension: &str) -> Option<&'static str> {
    match extension.to_ascii_lowercase().as_str() {
        "png" => Some("image/png"),
        "jpg" | "jpeg" => Some("image/jpeg"),
        "gif" => Some("image/gif"),
        "webp" => Some("image/webp"),
        "svg" => Some("image/svg+xml"),
        "bmp" => Some("image/bmp"),
        "avif" => Some("image/avif"),
        "ico" => Some("image/x-icon"),
        _ => None,
    }
}

pub fn resolve_contained_image(
    document_directory: &Path,
    requested: &str,
) -> Result<PathBuf, AssetError> {
    if requested.trim().is_empty() {
        return Err(AssetError::InvalidPath);
    }

    let requested_path = Path::new(requested);
    if requested_path.is_absolute()
        || requested_path
            .components()
            .any(|component| matches!(component, Component::Prefix(_) | Component::RootDir))
    {
        return Err(AssetError::InvalidPath);
    }

    let root = fs::canonicalize(document_directory).map_err(|_| AssetError::Access)?;
    let candidate = root.join(requested_path);
    let canonical = fs::canonicalize(candidate).map_err(|error| {
        if error.kind() == std::io::ErrorKind::NotFound {
            AssetError::NotFound
        } else {
            AssetError::Access
        }
    })?;

    if !canonical.starts_with(&root) {
        return Err(AssetError::InvalidPath);
    }

    let metadata = fs::metadata(&canonical).map_err(|_| AssetError::Access)?;
    if !metadata.is_file() {
        return Err(AssetError::NotAFile);
    }

    if metadata.len() > MAX_IMAGE_BYTES {
        return Err(AssetError::TooLarge);
    }

    let extension = canonical
        .extension()
        .and_then(OsStr::to_str)
        .unwrap_or_default();
    if mime_type_for_extension(extension).is_none() {
        return Err(AssetError::UnsupportedType);
    }

    Ok(canonical)
}

pub fn respond_to_request(app: &AppHandle, request: Request<Vec<u8>>) -> Response<Vec<u8>> {
    let url = match Url::parse(&request.uri().to_string()) {
        Ok(url) => url,
        Err(_) => return error_response(StatusCode::BAD_REQUEST, "Invalid asset URL."),
    };

    if url.path() != "/image" {
        return error_response(StatusCode::NOT_FOUND, "Asset not found.");
    }

    let requested = url
        .query_pairs()
        .find(|(key, _)| key == "path")
        .map(|(_, value)| value.into_owned());

    let Some(requested) = requested else {
        return error_response(StatusCode::BAD_REQUEST, "Missing image path.");
    };

    let directory = app
        .try_state::<CurrentDocumentDirectory>()
        .and_then(|state| state.get());

    let Some(directory) = directory else {
        return error_response(StatusCode::FORBIDDEN, "No document is open.");
    };

    let image_path = match resolve_contained_image(&directory, &requested) {
        Ok(path) => path,
        Err(AssetError::NotFound) => {
            return error_response(StatusCode::NOT_FOUND, "Image not found.")
        }
        Err(AssetError::Access) => {
            return error_response(StatusCode::FORBIDDEN, "Image is unavailable.")
        }
        Err(AssetError::TooLarge) => {
            return error_response(StatusCode::PAYLOAD_TOO_LARGE, "Image is too large.")
        }
        Err(AssetError::InvalidPath) => {
            return error_response(StatusCode::FORBIDDEN, "Image path is not allowed.")
        }
        Err(AssetError::NotAFile) | Err(AssetError::UnsupportedType) => {
            return error_response(StatusCode::UNSUPPORTED_MEDIA_TYPE, "Unsupported image.")
        }
    };

    let mime = image_path
        .extension()
        .and_then(OsStr::to_str)
        .and_then(mime_type_for_extension)
        .unwrap_or("application/octet-stream");
    let bytes = match fs::read(&image_path) {
        Ok(bytes) => bytes,
        Err(_) => return error_response(StatusCode::FORBIDDEN, "Image is unavailable."),
    };

    if bytes.len() as u64 > MAX_IMAGE_BYTES {
        return error_response(StatusCode::PAYLOAD_TOO_LARGE, "Image is too large.");
    }

    Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, mime)
        .header(header::CONTENT_LENGTH, bytes.len().to_string())
        .header(header::CACHE_CONTROL, "no-cache")
        .header(header::X_CONTENT_TYPE_OPTIONS, "nosniff")
        .header(
            "Content-Security-Policy",
            "default-src 'none'; style-src 'unsafe-inline'",
        )
        .body(bytes)
        .unwrap_or_else(|_| {
            error_response(StatusCode::INTERNAL_SERVER_ERROR, "Image is unavailable.")
        })
}

fn error_response(status: StatusCode, message: &str) -> Response<Vec<u8>> {
    let body = message.as_bytes().to_vec();
    Response::builder()
        .status(status)
        .header(header::CONTENT_TYPE, "text/plain; charset=utf-8")
        .header(header::CONTENT_LENGTH, body.len().to_string())
        .header(header::CACHE_CONTROL, "no-store")
        .header(header::X_CONTENT_TYPE_OPTIONS, "nosniff")
        .body(body)
        .expect("static error response is valid")
}

fn lock<T>(mutex: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    mutex
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use tempfile::TempDir;

    fn write_file(directory: &Path, name: &str, contents: &[u8]) -> PathBuf {
        let path = directory.join(name);
        fs::write(&path, contents).expect("write fixture");
        path
    }

    #[test]
    fn serves_supported_images_inside_the_document_directory() {
        let directory = TempDir::new().expect("tempdir");
        fs::create_dir(directory.path().join("images")).expect("images dir");
        write_file(
            &directory.path().join("images"),
            "diagram.png",
            b"\x89PNG\r\n\x1a\n",
        );
        let resolved =
            resolve_contained_image(directory.path(), "images/diagram.png").expect("resolve");
        assert!(resolved.ends_with("diagram.png"));
    }

    #[test]
    fn rejects_absolute_paths_and_escapes() {
        let workspace = TempDir::new().expect("tempdir");
        let directory = workspace.path().join("notes");
        fs::create_dir(&directory).expect("notes dir");
        write_file(&directory, "inside.png", b"png");
        write_file(workspace.path(), "outside.png", b"png");

        assert_eq!(
            resolve_contained_image(&directory, "/etc/passwd"),
            Err(AssetError::InvalidPath)
        );
        assert_eq!(
            resolve_contained_image(&directory, "../outside.png"),
            Err(AssetError::InvalidPath)
        );
    }

    #[cfg(unix)]
    #[test]
    fn rejects_symlinks_that_leave_the_document_directory() {
        let directory = TempDir::new().expect("tempdir");
        let outside_directory = TempDir::new().expect("outside tempdir");
        let outside = write_file(outside_directory.path(), "secret.png", b"png");
        let link = directory.path().join("link.png");
        std::os::unix::fs::symlink(outside, link).expect("symlink");

        assert_eq!(
            resolve_contained_image(directory.path(), "link.png"),
            Err(AssetError::InvalidPath)
        );
    }

    #[test]
    fn rejects_unsupported_file_types_and_large_files() {
        let directory = TempDir::new().expect("tempdir");
        write_file(directory.path(), "notes.txt", b"not an image");

        assert_eq!(
            resolve_contained_image(directory.path(), "notes.txt"),
            Err(AssetError::UnsupportedType)
        );
    }

    #[test]
    fn maps_common_image_types() {
        assert_eq!(mime_type_for_extension("PNG"), Some("image/png"));
        assert_eq!(mime_type_for_extension("jpeg"), Some("image/jpeg"));
        assert_eq!(mime_type_for_extension("svg"), Some("image/svg+xml"));
        assert_eq!(mime_type_for_extension("exe"), None);
    }
}
