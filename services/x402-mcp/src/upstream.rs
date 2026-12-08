//! Thin HTTP client for the existing Pabandi MCP server.
//!
//! The gateway never re-serializes a forwarded request: Pabandi's HMAC
//! middleware signs the raw body, so bytes and headers are passed through
//! unchanged.

use anyhow::{Context, Result};
use axum::body::Bytes;
use axum::http::{HeaderMap, StatusCode, header};

/// Headers worth forwarding to the Node server.
const FORWARDED_HEADERS: &[&str] = &[
    "authorization",
    "x-api-key",
    "content-type",
    "accept",
    "mcp-protocol-version",
    "mcp-session-id",
    "x-pabandi-timestamp",
    "x-pabandi-signature",
    "x-pabandi-signed-headers",
];

/// Response from the upstream server.
#[derive(Debug)]
pub struct Reply {
    /// HTTP status.
    pub status: StatusCode,
    /// Content type, if any.
    pub content_type: Option<String>,
    /// Raw body.
    pub body: Bytes,
}

/// Client for the Node MCP endpoint.
#[derive(Clone, Debug)]
pub struct Upstream {
    base_url: String,
    http: reqwest::Client,
    bearer: Option<String>,
}

impl Upstream {
    /// Creates a client for `base_url` (no trailing slash).
    #[must_use]
    pub fn new(base_url: impl Into<String>, bearer: Option<String>) -> Self {
        Self {
            base_url: base_url.into().trim_end_matches('/').to_owned(),
            http: reqwest::Client::new(),
            bearer,
        }
    }

    /// POSTs a JSON-RPC body to `/mcp`, forwarding the caller's auth headers.
    ///
    /// # Errors
    ///
    /// Returns an error when the request cannot be built or the server cannot
    /// be reached.
    pub async fn post_mcp(&self, body: &[u8], headers: &HeaderMap) -> Result<Reply> {
        let url = format!("{}/mcp", self.base_url);
        let mut request = self
            .http
            .post(&url)
            .header(header::CONTENT_TYPE, "application/json")
            .body(body.to_vec());

        for name in FORWARDED_HEADERS {
            if let Some(value) = headers.get(*name) {
                request = request.header(*name, value);
            }
        }

        // Only inject the configured token when the caller did not bring one.
        if !headers.contains_key(header::AUTHORIZATION)
            && !headers.contains_key("x-api-key")
        {
            if let Some(token) = &self.bearer {
                request = request.bearer_auth(token);
            }
        }

        let response = request
            .send()
            .await
            .with_context(|| format!("upstream request to {url} failed"))?;

        let status = response.status();
        let content_type = response
            .headers()
            .get(header::CONTENT_TYPE)
            .and_then(|v| v.to_str().ok())
            .map(ToOwned::to_owned);
        let body = response
            .bytes()
            .await
            .context("failed to read upstream response body")?;

        Ok(Reply {
            status,
            content_type,
            body,
        })
    }
}
