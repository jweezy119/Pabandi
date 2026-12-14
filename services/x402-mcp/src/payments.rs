//! x402 payment gating for MCP tool calls.
//!
//! One [`PaymentWrapper`] is built per paid tool. The wrapper handles the
//! 402 challenge, verification and settlement; this module only decides what a
//! call costs and which Solana assets count.
//!
//! The Solana exact scheme defaults to `authorization_and_upfront`, which would
//! settle before the tool ran. Pabandi's tool handler can still reject a call
//! (auth, HMAC, scopes), so we override the flow to `authorization_only`:
//! settlement happens only after the handler succeeds.

use std::collections::HashMap;
use std::future::Future;
use std::sync::{Arc, LazyLock};

use anyhow::{Context, Result, anyhow};
use compact_str::CompactString;
use r402_mcp::{PaymentWrapper, PaymentWrapperConfig};
use r402_protocol::payment::{PaymentRequirements, ResourceInfo, SupportedPaymentKind};
use r402_protocol::{ChainId, ChainIdPattern};
use r402_server::{
    FacilitatorSupportError, PaymentFlowConfig, SDK_DEFAULT_ASSET_TRANSFER_METHOD,
    SchemeNetworkServer, SchemePaymentRequiredContext, ResourceServer,
};
use r402_svm::chain::provider::SolanaChainProvider;
use r402_svm::exact::facilitator::SolanaExactFacilitator;
use r402_svm::{SolanaExact, USDC};
use solana_keypair::Keypair;

use crate::config::PaymentConfig;

/// Solana exact scheme with a post-handler settlement flow.
#[derive(Debug, Clone, Copy)]
struct PabandiSolanaScheme(SolanaExact);

impl SchemeNetworkServer for PabandiSolanaScheme {
    fn scheme(&self) -> &'static str {
        "exact"
    }

    fn default_asset_transfer_method(&self) -> &'static str {
        SDK_DEFAULT_ASSET_TRANSFER_METHOD
    }

    fn payment_flows(&self) -> &HashMap<String, PaymentFlowConfig> {
        static FLOWS: LazyLock<HashMap<String, PaymentFlowConfig>> = LazyLock::new(|| {
            HashMap::from([(
                SDK_DEFAULT_ASSET_TRANSFER_METHOD.to_owned(),
                PaymentFlowConfig::authorization_only(),
            )])
        });
        &FLOWS
    }

    fn enrich_payment_required_response<'a>(
        &'a self,
        ctx: &'a SchemePaymentRequiredContext<'a>,
    ) -> impl Future<Output = Option<Vec<PaymentRequirements>>> + Send + 'a {
        self.0.enrich_payment_required_response(ctx)
    }

    fn validate_facilitator_support(
        &self,
        network: &ChainId,
        kind: &SupportedPaymentKind,
        facilitator_extensions: &[CompactString],
    ) -> Result<(), FacilitatorSupportError> {
        self.0
            .validate_facilitator_support(network, kind, facilitator_extensions)
    }
}

/// Payment wrappers keyed by tool name.
pub type PaidTools = HashMap<String, PaymentWrapper>;

/// Accepts either a base58 secret key or a JSON byte array (`solana-keygen`
/// writes the latter).
fn load_keypair(value: &str) -> Result<Keypair> {
    let value = value.trim();
    if value.starts_with('[') {
        let bytes: Vec<u8> =
            serde_json::from_str(value).context("keypair JSON must be an array of bytes")?;
        Keypair::try_from(bytes.as_slice()).map_err(|e| anyhow!("invalid keypair bytes: {e}"))
    } else {
        Keypair::try_from_base58_string(value)
            .map_err(|e| anyhow!("invalid base58 keypair: {e}"))
    }
}

/// Builds one wrapper per paid tool.
///
/// # Errors
///
/// Returns an error when the keypair is invalid, the network has no known USDC
/// deployment, the RPC provider cannot be created, or the facilitator rejects
/// the advertised requirements.
pub async fn build(config: &PaymentConfig) -> Result<PaidTools> {
    let keypair = load_keypair(&config.fee_payer_keypair)?;
    let chain = config.network.chain_reference();

    let provider = SolanaChainProvider::new(
        keypair,
        config.rpc_url.clone(),
        None,
        chain,
        config.max_compute_unit_limit,
        None,
    )
    .await
    .context("failed to create Solana chain provider (check SOLANA_RPC_URL)")?;

    let facilitator = Arc::new(
        SolanaExactFacilitator::try_new(provider)
            .map_err(|e| anyhow!("failed to build Solana exact facilitator: {e}"))?,
    );

    let token = USDC::on(&chain)
        .ok_or_else(|| anyhow!("no known USDC deployment for {chain:?}"))?;

    let mut wrappers = HashMap::new();
    for tool in &config.paid_tools {
        let requirements = SolanaExact::price_tag(config.pay_to, token.amount(config.price_atomic))
            .with_timeout(config.max_timeout_seconds)
            .requirements;

        let server = ResourceServer::new(facilitator.clone()).with_scheme(
            ChainIdPattern::wildcard("solana"),
            PabandiSolanaScheme(SolanaExact),
        );

        let wrapper_config = PaymentWrapperConfig::try_new(
            vec![requirements],
            Some(ResourceInfo::new(format!("mcp://tool/{tool}"))),
        )
        .with_context(|| format!("invalid payment config for {tool}"))?;

        let wrapper = PaymentWrapper::try_new(server, wrapper_config)
            .await
            .with_context(|| format!("facilitator rejected payment config for {tool}"))?;

        wrappers.insert(tool.clone(), wrapper);
    }

    Ok(wrappers)
}
