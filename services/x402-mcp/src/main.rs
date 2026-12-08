//! Pabandi x402 MCP gateway.
//!
//! Runs in front of the existing Node MCP server. Every request is forwarded
//! unchanged; `tools/call` requests for tools listed in `X402_PAID_TOOLS` must
//! carry an x402 payment and are settled on Solana via r402 before the tool
//! result is returned.

mod config;
mod mcp;
mod payments;
mod upstream;

use anyhow::Result;
use axum::Router;
use axum::routing::{get, post};
use tokio::net::TcpListener;
use tracing::info;
use tracing_subscriber::EnvFilter;

use crate::config::Config;
use crate::mcp::AppState;
use crate::upstream::Upstream;

#[tokio::main]
async fn main() -> Result<()> {
    dotenvy::dotenv().ok();
    tracing_subscriber::fmt()
        .with_env_filter(EnvFilter::try_from_default_env().unwrap_or_else(|_| "info".into()))
        .init();

    let config = Config::from_env()?;

    let paid = match &config.payments {
        Some(payment_config) => payments::build(payment_config).await?,
        None => payments::PaidTools::new(),
    };

    if paid.is_empty() {
        info!("x402 payment gating is disabled");
    } else {
        info!(tools = ?paid.keys().collect::<Vec<_>>(), "x402 payment gating enabled");
    }

    let state = AppState {
        upstream: Upstream::new(config.upstream_url.clone(), config.upstream_bearer.clone()),
        paid,
    };

    let app = Router::new()
        .route("/mcp", post(mcp::handle).get(method_not_allowed))
        .route("/health", get(health))
        .with_state(state);

    let listener = TcpListener::bind(config.bind_addr).await?;
    info!(addr = %config.bind_addr, upstream = %config.upstream_url, "pabandi x402 mcp gateway listening");

    axum::serve(listener, app)
        .with_graceful_shutdown(shutdown_signal())
        .await?;
    Ok(())
}

async fn health() -> &'static str {
    "ok"
}

async fn method_not_allowed() -> (axum::http::StatusCode, &'static str) {
    (
        axum::http::StatusCode::METHOD_NOT_ALLOWED,
        "Method not allowed. Use POST with JSON-RPC.",
    )
}

async fn shutdown_signal() {
    let _ = tokio::signal::ctrl_c().await;
}
