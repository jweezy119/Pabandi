# Security Policy

## Overview

Pabandi is a **non-custodial** trust, CRM (Contact OS), and settlement layer for service businesses and AI agents:
- **Non-Custodial Escrow**: Funds are locked in audited/open-source Solana Anchor escrow accounts, never held in Pabandi operational custody.
- **Cryptographic Attestations (PTP)**: Trust Passports and action receipts use asymmetric Ed25519 / ES256 signatures verifiable offline via `/.well-known/ptp-key.pem` and `/.well-known/pabandi-keys.json`.
- **Scoped Agent Authorization**: MCP and REST integrations use OAuth 2.1 (PKCE `S256` / confidential client secrets) and scoped `AgentApiKey` credentials (`pab_live_...`) with deterministic spend caps, rate limits, and HMAC request signing on raw money-moving operations.

## Supported Versions

| Version | Supported |
| --- | --- |
| `main` (v1.1.x) | ✅ Active security updates |
| `< 1.0` | ❌ Unsupported |

## Reporting a Vulnerability

**Please do not open a public GitHub issue for security vulnerabilities.**

Email security reports directly to:
- **Primary**: `security@pabandi.com`
- **Agent / Protocol Security**: `agents@pabandi.com`

Include:
1. Affected component (`contracts/`, `server/`, `client/`, `mcp-worker/`, or `services/x402-mcp/`).
2. Minimal reproduction steps or proof-of-concept payload.
3. Impact assessment (funds at risk, tenant isolation, signature verification, or OAuth/MCP scope bypass).

We acknowledge valid reports within **48 hours** and coordinate disclosure once a fix is deployed and verified.
