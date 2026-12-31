# Pakeeza Trust Copilot

**Ask your audit trail what happened — and why.**

Pakeeza Trust Copilot is a Gemini-powered explainer and deterministic access simulator for **real signed device-authorization evidence** from the Pakeeza security stack (`pakeeza-recovery` / project `the-lord-sea`). It turns signed receipts, a hash-chained policy ledger, mTLS handshake logs, GhostLane broadcasts and context telemetry into plain-language answers — while keeping an explicit, honest line between what was cryptographically verified and what was only recorded or observed.

Built for **Cloud DevFest 2026 – Buildathon (Islamabad)** as a solo entry.

**Author:** Faysal Jahangir · <a href="https://orcid.org/0009-0006-8709-635X" target="_blank" rel="me noopener noreferrer"><img src="https://orcid.org/sites/default/files/images/orcid_16x16.png" width="16" height="16" alt="ORCID iD icon" style="vertical-align: text-bottom;" /> ORCID 0009-0006-8709-635X</a>

**Public repo:** <https://github.com/Fancy-Threads-House/-pakeeza-trust-copilot>

> **Status (31 Dec 2026):** the live app at <https://the-lord-sea.web.app/> serves the **real-only 36-event evidence pack** (`36 real evidence events + 0 synthetic`) — 22 verified, 1 denied, 13 warnings, 13 trust anchors, 10 recorded mTLS logs — with the evidence-chain panel, deterministic local analyst, **Firebase integration** (browser Gemini via **Firebase AI Logic + App Check** — reCAPTCHA Enterprise, one-time tokens, no Gemini API key in the client — plus a read-only **Firestore** status snapshot `pakeeza_copilot/public_status`), a **Web3 & ZK** tab for real **Ethereum Sepolia testnet** artifacts, an **Endpoint & Ops** tab for managed ChromeOS host telemetry, TPM/cryptohome readiness and the offline infrastructure-supervisor report, a read-only **Adagio monetization sync** panel (org 1959, 14 connected bidding partners, live-verified `ads.txt` — no ad tags in the PWA and no revenue claimed), a read-only **Google Cloud organization authority** panel for `info-org` (`organizations/125155450397`), and a **Supabase / Postgres mirror & platform records analysis** panel (schema-ready 10-table + 3-view mirror with 110 rows, public read-only RLS, local PGlite Postgres validation 12/12 — no hosted Supabase project is linked here, `hosted_project_provisioned=false`, no Supabase key in the client). **Mainnet is NOT deployed and NOT claimed.** The repo adds a provider-agnostic **AI federation** (`Gemini → OpenAI-compatible → deterministic offline`), an **offline evidence verifier** and SHA-256 **evidence chain** over the 36 real events, an MCP evidence server (9 tools), and GitHub AI workflows. See [`docs/submission.md`](docs/submission.md), [`docs/firebase.md`](docs/firebase.md), [`docs/web3-zk.md`](docs/web3-zk.md), [`docs/monetization.md`](docs/monetization.md), [`docs/governance.md`](docs/governance.md), [`docs/ai-tools.md`](docs/ai-tools.md), [`docs/supabase.md`](docs/supabase.md), [`docs/platform-analysis.md`](docs/platform-analysis.md) and [`docs/architecture.md`](docs/architecture.md).

---

## What it does

| Tab | What a judge can do |
|---|---|
| **Trust Timeline** | Browse the 36-event real-only pack with scope chips (**All events (real-only) 36 · Real evidence 36**), decision/type filters, live search and 50-per-page pagination. Inspect per-type evidence fields, raw JSON, honesty notes and scope conflicts. Ask Trust Copilot about any event in English or Urdu. No synthetic padding is present. |
| **Access Check** | Deterministically simulate an authorization check from the signed policy bundle v2 + the gateway route dependency map: device + route → `ALLOWED` / `DENIED` with the exact missing scope. Flags historical logs that conflict with current policy. Ask Copilot to explain the verdict. |
| **Web3 & ZK** | Separate **Ethereum Sepolia testnet** layer: ZoKrates Groth16 BN128 circuit + proof, deployed verifier `0xe34f…7d8a`, 85-record ledger proof bundle and its sorted-pair Merkle root, PGL token anchors #2/#3, EIP-191 attestation, and local `forge build` of 18 Solidity sources. The browser recomputes SHA-256/Keccak-256/Merkle root offline and can run **read-only** live Sepolia checks (`eth_call verifyTx` [10,1]→true / [10,0]→false / [1,1]→false, verifier code, receipts, anchor calldata) — no wallet, no signing. Clearly labels **mainnet NOT deployed / NOT claimed**. |
| **Endpoint & Ops** | Managed ChromeOS host `5CD227324Z` telemetry (`info@fancythreadshouse.com`, ChromeOS `16868.42.0`, Chrome `158.0.8127.138`), cryptohome/TPM readiness, and the offline infrastructure-supervisor report. All endpoint/TPM data is **context only, NOT a Pakeeza trust anchor**; skipped live Jira/Firebase checks render as **SKIP**, not PASS. The ChromeOS host is genuinely managed; the separate Linux Google Chrome inside Crostini is the unmanaged layer. |
| **Evidence & Limits** | See the devices, certificate fingerprints, Ed25519 policy verification, hash-chained ledger anchors, the mathematical evidence-chain panel (root/tip/dataset SHA-256 over the 36 real events), the **Firebase & Google Cloud integration** panel, the **Google Cloud organization authority — info-org** panel, the **Adagio monetization sync — org 1959** panel, the **Supabase / Postgres mirror & platform records analysis** panel (10 tables + 3 views, 110 rows, RLS public read-only, local PGlite validation 12/12, `hosted_project_provisioned=false`), provenance, what is **real**, what is **NOT claimed**, and context signals that are not trust anchors. |

### Three demo moments

1. **Cryptographic proof:** select the `identity.status` gateway receipt — mTLS client identity, Ed25519 signed policy bundle v2, ledger anchor entry 2, and the per-action signature all verify; the receipt explicitly does **not** claim MDM enrollment, TPM/HSM custody, or a mainnet anchor.
2. **Honest anomaly:** `saddar-device-01` has a 21 Dec 2026 `GET /fleet/summary` handshake log marked verified, but it predates policy bundle v2. Under current policy it lacks `fleet:read`, so the same request is **DENIED** now.
3. **Grounded explanation:** `penguin-test-client` was denied on `GET /`; the log does not record why, and Copilot says the exact failure reason is not in the evidence pack rather than guessing.
4. **Endpoint boundary:** open **Endpoint & Ops** — host `5CD227324Z` is shown as managed by `info@fancythreadshouse.com`, TPM readiness is labelled host telemetry only (`hardware_backed_claim: false`), and the supervisor's unrun live Jira/Firebase checks render as **SKIP**.

---

## Quick start (local app)

Requirements: Node.js 18+ (tested on Node 22/24). No `npm install` is needed — the server uses only Node built-ins.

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

- **AI federation:** `POST /api/explain` tries configured live providers in order (Gemini, then any OpenAI-compatible endpoint) with per-call timeout, bounded retries and a circuit breaker. With `GEMINI_API_KEY` it calls Gemini with the strict system prompt in [`prompts/system-prompt.md`](prompts/system-prompt.md) and only the selected event/access context. If no provider is configured or all fail, it falls back to the deterministic local analyst and labels the route honestly.
- **Health:** `GET /api/health` reports `{ ok, mode: "federation" | "local-fallback", model, federation, web3, monetization, organization, supabase, endpoint }` without secrets. The `endpoint` summary is context only and carries `used_as_trust_anchor: false`.
- **Offline verifier:** `GET /api/verify` recomputes the policy-ledger chain, policy-to-ledger binding and derived real-evidence chain; returns HTTP 500 if any check fails.
- **Endpoint/ops static data:** `GET /data/governance/endpoint-telemetry-5CD227324Z.json`, `GET /data/governance/cryptohome-tpm-5CD227324Z.txt` and `GET /data/infra-supervisor-report.json` are read-only context files. The supervisor report is offline repo health only; skipped live checks are not healthy claims.
- **Web3/ZK verifier:** `GET /api/web3/verify` runs offline artifact checks (Sepolia testnet only); `?live=1` adds read-only Sepolia JSON-RPC checks. `/api/health` includes a `web3` summary (`mainnet_deployed=false`, `mainnet_claimed=false`). CLI: `npm run web3:check` (offline), `npm run web3:live`, `npm run web3:status` (regenerate `data/web3/zk-status.json`).
- **Adagio monetization sync (org 1959):** `GET /data/monetization/adagio-status.json` is the read-only org/bidding-partner/`ads.txt` sync shown in the **Evidence & Limits** tab; `/api/health` includes a `monetization` summary. CLI: `npm run adagio:check` (offline, 21 checks), `ADAGIO_API_KEY=... npm run adagio:status` (live read-only API quota/DNS/`ads.txt` checks + regenerate status; key stays in env), `npm run adagio:local`. **No Adagio tag/Prebid slot is installed in the PWA and no revenue is claimed** — see [`docs/monetization.md`](docs/monetization.md).
- **Google Cloud organization authority (`info-org`, `125155450397`):** `GET /data/governance/info-org-status.json` is the read-only snapshot shown in the **Evidence & Limits** tab; `/api/health` includes an `organization` summary; MCP tool `pakeeza_info_org_status`. CLI: `npm run org:check` (offline, 26 checks), `npm run org:status` (read-only `gcloud` + Cloud Resource Manager / Org Policy REST collection + regenerate status; no IAM/org-policy/folder/project mutation, OAuth tokens kept in memory), `npm run org:local`. Both `info@fancythreadshouse.com` and `faysaljahangir666@gmail.com` already hold `roles/resourcemanager.organizationAdmin`; read-only `organizations.testIamPermissions` confirmed 14/14 permissions each; org has 1 folder `deploy-666`, 8 projects, 8 org policies (7 enforced, 1 reset), governance SA with 0 user-managed keys, 0 visible billing accounts. Org admin does **not** grant Workspace/Chrome Admin, GTM, Adagio, billing or mainnet. See [`docs/governance.md`](docs/governance.md).
- **Supabase / Postgres mirror & platform records analysis:** `GET /data/supabase/supabase-status.json` is the read-only snapshot shown in the **Evidence & Limits** tab; `/api/health` includes a `supabase` summary; MCP tool `pakeeza_supabase_status`. The mirror schema is `supabase/migrations/20261228000000_pakeeza_platform.sql` (10 tables, 3 views, RLS public read-only: `anon`/`authenticated` SELECT only, 0 public write policies; writes require the server-side `service_role` key), storing 110 rows (36 real events + 0 synthetic, 2 ledger entries, 4 devices, 5 routes, 20 access simulations, 8 Sepolia testnet artifacts, 14 Adagio partners, 8 info-org projects, 8 org policies, 5 snapshots). `node tools/supabase_sync.mjs --check` passes offline checks; the migration + generated seed SQL were executed locally against **PGlite 0.6.4 (PostgreSQL 19 WASM)** with **12/12** checks — that is **not** a hosted Supabase test. **No hosted Supabase project is linked here** (`hosted_project_provisioned=false`; no Supabase key in env, repo or client); the PWA reads the static status JSON rather than querying Supabase. CLI: `npm run supabase:check`, `supabase:local`, `supabase:status` (read-only live probe when env keys exist), `supabase:push` (env `SUPABASE_SERVICE_ROLE_KEY` only), `supabase:validate` (PGlite), `supabase:seed`. Full platform/records analysis: [`docs/platform-analysis.md`](docs/platform-analysis.md); setup: [`docs/supabase.md`](docs/supabase.md).
- **Infrastructure supervisor:** `node tools/ai/infra-supervisor.mjs --write` runs offline checks (dataset, evidence chain, Web3/ZK, Adagio, org authority, Supabase mirror, endpoint telemetry, TPM readiness) and marks live Jira/Firebase probes as `skipped` (`ok: null`). It writes `data/infra-supervisor-report.json`; the PWA renders skipped rows as **SKIP / not checked**.
- **Static hosting (Firebase AI Logic):** the same `app/` loads on Firebase Hosting at `/`. In the browser it initializes **App Check** (reCAPTCHA Enterprise) + **Firebase AI Logic** (`gemini-3.5-flash-lite`, limited-use App Check tokens, no Gemini API key in the client) and reads a read-only Firestore status snapshot; if live AI is unavailable it falls back to the deterministic local analyst. `/api/*` is only available from the local Node server or an AI Studio backend. Details: [`docs/firebase.md`](docs/firebase.md).

Useful checks / rebuilds:

```bash
npm run check                          # node --check on server, PWA, MCP, AI federation, verifier, supervisor
npm run validate                       # schema + real-only metric consistency
npm run verify                         # policy ledger + derived evidence chain verification
npm run chain:check                    # data/evidence-chain.json is in sync
npm run supervisor                     # offline infrastructure supervisor
npm run prompt                         # regenerate prompts/ai-studio-build-prompt.md
npm run build:hosting                  # assemble private-app/hosting/

# Re-verify real artifacts and generate the frozen real-only 36-event pack:
~/projects/pakeeza-recovery/.venv/bin/python data/build_dataset.py
```

> The evidence pack is a **frozen snapshot** (`--mtls-cutoff` defaults to `2026-12-29T00:00:00Z`). Newer live mTLS gateway rows stay out of this curated pack; the excluded-row count is recorded in `provenance`. After rebuilding the dataset, re-run `node tools/build_chain.mjs`, `python3 tools/build_prompt.py`, `node tools/ai/infra-supervisor.mjs --write`, `node tools/supabase_sync.mjs --write`, `node tools/supabase_pglite_validate.mjs --write` (when PGlite is available) and `python3 tools/build_hosting.py` before deploying.

---

## Evidence pack (the important part)

`data/trust-events.json` (`pakeeza.trust-copilot.dataset.v1`) is generated by `data/build_dataset.py` directly from local artifacts of the real Pakeeza stack and `the-lord-sea` ops outputs. No private keys are read or copied — only public keys, signatures, hashes, certificates, receipts and logs. The pack is **real-only**: 36 real events, 0 synthetic.

- **Signed policy bundle:** sequence **2**, `Ed25519`, key id `666e26ee19ce69a9`, policy hash `9e9a95ec4e…f5ed6d`; `verify_bundle` succeeded.
- **Hash-chained policy ledger:** **2** entries; `verify_ledger` succeeded; bundle anchor present at entry **2** (`2816af97dcad969b…`).
- **Devices in bundle:** 4 (`penguin-sovereign-01`, `saddar-device-01`, `clifton-gateway-02`, `nginx-proxy-01`), 0 revocations; only `penguin-sovereign-01` has a certificate record in the local registry.
- **Real evidence events:** **36** — **22 verified**, **1 denied**, **13 warnings**, all tagged `evidence_class: "real_evidence"`, `synthetic: false`. **13 are cryptographic trust-anchor events**; **10 are recorded mTLS handshake logs** (`trust_anchor: false` — the gateway's logged handshake decision, not an independently verified action signature); the remaining rows are context signals and SSH-signed TLS proof rows (including 1 signature-mismatch warning with `trust_anchor: false`).
- **Derived evidence chain:** `data/evidence-chain.json` (`pakeeza.evidence-chain.v1`) links the policy-ledger tip `2816af97dcad969b…` to root `5c578f676c2fd4d7…` and **36 real event links** (oldest first) to tip `d29ff05b3490aae1…`; it also commits to `dataset_sha256` `82b4b0401c908989…`. `node tools/verify.mjs` recomputes all of it. This is a local SHA-256 tamper-evidence chain, **not** a blockchain or mainnet anchor.
- **GhostLane broadcasts:** 2 blocks (`GHOST_LANE_TEST`, `GHOST_IP_SYNC` block `a08ce4f2f1ec91f8`) with Ed25519 hardware-proof signatures verified over canonical JSON, mirrored to `sovereign-mesh-events` and `logging-topic`.
- **mTLS handshake logs:** 10 recorded entries (9 verified, 1 denied). These are **recorded logs only** — they do not include the per-request action signature, nonce or body hash.
- **ChromeOS host endpoint + TPM context:** `context.chromeos_endpoint` records host `5CD227324Z` (`drawman`, ChromeOS `16868.42.0`, Chrome `158.0.8127.138`) genuinely enrolled to `info@fancythreadshouse.com`; `context.chromeos_cryptohome_tpm` records TPM/cryptohome readiness booleans and recovery status. Both carry `used_as_trust_anchor: false` and are context only. They do not make Pakeeza a Google management authority, TPM-backed, or a hardware-custody system.
- **Context telemetry caveat:** Chrome Reporting payloads show an empty `directoryDeviceId`, but they come from the managed ChromeOS host `5CD227324Z`; the **separate Linux Google Chrome inside Crostini is the unmanaged layer** and does not inherit ChromeOS policy or Chrome Reporting. Neither host enrollment, Chrome Reporting, the Google CA connector nor TPM readiness is a Pakeeza authorization trust anchor.

### What is real

- Signature and hash-chain verification performed locally with the project's own Ed25519 / policy code.
- Per-action signature verification on the recorded `identity.status` gateway receipt.
- Ed25519 verification of GhostLane broadcast hardware proofs.
- Pakeeza-CA mTLS client certificates, one-time onboarding tokens, fingerprint revocation support.
- Chrome Reporting events received through Pub/Sub topic `Id_topic` — Admin console → Browser Management → Connectors reports the **Google Cloud Pub/Sub reporting connector** (config ID `D7D80D3A-4AA4-46BF-8A48-B7B1B703EFCD`, topic `projects/the-lord-sea/topics/Id_topic`, connected to 1 org unit, local ingest subscription `Id_topic-sub`) and a **Google Certificate Authority** connector (config ID `6db013fb-4766-4eb3-a1df-6f78149280bb`, serial `008ea237f36cfe288a2d12a0ad18a9672a3f47f0`, console validity Sep 21 2025 → Sep 19 2035). Both are context/source metadata only, not Pakeeza authorization trust anchors. **The Google CA connector is not the issuer of Pakeeza device certificates** — those are issued by the local Pakeeza CA (`issued_by_pakeeza_ca: true`). Browser Management policy for `info Testing OU` also reports 3 Wi-Fi networks, 0 Ethernet/VPN/Cellular networks, 2 locally applied Server CA certificates, 1 domain-wide CA connection and 1 locally applied certificate provisioning profile — stored under `context.chrome_browser_management_policy` as context only.

### What is NOT claimed

- **No** claim that Pakeeza is a Google management authority, that host enrollment is a Pakeeza trust anchor, or that Pakeeza depends on MDM/ChromeOS enrollment (`mdm_managed_claim: false` for Pakeeza; `mdm_enrollment_used: false`; `used_as_trust_anchor: false` for host context).
- **No** TPM, HSM, KMS or hardware-backed key custody (`hardware_backed_claim: false`). Host TPM readiness is telemetry only; GhostLane's `hardware_type: HARDWARE_ENCLAVE` is a self-reported local signer label.
- **No** mainnet / on-chain transaction or anchor (`mainnet_anchor_claimed: false`). The policy ledger is a local hash chain. The separate **Web3 & ZK** layer has real **Ethereum Sepolia testnet** transactions only; mainnet is **not** deployed and **not** claimed. See [`docs/web3-zk.md`](docs/web3-zk.md).
- **No** claim that legacy mTLS handshake log lines contain per-request action signatures.
- **No** synthetic/padded events: the pack is real-only (36 real, 0 synthetic).
- **No** claim that the offline supervisor report is an independent audit or that its skipped live Jira/Firebase checks are healthy.
- Chrome Reporting extension/navigation events, host endpoint/TPM telemetry and DePIN node status are **context only**, not trust anchors and not authorization proofs.

### Caveats surfaced in the UI

- **Denied test client:** `penguin-test-client` is not in policy bundle v2 and its denial log does not include an exact failure reason.
- **Scope conflict:** `saddar-device-01` `GET /fleet/summary` log (21 Dec 2026) predates policy bundle v2 (24 Dec 2026 00:42:11Z) and conflicts with current scopes (`health:read`, `telemetry:write` — missing `fleet:read`). The UI labels it historical and evaluates current access as **DENIED**.
- **Managed host vs Crostini layer:** ChromeOS host `5CD227324Z` is managed by `info@fancythreadshouse.com`; only the separate Linux Google Chrome inside Crostini is unmanaged. Neither affects Pakeeza authorization decisions.
- **Denied DePIN monitor:** DePIN Mysterium monitor reported `DEGRADED` (context warning only).

---

## Project structure

```text
pakeeza-trust-copilot/
├── data/
│   ├── build_dataset.py          # verifies real artifacts → frozen 36-event dataset
│   ├── trust-events.json         # generated real-only evidence pack (36 real, 0 synthetic, 4 devices)
│   ├── evidence-chain.json       # derived SHA-256 chain over 36 real events, linked to ledger tip
│   ├── infra-supervisor-report.json # offline supervisor report (skipped live checks stay skipped)
│   ├── web3/                     # Sepolia testnet artifacts: quality_check.zok, proof.json, ledger proof bundle (85 records), receipts, manifest, zk-status.json, mainnet-status.json
│   ├── monetization/             # Adagio org 1959 / 14 bidding-partner export + sync status (no secrets)
│   ├── governance/               # info-org snapshot + ChromeOS endpoint telemetry + TPM/cryptohome readiness (context only, no secrets)
│   └── supabase/                 # Supabase mirror manifest, status + records analysis, local PGlite validation — no secrets
├── supabase/
│   ├── config.toml               # Supabase CLI project config (project_id pakeeza-trust-copilot; no keys)
│   └── migrations/20261228000000_pakeeza_platform.sql  # 10 tables, 3 views, RLS read-only policies, grants, constraints
├── app/
│   ├── index.html                # installable PWA shell at /
│   ├── styles.css
│   ├── app.js                    # timeline, access simulator, Web3/ZK tab, Endpoint & Ops tab, local analyst, Firebase AI/App Check, chain panel
│   ├── web3-zk.js                # zero-dep Keccak-256, sorted-pair Merkle verification, verifyTx calldata encode/decode
│   ├── firebase-config.js        # public Firebase web config (not secrets)
│   ├── sw.js / manifest.webmanifest / icons/
├── server.mjs                    # zero-dependency static server + /api/explain + /api/verify + /api/web3/verify
├── prompts/
│   ├── system-prompt.md          # strict grounded system instruction for Gemini
│   ├── ai-studio-prompt-spec.md  # build spec template
│   └── ai-studio-build-prompt.md # generated, copy-paste-ready AI Studio Build prompt
├── mcp/server.mjs                # MCP stdio evidence server (9 tools)
├── tools/
│   ├── evidence_chain.mjs        # canonical JSON, SHA-256 ledger/policy/chain verification (zero deps)
│   ├── build_chain.mjs           # build/check data/evidence-chain.json
│   ├── verify.mjs                # offline verifier utility (exit 0/1, --json)
│   ├── web3_zk.mjs               # 21 offline checks + optional 11 live read-only Sepolia checks
│   ├── adagio_status.mjs         # Adagio org 1959 / 14-partner / ads.txt sync CLI
│   ├── org_authority.mjs         # Google Cloud info-org authority CLI
│   ├── supabase_sync.mjs         # Supabase mirror analyzer, seed SQL export, optional PostgREST probe/push
│   ├── supabase_pglite_validate.mjs # optional local Postgres validation against PGlite (PGLITE_MODULE env)
│   ├── build_prompt.py           # embeds the real-only dataset into the spec
│   ├── build_hosting.py          # assembles private-app/hosting/ for Firebase Hosting
│   ├── firebase_sync.py          # publishes the read-only Firestore public_status snapshot via gcloud admin
│   ├── validate_dataset.py       # schema + real-only metric validation (CI)
│   ├── write_assetlinks.py       # writes Digital Asset Links fingerprints
│   └── ai/                       # evidence.mjs, federation.mjs, ask.mjs, github-assist.mjs, infra-supervisor.mjs
├── .github/workflows/            # ci.yml, ai-triage.yml, ai-digest.yml, copilot-setup-steps.yml
├── private-app/                  # Play private-app runbook, assetlinks, ads.txt, TWA project
├── cloudflare/                   # read-only edge verifier Worker — prepared, NOT deployed
├── firebase.json / .firebaserc   # Firebase Hosting + Firestore rules config for the-lord-sea
├── docs/                         # architecture, firebase, web3-zk, monetization, governance, supabase, platform-analysis, research-alignment, ai-tools, demo-script, submission
├── package.json
└── README.md
```

### Hosted PWA + Android private app

The app is deployed as an installable PWA at **<https://the-lord-sea.web.app/>**
(Firebase Hosting, project `the-lord-sea`), with the 36-event real-only pack at
`/data/trust-events.json`, the derived chain at `/data/evidence-chain.json`, and TWA
Digital Asset Links at `/.well-known/assetlinks.json`. Legacy `/prototype` and
`/prototype/**` URLs permanently redirect to `/`. Hosting serves the static UI with
the timeline (50/page pagination), the chain manifest panel, deterministic local analyst
fallback, the **Web3 & ZK** tab, the **Endpoint & Ops** tab
(`/data/governance/endpoint-telemetry-5CD227324Z.json`,
`/data/governance/cryptohome-tpm-5CD227324Z.txt`, `/data/infra-supervisor-report.json`),
the read-only **Google Cloud organization authority — info-org** panel, the read-only
**Adagio monetization sync** panel, and the read-only **Supabase / Postgres mirror &
platform records analysis** panel. Service worker cache: `pakeeza-trust-copilot-v11`.
Browser answers use **Firebase AI Logic** (Gemini Developer API, model
`gemini-3.5-flash-lite`) protected by **App Check** (reCAPTCHA Enterprise, limited-use
tokens) — no Gemini API key ships in the client — and the Evidence & Limits panel reads
a read-only **Firestore** snapshot published by `tools/firebase_sync.py` from `gcloud`
admin. Server-side AI federation (`/api/explain`) and `/api/verify` still need the local
Node server or the AI Studio app. See [`docs/firebase.md`](docs/firebase.md).

An Android Trusted Web Activity wrapper for **Google Play private apps** (Managed Google
Play) lives in [`private-app/`](private-app/README.md). Upload, Play App Signing
fingerprint, and Admin-console device assignment steps require organization Google and
browser access and are listed there as a checklist.

## AI tools connected to this repo

See [`docs/ai-tools.md`](docs/ai-tools.md) for setup and verification details.

- **MCP evidence server** (`mcp/server.mjs`, zero dependencies, stdio JSON-RPC): tools `pakeeza_dataset_stats`, `pakeeza_search_events`, `pakeeza_get_event`, `pakeeza_check_access`, `pakeeza_verify_evidence`, `pakeeza_verify_web3_zk`, `pakeeza_adagio_status`, `pakeeza_info_org_status`, `pakeeza_supabase_status`.
- **Grounded CLI + AI federation** (`tools/ai/ask.mjs`, `tools/ai/federation.mjs`): provider-agnostic router with timeouts, retries and a circuit breaker, then a deterministic offline analyst over the evidence pack.
- **Offline verifier + evidence chain** (`tools/verify.mjs`, `tools/build_chain.mjs`, `tools/evidence_chain.mjs`): recomputes the SHA-256 policy-ledger chain, policy binding and derived chain over the 36 real events (`data/evidence-chain.json`). Also exposed as `GET /api/verify` and MCP `pakeeza_verify_evidence`.
- **Infrastructure supervisor** (`tools/ai/infra-supervisor.mjs`): offline health check over dataset, chain, Web3/ZK, Adagio, org authority, Supabase mirror, endpoint telemetry and TPM readiness; live Jira/Firebase checks are explicitly skipped.
- **GitHub Actions AI workflows**: `.github/workflows/ai-triage.yml`, `ai-digest.yml`, `ci.yml`, and `copilot-setup-steps.yml`.
- **App AI layers**: hosted browser **Firebase AI Logic** (Gemini + App Check), local `server.mjs` `/api/explain` proxy, deterministic offline local analyst, and the AI Studio Build prompt.

The public web app is the reference implementation — see [`docs/architecture.md`](docs/architecture.md) and [`docs/research-alignment.md`](docs/research-alignment.md). The hackathon entry itself must be built and shared in Google AI Studio per official rules — use [`prompts/ai-studio-build-prompt.md`](prompts/ai-studio-build-prompt.md).

---

## Build & submit in Google AI Studio (official flow)

Official rules: <https://gdgcloud.pk/buildathon> (checked 25 Dec 2026).

1. **Claim event credits** → **Create project** → copy the `gdp-event-…` Project ID.
2. **Import into AI Studio** → **Import projects** → search Project ID.
3. **Build:** open **Build** and paste the full [`prompts/ai-studio-build-prompt.md`](prompts/ai-studio-build-prompt.md).
4. **Share** → **Public: Anyone with the link can view**.
5. **Submit** with CNIC, app link, Project ID, short description, screenshot.

Full checklist, copy-paste description text and public GitHub instructions: [`docs/submission.md`](docs/submission.md). Demo/video script: [`docs/demo-script.md`](docs/demo-script.md).

---

## Privacy and public-release notes

- No private keys, `.env` files, API tokens or passwords are stored in this repo. No Supabase key/URL is stored either.
- The evidence pack includes real local artifacts: public keys, certificate fingerprints, hashes, device CNs and logs. In particular, the Chrome Reporting context event contains a device name, user email (`info@fancythreadshouse.com`) and public remote IPs; host endpoint telemetry includes the serial, enrollment domain and a MAC address. If you want those redacted, edit `data/build_dataset.py`, rebuild the dataset, regenerate the prompt, commit and note the redaction.
- The local registry/onboarding artifacts and `~/.pakeeza/hardware_ed25519.key` are outside this repo and must stay private.
- Rotate any credentials/tokens previously pasted into chats or logs (including the shared browser token and any ChromeOS enrollment tokens) rather than reusing them.

---

## Verification summary

- `npm run check` (Node syntax for server, PWA, `web3-zk.js`, service worker, MCP, AI scripts, Web3 CLI, supervisor and Cloudflare Worker) passes.
- `python3 tools/validate_dataset.py` passes: **36 real events, 0 synthetic** = 22 verified, 1 denied, 13 warnings; 13 trust anchors, 10 recorded mTLS logs; endpoint/TPM context keeps `used_as_trust_anchor: false`.
- MCP smoke test passes for all 9 tools; `pakeeza_check_access` returns `saddar-device-01 → GET /fleet/summary` = DENIED with 1 real historical conflict, `penguin-sovereign-01 → GET /fleet/summary` = ALLOWED.
- `node tools/verify.mjs` passes: 2-entry SHA-256 policy ledger, policy-to-ledger binding and derived chain over 36 real events (0 synthetic excluded); `node tools/build_chain.mjs --check` confirms the manifest is in sync; chain tip `d29ff05b3490aae1…`, dataset SHA-256 `82b4b0401c908989…`.
- `node tools/ai/infra-supervisor.mjs --json` passes its offline checks (including context-only endpoint telemetry and TPM readiness, with `trust_anchor: false`) and reports live Jira/Firebase checks as `skipped`.
- Google Cloud organization authority (`node tools/org_authority.mjs --check`, offline): **26/26 checks pass** — read-only snapshot, 2 org-admin principals × 14 read-only probes, 1 folder, 8 projects, 8 org policies, 0 billing accounts, no secrets.
- Supabase/Postgres mirror & platform records analysis: 10 tables + 3 views, **110 rows** (36 real events + 0 synthetic, 2 ledger entries, 4 devices, 5 routes, 20 access simulations, 8 Sepolia testnet artifacts, 14 Adagio partners, 8 org projects, 8 org policies, 5 snapshots); RLS public read-only; local PGlite validation **12/12** (local engine, not hosted Supabase); `hosted_project_provisioned=false`; no hosted Supabase project linked and no key in repo/status/client.
- Adagio monetization sync (`node tools/adagio_status.mjs --check`): **21/21 offline checks pass** — org `1959`, 14 bidding-partner seats, `private-app/ads.txt` matches local; no Adagio tag installed, no revenue claimed.
- Web3/ZK verifier (`node tools/web3_zk.mjs --check`): **21/21 offline checks pass** — Sepolia testnet only; mainnet not deployed and not claimed; no private key material.
- `/api/health` reports `local-fallback` without keys, includes endpoint context (`used_as_trust_anchor: false`) and other subsystem summaries; `/api/verify` returns the verifier report; old `/prototype/` requests 301 to `/`.
- Hosting bundle build (`python3 tools/build_hosting.py`) validates JSON schemas, honesty flags, secret scans for governance/endpoint/TPM/supervisor files, and copies `/data/infra-supervisor-report.json`, `/data/governance/endpoint-telemetry-5CD227324Z.json` and `/data/governance/cryptohome-tpm-5CD227324Z.txt` alongside the app.
- `data/build_dataset.py` recomputes signature/hash-chain verifications from source artifacts on every run; the 36-event pack is frozen at the documented mTLS cutoff.
