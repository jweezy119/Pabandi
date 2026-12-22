# Pabandi (پابندی)

> **The trust, CRM (Contact OS), and settlement layer for the service economy and AI agents.**  
> Portable Trust Passports (PTP), Contact OS & Dynamic CRM Builder, non-custodial Solana escrow, Sulha disputes, and a 70-tool Model Context Protocol (MCP) / OAuth 2.1 / OpenAPI 3.1 / A2A server.

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://opensource.org/licenses/MIT)
[![Solana](https://img.shields.io/badge/Solana-Anchor%20Escrow-9945FF?logo=solana)](https://solana.com)
[![MCP](https://img.shields.io/badge/MCP-70%20Tools%20%2B%20OAuth%202.1-orange)](https://modelcontextprotocol.io)
[![Status](https://img.shields.io/badge/API-Live%20on%20Fly.io-46E3B7)](https://pabandi.fly.dev/health)

---

## Overview

Small service businesses lose revenue every day to no-shows, unverified bookings, and payment disputes. Meanwhile, emerging autonomous AI agents lack neutral identity, reputation, and escrow primitives to transact safely with humans.

**Pabandi solves both:**
1. **Pabandi Trust Protocol (PTP):** Cryptographically signed reputation credentials and portable trust passports.
2. **Non-Custodial Escrow:** Programmable deposit and milestone locking on Solana Anchor (releases on verified completion).
3. **Agent Settlement & MCP:** A Model Context Protocol server enabling any LLM or autonomous agent to discover businesses, verify counterparty trust, and settle conditional payments via x402 USDC.

> **Direction:** Pabandi is consolidating these into a three-primitive protocol
> stack — **Passport** (identity and capabilities), **Escrow** (collateral),
> and **Sulha** (disputes) — wrapped by an **Agent Settlement Harness** that
> gives any agent a policy, a budget, a payment path, and a verifiable receipt
> for every action. The architecture proposal is
> [RFC 0001](docs/rfc/0001-agent-settlement-harness.md). It is a proposal: the
> passport, escrow program, MCP surface and x402 gateway exist today; optimistic
> escrow, receipt batching and the Sulha workflow are not shipped yet.

---

## System Architecture

```text
       [ AI Agents / MCP Clients ]              [ Web Clients (SMEs & Consumers) ]
                   │                                             │
                   ▼                                             ▼
   ┌────────────────────────────────────────────────────────────────────────┐
   │                  Pabandi Core API (Node / Express / Prisma)            │
   │  • PTP Cryptographic Attestations      • Booking & Service Management  │
   │  • x402 USDC Payment Headers           • Sulha Dispute Evidence Engine │
   └──────────────────┬──────────────────────────────────────────┬──────────┘
                      ▼                                          ▼
     ┌───────────────────────────────────┐    ┌──────────────────────────────────┐
     │    Solana Anchor Escrow Program   │    │      PostgreSQL (Prisma ORM)     │
     │   Non-custodial milestone release │    │  Business directory & audit log │
     └───────────────────────────────────┘    └──────────────────────────────────┘
```

---

## Protocol Stack

| Primitive | Question it answers | Today | Proposed |
| --- | --- | --- | --- |
| **Passport** | Who is this, and what may they do? | PTP risk bands, agent capability passports, SD-JWT disclosure | Asymmetric VCs, revocation list, real predicate proofs |
| **Escrow** | Where is the money, and when does it move? | Solana Anchor escrow, dynamic risk pricing, oracle release | Optimistic release, milestones, challenge bonds, multisig governance |
| **Sulha** | Who decides when we disagree? | Case workflow on `Dispute` (evidence, AI recommendation, arbiter votes, appeals), arbiter onboarding, signed resolutions | On-chain resolution receipts, bonded arbiter pool |
| **Harness** | How do agents participate safely? | MCP tools, HMAC requests, scopes, spend limits, x402 gateway, deterministic policy gate, signed hash-chained receipts, Merkle batching | Passport grants, receipt anchoring, outcome-based settlement |

The API reference is served at `/api/v1/docs` (Swagger UI) from
[`server/openapi.yaml`](server/openapi.yaml).

The full proposal, including on-chain account changes, the receipt format, the
threat model and the phased build order, is in
[`docs/rfc/0001-agent-settlement-harness.md`](docs/rfc/0001-agent-settlement-harness.md).

---

## Quickstart for Personal Assistants & AI Agents

Connect **Meta Muse, Claude, ChatGPT, Cursor, VS Code Copilot, Gemini CLI, Codex, Microsoft Copilot Studio, or Python/TS SDKs** directly:

* **MCP Streamable HTTP (OAuth 2.1 + OIDC Auto-Discovery):** `https://pabandi.fly.dev/mcp`
* **MCP Legacy HTTP+SSE:** `https://pabandi.fly.dev/mcp/sse`
* **OpenAPI 3.1 Actions (Custom GPTs & Copilot Studio):** `https://pabandi.fly.dev/openapi-actions.json`
* **A2A Agent Card (Agent2Agent Discovery):** `https://pabandi.fly.dev/.well-known/agent-card.json`
* **Universal REST Tool Gateway:** `POST https://pabandi.fly.dev/api/v1/agents/invoke/{toolName}`
* **Discovery & Spec:** `https://pabandi.com/llms.txt`
* **Protocol Manifest:** `https://pabandi.fly.dev/.well-known/ptp.json`

### CLI One-Liners

```bash
# Claude Code
claude mcp add --transport http pabandi https://pabandi.fly.dev/mcp

# Google Gemini CLI
gemini mcp add --transport http pabandi https://pabandi.fly.dev/mcp
```

Or sign in at **[pabandi.com/agents](https://pabandi.com/agents)** (or **Contact OS → Settings → Agent & API Keys**) for one-click Cursor install, Meta Muse prompts, and scoped API keys.

---

## Technology Stack

- **Client:** React 18, Vite, Tailwind CSS (Hosted on Cloudflare Pages)
- **API & Engine:** Node.js, Express, TypeScript, Prisma ORM, PostgreSQL (Hosted on Fly.io + Neon)
- **Smart Contracts:** Solana Anchor Escrow program (Devnet / Mainnet)
- **Agent Integration:** Model Context Protocol (70 tools, 6 resources, 6 workflow prompts), OAuth 2.1 + OIDC, OpenAPI 3.1 Actions, Google A2A Agent Card, x402 HTTP 402 micro-settlement
- **Identity & Trust:** PTP Ed25519 cryptographic attestations

---

## Security & Compliance

- **Non-Custodial:** Pabandi does not hold client funds. Escrows operate on smart contracts where funds are conditionally released upon verified milestone delivery or returned upon dispute resolution.
- **Zero Token Risk:** Pabandi does not issue a speculative token or investment contract. Blockchain usage is strictly limited to non-custodial escrow settlement and verifiable attestations.
- **Auditing & Threat Model:** Escrow contracts and verification logic are open source and undergoing independent security verification.

---

## License

This project is licensed under the [MIT License](LICENSE) - open and self-hostable.
