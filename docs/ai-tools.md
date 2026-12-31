# AI tools connected to this repository

Pakeeza Trust Copilot uses AI in four grounded places. Every one of them treats
`data/trust-events.json` as the source of truth and keeps the repo's honesty
rules: real cryptographic evidence, recorded logs, context telemetry and
defensive synthetic handling are kept distinct. The pack is real-only (36 real
events, 0 synthetic).

## 1. Evidence MCP server (`mcp/server.mjs`)

A zero-dependency [Model Context Protocol](https://modelcontextprotocol.io)
server over stdio (JSON-RPC 2.0, newline-delimited, MCP `2025-06-18`). Any MCP
client can query the live evidence pack instead of guessing.

| Tool | What it returns |
| --- | --- |
| `pakeeza_dataset_stats` | Metrics (real vs synthetic), policy verification, ledger, devices, access matrix, honesty notes, provenance |
| `pakeeza_search_events` | Search across the 36 real events with `scope` (`real` default / `all` / defensive `synthetic` which returns 0 rows), decision/type/actor filters, limit/offset |
| `pakeeza_get_event` | Full stored event by id (e.g. `gateway-receipt-20261224`, `mtls-09`, `tls-proof-20261217-173308`, `depin-mysterium-01`, `chrome-extension-01`) |
| `pakeeza_check_access` | Deterministic device → route scope check + real legacy-log conflict detection (real events only; defensive synthetic rows excluded) |
| `pakeeza_verify_evidence` | Recompute the SHA-256 policy-ledger chain, policy-to-ledger binding and derived real-evidence chain via `tools/evidence_chain.mjs` |
| `pakeeza_verify_web3_zk` | Verify the Sepolia testnet Web3/ZK artifacts in `data/web3/` via `tools/web3_zk.mjs`: 21 offline checks (circuit/proof/bundle/attestation hashes, 85-leaf Merkle root, Sepolia-only chain consistency, mainnet NOT deployed/claimed). Optional `{ "live": true }` adds 11 read-only Sepolia RPC checks (`eth_call verifyTx`, verifier code, receipts, anchor calldata). Never signs or sends transactions. |
| `pakeeza_adagio_status` | Read-only Adagio monetization sync from `data/monetization/adagio-status.json`: org `1959` / publisher `pub-1841947605974196`, 14 connected bidding partners (seats, bidder keys, `ads.txt` status), published `ads.txt` SHA-256 + live check, API quota/seat probe results, DNS checks, blockers. No ad tag is installed in the PWA and no revenue is claimed. |
| `pakeeza_info_org_status` | Read-only Google Cloud organization governance snapshot from `data/governance/info-org-status.json`: org `info-org` (`organizations/125155450397`), the 2 Organization Administrator principals (`roles/resourcemanager.organizationAdmin`) and their read-only `organizations.testIamPermissions` results (14/14 org-level permissions each), Org Policy admins, folder `deploy-666`, 8 projects under the org (incl. `the-lord-sea`), 8 org policies (7 enforced, 1 reset to default), `org-governance-manager` service account (0 user-managed keys), 0 visible billing accounts, limits. The snapshot sync is read-only (no IAM/org-policy/folder/project mutations); org admin does not grant Workspace/Chrome Admin, GTM, Adagio, billing or mainnet. |
| `pakeeza_supabase_status` | Supabase/Postgres mirror integration status + full platform records analysis from `data/supabase/supabase-status.json`: 10 tables + 3 views, 110 rows (36 real events + 0 synthetic, 2 ledger entries, 4 devices, 5 routes, 20 access simulations, 8 Sepolia testnet artifacts, 14 Adagio partners, 8 info-org projects, 8 org policies, 5 snapshots), RLS public read-only (anon/authenticated SELECT only, 0 write policies, writes require server-side `service_role` key), PGlite local Postgres validation 12/12 (not a hosted Supabase test), legacy `synthetic_scale_events` view returns 0 rows, dataset quality/integrity metrics and chain tip, Web3/Adagio/info-org summaries, limits and blockers. `hosted_project_provisioned=false` here (no hosted Supabase project linked, no Supabase key stored or shipped to the PWA). |

Already wired for common clients:

- **Claude Code:** `.mcp.json`
- **Cursor:** `.cursor/mcp.json`
- **VS Code / GitHub Copilot Chat (agent mode):** `.vscode/mcp.json`
- **Gemini CLI:** `.gemini/settings.json`
- **Other clients:** run `node mcp/server.mjs` as a stdio MCP server.

Manual smoke test:

```bash
printf '%s\n' \
  '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"cli","version":"1.0"}}}' \
  '{"jsonrpc":"2.0","id":2,"method":"tools/list"}' \
  '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"pakeeza_check_access","arguments":{"device":"saddar-device-01","route":"GET /fleet/summary"}}}' \
  | node mcp/server.mjs
```

## 2. Grounded CLI assistant (`tools/ai/ask.mjs`)

Ask a question from the terminal; context is built from the dataset (36 real
events + policy/devices/access matrix, capped for token size).

```bash
node tools/ai/ask.mjs --offline "Summarize the evidence pack"
node tools/ai/ask.mjs --offline "Was saddar-device-01 authorized for GET /fleet/summary?"
GEMINI_API_KEY=... node tools/ai/ask.mjs "What is NOT claimed in this receipt?"
```

Provider selection (first live match; keys stay in the Node process):

| Provider | Environment |
| --- | --- |
| Gemini API | `GEMINI_API_KEY`, optional `GEMINI_MODEL` (default `gemini-2.5-flash`) |
| OpenAI-compatible (OpenAI, Groq, OpenRouter, local vLLM, …) | `OPENAI_API_KEY` or `AI_API_KEY`; optional `AI_BASE_URL` / `OPENAI_BASE_URL`, `AI_MODEL` / `OPENAI_MODEL` |
| Offline local analyst | no key, or `--offline`, or automatic fallback if live providers fail |

The offline analyst also answers Web3/ZK questions from `data/web3/zk-status.json`
(Sepolia testnet only; mainnet NOT deployed/claimed), Adagio monetization
questions from `data/monetization/adagio-status.json` (org 1959, 14 bidding
partners, live-verified `ads.txt`; no ad tags in the PWA, no revenue claimed),
Google Cloud organization authority questions from
`data/governance/info-org-status.json` (org `info-org` `125155450397`, 2
Organization Administrator principals verified with 14 read-only
`testIamPermissions` each, 1 folder, 8 projects, 8 org policies, 0 billing
accounts; no IAM/org-policy mutations), and Supabase / platform records
questions (e.g. `node tools/ai/ask.mjs --offline "Analyze the entire platform
and records"`) from `data/supabase/supabase-status.json` (10 tables + 3 views,
110 rows, 36 real / 0 synthetic events, RLS public read-only, PGlite local validation 12/12,
`hosted_project_provisioned=false`, no keys). The MCP server exposes **9 tools**
in total. CLI: `node tools/web3_zk.mjs --check`
(offline), `--live`, `--write` (regenerate `zk-status.json`); `npm run web3:check`
/ `web3:live` / `web3:status`. Adagio CLI: `node tools/adagio_status.mjs --check`
(offline, 21 checks; `npm run adagio:check`), `ADAGIO_API_KEY=... node
tools/adagio_status.mjs --live --write` (`npm run adagio:status`; key stays in
env), and `npm run adagio:local`. Org authority CLI:
`node tools/org_authority.mjs --check` (offline, 26 checks; `npm run org:check`),
`node tools/org_authority.mjs --live --write` (`npm run org:status`; read-only
`gcloud`/REST collection, tokens stay in memory), and `npm run org:local`.
Supabase CLI: `node tools/supabase_sync.mjs --check` (offline, 34 checks;
`npm run supabase:check`), `--write` (regenerate status / platform analysis),
`--export-sql <path>` (seed SQL), `--live` / `--push` (only when `SUPABASE_URL`,
`SUPABASE_ANON_KEY` and, for push, `SUPABASE_SERVICE_ROLE_KEY` are in the
environment; keys are never stored or printed), and
`tools/supabase_pglite_validate.mjs --write` (`PGLITE_MODULE=...`;
`npm run supabase:validate`).
See [`monetization.md`](monetization.md), [`governance.md`](governance.md),
[`supabase.md`](supabase.md) and [`platform-analysis.md`](platform-analysis.md).

Live providers run through **`tools/ai/federation.mjs`**, one provider-agnostic
inference surface shared by the CLI and `server.mjs`:

- tries configured providers in order (Gemini → OpenAI-compatible);
- per-call timeout (`AI_TIMEOUT_MS`, default 20000 ms), bounded attempts
  (`AI_MAX_ATTEMPTS`, default 2), and a three-failure circuit breaker
  (`AI_COOLDOWN_MS`, default 60000 ms);
- redacts API keys from error text;
- falls back to the deterministic offline analyst, and always labels which route
  answered (`mode`, `route`, `provider_model`).

`--json` prints `{mode, provider, model, route, failed_attempts, question, answer}`.

## 3. GitHub Actions AI workflows

| Workflow | Trigger | Needs secret? | What it does |
| --- | --- | --- | --- |
| `.github/workflows/ci.yml` | push / PR / manual | No | JS + Python syntax checks, `tools/validate_dataset.py`, prompt sync (`build_prompt.py` + git diff), hosting bundle build, MCP + offline CLI smoke tests |
| `.github/workflows/ai-triage.yml` | new issue, PR opened/reopened/ready_for_review, manual | Optional | `tools/ai/github-assist.mjs` asks Gemini (or OpenAI-compatible) for an evidence-grounded triage / PR advisory comment; skips cleanly with a notice if no secret is configured |
| `.github/workflows/ai-digest.yml` | weekly cron + manual | Optional | Generates a grounded digest JSON via `tools/ai/ask.mjs` and uploads it as an artifact (falls back to offline analyst without a key) |
| `.github/workflows/copilot-setup-steps.yml` | manual / push of the file | No | Environment setup for the GitHub Copilot coding agent (Node 22, Python 3.12, syntax + dataset validation) |

> These workflows run in a **SHA-256 Git repository**, so each one checks out the
> commit with an inline `git init --object-format=sha256` + `git fetch` step
> rather than `actions/checkout@v4` (which creates a SHA-1 repository and cannot
> fetch from a SHA-256 remote).

Enable AI triage/digests with one repository secret (never committed):

1. GitHub repo → **Settings → Secrets and variables → Actions → New repository secret**
2. Add **`GEMINI_API_KEY`** (recommended) or **`OPENAI_API_KEY`**.
3. Optional **Variables**: `GEMINI_MODEL` (default `gemini-2.5-flash`), or
   `AI_BASE_URL` + `AI_MODEL` for an OpenAI-compatible endpoint.
4. Leave them unset if you want CI-only behavior; `ai-triage.yml` and
   `ai-digest.yml` exit green with a notice/offline digest.

The triage script treats issue/PR text as untrusted data (prompt-injection
guard), sends only public repo context, and posts with the workflow's minimal
`GITHUB_TOKEN` (`issues: write`, `pull-requests: write`, `contents: read`).

### GitHub Copilot coding agent

- `.github/copilot-instructions.md` gives Copilot repository-wide rules
  (honesty labels, synthetic-data rules, validation commands).
- `.github/workflows/copilot-setup-steps.yml` defines the `copilot-setup-steps`
  job so the coding agent starts with Node 22 + Python 3.12 and validates the
  dataset before making changes.
- Assign an issue to Copilot in the GitHub UI once Copilot coding agent is
  enabled for the repo/organization; no extra files needed.

## 4. Live app AI layers

- **Node app server (`server.mjs`):**
  - `POST /api/explain` — runs the AI federation (Gemini → OpenAI-compatible
    → offline analyst) with `prompts/system-prompt.md`. Context for an event is
    capped at ~40 relevant/recent events to stay within token limits. The
    browser sees one answer mode (`federation` or `local-fallback`), never an
    API key.
  - `GET /api/health` — live federation/fallback status (no secrets).
  - `GET /api/verify` — full offline evidence-chain + policy-ledger verification
    report; returns HTTP 500 if any check fails.
- **Google AI Studio Build prompt:** `prompts/ai-studio-build-prompt.md`
  (regenerate with `python3 tools/build_prompt.py`) embeds all 36 real events
  (0 synthetic); the spec tells the AI Studio app to render the real-only pack
  and call Gemini server-side. There is no client-side event generator.
- **Firebase AI Logic in the hosted browser app** (root
  <https://the-lord-sea.web.app/>): the PWA loads the public Firebase web config
  (`app/firebase-config.js`), initializes App Check (reCAPTCHA Enterprise) and
  Firebase AI Logic (`gemini-3.5-flash-lite` via
  `firebasevertexai.googleapis.com`, limited-use App Check tokens) directly in
  the browser — no Gemini API key ships in the client. The Evidence & Limits
  tab reads the read-only Firestore snapshot `pakeeza_copilot/public_status`
  (published by `tools/firebase_sync.py` from `gcloud` admin). If live AI is
  unavailable, the deterministic local analyst answers. See
  [`firebase.md`](firebase.md).
- **Static Firebase Hosting** has no server runtime (project has no billing),
  so Cloud Functions/Cloud Run/Vertex AI server endpoints and `/api/verify`
  are not hosted there; `/api/explain` (server federation) and `/api/verify`
  need the Node server or the AI Studio app. The committed chain manifest
  `/data/evidence-chain.json` is still served statically and rendered in the
  chain panel.

## 5. Verifier utility + mathematical evidence chain

The repository ships a zero-dependency, offline utility layer:

| Command / surface | What it does |
| --- | --- |
| `node tools/verify.mjs` (or `npm run verify`) | Human-readable verification; exit 0 only if every check passes |
| `node tools/verify.mjs --json` | Machine-readable report for CI/MCP/API |
| `node tools/build_chain.mjs` | Rebuild `data/evidence-chain.json` from `data/trust-events.json` |
| `node tools/build_chain.mjs --check` | Confirm the committed chain manifest is in sync (CI gate) |
| `GET /api/verify` | Same verifier exposed by the local Node server |
| MCP `pakeeza_verify_evidence` | Same verifier exposed to MCP agents |

What is actually recomputed from tracked files:

1. **Policy ledger:** each entry hash = `sha256(canonical_json(entry without
   entry_hash))`; each `prev_hash` links to the previous entry; genesis is 64
   zeros. Current pack: 2 entries, tip `2816af97dcad969b…`.
2. **Policy binding:** signed bundle v2's `policy_hash`, `key_id`, `sequence`,
   `ledger_anchor` entry hash / prev hash / timestamp all match ledger entry 2;
   anchor is present in the ledger.
3. **Derived real-evidence chain:** root = `sha256("pakeeza.evidence-chain.v1|anchor|" + policy_hash + "|" + ledger_tip)`;
   each of the **36 real events** contributes a leaf = `sha256(canonical_json(event))`
   and link = `sha256(domain|link|previous_link|event.id|leaf)`; tip commits to
   the link count. Any defensive synthetic row is rejected/excluded by the
   validator and chain builder.
4. **Dataset commitment:** manifest stores `dataset_sha256` of the exact
   `data/trust-events.json` bytes.
5. **Honesty tags:** all 36 events must carry `synthetic: false`,
   `evidence_class: "real_evidence"`, and `metrics.synthetic_events` must be 0
   (defensive synthetic rows, if ever present, must carry `synthetic: true`,
   `evidence_class: "synthetic_scale_test"`, `trust_anchor: false`).

Limits (also printed by the verifier): Ed25519 signatures are verified at
dataset build time from the original `pakeeza-recovery` artifacts and recorded
as provenance — the original public key/bundles are not all embedded in the
pack. The derived chain is a **local tamper-evidence aid**, not a blockchain,
consensus system or mainnet anchor.

## Agent instruction files

- `AGENTS.md` — canonical repo guide for coding agents (Codex, Cursor, Claude, …)
- `GEMINI.md` — Gemini CLI context
- `CLAUDE.md` — imports `AGENTS.md` for Claude Code
- `.github/copilot-instructions.md` — GitHub Copilot rules

## Honesty guardrails shared by every AI surface

1. The evidence pack is real-only (36 real, 0 synthetic). If a defensive
   `synthetic: true` row ever appears it is load-test data only, never
   evidence; default MCP search scope is `real`.
2. Never claim MDM/ChromeOS enterprise enrollment, TPM/HSM/KMS custody or a
   mainnet anchor.
3. Legacy conflict caveat: `saddar-device-01` → `GET /fleet/summary` is DENIED
   under signed policy bundle v2 (missing `fleet:read`); historical-log
   conflict detection filters to real events (`!event.synthetic`).
4. No API key ever goes into browser code, the dataset, prompts, or git.
5. Supabase/Postgres mirror: schema-ready and locally validated on PGlite
   (12/12), but **no hosted Supabase project is linked here**
   (`hosted_project_provisioned=false`). Never claim a live Supabase
   deployment, hosted RLS test or database write; PGlite is not Supabase.
   RLS grants `anon`/`authenticated` SELECT only; no Supabase key is stored in
   the repo, status JSON, Firestore or client.
6. Web3/ZK is **Ethereum Sepolia testnet only** (chainId 11155111); mainnet is
   not deployed and not claimed. Adagio installs no ad tags in the PWA and
   claims no revenue. `info-org` governance is a read-only snapshot.
