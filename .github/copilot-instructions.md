# GitHub Copilot instructions — Pakeeza Trust Copilot

You are working in a public repo that explains **real cryptographic device
authorization evidence** from a real-only pack (36 real events, 0 synthetic).

## Must-follow evidence rules

- `data/trust-events.json` contains **36 real events and 0 synthetic events**
  (all `synthetic: false`, `evidence_class: "real_evidence"`): 22 verified /
  1 denied / 13 warnings, 13 trust anchors. The legacy
  `synthetic_scale_events` SQL view returns 0 rows. Never fabricate or pad
  events; a defensive `synthetic: true` row is load-test data only, never
  evidence.
- Keep three classes distinct: cryptographic verification / recorded logs /
  context telemetry. mTLS handshake logs do not include per-request action
  signatures.
- Never claim ChromeOS/Chrome MDM enrollment, TPM/HSM/KMS hardware-backed
  custody or a mainnet anchor. Receipts explicitly set those claims to false.
- Legacy caveat: real mTLS logs before `2026-12-24T00:42:11Z` predate policy
  bundle v2; `saddar-device-01` → `GET /fleet/summary` is DENIED today
  (missing `fleet:read`) despite a 21 Dec verified log. Access-conflict logic
  must filter to real events (`!event.synthetic`).
- Never hard-code secrets/API keys/CNIC or commit `.env`, keystores or
  `~/.pakeeza` material. No API key in browser code.
- Update generated files when changing sources: run
  `python3 tools/build_prompt.py` after dataset/spec/system-prompt changes,
  and `python3 tools/build_hosting.py` before deploying hosting.

## Validation before proposing changes

```bash
node --check server.mjs && node --check app/app.js && node --check mcp/server.mjs
node --check tools/ai/evidence.mjs && node --check tools/ai/federation.mjs && node --check tools/ai/ask.mjs && node --check tools/ai/github-assist.mjs
node --check tools/evidence_chain.mjs && node --check tools/build_chain.mjs && node --check tools/verify.mjs
node tools/build_chain.mjs --check && node tools/verify.mjs
python3 -m py_compile data/*.py tools/*.py
python3 tools/validate_dataset.py
python3 tools/build_prompt.py
python3 tools/build_hosting.py
```

See `AGENTS.md` and `docs/ai-tools.md` for architecture and AI integrations.
