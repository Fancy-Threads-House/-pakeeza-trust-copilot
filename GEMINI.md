# GEMINI.md — Pakeeza Trust Copilot

Context for Gemini CLI and other Gemini-based coding tools.

Read `AGENTS.md` for full repository rules. Summary:

- **Live app:** <https://the-lord-sea.web.app/> (single-mode PWA; static
  hosting ships the offline analyst, `server.mjs` adds the provider-agnostic
  AI federation and verifier API, AI Studio build is the hackathon entry).
- **Evidence pack:** `data/trust-events.json` = **36 real events, 0 synthetic**
  (all `synthetic: false`, `evidence_class: "real_evidence"`): 22 verified /
  1 denied / 13 warnings, 13 trust anchors (10 mTLS logs, 6 DePIN ledger rows,
  6 Chrome Reporting rows, 7 SSH-signed TLS proofs with 6 verified and 1
  signature mismatch warning).
- **Honesty rules (must follow):** never fabricate or pad events; distinguish
  cryptographic verification vs recorded logs vs context telemetry; never claim
  MDM/enrollment, TPM/HSM custody or mainnet anchoring; keep the legacy caveat
  (`saddar-device-01` → `GET /fleet/summary` DENIED under policy v2; conflict
  detection filters to real events).
- **Commands:** `python3 tools/validate_dataset.py`,
  `python3 tools/build_prompt.py`, `node tools/build_chain.mjs`,
  `python3 tools/build_hosting.py`, `node --check app/app.js`,
  `node tools/verify.mjs`, `node tools/ai/ask.mjs --offline "..."`.
- **MCP:** `.gemini/settings.json` registers the local `pakeeza-evidence` MCP
  server (`mcp/server.mjs`). Use its tools (`pakeeza_search_events`,
  `pakeeza_get_event`, `pakeeza_check_access`, `pakeeza_dataset_stats`,
  `pakeeza_verify_evidence`) to ground answers in the evidence pack instead of
  guessing.
- **Gemini API env:** `GEMINI_API_KEY` (optional `GEMINI_MODEL`, default
  `gemini-2.5-flash`). Local server: `GEMINI_API_KEY=... node server.mjs`.
- **Generated files:** `prompts/ai-studio-build-prompt.md` (from
  `tools/build_prompt.py`), `private-app/hosting/` (from
  `tools/build_hosting.py`, git-ignored). Never hand-edit generated output.
