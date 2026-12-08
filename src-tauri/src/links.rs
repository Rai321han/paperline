use std::fmt;
use url::Url;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum LinkError {
    InvalidUrl,
    UnsupportedScheme,
    MissingHost,
    CredentialsNotAllowed,
}

impl fmt::Display for LinkError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::InvalidUrl => write!(formatter, "The link is not a valid URL."),
            Self::UnsupportedScheme => {
                write!(formatter, "Only HTTP and HTTPS links can be opened.")
            }
            Self::MissingHost => write!(formatter, "The link has no host."),
            Self::CredentialsNotAllowed => {
                write!(formatter, "Links containing credentials are not allowed.")
            }
        }
    }
}

impl std::error::Error for LinkError {}

pub fn validate_external_url(value: &str) -> Result<Url, LinkError> {
    let url = Url::parse(value.trim()).map_err(|_| LinkError::InvalidUrl)?;

    if url.scheme() != "http" && url.scheme() != "https" {
        return Err(LinkError::UnsupportedScheme);
    }

    if url.host_str().is_none() {
        return Err(LinkError::MissingHost);
    }

    if !url.username().is_empty() || url.password().is_some() {
        return Err(LinkError::CredentialsNotAllowed);
    }

    Ok(url)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_http_and_https_urls() {
        assert_eq!(
            validate_external_url("https://example.com/read?q=1")
                .expect("valid")
                .host_str(),
            Some("example.com")
        );
        assert!(validate_external_url("http://localhost:8080").is_ok());
    }

    #[test]
    fn rejects_dangerous_and_relative_urls() {
        assert_eq!(
            validate_external_url("javascript:alert(1)"),
            Err(LinkError::UnsupportedScheme)
        );
        assert_eq!(
            validate_external_url("file:///etc/passwd"),
            Err(LinkError::UnsupportedScheme)
        );
        assert_eq!(
            validate_external_url("https://user:password@example.com"),
            Err(LinkError::CredentialsNotAllowed)
        );
        assert_eq!(
            validate_external_url("not a url"),
            Err(LinkError::InvalidUrl)
        );
    }
}
