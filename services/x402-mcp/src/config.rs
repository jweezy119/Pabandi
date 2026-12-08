//! Environment configuration for the gateway.
//!
//! Payments fail closed: if `X402_ENABLED` is true (the default) and any of the
//! settlement settings are missing, startup fails instead of silently serving
//! paid tools for free.

use std::collections::HashSet;
use std::env;
use std::net::SocketAddr;

use anyhow::{Context, Result, bail};
use r402_svm::chain::{Address, SolanaChainReference};

/// Default upstream MCP endpoint: the Pabandi Node server.
const DEFAULT_UPSTREAM: &str = "https://pabandi.onrender.com";
/// Default listen address for this gateway.
const DEFAULT_BIND: &str = "0.0.0.0:8090";
/// The one tool the Node manifests advertise as x402-priced.
const DEFAULT_PAID_TOOLS: &str = "pabandi_create_booking";

/// Solana network selected by `SOLANA_NETWORK`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Network {
    Mainnet,
    Devnet,
    Testnet,
}

impl Network {
    /// CAIP-2 chain reference for this network.
    #[must_use]
    pub const fn chain_reference(self) -> SolanaChainReference {
        match self {
            Self::Mainnet => SolanaChainReference::SOLANA,
            Self::Devnet => SolanaChainReference::SOLANA_DEVNET,
            Self::Testnet => SolanaChainReference::SOLANA_TESTNET,
        }
    }
}

impl std::str::FromStr for Network {
    type Err = anyhow::Error;

    fn from_str(value: &str) -> Result<Self> {
        match value.trim().to_ascii_lowercase().as_str() {
            "mainnet" | "mainnet-beta" | "solana" => Ok(Self::Mainnet),
            "devnet" => Ok(Self::Devnet),
            "testnet" => Ok(Self::Testnet),
            other => bail!("unknown SOLANA_NETWORK {other:?} (expected mainnet, devnet or testnet)"),
        }
    }
}

/// Everything needed to gate paid tools.
#[derive(Debug, Clone)]
pub struct PaymentConfig {
    /// Solana RPC endpoint used to verify and settle transfers.
    pub rpc_url: String,
    /// Solana cluster.
    pub network: Network,
    /// Base58 secret key of the fee payer that submits settlement transactions.
    pub fee_payer_keypair: String,
    /// Merchant wallet that receives USDC.
    pub pay_to: Address,
    /// Price per paid tool call, in USDC atomic units (6 decimals).
    pub price_atomic: u64,
    /// Tool names that require payment.
    pub paid_tools: HashSet<String>,
    /// Maximum lifetime of a payment authorization.
    pub max_timeout_seconds: u64,
    /// Compute-unit ceiling for settlement transactions.
    pub max_compute_unit_limit: u32,
}

/// Gateway configuration.
#[derive(Debug, Clone)]
pub struct Config {
    /// Address the gateway listens on.
    pub bind_addr: SocketAddr,
    /// Base URL of the existing Node MCP server.
    pub upstream_url: String,
    /// Optional bearer token injected when the caller does not supply one.
    pub upstream_bearer: Option<String>,
    /// Payment settings, or `None` when payment gating is disabled.
    pub payments: Option<PaymentConfig>,
}

impl Config {
    /// Reads configuration from the environment.
    ///
    /// # Errors
    ///
    /// Returns an error when a value is malformed or when payments are enabled
    /// but a required settlement setting is missing.
    pub fn from_env() -> Result<Self> {
        let bind_addr = env::var("BIND_ADDR")
            .unwrap_or_else(|_| DEFAULT_BIND.to_owned())
            .parse()
            .context("BIND_ADDR must be host:port")?;

        let upstream_url = env::var("PABANDI_UPSTREAM_URL")
            .unwrap_or_else(|_| DEFAULT_UPSTREAM.to_owned())
            .trim_end_matches('/')
            .to_owned();

        let upstream_bearer = env::var("PABANDI_UPSTREAM_TOKEN").ok().filter(|v| !v.is_empty());

        let enabled = env::var("X402_ENABLED")
            .map(|v| !matches!(v.trim().to_ascii_lowercase().as_str(), "0" | "false" | "no"))
            .unwrap_or(true);

        let payments = if enabled {
            Some(PaymentConfig::from_env()?)
        } else {
            None
        };

        Ok(Self {
            bind_addr,
            upstream_url,
            upstream_bearer,
            payments,
        })
    }
}

impl PaymentConfig {
    fn from_env() -> Result<Self> {
        let rpc_url = required("SOLANA_RPC_URL")?;

        let network: Network = env::var("SOLANA_NETWORK")
            .unwrap_or_else(|_| "devnet".to_owned())
            .parse()?;

        let fee_payer_keypair = required("SOLANA_FEE_PAYER_KEYPAIR")?;

        let pay_to = required("X402_PAY_TO")?
            .parse::<Address>()
            .map_err(anyhow::Error::msg)
            .context("X402_PAY_TO must be a base58 Solana address")?;

        let price_atomic = env::var("X402_PRICE_ATOMIC")
            .unwrap_or_else(|_| "1000".to_owned())
            .parse::<u64>()
            .context("X402_PRICE_ATOMIC must be a u64 in USDC base units")?;
        if price_atomic == 0 {
            bail!("X402_PRICE_ATOMIC must be greater than zero");
        }

        let paid_tools = env::var("X402_PAID_TOOLS")
            .unwrap_or_else(|_| DEFAULT_PAID_TOOLS.to_owned())
            .split(',')
            .map(str::trim)
            .filter(|v| !v.is_empty())
            .map(ToOwned::to_owned)
            .collect::<HashSet<_>>();
        if paid_tools.is_empty() {
            bail!("X402_PAID_TOOLS must name at least one tool when payments are enabled");
        }

        let max_timeout_seconds = env::var("X402_MAX_TIMEOUT_SECONDS")
            .unwrap_or_else(|_| "300".to_owned())
            .parse()
            .context("X402_MAX_TIMEOUT_SECONDS must be a u64")?;

        let max_compute_unit_limit = env::var("SOLANA_MAX_COMPUTE_UNITS")
            .unwrap_or_else(|_| "400000".to_owned())
            .parse()
            .context("SOLANA_MAX_COMPUTE_UNITS must be a u32")?;

        Ok(Self {
            rpc_url,
            network,
            fee_payer_keypair,
            pay_to,
            price_atomic,
            paid_tools,
            max_timeout_seconds,
            max_compute_unit_limit,
        })
    }
}

fn required(key: &str) -> Result<String> {
    env::var(key)
        .ok()
        .filter(|v| !v.trim().is_empty())
        .with_context(|| format!("{key} is required when payments are enabled"))
}
