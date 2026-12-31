# AGENTS.md — working on Pakeeza Trust Copilot

This file is read by coding agents (Codex, Claude Code, Cursor, Copilot coding
agent, Gemini CLI, ...). Read it before changing code or evidence.

## What this repo is

**Pakeeza Trust Copilot** — a trust-evidence explainer + deterministic access
simulator for the Pakeeza device-authorization stack (project `the-lord-sea`).

- Live app: <https://the-lord-sea.web.app/> (static hosting; single-mode AI
  federation `/api/explain`, `/api/verify`, and offline analyst fallback via
  `server.mjs`; AI Studio build is the official hackathon entry).
- Repo: `Fancy-Threads-House/-pakeeza-trust-copilot` (public; SHA-256 git).
- Key files:
  - `data/trust-events.json` — generated real-only evidence pack: **36 real
    events** (`evidence_class: "real_evidence"`, `synthetic: false`) and **0
    synthetic events** (22 verified / 1 denied / 13 warnings; 13 trust anchors:
    10 mTLS logs, 6 DePIN ledger rows, 6 Chrome Reporting rows, 7 SSH-signed
    TLS crypto proofs with 6 verified and 1 signature mismatch warning).
  - `data/build_dataset.py` — reads real local artifacts, verifies signatures /
    hash chain, splits DePIN and Chrome Reporting rows into per-row events and
    verifies the SSH-signed TLS proofs; runs with the `pakeeza-recovery` venv
    on the owner's machine only (CI validates the committed JSON instead).
    There is no synthetic event generator; the legacy `synthetic_scale_events`
    SQL view is kept for schema compatibility and returns 0 rows.
  - `app/` — vanilla JS PWA at `/`: Trust Timeline (scope chips + filters +
    search + 50/page pagination), Access Check, Evidence & Limits, local
    analyst fallback. Node server (`server.mjs`) exposes `POST /api/explain`
    through the provider-agnostic AI federation and `GET /api/verify`.
  - `data/evidence-chain.json` + `tools/evidence_chain.mjs`, `tools/build_chain.mjs`,
    `tools/verify.mjs` — recomputable SHA-256 evidence chain over all 36 real
    events, linked from the policy-ledger tip; offline verifier utility.
  - `prompts/` — `system-prompt.md` (honesty contract), `ai-studio-prompt-spec.md`,
    generated `ai-studio-build-prompt.md` (run `python3 tools/build_prompt.py`).
  - `tools/build_hosting.py` → `private-app/hosting/` (git-ignored) → Firebase
    Hosting site `the-lord-sea` (`firebase deploy --only hosting`).
  - `mcp/server.mjs` — zero-dependency MCP stdio server exposing 9 tools:
    `pakeeza_dataset_stats`, `pakeeza_search_events`, `pakeeza_get_event`,
    `pakeeza_check_access`, `pakeeza_verify_evidence`, `pakeeza_verify_web3_zk`,
    `pakeeza_adagio_status`, `pakeeza_info_org_status`, `pakeeza_supabase_status`.
  - `supabase/migrations/20261228000000_pakeeza_platform.sql` + `data/supabase/*`
    + `tools/supabase_sync.mjs` — schema-ready Postgres mirror (10 tables, 3
    views, 110 rows = 36 real events + 0 synthetic, RLS public read-only) and
    platform records analysis;
    locally validated with PGlite 12/12; no hosted Supabase project is linked
    here (`hosted_project_provisioned=false`), no Supabase key is stored.
  - `docs/platform-analysis.md` + `docs/supabase.md` — full platform/records
    analysis and Supabase setup/RLS/blockers.
  - `tools/ai/` — `evidence.mjs` shared helpers, `federation.mjs`
    provider-agnostic inference fallback chain, `ask.mjs` grounded CLI,
    `github-assist.mjs` AI issue/PR triage for GitHub Actions.
  - `.github/workflows/` — `ci.yml` (validation), `ai-triage.yml` (AI triage),
    `ai-digest.yml` (weekly digest), `copilot-setup-steps.yml` (Copilot agent).
  - `private-app/` — Android TWA (package
    `com.fancythreadshouse.pakeezatrustcopilot`) + Play/Admin runbook.
  - `docs/submission.md` — official buildathon checklist + copy-paste text.

## Non-negotiable honesty rules

1. **The evidence pack is real-only.** All 36 events carry `synthetic: false`,
   `evidence_class: "real_evidence"`; `metrics.synthetic_events` is 0. Never
   fabricate, pad or generate events. Keep defensive handling only: if any row
   ever has `synthetic: true` / `evidence_class: "synthetic_scale_test"`, it is
   load-test data only, must carry `trust_anchor: false`, and must never be
   counted in `real_*` metrics or presented as evidence.
2. **Keep evidence classes distinct:** cryptographic verification (valid
   signatures / hash chain, `trust_anchor: true`), recorded logs (mTLS handshake
   lines lack per-request action signatures — `trust_anchor: false`), context
   telemetry (Chrome Reporting, DePIN status, Admin connector metadata).
3. **Never claim** ChromeOS/Chrome enterprise enrollment or MDM as a trust
   anchor, TPM/HSM/KMS/hardware-backed custody, or a mainnet/on-chain anchor.
   Receipts explicitly set `hardware_backed_claim=false`,
   `mdm_managed_claim=false`, `mainnet_anchor_claimed=false`.
4. **Legacy caveat:** real mTLS logs before `2026-12-24T00:42:11Z` predate
   signed policy bundle v2. `saddar-device-01` → `GET /fleet/summary` is DENIED
   under current policy (missing `fleet:read`) despite a 21 Dec verified log.
   Access Check conflict detection must filter to real events
   (`!event.synthetic && event.evidence_class !== "synthetic_scale_test"`).
5. **Never commit secrets** (`~/.pakeeza/...`, `keystore.env`, `*.jks`,
   `~/.gemini/gemini-credentials.json`, CNIC, API keys) or real private browser
   reporting data without owner approval. No API key in client-side code.
6. **Do not invent IDs, hashes, timestamps, counts or IPs.** Derive counts from
   `metrics` / dataset; state "not in the evidence pack" when missing.
7. **Public repo is already public** with real logs (email/IP/device name in
   Chrome Reporting context). Do not add more personal data; redact only with
   owner approval.
8. **Supabase honesty:** the mirror is schema-ready and locally Postgres-
   validated (PGlite, not hosted Supabase); `hosted_project_provisioned=false`
   here. Never invent Supabase credentials, claim a hosted project exists or
   was pushed, or ship/store a Supabase key. `SUPABASE_URL`,
   `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` are read from env only at
   runtime; the PWA reads static `/data/supabase/supabase-status.json`.
9. **Web3/ZK is Sepolia testnet only** (mainnet not deployed/claimed), Adagio
   installs no ad tags in the PWA and claims no revenue, and `info-org` is a
   read-only snapshot (no IAM/org-policy changes by sync).

## Commands (fast, zero-install)

```bash
node --check server.mjs && node --check app/app.js
python3 -m py_compile data/*.py tools/*.py
python3 tools/validate_dataset.py          # dataset schema + metrics consistency
node tools/build_chain.mjs --check         # evidence chain manifest in sync
node tools/verify.mjs                      # policy ledger + derived chain verified
node tools/supabase_sync.mjs --check       # 34 offline mirror/analysis checks (or npm run supabase:check)
node tools/adagio_status.mjs --check       # Adagio read-only checks
node tools/org_authority.mjs --check       # info-org read-only checks
node tools/web3_zk.mjs --check             # Sepolia testnet-only checks
python3 tools/build_prompt.py              # regenerate prompts/ai-studio-build-prompt.md
python3 tools/build_hosting.py             # assemble git-ignored private-app/hosting/
node server.mjs                            # local server + /api/explain (needs GEMINI_API_KEY)
node tools/ai/ask.mjs --offline "Summarize the evidence pack"
node mcp/server.mjs                        # MCP stdio server (use via .mcp.json clients)
```

`npm run check`, `npm run validate`, `npm run prompt`, `npm run ask -- "..."` wrap
the same commands. Rebuilding `data/trust-events.json` from raw artifacts only
works on the owner's machine with
`~/projects/pakeeza-recovery/.venv/bin/python data/build_dataset.py`
then `node tools/build_chain.mjs`, `python3 tools/build_prompt.py`,
`node tools/supabase_sync.mjs --write`, `python3 tools/build_hosting.py` and
the PGlite validation. The dataset is real-only (36 events, 0 synthetic).

## AI connections in this repo

- MCP evidence server configured in `.mcp.json`, `.cursor/mcp.json`,
  `.vscode/mcp.json`, `.gemini/settings.json`.
- GitHub Actions AI triage/review via `tools/ai/github-assist.mjs`; requires
  repo secret `GEMINI_API_KEY` or `OPENAI_API_KEY` (workflow skips cleanly if
  absent). Weekly digest uses the same secrets with offline fallback.
- GitHub Copilot coding agent uses `.github/workflows/copilot-setup-steps.yml`
  and `.github/copilot-instructions.md`.
- See `docs/ai-tools.md` for setup and provider env vars.

## Deployment / environment notes

- Machine is CPU/memory constrained; avoid huge dependencies/builds.
- Firebase CLI is logged in; `the-lord-sea` has **no billing**, so Cloud
  Functions/Cloud Run are not available. Hosting is static only.
- Do not edit `private-app/hosting/` by hand (generated, git-ignored).
- Android release artifacts/signing env live outside repo under `~/.pakeeza/`.
- Official buildathon submission (AI Studio Build public app, CNIC, screenshot,
  `gdp-event-…` project) needs the owner's own Google login/browser.
