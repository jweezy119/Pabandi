//! HTTP entrypoint: proxies MCP JSON-RPC to the Node server, wrapping paid tool
//! calls with r402's payment flow.

use axum::body::Bytes;
use axum::extract::State;
use axum::http::{HeaderMap, StatusCode, header};
use axum::response::{IntoResponse, Response};
use rmcp::model::{CallToolRequestParams, CallToolResult, ContentBlock};
use serde_json::{Value, json};

use crate::payments::PaidTools;
use crate::upstream::Upstream;

/// Shared handler state.
#[derive(Clone)]
pub struct AppState {
    /// Client for the existing Pabandi MCP server.
    pub upstream: Upstream,
    /// Payment wrapper per paid tool (empty when gating is disabled).
    pub paid: PaidTools,
}

/// Handles `POST /mcp`.
pub async fn handle(
    State(state): State<AppState>,
    headers: HeaderMap,
    body: Bytes,
) -> Response {
    match dispatch(state, headers, body).await {
        Ok(response) => response,
        Err(error) => (
            StatusCode::INTERNAL_SERVER_ERROR,
            [(header::CONTENT_TYPE, "application/json")],
            json!({"jsonrpc": "2.0", "id": null, "error": {"code": -32603, "message": error.to_string()}})
                .to_string(),
        )
            .into_response(),
    }
}

async fn dispatch(state: AppState, headers: HeaderMap, body: Bytes) -> anyhow::Result<Response> {
    let payload: Value = match serde_json::from_slice(&body) {
        Ok(value) => value,
        // Not JSON: let the upstream produce the protocol error.
        Err(_) => return proxy(&state.upstream, &headers, &body).await,
    };

    let is_tool_call = payload.get("method").and_then(Value::as_str) == Some("tools/call");
    let tool_name = payload
        .get("params")
        .and_then(|params| params.get("name"))
        .and_then(Value::as_str)
        .unwrap_or_default();

    let Some(wrapper) = state.paid.get(tool_name).cloned().filter(|_| is_tool_call) else {
        return proxy(&state.upstream, &headers, &body).await;
    };

    let id = payload.get("id").cloned().unwrap_or(Value::Null);
    let params_value = payload.get("params").cloned().unwrap_or(Value::Null);
    let params: CallToolRequestParams = match serde_json::from_value(params_value) {
        Ok(params) => params,
        Err(error) => {
            return Ok(json_rpc_error(
                id,
                -32602,
                format!("invalid tools/call params: {error}"),
            ));
        }
    };

    let upstream = state.upstream.clone();
    let original = body.clone();
    let original_headers = headers.clone();

    let result = wrapper
        .invoke(params, move |_paid_params| async move {
            forward_tool_call(&upstream, &original, &original_headers).await
        })
        .await;

    let result = serde_json::to_value(&result).unwrap_or(Value::Null);
    Ok(json_rpc_result(id, result))
}

/// Passes a request through untouched and mirrors the upstream response.
async fn proxy(upstream: &Upstream, headers: &HeaderMap, body: &[u8]) -> anyhow::Result<Response> {
    let reply = upstream.post_mcp(body, headers).await?;
    let mut response = (reply.status, reply.body).into_response();
    if let Some(content_type) = reply.content_type {
        if let Ok(value) = content_type.parse() {
            response.headers_mut().insert(header::CONTENT_TYPE, value);
        }
    }
    Ok(response)
}

/// Runs the real tool call upstream and converts its answer to a tool result.
async fn forward_tool_call(
    upstream: &Upstream,
    body: &[u8],
    headers: &HeaderMap,
) -> CallToolResult {
    let reply = match upstream.post_mcp(body, headers).await {
        Ok(reply) => reply,
        Err(error) => {
            return CallToolResult::structured_error(json!({"error": error.to_string()}));
        }
    };

    let value: Value = serde_json::from_slice(&reply.body).unwrap_or(Value::Null);

    if let Some(result) = value.get("result") {
        return serde_json::from_value::<CallToolResult>(result.clone()).unwrap_or_else(|_| {
            CallToolResult::success(vec![ContentBlock::text(result.to_string())])
        });
    }

    if let Some(error) = value.get("error") {
        return CallToolResult::structured_error(error.clone());
    }

    CallToolResult::structured_error(json!({
        "status": reply.status.as_u16(),
        "body": String::from_utf8_lossy(&reply.body),
    }))
}

fn json_rpc_result(id: Value, result: Value) -> Response {
    json_response(StatusCode::OK, json!({"jsonrpc": "2.0", "id": id, "result": result}))
}

fn json_rpc_error(id: Value, code: i64, message: String) -> Response {
    json_response(
        StatusCode::OK,
        json!({"jsonrpc": "2.0", "id": id, "error": {"code": code, "message": message}}),
    )
}

fn json_response(status: StatusCode, value: Value) -> Response {
    (
        status,
        [(header::CONTENT_TYPE, "application/json")],
        value.to_string(),
    )
        .into_response()
}

#[cfg(test)]
mod tests {
    use std::sync::{Arc, Mutex};

    use axum::Router;
    use axum::extract::State;
    use axum::routing::post;
    use tokio::net::TcpListener;

    use super::*;

    #[derive(Clone)]
    struct Mock {
        response: &'static str,
        seen_auth: Arc<Mutex<Option<String>>>,
    }

    async fn mock_upstream(response: &'static str) -> (String, Arc<Mutex<Option<String>>>) {
        let seen_auth = Arc::new(Mutex::new(None));
        let mock = Mock {
            response,
            seen_auth: Arc::clone(&seen_auth),
        };
        let app = Router::new()
            .route(
                "/mcp",
                post(
                    |State(mock): State<Mock>, headers: HeaderMap| async move {
                        *mock.seen_auth.lock().unwrap() = headers
                            .get(header::AUTHORIZATION)
                            .and_then(|v| v.to_str().ok())
                            .map(ToOwned::to_owned);
                        mock.response
                    },
                ),
            )
            .with_state(mock);

        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        tokio::spawn(async move {
            axum::serve(listener, app).await.unwrap();
        });
        (format!("http://{addr}"), seen_auth)
    }

    fn auth_headers() -> HeaderMap {
        let mut headers = HeaderMap::new();
        headers.insert(header::AUTHORIZATION, "Bearer pab_test".parse().unwrap());
        headers
    }

    #[tokio::test]
    async fn forwards_successful_tool_result() {
        let (url, seen_auth) = mock_upstream(
            r#"{"jsonrpc":"2.0","id":1,"result":{"content":[{"type":"text","text":"ok"}],"isError":false}}"#,
        )
        .await;
        let upstream = Upstream::new(url, None);

        let result = forward_tool_call(&upstream, b"{}", &auth_headers()).await;

        assert_eq!(result.is_error, Some(false));
        assert_eq!(
            seen_auth.lock().unwrap().as_deref(),
            Some("Bearer pab_test"),
            "the caller's auth header must reach the Node server"
        );
    }

    #[tokio::test]
    async fn upstream_rpc_error_becomes_tool_error() {
        let (url, _) = mock_upstream(
            r#"{"jsonrpc":"2.0","id":1,"error":{"code":401,"message":"bad key"}}"#,
        )
        .await;
        let upstream = Upstream::new(url, None);

        let result = forward_tool_call(&upstream, b"{}", &HeaderMap::new()).await;

        assert_eq!(result.is_error, Some(true));
        assert_eq!(
            result
                .structured_content
                .as_ref()
                .and_then(|v| v.get("message")),
            Some(&json!("bad key"))
        );
    }

    #[tokio::test]
    async fn unpaid_non_paid_tool_is_proxied_verbatim() {
        let body = r#"{"jsonrpc":"2.0","id":7,"result":{"tools":[]}}"#;
        let (url, _) = mock_upstream(body).await;
        let state = AppState {
            upstream: Upstream::new(url, None),
            paid: PaidTools::new(),
        };

        let request = Bytes::from(r#"{"jsonrpc":"2.0","id":7,"method":"tools/list"}"#);
        let response = handle(State(state), HeaderMap::new(), request).await;

        assert_eq!(response.status(), StatusCode::OK);
        let bytes = axum::body::to_bytes(response.into_body(), usize::MAX)
            .await
            .unwrap();
        assert_eq!(String::from_utf8_lossy(&bytes), body);
    }
}
