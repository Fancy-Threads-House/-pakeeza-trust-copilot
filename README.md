# Pakeeza Trust Copilot

**Ask your audit trail what happened — and why.**

Pakeeza Trust Copilot is a Gemini-powered explainer and deterministic access simulator for **real signed device-authorization evidence** from the Pakeeza security stack (`pakeeza-recovery` / project `the-lord-sea`). It turns signed receipts, a hash-chained policy ledger, mTLS handshake logs, GhostLane broadcasts and context telemetry into plain-language answers — while keeping an explicit, honest line between what was cryptographically verified and what was only recorded or observed.

Built for **Cloud DevFest 2026 – Buildathon (Islamabad)** as a solo entry.

**Author:** Faysal Jahangir · <a href="https://orcid.org/0009-0006-8709-635X" target="_blank" rel="me noopener noreferrer"><img src="https://orcid.org/sites/default/files/images/orcid_16x16.png" width="16" height="16" alt="ORCID iD icon" style="vertical-align: text-bottom;" /> ORCID 0009-0006-8709-635X</a>

**Public repo:** <https://github.com/Fancy-Threads-House/-pakeeza-trust-copilot>

> **Status (28 Dec 2026):** the live app at <https://the-lord-sea.web.app/> (root path, no prototype prefix) serves the scaled **10,000-event** pack (20 real evidence events + 9,980 clearly-labelled synthetic load-test events) with pagination, scope filters, search, the evidence-chain panel, deterministic local analyst, **Firebase integration** (browser Gemini via **Firebase AI Logic + App Check** — reCAPTCHA Enterprise, one-time tokens, no Gemini API key in the client — plus a read-only **Firestore** status snapshot `pakeeza_copilot/public_status` published from `gcloud` admin), a **Web3 & ZK** tab for real **Ethereum Sepolia testnet** artifacts (ZoKrates Groth16 BN128 proof + deployed verifier, 85-record ledger Merkle bundle anchored as PGL token #2 and proof digest as token #3, offline browser recomputation and read-only live Sepolia checks), a read-only **Adagio monetization sync** panel (org 1959, 14 connected bidding partners, live-verified `ads.txt` — no ad tags in the PWA and no revenue claimed), and a read-only **Google Cloud organization authority** panel for `info-org` (`organizations/125155450397` — both `info@fancythreadshouse.com` and `faysaljahangir666@gmail.com` already hold `roles/resourcemanager.organizationAdmin`; 14/14 org-level permissions confirmed per principal via read-only `testIamPermissions`; 1 folder, 8 projects, 8 org policies, 0 billing accounts; no IAM/org-policy changes), and a **Supabase / Postgres mirror & platform records analysis** panel (schema-ready 10-table + 3-view mirror with 10,074 rows, public read-only RLS, local PGlite Postgres validation 12/12 — no hosted Supabase project is linked in this environment (`hosted_project_provisioned=false`) and no Supabase key is stored or shipped). **Mainnet is NOT deployed and NOT claimed.** The repo adds a provider-agnostic **AI federation** (`Gemini → OpenAI-compatible → deterministic offline`, with timeout/retry/circuit breaker), an **offline evidence verifier** and SHA-256 **evidence chain** over the 20 real events, an MCP evidence server (9 tools), and GitHub AI workflows. The **AI Studio Build step (public app), Play private-app upload and official submission still need the participant's own Google login/browser** — see [`docs/submission.md`](docs/submission.md), [`docs/firebase.md`](docs/firebase.md), [`docs/web3-zk.md`](docs/web3-zk.md), [`docs/monetization.md`](docs/monetization.md), [`docs/governance.md`](docs/governance.md), [`docs/ai-tools.md`](docs/ai-tools.md), [`docs/supabase.md`](docs/supabase.md), [`docs/platform-analysis.md`](docs/platform-analysis.md) and [`docs/architecture.md`](docs/architecture.md).

---

## What it does

| Tab | What a judge can do |
|---|---|
| **Trust Timeline** | Browse the 10,000-event pack with scope chips (**All events 10,000 · Real evidence 20 · Synthetic scale test 9,980**), decision/type filters, live search and 50-per-page pagination. Inspect per-type evidence fields, raw JSON, honesty notes and scope conflicts. Synthetic events are visibly badged and explained as load-test data only. Ask Trust Copilot about any event in English or Urdu. |
| **Access Check** | Deterministically simulate an authorization check from the signed policy bundle v2 + the gateway route dependency map: device + route → `ALLOWED` / `DENIED` with the exact missing scope. Flags historical logs that conflict with current policy. Ask Copilot to explain the verdict. |
| **Web3 & ZK** | Separate **Ethereum Sepolia testnet** layer: ZoKrates Groth16 BN128 circuit + proof, deployed verifier `0xe34f…7d8a`, 85-record ledger proof bundle and its sorted-pair Merkle root, PGL token anchors #2/#3, EIP-191 attestation, and local `forge build` of 18 Solidity sources. The browser recomputes SHA-256/Keccak-256/Merkle root offline (no network) and can run **read-only** live Sepolia checks (`eth_call verifyTx` [10,1]→true / [10,0]→false / [1,1]→false, verifier code, receipts, anchor calldata) — no wallet, no signing. Clearly labels **mainnet NOT deployed / NOT claimed**. |
| **Evidence & Limits** | See the devices, certificate fingerprints, Ed25519 policy verification, hash-chained ledger anchors, the mathematical evidence-chain panel (root/tip/dataset SHA-256 over the 20 real events), the **Firebase & Google Cloud integration** panel (App Check/AI Logic readiness + read-only Firestore snapshot), the **Google Cloud organization authority — info-org** panel (2 Organization Administrator principals × 14/14 read-only `testIamPermissions`, 1 folder, 8 projects, 8 org policies, service account, 0 billing accounts, read-only limits), the **Adagio monetization sync — org 1959** panel (14 bidding partners, live `ads.txt`, no ad tags / no revenue claimed), the **Supabase / Postgres mirror & platform records analysis** panel (10 tables + 3 views, 10,074 rows, RLS public read-only, local PGlite validation 12/12, `hosted_project_provisioned=false`, full records analysis summary), provenance, what is **real**, what is **NOT claimed**, and context signals that are not trust anchors. |

### Three demo moments

1. **Cryptographic proof:** select the `identity.status` gateway receipt — mTLS client identity, Ed25519 signed policy bundle v2, ledger anchor entry 2, and the per-action signature all verify; the receipt explicitly does **not** claim MDM enrollment, TPM/HSM custody, or a mainnet anchor.
2. **Honest anomaly:** `saddar-device-01` has a 21 Dec 2026 `GET /fleet/summary` handshake log marked verified, but it predates policy bundle v2. Under current policy it lacks `fleet:read`, so the same request is **DENIED** now.
3. **Grounded explanation:** `penguin-test-client` was denied on `GET /`; the log does not record why, and Copilot says the exact failure reason is not in the evidence pack rather than guessing.
4. **Testnet Web3/ZK:** open **Web3 & ZK** → offline recomputation passes in the browser (circuit/proof/bundle SHA-256, proof Keccak-256, 85-leaf Merkle root, mainnet `deployed=false/claimed=false`) → **Verify live on Sepolia (read-only)** returns `verifyTx([10,1]) → true`, `[10,0] → false`, `[1,1] → false` from the deployed verifier — and the tab still states no mainnet deployment, no hardware custody and no audit.

---

## Quick start (local app)

Requirements: Node.js 18+ (tested on Node 22). No `npm install` is needed — the server uses only Node built-ins.

```bash
cd ~/projects/pakeeza-trust-copilot
node server.mjs
# open http://localhost:8080/
```

With a Gemini key (server-side only; never sent to the browser):

```bash
GEMINI_API_KEY='your-key' node server.mjs
# optional: PORT=8080 GEMINI_MODEL=gemini-2.5-flash
# optional fallback provider: OPENAI_API_KEY + AI_BASE_URL + AI_MODEL
```

- **AI federation:** `POST /api/explain` tries configured live providers in order (Gemini, then any OpenAI-compatible endpoint) with per-call timeout, bounded retries and a circuit breaker. With `GEMINI_API_KEY` it calls Gemini (`gemini-2.5-flash` by default) with the strict system prompt in [`prompts/system-prompt.md`](prompts/system-prompt.md) and only the selected event/access context. If no provider is configured or all fail, it falls back to the deterministic local analyst and labels the route honestly.
- **Health:** `GET /api/health` reports `{ ok, mode: "federation" | "local-fallback", model, federation, web3, monetization, organization, supabase }` without secrets.
- **Offline verifier:** `GET /api/verify` recomputes the policy-ledger chain, policy-to-ledger binding and derived real-evidence chain; returns HTTP 500 if any check fails.
- **Web3/ZK verifier:** `GET /api/web3/verify` runs offline artifact checks (Sepolia testnet only); `?live=1` adds read-only Sepolia JSON-RPC checks. `/api/health` includes a `web3` summary (`mainnet_deployed=false`, `mainnet_claimed=false`). CLI: `npm run web3:check` (offline), `npm run web3:live`, `npm run web3:status` (regenerate `data/web3/zk-status.json`).
- **Adagio monetization sync (org 1959):** `GET /data/monetization/adagio-status.json` is the read-only org/bidding-partner/`ads.txt` sync shown in the **Evidence & Limits** tab; `/api/health` includes a `monetization` summary. CLI: `npm run adagio:check` (offline, 21 checks), `ADAGIO_API_KEY=... npm run adagio:status` (live read-only API quota/DNS/`ads.txt` checks + regenerate status; key stays in env), `npm run adagio:local`. **No Adagio tag/Prebid slot is installed in the PWA and no revenue is claimed** — see [`docs/monetization.md`](docs/monetization.md).
- **Google Cloud organization authority (`info-org`, `125155450397`):** `GET /data/governance/info-org-status.json` is the read-only snapshot shown in the **Evidence & Limits** tab; `/api/health` includes an `organization` summary; MCP tool `pakeeza_info_org_status`; `/api/health` still reports local federation status. CLI: `npm run org:check` (offline, 26 checks), `npm run org:status` (read-only `gcloud` + Cloud Resource Manager / Org Policy REST collection + regenerate status; no IAM/org-policy/folder/project mutation, OAuth tokens kept in memory), `npm run org:local`. Both `info@fancythreadshouse.com` and `faysaljahangir666@gmail.com` already hold `roles/resourcemanager.organizationAdmin`; read-only `organizations.testIamPermissions` confirmed 14/14 permissions each; org has 1 folder `deploy-666`, 8 projects, 8 org policies (7 enforced, 1 reset), governance SA with 0 user-managed keys, 0 visible billing accounts. `orgpolicy.googleapis.com` was enabled once on `the-lord-sea` so org-policy reads work — the sync itself is read-only. Org admin does **not** grant Workspace/Chrome Admin, GTM, Adagio, billing or mainnet. See [`docs/governance.md`](docs/governance.md).
- **Supabase / Postgres mirror & platform records analysis:** `GET /data/supabase/supabase-status.json` is the read-only snapshot shown in the **Evidence & Limits** tab; `/api/health` includes a `supabase` summary; MCP tool `pakeeza_supabase_status`. The mirror schema is `supabase/migrations/20261228000000_pakeeza_platform.sql` (10 tables, 3 views, RLS public read-only: `anon`/`authenticated` SELECT only, 0 public write policies; writes require the server-side `service_role` key), storing 10,074 rows (10,000 events = 20 real + 9,980 synthetic, 2 ledger entries, 4 devices, 5 routes, 20 access simulations, 8 Sepolia testnet artifacts, 14 Adagio partners, 8 info-org projects, 8 org policies, 5 snapshots). `node tools/supabase_sync.mjs --check` passes **34/34** offline checks; the migration + generated seed SQL were executed locally against **PGlite 0.6.4 (PostgreSQL 19 WASM)** with **12/12** checks (idempotent apply, row/view counts, anon/authenticated write denial, `service_role` write, synthetic invariants) — that is **not** a hosted Supabase test. **No hosted Supabase project is linked here** (`hosted_project_provisioned=false`; no `SUPABASE_URL`/anon/service-role key in env, repo or client); the PWA reads the static status JSON rather than querying Supabase. CLI: `npm run supabase:check`, `supabase:local`, `supabase:status` (read-only live probe when env keys exist), `supabase:push` (env `SUPABASE_SERVICE_ROLE_KEY` only), `supabase:validate` (PGlite), `supabase:seed`. Full platform/records analysis: [`docs/platform-analysis.md`](docs/platform-analysis.md); setup: [`docs/supabase.md`](docs/supabase.md).
- **Static hosting (Firebase AI Logic):** the same `app/` loads on Firebase Hosting at `/`. In the browser it initializes **App Check** (reCAPTCHA Enterprise) + **Firebase AI Logic** (`gemini-3.5-flash-lite`, limited-use App Check tokens, no Gemini API key in the client) and reads a read-only Firestore status snapshot; if live AI is unavailable it falls back to the deterministic local analyst. `/api/*` is only available from the local Node server or an AI Studio backend. Details: [`docs/firebase.md`](docs/firebase.md).

Useful checks / rebuilds:

```bash
npm run check                          # node --check on server, PWA, MCP, AI federation, verifier
npm run validate                       # schema + real/synthetic metric consistency
npm run verify                         # policy ledger + derived evidence chain verification
npm run chain:check                    # data/evidence-chain.json is in sync
npm run prompt                         # regenerate prompts/ai-studio-build-prompt.md
npm run build:hosting                  # assemble private-app/hosting/

# Re-verify real artifacts and generate the 10,000-event pack (owner machine only):
~/projects/pakeeza-recovery/.venv/bin/python data/build_dataset.py --scale-total 10000
```

> After rebuilding the dataset, re-run `node tools/build_chain.mjs` (commits the new chain manifest), `python3 tools/build_prompt.py` (the AI Studio prompt embeds only the 20 real events + `scale_test` metadata so it stays pasteable) and `python3 tools/build_hosting.py` before deploying.

---

## Evidence pack (the important part)

`data/trust-events.json` (`pakeeza.trust-copilot.dataset.v1`) is generated by `data/build_dataset.py` directly from local artifacts of the real Pakeeza stack and `the-lord-sea` ops outputs. No private keys are read or copied — only public keys, signatures, hashes, certificates, receipts and logs.

Verification results computed at build time (`data/trust-events.json` generated 26 Dec 2026):

- **Signed policy bundle:** sequence **2**, `Ed25519`, key id `666e26ee19ce69a9`, policy hash `9e9a95ec4e…f5ed6d`; `verify_bundle` succeeded.
- **Hash-chained policy ledger:** **2** entries; `verify_ledger` succeeded; bundle anchor present at entry **2** (`2816af97dcad969b…`).
- **Devices in bundle:** 4 (`penguin-sovereign-01`, `saddar-device-01`, `clifton-gateway-02`, `nginx-proxy-01`), 0 revocations; only `penguin-sovereign-01` has a certificate record in the local registry.
- **Real evidence events:** **20** — **16 verified**, **1 denied**, **3 warnings** (2 Chrome Reporting context signals + 1 DePIN node-status warning), all tagged `evidence_class: "real_evidence"`, `synthetic: false`. Of the 16 "verified" decisions, **7 are cryptographic trust-anchor events** (2 GhostLane broadcasts, policy bundle v2, 2 policy-ledger anchors, gateway receipt, device status) and **9 are recorded mTLS handshake logs** (`trust_anchor: false` — the gateway's logged handshake decision, not an independently verified action signature).
- **Synthetic scale-test events:** **9,980** generated deterministically by `data/scale_events.py` (seed `20261226`) from the real policy devices + gateway access matrix: **6,178** simulated verified, **3,802** simulated denied, **0** warnings. Every one carries `synthetic: true`, `evidence_class: "synthetic_scale_test"`, `trust_anchor: false` and a clear `evidence.note`; they are **load-test data only**, never real evidence, and have timestamps older than all real events so the 20 real events stay at the top of the timeline.
- **Total pack:** **10,000 events** (20 real + 9,980 synthetic), 4 devices, policy bundle v2, 2 ledger entries, zero private keys copied.
- **Derived evidence chain:** `data/evidence-chain.json` (`pakeeza.evidence-chain.v1`) links the policy-ledger tip `2816af97dcad969b…` to root `5c578f676c2fd4d7…` and **20 real event links** (oldest first) to tip `aa8fc849fa2709a9…`; it also commits to `dataset_sha256` `d954d10af0b2b82a…`. Synthetic events are excluded. `node tools/verify.mjs` recomputes all of it. This is a local SHA-256 tamper-evidence chain, **not** a blockchain or mainnet anchor.
- **GhostLane broadcasts:** 2 blocks (`GHOST_LANE_TEST`, `GHOST_IP_SYNC` block `a08ce4f2f1ec91f8`) with Ed25519 hardware-proof signatures verified over canonical JSON (`json.dumps(data, sort_keys=True)`), mirrored to `sovereign-mesh-events` and `logging-topic`.
- **mTLS handshake logs:** 10 recorded entries (9 verified, 1 denied). These are **recorded logs only** — they do not include the per-request action signature, nonce or body hash.

### What is real

- Signature and hash-chain verification performed locally with the project's own Ed25519 / policy code.
- Per-action signature verification on the recorded `identity.status` gateway receipt.
- Ed25519 verification of GhostLane broadcast hardware proofs.
- Pakeeza-CA mTLS client certificates, one-time onboarding tokens, fingerprint revocation support.
- Chrome Reporting events received through Pub/Sub topic `Id_topic` — Admin console → Browser Management → Connectors reports the **Google Cloud Pub/Sub reporting connector** (config ID `D7D80D3A-4AA4-46BF-8A48-B7B1B703EFCD`, topic `projects/the-lord-sea/topics/Id_topic`, connected to 1 org unit, local ingest subscription `Id_topic-sub`) and a **Google Certificate Authority** connector (config ID `6db013fb-4766-4eb3-a1df-6f78149280bb`, serial `008ea237f36cfe288a2d12a0ad18a9672a3f47f0`, console validity Sep 21 2025 → Sep 19 2035, trust anchor label "Certificate authority connector"). Both are context/source metadata only, not Pakeeza authorization trust anchors. **The Google CA connector is not the issuer of Pakeeza device certificates** — those are issued by the local Pakeeza CA (`issued_by_pakeeza_ca: true`). Browser Management policy for `info Testing OU` also reports 3 Wi-Fi networks (`Faisal internet`, `Khan`, `Local`), 0 Ethernet/VPN/Cellular networks, 2 locally applied Server CA certificates, 1 domain-wide CA connection and 1 locally applied certificate provisioning profile — stored under `context.chrome_browser_management_policy` as context only, not Pakeeza authorization trust anchors or MDM dependency.

### What is NOT claimed

- **No** ChromeOS/Chrome enterprise enrollment or MDM as a trust anchor (`mdm_managed_claim: false`, `unmanaged_by_design`).
- **No** TPM, HSM, KMS or hardware-backed key custody (`hardware_backed_claim: false`). GhostLane's `hardware_type: HARDWARE_ENCLAVE` is a self-reported local signer label.
- **No** mainnet / on-chain transaction or anchor (`mainnet_anchor_claimed: false`). The policy ledger is a local hash chain. The separate **Web3 & ZK** layer has real **Ethereum Sepolia testnet** transactions only (verifier deployment, PGL token anchors #2 and #3); mainnet is **not** deployed and **not** claimed, the controlled signer had 0 native gas on checked mainnet chains, and no TPM/HSM/KMS custody or independent audit is claimed. See [`docs/web3-zk.md`](docs/web3-zk.md).
- **No** claim that legacy mTLS handshake log lines contain per-request action signatures.
- **No** claim that synthetic scale-test events are recorded gateway logs, verified handshakes or cryptographic proof. They are generated load-test data only; scope filters and stats keep the 20 real events separate.
- Chrome Reporting extension/navigation events and DePIN node status are **context only**, not trust anchors and not authorization proofs.

### Caveats surfaced in the UI

- **Denied test client:** `penguin-test-client` is not in policy bundle v2 and its denial log does not include an exact failure reason.
- **Scope conflict:** `saddar-device-01` `GET /fleet/summary` log (21 Dec 2026) predates policy bundle v2 (24 Dec 2026 00:42:11Z) and conflicts with current scopes (`health:read`, `telemetry:write` — missing `fleet:read`). The UI labels it historical and evaluates current access as **DENIED**.
- **Unmanaged context telemetry:** Chrome Reporting events come from ChromeOS device `5CD227324Z` with empty `directoryDeviceId`; DePIN Mysterium monitor reported `DEGRADED`. Neither affects authorization decisions.

---

## Project structure

```text
pakeeza-trust-copilot/
├── data/
│   ├── build_dataset.py          # verifies real artifacts → generated dataset
│   ├── scale_events.py           # deterministic synthetic scale-test generator (9,980 events)
│   ├── trust-events.json         # generated evidence pack (10,000 events: 20 real + 9,980 synthetic, 4 devices)
│   ├── evidence-chain.json       # derived SHA-256 chain over the 20 real events, linked to ledger tip
│   ├── web3/                     # Sepolia testnet artifacts: quality_check.zok, proof.json, ledger proof bundle (85 records), receipts, manifest, zk-status.json, mainnet-status.json
│   ├── monetization/             # Adagio org 1959 / 14 bidding-partner export (adagio-partners.json) + sync status (adagio-status.json, no secrets)
│   ├── governance/               # Google Cloud org info-org expected config (info-org.json) + read-only authority snapshot (info-org-status.json, no secrets)
│   └── supabase/                 # Supabase mirror manifest (supabase.json), status + records analysis (supabase-status.json), local PGlite validation (local-pg-validation.json) — no secrets
├── supabase/
│   ├── config.toml               # Supabase CLI project config (project_id pakeeza-trust-copilot; no keys)
│   └── migrations/20261228000000_pakeeza_platform.sql  # 10 tables, 3 views, RLS read-only policies, grants, constraints
├── app/
│   ├── index.html                # installable PWA shell at /
│   ├── styles.css
│   ├── app.js                    # timeline (scope chips, search, 50/page), access simulator, Web3/ZK tab, local analyst, Firebase AI/App Check, chain panel
│   ├── web3-zk.js                # zero-dep Keccak-256, sorted-pair Merkle verification, verifyTx calldata encode/decode (browser + Node + Worker)
│   ├── firebase-config.js        # public Firebase web config (not secrets; API key is referrer/API-target restricted)
│   ├── sw.js / manifest.webmanifest / icons/
├── server.mjs                    # zero-dependency static server + /api/explain (AI federation) + /api/verify + /api/web3/verify
├── prompts/
│   ├── system-prompt.md          # strict grounded system instruction for Gemini
│   ├── ai-studio-prompt-spec.md  # build spec template (includes client-side scale generator)
│   └── ai-studio-build-prompt.md # generated, copy-paste-ready AI Studio Build prompt
├── mcp/server.mjs                # MCP stdio evidence server (9 tools: stats, search, get, access check, verify evidence, verify Web3/ZK, Adagio, info-org, Supabase/platform analysis)
├── tools/
│   ├── evidence_chain.mjs        # canonical JSON, SHA-256 ledger/policy/chain verification (zero deps)
│   ├── build_chain.mjs           # build/check data/evidence-chain.json
│   ├── verify.mjs                # offline verifier utility (exit 0/1, --json)
│   ├── web3_zk.mjs               # Web3/ZK verifier CLI: 21 offline checks + optional 11 live read-only Sepolia checks
│   ├── adagio_status.mjs         # Adagio org 1959 / 14-partner / ads.txt sync CLI: offline checks + read-only live quota/DNS/ads.txt probes
│   ├── org_authority.mjs         # Google Cloud info-org authority CLI: offline checks + read-only gcloud/REST refresh + testIamPermissions probes
│   ├── supabase_sync.mjs         # Supabase/Postgres mirror analyzer: 34 offline checks, platform records analysis, seed SQL export, optional PostgREST probe/push (env keys only)
│   ├── supabase_pglite_validate.mjs # optional local Postgres validation against PGlite (PGLITE_MODULE env; not a repo dependency)
│   ├── build_prompt.py           # embeds 20 real events + scale metadata into the spec
│   ├── build_hosting.py          # assembles private-app/hosting/ for Firebase Hosting
│   ├── firebase_sync.py          # publishes the read-only Firestore public_status snapshot via gcloud admin
│   ├── validate_dataset.py       # schema + real/synthetic metric validation (CI)
│   ├── write_assetlinks.py       # writes Digital Asset Links fingerprints
│   └── ai/                       # evidence.mjs, federation.mjs (provider router), ask.mjs CLI, github-assist.mjs
├── .github/workflows/            # ci.yml, ai-triage.yml, ai-digest.yml, copilot-setup-steps.yml
├── .mcp.json / .cursor/mcp.json / .vscode/mcp.json / .gemini/settings.json
├── AGENTS.md / GEMINI.md / CLAUDE.md / .github/copilot-instructions.md
├── private-app/
│   ├── README.md                 # Play private app runbook (signing, TWA, hosting, Admin)
│   ├── assetlinks.json           # Digital Asset Links (upload key fingerprint live)
│   ├── ads.txt                   # preserved existing site ads.txt
│   └── twa/                      # Android TWA project (package com.fancythreadshouse.pakeezatrustcopilot)
├── cloudflare/                   # read-only edge verifier Worker (worker.mjs, wrangler.toml) — prepared, NOT deployed
├── firebase.json / .firebaserc   # Firebase Hosting + Firestore rules config for the-lord-sea
├── firebase/firestore.rules      # public read-only pakeeza_copilot namespace; other collections restricted
├── docs/
│   ├── architecture.md           # faceless utility, AI federation, mathematical evidence chain + limits
│   ├── firebase.md               # Firebase/gcloud integration: App Check, AI Logic, Firestore snapshot, GTM, verification + limits
│   ├── web3-zk.md                # Sepolia testnet Web3/ZK layer: artifacts, deployed verifier/anchors, checks, limits, Cloudflare status
│   ├── monetization.md           # Adagio org 1959 / 14 bidding partners / ads.txt sync, live checks, blockers, limits
│   ├── governance.md             # Google Cloud organization info-org: Organization Administrator verification, folder/projects, org policies, governance SA, billing, limits
│   ├── supabase.md               # Supabase/Postgres mirror: schema, RLS, local PGlite validation, commands, linking a hosted project, limits/blockers
│   ├── platform-analysis.md      # Full platform + records analysis (evidence pack, chain, access, Web3, Adagio, info-org, Supabase, gaps/blockers)
│   ├── research-alignment.md     # curated agentic-systems papers + synced OpenAIRE/DOI paper mapped to current state
│   ├── ai-tools.md               # MCP, CLI, federation, verifier, Actions, Copilot
│   ├── demo-script.md            # ~3 minute video/shooting script and checklist
│   ├── submission.md             # official steps, form copy, public repo checklist
│   └── screenshots/              # web-app captures (replace/add AI Studio ones)
├── package.json
├── .gitignore
└── README.md
```

### Hosted PWA + Android private app

The app is deployed as an installable PWA at **<https://the-lord-sea.web.app/>**
(Firebase Hosting, project `the-lord-sea`), with the 10,000-event evidence pack at
`/data/trust-events.json`, the derived chain at `/data/evidence-chain.json`, and TWA
Digital Asset Links at `/.well-known/assetlinks.json`. Legacy `/prototype` and
`/prototype/**` URLs permanently redirect to `/`. Hosting serves the static UI with the
scaled timeline (scope chips, filters, search, 50/page pagination), the chain manifest
panel, deterministic local analyst fallback, the **Web3 & ZK** tab (artifacts at
`/data/web3/*` and `/web3-zk.js`, service worker cache `pakeeza-trust-copilot-v9`), the
read-only **Google Cloud organization authority — info-org** panel (`/data/governance/info-org-status.json`),
the read-only **Adagio monetization sync** panel in Evidence & Limits (org 1959, 14 bidding
partners, `/data/monetization/adagio-status.json`; no ad tags installed, no revenue claimed),
and the read-only **Supabase / Postgres mirror & platform records analysis** panel
(`/data/supabase/supabase-status.json`; schema-ready 10 tables + 3 views, 10,074 rows, RLS
public read-only, local PGlite validation 12/12, `hosted_project_provisioned=false` — no
Supabase key in the client). Browser answers use **Firebase AI Logic**
(Gemini Developer API, model `gemini-3.5-flash-lite`) protected by **App Check**
(reCAPTCHA Enterprise, limited-use tokens) — no Gemini API key ships in the client — and
the Evidence & Limits panel reads a read-only **Firestore** snapshot published by
`tools/firebase_sync.py` from `gcloud` admin. Server-side AI federation (`/api/explain`)
and `/api/verify` still need the local Node server or the AI Studio app (the
`the-lord-sea` project has no billing, so Cloud Functions/Cloud Run are unavailable).
See [`docs/firebase.md`](docs/firebase.md) for the exact configuration, checks and limits.

An Android Trusted Web Activity wrapper for **Google Play private apps** (Managed Google
Play) lives in [`private-app/`](private-app/README.md). Upload, Play App Signing
fingerprint, and Admin-console device assignment steps require organization Google and
browser access and are listed there as a checklist.

## AI tools connected to this repo

See [`docs/ai-tools.md`](docs/ai-tools.md) for setup and verification details.

- **MCP evidence server** (`mcp/server.mjs`, zero dependencies, stdio JSON-RPC): tools
  `pakeeza_dataset_stats`, `pakeeza_search_events`, `pakeeza_get_event`,
  `pakeeza_check_access`, `pakeeza_verify_evidence`, `pakeeza_verify_web3_zk`, `pakeeza_adagio_status`, `pakeeza_info_org_status`, `pakeeza_supabase_status`. Configured for Claude Code (`.mcp.json`),
  Cursor (`.cursor/mcp.json`), VS Code / Copilot agent mode (`.vscode/mcp.json`) and
  Gemini CLI (`.gemini/settings.json`).
- **Grounded CLI + AI federation** (`tools/ai/ask.mjs`, `tools/ai/federation.mjs`):
  provider-agnostic router tries Gemini (`GEMINI_API_KEY`) then any OpenAI-compatible
  endpoint (`OPENAI_API_KEY`/`AI_API_KEY` + `AI_BASE_URL`) with timeouts, retries and
  a circuit breaker, then a deterministic offline analyst over the evidence pack.
- **Offline verifier + evidence chain** (`tools/verify.mjs`, `tools/build_chain.mjs`,
  `tools/evidence_chain.mjs`): recomputes the SHA-256 policy-ledger chain, policy
  binding and derived chain over the 20 real events (`data/evidence-chain.json`);
  synthetic events are excluded. Also exposed as `GET /api/verify` and MCP
  `pakeeza_verify_evidence`.
- **GitHub Actions AI workflows**: `.github/workflows/ai-triage.yml` posts an
  evidence-grounded triage/PR advisory comment via `tools/ai/github-assist.mjs` (runs with
  a repo secret `GEMINI_API_KEY` or `OPENAI_API_KEY`; skips cleanly if unset),
  `ai-digest.yml` produces a weekly digest artifact, and `ci.yml` validates syntax,
  dataset consistency, prompt sync, hosting build and MCP/CLI smoke tests.
- **GitHub Copilot coding agent**: `.github/workflows/copilot-setup-steps.yml` +
  `.github/copilot-instructions.md`; agent guidance in `AGENTS.md`, `GEMINI.md`,
  `CLAUDE.md`.
- **App AI layers**: hosted browser **Firebase AI Logic** (Gemini + App Check, no
  client Gemini key), local `server.mjs` `/api/explain` proxy over the AI federation,
  the deterministic offline local analyst in the PWA, plus the AI Studio Build prompt
  with the grounded system prompt.

The public web app is the reference implementation for development, recording and
judge transparency — see [`docs/architecture.md`](docs/architecture.md) for the
utility/federation/chain design and its limits, and
[`docs/research-alignment.md`](docs/research-alignment.md) for a curated extract
from the `Autonomous-Agents` literature list plus a synced OpenAIRE/DOI
publication mapped to this repo's current state (external context, not
dependencies or claims of implementation). **The hackathon entry itself must be
built and shared in Google AI Studio** per official rules — use
[`prompts/ai-studio-build-prompt.md`](prompts/ai-studio-build-prompt.md) for that.
(AI Studio Build creates its own full-stack React/Node project and configures
`GEMINI_API_KEY` server-side.)

---

## Build & submit in Google AI Studio (official flow)

Official rules: <https://gdgcloud.pk/buildathon> (checked 25 Dec 2026).

1. **Claim event credits** when today's link appears (opens Fri 25 Dec, 6:00 PM) → sign in with Google → **Claim Credits**.
2. **Create project** → copy Project ID (`gdp-event-…`; ~12h temporary billing timer).
3. **Import into AI Studio:** `aistudio.google.com` → Dashboard → **Import projects** → search Project ID.
4. **Build:** open **Build** and paste the full [`prompts/ai-studio-build-prompt.md`](prompts/ai-studio-build-prompt.md). Keep iterating until the acceptance checks pass. Take a screenshot of the app **open in AI Studio**.
5. **Share:** **Share** → General access → **Public: Anyone with the link can view** → Copy link.
6. **Submit** before **Sun 27 Dec 2026, 11:59 PM** with CNIC, app link, Project ID, short description, screenshot.

Full checklist, copy-paste description text and public GitHub instructions: [`docs/submission.md`](docs/submission.md). Demo/video script: [`docs/demo-script.md`](docs/demo-script.md).

> **Public repo requirement:** the official page only requires the Public AI Studio link, but the participant's pasted announcement also asked for a live link + public GitHub/GitLab repo. Publish this repo publicly to satisfy both. Review the privacy note below first.

---

## Privacy and public-release notes

- No private keys, `.env` files, API tokens or passwords are stored in this repo. No Supabase key/URL is stored either (`data/supabase/*` carries only non-secret status; `SUPABASE_*` env vars are read at runtime by `tools/supabase_sync.mjs` and never printed or written).
- The evidence pack includes real local artifacts: public keys, certificate fingerprints, hashes, device CNs and logs. In particular, the Chrome Reporting context event contains a device name, user email (`info@fancythreadshouse.com`) and public remote IPs, and DePIN status is real local telemetry. The repo is already public; if you want those redacted, edit `data/build_dataset.py`, rebuild the dataset (`--scale-total 10000`), regenerate the prompt, commit and note the redaction. Synthetic scale-test events use only the policy device CNs/roles/scopes and gateway routes (no new personal data).
- The local registry/onboarding artifacts and `~/.pakeeza/hardware_ed25519.key` are outside this repo and must stay private.
- Rotate any credentials/tokens previously pasted into chats or logs (for example old API/IPinfo tokens) — do not commit them.

---

## Verification summary

- `npm run check` (Node syntax for server, PWA, `web3-zk.js`, service worker, MCP, AI scripts, Web3 CLI and Cloudflare Worker) passes.
- `python3 tools/validate_dataset.py` passes: 10,000 events = 20 real (16 verified, 1 denied, 3 warnings) + 9,980 synthetic (6,178 simulated verified, 3,802 simulated denied), all metrics and honesty tags consistent.
- MCP smoke test passes for all 9 tools; `pakeeza_check_access` returns `saddar-device-01 → GET /fleet/summary` = DENIED with 1 real historical conflict, `penguin-sovereign-01 → GET /fleet/summary` = ALLOWED (synthetic events excluded from conflicts).
- `node tools/ai/ask.mjs --offline "..."` returns grounded answers; `github-assist.mjs` exits cleanly with a notice when no AI secret is configured.
- `node tools/verify.mjs` passes: 2-entry SHA-256 policy ledger, policy-to-ledger binding and derived chain over 20 real events (9,980 synthetic excluded) all recompute; `node tools/build_chain.mjs --check` confirms the manifest is in sync.
- MCP now exposes 9 tools including `pakeeza_verify_evidence`, `pakeeza_verify_web3_zk`, `pakeeza_adagio_status`, `pakeeza_info_org_status` and `pakeeza_supabase_status`; `pakeeza_check_access` returns `saddar-device-01 → GET /fleet/summary` = DENIED with 1 real historical conflict.
- Google Cloud organization authority (`node tools/org_authority.mjs --check`, offline): **26/26 checks pass** — `info-org` (`organizations/125155450397`, ACTIVE since `2026-08-06T11:19:25Z`); both `user:info@fancythreadshouse.com` (35 org roles) and `user:faysaljahangir666@gmail.com` (28 org roles) already hold `roles/resourcemanager.organizationAdmin`; read-only `organizations.testIamPermissions` returned HTTP 200 with **14/14** org-level permissions each (0 missing, including `organizations.setIamPolicy`, `folders.create`, `projects.create`, `projects.move`, `projects.setIamPolicy`, `orgpolicy.policies.list`); org policy admins include both users + `org-governance-manager@the-lord-sea.iam.gserviceaccount.com` (`roles/orgpolicy.policyAdmin`, project roles `roles/iam.accessPolicyAdmin`, `roles/iam.serviceAccountAdmin`, 2 SYSTEM_MANAGED keys / 0 user-managed); folder `deploy-666` (0 projects); 8 projects directly under the org including `the-lord-sea` (`#274550704572`); 8 org policies (7 enforced, 1 reset to default `iam.disableServiceAccountKeyCreation`); `orgpolicy.googleapis.com` enabled once on `the-lord-sea` so the gcloud org-policies CLI works; 0 visible billing accounts; snapshot is read-only (no IAM/org-policy/folder/project mutations, no secrets). Org admin does not grant Workspace/Chrome Admin, GTM, Adagio, billing or mainnet.
- Supabase/Postgres mirror & platform records analysis (`node tools/supabase_sync.mjs --check`): **34/34 offline checks pass** — schema `pakeeza.supabase-status/v1`; migration `supabase/migrations/20261228000000_pakeeza_platform.sql` (SHA-256 `f28432e8…bc52`) defines 10 tables + 3 views with RLS enabled on all 10 tables and exactly 10 SELECT-only policies for `anon, authenticated` (0 write policies; public write grants revoked; `service_role` writes only). Records: 10,074 rows total — `evidence_events` 10,000 (20 real = 16 verified / 1 denied / 3 warning + 9,980 synthetic = 6,178 simulated verified / 3,802 simulated denied; 7 real trust anchors, 0 synthetic trust anchors; 10 real mTLS logs, 8 predating policy bundle v2), `policy_ledger` 2, `devices` 4, `access_matrix` 5, `access_simulations` 20 (10 ALLOWED / 10 DENIED, 1 legacy conflict), `web3_artifacts` 8, `adagio_partners` 14, `org_projects` 8, `org_policies` 8, `platform_snapshots` 5; views `real_evidence_events` 20, `synthetic_scale_events` 9,980, `platform_counts` 29 counters. Data quality: 0 duplicate IDs, 0 missing required fields, 0 invalid timestamps, 0 synthetic label mismatches, 0 synthetic trust-anchor violations; verifier 24/24, evidence chain tip `aa8fc849fa2709a9…` over 20 real events. Local Postgres validation (`data/supabase/local-pg-validation.json`, PGlite 0.6.4 / PostgreSQL 19 WASM — local engine, **not** hosted Supabase): **12/12** checks pass (idempotent migration + generated 9.1 MB seed SQL, row/view counts, anon/authenticated SELECT OK with INSERT/UPDATE/DELETE denied, `service_role` write OK, `synthetic=true + trust_anchor=true` rejected by check constraint). **No hosted Supabase project is linked here**: `hosted_project_provisioned=false`, `hosted_push_performed=false`, `live.configured=false`; no Supabase key is stored in repo/status/Firestore/client and the PWA reads `/data/supabase/supabase-status.json` (not Supabase directly). Full analysis: [`docs/platform-analysis.md`](docs/platform-analysis.md).
- Platform & records analysis ([`docs/platform-analysis.md`](docs/platform-analysis.md), 2026-12-28): architecture inventory across PWA, Node server, AI federation, MCP (9 tools), evidence chain, Web3/ZK, Adagio, info-org governance, Supabase mirror, Firebase, Android TWA, Cloudflare (not deployed) and CI; full 20-real-event timeline and distributions; synthetic 9,980-event breakdown; deterministic access matrix (4 devices × 5 routes = 20 simulations, 10 ALLOWED / 10 DENIED, 1 legacy conflict on `saddar-device-01 → GET /fleet/summary`); Web3 Sepolia testnet-only (chainId 11155111, offline 21/21, recorded live 11/11, mainnet not deployed/claimed, 0 mainnet transactions); Adagio org 1959 (14 partners: 5 active / 7 pending comment / 2 not listed, no ad tags in PWA, no revenue claimed); info-org (2 org-admin principals × 14 read-only permissions, 1 folder, 8 projects, 8 policies, 0 billing accounts); and 9 documented gaps/blockers.
- Adagio monetization sync (`node tools/adagio_status.mjs --check`): **21/21 offline checks pass** — org `1959` / publisher `pub-1841947605974196` / seller type `BOTH`; 14 unique bidding-partner seats (12 with `ads.txt` lines: 5 active, 7 pending-whitelisting comments; 2 not listed: Adkernel seat 111, Admatic seat 112); `private-app/ads.txt` = 16 records (2 publisher + 14 partner), SHA-256 `e8856957…99038`; no credentials in status/`ads.txt`. Live read-only checks recorded `2026-12-28T02:04:53Z`: `https://the-lord-sea.web.app/ads.txt` HTTP 200 and SHA-256 matches local; Adagio exports quota HTTP 200 (`3/500`), seats/publisher/reports HTTP 403 with the available key (partner list is from the Darogha UI export); DNS: `pakeeza.io`, `fancythreadshouse.com` and `js.adagio.io` do not resolve while `api.adagio.io`, `adagio.io` and `the-lord-sea.web.app` resolve. **No Adagio tag/Prebid bundle/ad slot is installed in the PWA; no revenue/fill/impressions are claimed.** Headless Chrome test (2026-12-28) on the local server confirmed the Evidence & Limits "Adagio monetization sync — org 1959" panel renders with all 14 partner rows, live `ads.txt` check, quota/DNS details and limits; 0 uncaught exceptions.
- Web3/ZK verifier (`node tools/web3_zk.mjs --check`, offline): **21/21 checks pass** — circuit/proof/bundle SHA-256, proof Keccak-256, public inputs `[10,1]`, all 85 bundle leaves recomputed to Merkle root `0xb7c79fe9…67f406`, attestation message SHA-256, Sepolia-only chain consistency, `mainnet_deployed=false` / `mainnet_claimed=false` / 0 mainnet transactions, no private key material. Live read-only Sepolia checks (recorded `2026-12-28T01:42:34Z`): **11/11 pass** — chainId 11155111, verifier runtime 3,880 bytes with selector `0x43cd76fc`, `verifyTx([10,1])→true`, `[10,0]→false`, `[1,1]→false`, deploy + anchor receipts `0x1` with ERC-721 `Transfer` to the signer, anchor tx inputs carry root + CID, signer balance read (`0.018686 ETH`).
- Browser test (headless Chrome, 2026-12-28, local Node server **and** hosted `https://the-lord-sea.web.app/`): Web3 & ZK tab renders; offline recomputation **14/14** in-browser checks pass (plus 21 recorded offline + 11 recorded live check rows displayed); clicking **Verify live on Sepolia (read-only)** returns **11/11** checks passed (local server `/api/web3/verify?live=1` locally; direct `sepolia.gateway.tenderly.co` JSON-RPC on the static hosted site); the Web3 copilot answers "Is this on mainnet?" with `chainId 11155111 — mainnet NOT deployed and NOT claimed` via the local analyst fallback (Firebase AI Logic unavailable in the headless session); no uncaught exceptions. The Firestore SDK logged a headless offline-mode warning (no App Check token in headless); the published snapshot was verified separately via admin REST (`65` fields, `web3_*` values present).
- Hosted Web3/ZK live check after deploy (2026-12-28): `/`, `/sw.js` (`pakeeza-trust-copilot-v7`), `/web3-zk.js` and all 8 `/data/web3/*` files return HTTP 200 and match local SHA-256; `/prototype` still `301 → /`; `pakeeza_copilot/public_status` published with 65 fields (`web3_mainnet_deployed=false`, `web3_mainnet_claimed=false`, offline 21/21, live 11/11) and read back with the gcloud admin token; unauthenticated Firestore REST read without App Check returns `403` as enforced.
- Hosted Adagio sync after deploy (2026-12-28): `/data/monetization/adagio-status.json` and `/data/monetization/adagio-partners.json` serve HTTP 200 and match local SHA-256; the hosted Evidence & Limits tab renders the Adagio panel (org 1959, 14 partner rows, live `ads.txt` match, quota/DNS details); `pakeeza_copilot/public_status` republished with **87 fields** (65 previous + 22 `adagio_*`) and read back via admin REST (`adagio_organization_id=1959`, `adagio_partners_total=14`, `adagio_ads_txt_live_verified=true`, `adagio_ad_tag_installed_in_pwa=false`, `adagio_revenue_claimed=false`).
- Hosted info-org authority sync after deploy (2026-12-28): `/app.js`, `/sw.js` (cache `pakeeza-trust-copilot-v8`), `/data/governance/info-org-status.json` and `/data/governance/info-org.json` serve HTTP 200 and match local SHA-256; hosted Evidence & Limits renders the "Google Cloud organization authority — info-org (125155450397)" panel (both admin principals, 14/14 read-only probes, `deploy-666`, 8 projects, 8 org policies, governance SA, 0 billing accounts, limits) with 0 exceptions and 0 console errors; `pakeeza_copilot/public_status` republished with **112 fields** (87 previous + 25 `org_*`) and read back via admin REST (`org_organization_id=125155450397`, `org_admin_principals=2`, `org_admin_verified=true`, `org_admin_permissions_per_probe=14`, `org_folders=1`, `org_projects=8`, `org_policies=8`, `org_policies_enforced=7`, `org_billing_accounts_visible=0`, `org_read_only_snapshot=true`, `org_iam_modified_by_sync=false`, `org_no_secrets=true`; published `2026-12-28T12:45:24Z`).
- Hosted Supabase mirror + platform analysis after deploy (2026-12-28): `/app.js`, `/sw.js` (cache `pakeeza-trust-copilot-v9`) and `/data/supabase/supabase-status.json` serve HTTP 200 and match local SHA-256; `/prototype` still `301 → /`; the hosted Evidence & Limits tab renders the "Supabase / Postgres mirror & platform records analysis" panel (10 tables · 3 views · 10,074 rows; public read-only RLS 10 SELECT / 0 public write policies; local Postgres validation PASS 12/12 on PGlite; hosted project NOT provisioned; 20 real + 9,980 synthetic; no hosted Supabase project linked, no key in client) with 17/17 content checks, 0 uncaught exceptions and 0 console errors (headless Chrome CDP, also passed 17/17 on the local Node server). `pakeeza_copilot/public_status` republished with **140 fields** (112 previous + 28 `supabase_*`), published `2026-12-28T13:16:02Z`, read back via admin REST (`supabase_tables=10`, `supabase_views=3`, `supabase_total_rows=10074`, `supabase_real_events=20`, `supabase_synthetic_events=9980`, `supabase_rls_public_read_only=true`, `supabase_public_select_policies=10`, `supabase_public_write_policies=0`, `supabase_local_validation_ok=true`, `supabase_local_validation_checks=12`, `supabase_local_validation_checks_total=12`, `supabase_hosted_project_provisioned=false`, `supabase_hosted_push_performed=false`, `supabase_pwa_reads_supabase_directly=false`, `supabase_client_write_access=false`, `supabase_write_requires_service_role_key=true`, `supabase_secrets_stored=false`; no key/token/private-key material).
- Cloudflare Worker (`cloudflare/worker.mjs`) tested locally in Node against the local server: offline 10/10 checks and live 11/11 checks pass; **not deployed** (no Cloudflare credentials, zone or DNS record available). `wrangler` is not installed here.
- `/api/health` reports `local-fallback` without keys and the local Node server serves the app at `/`; `/api/verify` returns the verifier report; old `/prototype/` requests 301 to `/`.
- The public web app at `/` was exercised via the Node VM harness (24 checks: boot, 10,000-event / 50-per-page pagination, scope chips, synthetic detail, search, filters, chain panel, Access Check with 1 real legacy conflict, `/api/explain` fallback answer) — 24/24 pass.
- Hosted live checks on `https://the-lord-sea.web.app/`: `/`, `/app.js`, `/styles.css`, `/sw.js`, `/manifest.webmanifest`, `/data/evidence-chain.json`, `/.well-known/assetlinks.json`, `/ads.txt` SHA-256 match local files; `/data/trust-events.json` downloads to the exact local SHA-256 (`d954d10a…`) with 10,000 events; `/prototype`, `/prototype/`, `/prototype/app.js` return `301 → /`; root manifest is `id=/`, `start_url=/`, `scope=/`; security headers present.
- AI federation tests: a mock OpenAI-compatible endpoint returns `mode=federation`, `route=openai-compatible`, `model=mock-grounded-model` with the strict system prompt + evidence context; an unreachable endpoint returns `local-fallback` after 1 failed attempt and never prints the test API key; `node tools/verify.mjs --json` reports `ok: true` with 24 checks.
- `data/build_dataset.py` recomputes signature/hash-chain verifications from source artifacts on every run; the 20 real events are unchanged by the scale generator.
