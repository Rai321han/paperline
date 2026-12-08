use serde::Serialize;
use std::{
    ffi::OsStr,
    fmt, fs,
    path::{Path, PathBuf},
    time::UNIX_EPOCH,
};

pub const MAX_DOCUMENT_BYTES: u64 = 32 * 1024 * 1024;
pub const SUPPORTED_EXTENSIONS: &[&str] = &["md", "markdown", "mdown", "mkd"];

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DocumentPayload {
    pub path: String,
    pub name: String,
    pub content: String,
    pub size: u64,
    pub modified: Option<u64>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum DocumentError {
    UnsupportedType,
    NotFound,
    NotAFile,
    TooLarge,
    InvalidUtf8,
    NonUtf8Path,
    Access(String),
}

impl fmt::Display for DocumentError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::UnsupportedType => {
                write!(formatter, "Paperline can only open Markdown files.")
            }
            Self::NotFound => write!(formatter, "That file no longer exists."),
            Self::NotAFile => write!(formatter, "That path is not a regular file."),
            Self::TooLarge => write!(
                formatter,
                "That document is larger than the {} MiB limit.",
                MAX_DOCUMENT_BYTES / (1024 * 1024)
            ),
            Self::InvalidUtf8 => {
                write!(formatter, "That document is not valid UTF-8 text.")
            }
            Self::NonUtf8Path => {
                write!(formatter, "The file path contains unsupported characters.")
            }
            Self::Access(message) => write!(formatter, "{message}"),
        }
    }
}

impl std::error::Error for DocumentError {}

pub fn is_supported_document(path: &Path) -> bool {
    path.extension()
        .and_then(OsStr::to_str)
        .map(|extension| {
            SUPPORTED_EXTENSIONS
                .iter()
                .any(|supported| extension.eq_ignore_ascii_case(supported))
        })
        .unwrap_or(false)
}

pub fn canonical_document_path(path: &Path) -> Result<PathBuf, DocumentError> {
    if !is_supported_document(path) {
        return Err(DocumentError::UnsupportedType);
    }

    let canonical = fs::canonicalize(path).map_err(|error| {
        if error.kind() == std::io::ErrorKind::NotFound {
            DocumentError::NotFound
        } else {
            DocumentError::Access("The file could not be opened.".to_string())
        }
    })?;

    let metadata = fs::metadata(&canonical)
        .map_err(|_| DocumentError::Access("The file could not be read.".to_string()))?;

    if !metadata.is_file() {
        return Err(DocumentError::NotAFile);
    }

    if metadata.len() > MAX_DOCUMENT_BYTES {
        return Err(DocumentError::TooLarge);
    }

    Ok(canonical)
}

pub fn read_document_at(path: &Path) -> Result<DocumentPayload, DocumentError> {
    let canonical = canonical_document_path(path)?;
    let metadata = fs::metadata(&canonical)
        .map_err(|_| DocumentError::Access("The file could not be read.".to_string()))?;
    let bytes = fs::read(&canonical)
        .map_err(|_| DocumentError::Access("The file could not be read.".to_string()))?;

    if bytes.len() as u64 > MAX_DOCUMENT_BYTES {
        return Err(DocumentError::TooLarge);
    }

    let mut content = String::from_utf8(bytes).map_err(|_| DocumentError::InvalidUtf8)?;
    if content.starts_with('\u{feff}') {
        content.remove(0);
    }

    let path = canonical
        .to_str()
        .ok_or(DocumentError::NonUtf8Path)?
        .to_string();
    let name = canonical
        .file_name()
        .and_then(OsStr::to_str)
        .ok_or(DocumentError::NonUtf8Path)?
        .to_string();

    let modified = metadata
        .modified()
        .ok()
        .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
        .map(|duration| duration.as_millis().min(u64::MAX as u128) as u64);

    Ok(DocumentPayload {
        path,
        name,
        content,
        size: metadata.len(),
        modified,
    })
}

fn path_from_argument(argument: &OsStr, cwd: Option<&Path>) -> PathBuf {
    if let Some(value) = argument.to_str() {
        if value.len() >= 5 && value[..5].eq_ignore_ascii_case("file:") {
            if let Some(path) = url::Url::parse(value)
                .ok()
                .and_then(|url| url.to_file_path().ok())
            {
                return path;
            }
        }
    }

    let path = PathBuf::from(argument);
    match cwd {
        Some(cwd) if path.is_relative() => cwd.join(path),
        _ => path,
    }
}

pub fn find_document_in_args<I, S>(args: I, cwd: Option<&Path>) -> Option<PathBuf>
where
    I: IntoIterator<Item = S>,
    S: AsRef<OsStr>,
{
    args.into_iter().find_map(|argument| {
        let candidate = path_from_argument(argument.as_ref(), cwd);
        if !is_supported_document(&candidate) {
            return None;
        }

        let canonical = canonical_document_path(&candidate).ok()?;
        canonical.to_str()?;
        Some(canonical)
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    use tempfile::TempDir;

    fn write_file(directory: &TempDir, name: &str, contents: &[u8]) -> PathBuf {
        let path = directory.path().join(name);
        let mut file = fs::File::create(&path).expect("create fixture");
        file.write_all(contents).expect("write fixture");
        path
    }

    #[test]
    fn recognizes_supported_extensions_case_insensitively() {
        assert!(is_supported_document(Path::new("notes.md")));
        assert!(is_supported_document(Path::new("NOTES.MD")));
        assert!(is_supported_document(Path::new("notes.markdown")));
        assert!(!is_supported_document(Path::new("notes.txt")));
        assert!(!is_supported_document(Path::new("notes")));
    }

    #[test]
    fn reads_utf8_documents_and_metadata() {
        let directory = TempDir::new().expect("tempdir");
        let path = write_file(&directory, "reading.md", b"# Hello\n\nWorld.");
        let document = read_document_at(&path).expect("read document");

        assert_eq!(document.name, "reading.md");
        assert_eq!(document.content, "# Hello\n\nWorld.");
        assert_eq!(document.size, 15);
        assert!(document.path.ends_with("reading.md"));
        assert!(document.modified.is_some());
    }

    #[test]
    fn strips_a_utf8_byte_order_mark() {
        let directory = TempDir::new().expect("tempdir");
        let path = write_file(&directory, "bom.md", "\u{feff}# Title".as_bytes());
        let document = read_document_at(&path).expect("read document");

        assert_eq!(document.content, "# Title");
    }

    #[test]
    fn rejects_unsupported_and_missing_files() {
        let directory = TempDir::new().expect("tempdir");
        let text = write_file(&directory, "notes.txt", b"not markdown");
        let missing = directory.path().join("missing.md");

        assert_eq!(
            read_document_at(&text).expect_err("unsupported"),
            DocumentError::UnsupportedType
        );
        assert_eq!(
            read_document_at(&missing).expect_err("missing"),
            DocumentError::NotFound
        );
    }

    #[test]
    fn rejects_invalid_utf8() {
        let directory = TempDir::new().expect("tempdir");
        let path = write_file(&directory, "invalid.md", &[0xff, 0xfe, 0xfd]);

        assert_eq!(
            read_document_at(&path).expect_err("invalid utf8"),
            DocumentError::InvalidUtf8
        );
    }

    #[test]
    fn finds_the_first_supported_document_in_arguments() {
        let directory = TempDir::new().expect("tempdir");
        let path = write_file(&directory, "startup.md", b"# Startup");

        let found = find_document_in_args(
            [
                OsStr::new("--flag"),
                OsStr::new("notes.txt"),
                path.as_os_str(),
            ],
            None,
        );

        assert_eq!(found.as_deref(), Some(path.as_path()));
    }

    #[test]
    fn resolves_relative_arguments_against_the_forwarded_directory() {
        let directory = TempDir::new().expect("tempdir");
        let path = write_file(&directory, "relative.md", b"# Relative");

        let found = find_document_in_args(
            [OsStr::new("relative.md")],
            Some(directory.path()),
        );

        assert_eq!(found.as_deref(), Some(path.as_path()));
    }

    #[test]
    fn reads_documents_from_file_uris() {
        let directory = TempDir::new().expect("tempdir");
        let path = write_file(&directory, "uri.md", b"# URI");
        let uri = url::Url::from_file_path(&path)
            .expect("file url")
            .to_string();

        let found = find_document_in_args([OsStr::new(&uri)], None);

        assert_eq!(found.as_deref(), Some(path.as_path()));
    }

    #[test]
    fn ignores_non_utf8_argument_paths() {
        let found = find_document_in_args(
            [OsStr::new("notes.md"), OsStr::new("missing.md")],
            None,
        );
        assert!(found.is_none());
    }
}
