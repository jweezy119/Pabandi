# Pabandi x402 MCP Gateway (Rust)

A payment-gating MCP server written in Rust on top of [`r402`](https://github.com/qntx/r402) (`r402-mcp`, `r402-svm`, `r402-server`).

It sits in front of the existing Node MCP server and charges USDC on Solana for selected tools before they run.

```
MCP client ──► Rust gateway (/mcp) ──► Node MCP server (/mcp) ──► Pabandi API + Postgres
                   │
                   └── r402 PaymentWrapper: 402 challenge, verify, settle (Solana USDC)
```

## Why a gateway instead of a rewrite

Pabandi's tool logic, auth, scopes, HMAC and database access already live in the Node server (`server/src/mcp/pabandiMcpServer.ts`). Reimplementing 40+ tools in Rust would duplicate all of it. The gateway keeps that code as the execution backend and owns only what r402 is good at:

- MCP JSON-RPC edge and payment-required responses
- x402 `exact` scheme verification and settlement on Solana
- Per-tool pricing

Requests are forwarded **byte-for-byte** with the caller's headers, because Pabandi's HMAC middleware signs the raw request body (`server/src/middleware/agentHmac.middleware.ts`). The gateway never re-serializes a forwarded call.

## Payment flow for a paid tool

1. Client calls `tools/call` for a tool in `X402_PAID_TOOLS`.
2. Gateway returns a 402 tool result containing `PaymentRequired` (resource, amount, mint, `payTo`, fee payer, timeout).
3. Client pays / signs a Solana `TransferChecked` and retries with the payment payload in `_meta["x402/payment"]`.
4. Gateway verifies the payment with the in-process Solana facilitator.
5. Gateway forwards the original request to the Node server. The tool runs.
6. Only if the tool succeeded does the gateway settle the transfer on-chain and attach `_meta["x402/payment-response"]`.

Step 6 is deliberate: the Solana exact scheme defaults to settling *before* the handler, but the Node server can still reject a call (auth, HMAC, scopes). This service overrides the flow to `authorization_only` so a rejected call is never charged.

## Configuration

Copy `.env.example` to `.env`. Payments fail closed: with `X402_ENABLED=true`, missing settlement settings stop startup.

| Variable | Default | Meaning |
| --- | --- | --- |
| `BIND_ADDR` | `0.0.0.0:8090` | Listen address |
| `PABANDI_UPSTREAM_URL` | `https://pabandi.onrender.com` | Existing Node MCP/API origin |
| `PABANDI_UPSTREAM_TOKEN` | – | Optional bearer token used when the caller sends none |
| `X402_ENABLED` | `true` | Set `false` to run as a plain proxy |
| `SOLANA_RPC_URL` | required | Solana RPC endpoint |
| `SOLANA_NETWORK` | `devnet` | `mainnet`, `devnet` or `testnet` |
| `SOLANA_FEE_PAYER_KEYPAIR` | required | Base58 secret key of the fee payer that submits settlement |
| `X402_PAY_TO` | required | Merchant wallet receiving USDC |
| `X402_PRICE_ATOMIC` | `1000` | Price in USDC base units (6 decimals), i.e. `1000` = 0.001 USDC |
| `X402_PAID_TOOLS` | `pabandi_create_booking` | Comma-separated tool names requiring payment |
| `X402_MAX_TIMEOUT_SECONDS` | `300` | Payment authorization lifetime |
| `SOLANA_MAX_COMPUTE_UNITS` | `400000` | Settlement transaction compute ceiling |

The fee payer needs SOL for transaction fees, and the buyer needs the USDC mint for the selected network (`r402-svm` knows Circle's USDC deployment per cluster).

## Run

Requires Rust 1.95+ (r402 0.22's MSRV). `rust-toolchain.toml` pins `stable`.

```bash
cargo run
# or
cargo build --release
```

Health check: `GET /health`. MCP endpoint: `POST /mcp`.

## Test

```bash
cargo test
```

The tests cover upstream forwarding, auth-header pass-through, RPC-error-to-tool-error conversion, and verbatim proxying of unpaid tools. They do not touch Solana RPC.

## Notes and limits

- Only the `exact` scheme with SPL Token / Token-2022 USDC is wired. `upto` escrow from `r402-svm` is available if Pabandi wants payment channels later.
- Settlement runs in-process, so this service holds the fee-payer key. Use a dedicated hot wallet with minimal SOL, never a treasury key.
- The facilitator's pending-settlement store is in-memory. A crash during settlement can leave a transfer unconfirmed; reconcile before running multiple replicas.
- If you deploy this on Render/Fly next to the Node service, point `PABANDI_UPSTREAM_URL` at the Node origin and publish the gateway URL as the MCP endpoint.
