# Architecture — faceless trust utility

Pakeeza Trust Copilot is packaged as a **single public utility** at
<https://the-lord-sea.web.app/> (root path, no `/prototype` prefix, no account
or login) with a provider-agnostic AI layer and a recomputable evidence chain.
This page separates what each layer actually does from what it does **not**
claim.

## 1. Faceless public utility over the cloud

| Layer | Implementation | What it gives you |
| --- | --- | --- |
| Hosted app | `app/` → Firebase Hosting `the-lord-sea` at `/` | Installable PWA, 36-event real-only timeline, deterministic Access Check, Evidence & Limits, chain manifest panel, read-only Firestore snapshot panel, browser Gemini via **Firebase AI Logic + App Check** (limited-use tokens; no Gemini key in the client); works without an account |
| Local/cloud-agnostic Node server | `server.mjs` (Node built-ins only) | Same app plus `POST /api/explain`, `GET /api/verify`, `GET /api/health`; can run on any VM/container/cloud with Node 18+ |
| Static artifacts | `data/trust-events.json`, `data/evidence-chain.json`, `data/monetization/*`, `data/governance/*`, `data/supabase/supabase-status.json`, `private-app/assetlinks.json`, `private-app/ads.txt` | Evidence pack, chain manifest, read-only Adagio org/partner sync, read-only Google Cloud `info-org` authority snapshot, Supabase/Postgres mirror status + platform records analysis (schema-ready, locally validated, no hosted project linked, no secrets), TWA Digital Asset Links, preserved ads.txt |
| Legacy compatibility | `firebase.json` redirects + `server.mjs` 301 | `/prototype` and `/prototype/**` permanently redirect to `/`; the app itself no longer carries the prototype tag |
| Security posture | No Gemini/private/secret keys in the browser or repo — only the public Firebase web config (web API key + App Check site key), protected by API-target + HTTP-referrer restrictions and reCAPTCHA Enterprise App Check; server-side keys redacted from errors; `nosniff` / frame-deny / referrer / permissions headers on Node + Hosting; path allow-list in `server.mjs`; request caps (1 MB body, 4000-char question); only Node built-ins; no Supabase key in the client, repo, status JSON or Firestore (`SUPABASE_*` read from env only at runtime by `tools/supabase_sync.mjs`, writes require the server-side `service_role` key) | Small attack surface, zero npm dependency tree; Firestore rules make `pakeeza_copilot/*` read-only public and keep internal collections off public reads; Supabase RLS grants `anon`/`authenticated` SELECT only (10 SELECT policies, 0 public write policies) |

A **Supabase/Postgres mirror** (`supabase/migrations/20261228000000_pakeeza_platform.sql`, 10 tables + 3 views, RLS public read-only) is defined and locally validated against PGlite (12/12 checks); no hosted Supabase project is linked here (`hosted_project_provisioned=false`) and no Supabase key is stored or shipped — see [`supabase.md`](supabase.md) and [`platform-analysis.md`](platform-analysis.md).

The `the-lord-sea` Firebase project has no billing enabled, so Cloud
Functions/Cloud Run/Vertex AI server endpoints are not deployed there. The app
is static on Firebase Hosting; browser Gemini runs through Firebase AI Logic
(Gemini Developer API proxy) with App Check, and the read-only status snapshot
is published by `tools/firebase_sync.py` using `gcloud` admin OAuth. The
provider-agnostic AI federation and verifier API run wherever `server.mjs` is
started (locally now, or any container/VM later). The Android TWA in
`private-app/twa/` launches the root URL. See [`firebase.md`](firebase.md) for
the exact Firebase/gcloud wiring, verification and limits.

## 2. Invisible AI federation

`tools/ai/federation.mjs` is the one inference surface used by `server.mjs` and
`tools/ai/ask.mjs`. Callers ask a question and receive
`{answer, mode, model, route, provider_model}`; they do not choose a vendor.
On the hosted static site, where no Node server runtime is available, the PWA
uses **Firebase AI Logic** (Gemini Developer API via `firebasevertexai.googleapis.com`)
with App Check and the same grounded evidence contract; if that call fails it
falls back to the deterministic local analyst. When a local Node server reports
a live provider via `/api/health`, the server federation takes precedence.

```text
question + grounded evidence context
        │
        ▼
┌─────────────────────────────┐
│  tools/ai/federation.mjs    │
│  provider-agnostic router   │
└─────────────┬───────────────┘
              │ try configured live providers in order
              ├─► Gemini (GEMINI_API_KEY, default gemini-2.5-flash)
              │     per-call timeout, 2 attempts, circuit breaker (3 failures → 60s open)
              ├─► OpenAI-compatible (OPENAI_API_KEY / AI_API_KEY + AI_BASE_URL + AI_MODEL)
              │     same timeout/retry/breaker
              └─► deterministic offline analyst (always available, clearly labelled)
```

- **Invisible to the client:** the browser posts to `/api/explain`; MCP/CLI
  call the same federation. API keys never leave the server process.
- **Reliable:** timeouts are enforced with `AbortController`; failures retry
  with bounded backoff; a provider that fails three times opens a circuit for
  60 s so the next provider or offline analyst answers immediately.
- **Honest:** responses label `mode: "federation"` with the actual provider
  route, or `mode: "local-fallback"` with `pakeeza-offline-analyst`. The UI
  shows one status pill (`AI federation · live` or `Local analyst fallback`).
- **Grounded:** every live prompt includes the strict
  `prompts/system-prompt.md` contract and evidence context capped at ~40 events
  plus `event_index_total`, never the full event index.

Tunables: `AI_TIMEOUT_MS` (default 20000), `AI_MAX_ATTEMPTS` (default 2),
`AI_COOLDOWN_MS` (default 60000), plus the provider key/model variables in
[`docs/ai-tools.md`](ai-tools.md).

## 3. Mathematically connected evidence chain

The policy ledger is the existing real SHA-256 hash chain (2 entries). The new
derived chain connects it to all 36 real evidence events without claiming a
blockchain:

```text
signed policy bundle v2 (policy_hash 9e9a95ec…)
        │ anchored at ledger entry 2
        ▼
policy ledger: entry 1 ──prev_hash──► entry 2 (tip 2816af97…)
        │
        ▼  root = sha256("pakeeza.evidence-chain.v1|anchor|" + policy_hash + "|" + ledger_tip)
     root ──link₁──► link₂ ──► … ──► link₃₆ (real events oldest-first by ts,id)
        │                                │
        │ leafᵢ = sha256(canonical_json(eventᵢ))
        │ linkᵢ = sha256(domain | "link" | linkᵢ₋₁ | eventᵢ.id | leafᵢ)
        ▼
      tip = sha256(domain | "tip" | link₃₆ | 36)
```

`data/evidence-chain.json` stores the root, tip, anchors, each leaf/link and
`dataset_sha256` of the exact dataset bytes. The pack is real-only (36 real,
0 synthetic); `synthetic_excluded` is 0 and any defensive synthetic row is
rejected/excluded.

| Surface | Command |
| --- | --- |
| Build/update manifest | `node tools/build_chain.mjs` (`npm run chain`) |
| CI sync check | `node tools/build_chain.mjs --check` (`npm run chain:check`) |
| Offline verifier (human) | `node tools/verify.mjs` (`npm run verify`) |
| Offline verifier (JSON) | `node tools/verify.mjs --json` |
| Local server API | `GET /api/verify` |
| MCP tool | `pakeeza_verify_evidence` |

What the verifier recomputes from tracked files:

1. Every policy-ledger entry hash equals
   `sha256(canonical_json(entry without entry_hash))`; `prev_hash` links each
   entry to the previous one; sequence is contiguous from genesis `00…00`.
2. The signed policy metadata (`policy_hash`, `key_id`, `sequence`,
   `ledger_anchor.entry_hash`, `entry_sequence`, `prev_hash`, `anchored_at`)
   matches ledger entry 2, and the anchor is present in the ledger.
3. The derived chain (`root`, all 36 `leaf`/`link` values, `tip`,
   `event_count`, `synthetic_excluded`, `anchors`, `dataset_sha256`) recomputes
   exactly from `data/trust-events.json`.
4. Every event is tagged `synthetic: false`, `evidence_class: "real_evidence"`;
   `metrics.synthetic_events` is 0 and counts match `metrics` (defensive
   synthetic tagging is still rejected if a row ever carries it).

### Limits — what this chain is not

- **Not a blockchain, consensus system, or mainnet anchor.** No on-chain
  transaction exists, and none is claimed.
- **Not a replacement for Ed25519 receipts.** Original bundle/receipt signature
  verification happens at dataset build time from `pakeeza-recovery` artifacts
  and is recorded as provenance; the original public key/bundle bytes are not
  all embedded in the pack, so the offline verifier does not re-run Ed25519
  signature checks.
- **Tamper-evidence, not tamper-proofing.** Anyone who can rewrite
  `data/trust-events.json` can recompute a matching manifest; the value comes
  from publishing the manifest (repo, hosting, CI) so a mismatch is detectable.
- **No MDM, TPM/HSM/KMS hardware custody, or synthetic data as proof.**

## 4. How the layers connect

```text
pakeeza-recovery artifacts ──► data/build_dataset.py ──► data/trust-events.json
                                                 │
                                                 ├──► node tools/build_chain.mjs ──► data/evidence-chain.json
                                                 ├──► python3 tools/build_prompt.py ──► AI Studio prompt
                                                 └──► python3 tools/build_hosting.py ──► Firebase Hosting (static)
                                                                                              │
app/ (PWA, hosted) ──► Firebase AI Logic + App Check (browser Gemini, one-time tokens) ◄──────┤
     │  └────────────► Firestore pakeeza_copilot/public_status (public read-only) ◄── tools/firebase_sync.py (gcloud admin)
     │
     ├── /api/explain ── server.mjs ──► tools/ai/federation.mjs ──► Gemini / compatible / offline   (local / self-hosted)
     │                      └── /api/verify ──► tools/evidence_chain.mjs
     └── /data/evidence-chain.json (static panel)

mcp/server.mjs ──► evidence.mjs + evidence_chain.mjs + web3_zk.mjs   (9 tools, stdio)
data/web3/* ──► tools/web3_zk.mjs / app/web3-zk.js ──► Sepolia testnet verifier + PGL anchors (read-only; mainnet NOT deployed/claimed)
             └─► cloudflare/worker.mjs (edge mirror; NOT deployed)
data/monetization/* ──► tools/adagio_status.mjs ──► Evidence & Limits panel + /api/health + MCP pakeeza_adagio_status + Firestore adagio_* fields
                       (org 1959 / 14 bidding partners / live ads.txt; no ad tags in PWA; no revenue claimed)
data/governance/* ──► tools/org_authority.mjs ──► Evidence & Limits panel + /api/health + MCP pakeeza_info_org_status + Firestore org_* fields
                      (info-org 125155450397; 2 org-admin principals × 14 read-only testIamPermissions; read-only, no IAM/org-policy changes)
supabase/migrations/* + data/supabase/* ──► tools/supabase_sync.mjs ──► Evidence & Limits panel + /api/health + MCP pakeeza_supabase_status + Firestore supabase_* fields
                      (10 tables / 3 views / 110 rows = 36 real + 0 synthetic; RLS public read-only; PGlite local validation 12/12; hosted_project_provisioned=false; no Supabase key in client/repo)
tools/ai/ask.mjs ──► federation.mjs                    (CLI)
GitHub Actions ──► validation, chain check, build, MCP/CLI smoke tests, optional AI triage/digest
```
