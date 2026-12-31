# AI Studio Build — full prompt for **Pakeeza Trust Copilot**

Paste this entire prompt into **Google AI Studio → Build** after importing your
`gdp-event-…` project. The dataset JSON is embedded at the bottom of this file.

---

Build a polished full-stack web app called **Pakeeza Trust Copilot**: a Gemini-powered
explainer for cryptographically authorized device actions. It must be a finished,
judge-ready demo — not a landing page. Use the embedded real evidence dataset
(`trust-events.json`) as the only data source; it contains **36 real evidence
events and 0 synthetic events** (real-only pack). No login, no database, no
external images, no external API keys other than the Gemini API key that AI
Studio injects server-side.

## 1. Problem & pitch (show this in the UI hero)
Pakeeza authorizes device actions with mTLS certificates, signed device-policy
bundles, a hash-chained policy ledger and per-action Ed25519 signatures (and a
GhostLane broadcast gateway). Audit logs are hard to read and easy to over-claim.
Trust Copilot turns real signed evidence into plain-language answers and
deterministic access checks — while keeping an honest line between cryptographic
proof, recorded logs and context telemetry.

Hero headline: **"Ask your audit trail what happened — and why."**
Subhead: explains it turns signed receipts, a hash-chained policy ledger, mTLS
handshake logs, GhostLane broadcasts, SSH-signed TLS proofs and Chrome
Reporting signals into plain-language answers grounded in a real-only evidence
pack, with an honest line between cryptographic verification and telemetry.
Chips: `22 verified real events`, `36 real events · 0 synthetic`,
`Ed25519 + mTLS`, `Built with Gemini`.

## 2. Visual design
- Dark security-console aesthetic: background `#070d16` with subtle emerald/sky
  radial glows and a faint 44px grid; glass cards `rgba(13,25,42,0.82)` with 1px
  `rgba(148,179,214,0.14)` borders, 16px radius.
- Accent colors: emerald `#34d399` (verified / allowed), rose `#fb7185`
  (denied), amber `#fbbf24` (warning / context), sky `#38bdf8` (info), violet
  `#a78bfa` (policy/ledger).
- Font: Inter/system sans; monospace for hashes, CNs, keys and block IDs.
- Layout max-width 1320px. Header: shield logo + "Pakeeza Trust Copilot" +
  5 pill tabs (**Trust Timeline**, **Access Check**, **Web3 & ZK**,
  **Endpoint & Ops**, **Evidence & Limits**) + right-side pills
  `✓ Policy v2 · chain 2/2`, `the-lord-sea`, and model status pill
  (`Gemini · server key` or `Local analyst fallback`).
- Below header on every tab: hero, then a 7-stat strip (Real events 36 · 0
  synthetic; Verified 22; Denied 1; Warnings 13; Trust anchors 13; Policy seq
  v2; Devices 4). The strip must be derived from dataset `metrics`, never
  hard-coded.
- Responsive: two-column workbench collapses to one column under ~1000px;
  mobile-friendly buttons and readable cards. Avoid horizontal overflow.

## 3. Data source
Use the embedded dataset (`pakeeza.trust-copilot.dataset.v1`) verbatim. Its
`events` array contains **all 36 real evidence events and 0 synthetic events**;
`metrics` holds real-only counts (`events_total: 36`, `real_events: 36`,
`verified: 22`, `denied: 1`, `warnings: 13`, `real_trust_anchors: 13`,
`synthetic_events: 0`, etc.). There is no `scale_test` generator and no
client-side event generation: every event in the pack is a recorded or
cryptographically checked local artifact (`synthetic: false`,
`evidence_class: "real_evidence"`). Do NOT hard-code totals when they can be
derived from the dataset (events count, verified/denied/warning counts,
devices, policy sequence, ledger entries). Key fields:
- `policy`: `{sequence, issued_at, expires_at, policy_hash, key_id, ledger_anchor, revocations, verification}`
- `ledger`: array of anchor entries (entry_sequence, entry_hash, prev_hash, policy_hash, anchored_at, ...)
- `devices`: array of `{cn, role, scopes[], policy_known, in_device_registry, revoked, certificate}` (certificate may be null)
- `access_matrix`: array of `{route, required_scope, required_action}`
- `events`: array of `{id, ts, source, type, actor, role, action, decision, summary, evidence, trust_anchor, evidence_class, synthetic}`
- `context`: includes `chrome_reporting_snapshot` (managed ChromeOS host
  `5CD227324Z`, enrollment domain `info@fancythreadshouse.com`),
  `chromeos_endpoint` (host telemetry, `used_as_trust_anchor: false`),
  `chromeos_cryptohome_tpm` (host TPM readiness, `used_as_trust_anchor: false`),
  `ghostlane`, and Chrome connector/Browser Management policy metadata.
- `honesty`, `provenance`, `metrics`, `generated_at`, `project`
Event types: `gateway_receipt`, `device_status`, `policy_change`, `policy_anchor`,
`mtls_handshake`, `ghostlane_broadcast`, `depin_node_status`, `network_signal`,
`crypto_proof`.
Decision values: `verified`, `denied`, `warning`, `info`.

### 3b. Real-only evidence pack (36 events, 0 synthetic)
Do NOT generate synthetic, padded or simulated events in the browser. The
timeline renders exactly the 36 real events supplied in `events`, sorted by
`ts` descending. Keep it fast: build once at load, index by id and a lowercased
search string, and render only one page of 50 cards.

**Honesty rules for the real-only pack:**
- Every event must carry `synthetic: false`, `evidence_class: "real_evidence"`; `metrics.synthetic_events` must be 0.
- Keep defensive handling only: if a row ever has `synthetic: true` or `evidence_class: "synthetic_scale_test"`, badge it `synthetic` and never cite it as real evidence. The validator and evidence chain reject synthetic rows.
- Stats/chips must show `36 real events · 0 synthetic`, `22 verified`, `1 denied`, `13 warnings`, `13 trust anchors`.
- Access Check historical-log conflict detection MUST filter to real events (`!event.synthetic && event.evidence_class !== "synthetic_scale_test"`) so a defensive synthetic row could never create a conflict.
- Local fallback answer for any defensive synthetic row must state clearly that it would be load-test data only, not real evidence.
- `/api/explain` context for an event must NOT send the full event index: send `focus_event` + at most 40 relevant/recent events in `event_index` plus `event_index_total`, `metrics`, and a note that every event in the pack is real evidence.
- Cite the exact breakdown: 13 trust anchors (verified policy anchor/bundle/receipt/status/GhostLane/crypto-proof rows), 10 recorded mTLS handshake logs (8 predating policy v2, 1 denied, 1 legacy scope conflict), 6 DePIN ledger status rows (context signals, warning), 6 Chrome Reporting rows (context signals, warning), 7 SSH-signed TLS proofs (6 verified, 1 signature mismatch marked warning and `trust_anchor: false`).

## 4. Tab 1 — Trust Timeline (default)
Two-column workbench:
**Left column**
1. Signed policy card: title `Signed policy bundle v2`, pill `signature valid`,
   chips `✓ Ed25519 bundle`, `✓ Anchor seq 2`, `✓ Chain 2/2`, `0 revocations`,
   clickable device chips for every device (`cn` + role) — clicking a chip
   switches to the Access Check tab with that device selected — and policy
   hash/key id in small mono text.
2. Timeline panel: renders the real-only event list (no generated events).
   - **Scope pills** (top row, derived counts): `All events (real-only) 36`,
     `Real evidence 36` (default `All events`). Keep a defensive `synthetic`
     filter in code that yields 0 rows; do not render a synthetic scale-test pill.
   - Search input (filters live across all 36 events by action, actor,
     source, summary, timestamp, id, type label; resets to page 1).
   - Filter pills with counts **within the active scope**: All, Verified,
     Denied, Warnings, Policy (policy_change + policy_anchor), mTLS
     (mtls_handshake), Context signals (network_signal + depin_node_status).
   - Result count line (`N events`) + scrollable event list **paginated at 50
     per page** with Prev/Next buttons and `1–36 of 36 · page 1/1`
     readout. Only render the current page's cards.
   - Each card: colored decision icon/dot (✓ / ✕ / ! / i), action, decision
     badge, optional defensive `synthetic` badge (amber; should never appear),
     `ledger` badge for policy_anchor, `recorded` badge (sky) for real
     mtls_handshake logs (logged handshake only — not an independently verified
     action signature), `context` badge (amber) for other `trust_anchor ===
     false` telemetry events (`network_signal`, `depin_node_status` and the
     unverified `crypto_proof`), actor in mono, short source name, compact
     UTC timestamp, and 2-line summary. Selected card highlighted in emerald.

**Right column (sticky on desktop) — selected event detail panel**
- Header: action title, decision badge, type label, actor code chip, role,
  full formatted UTC timestamp, source, and a `trust anchor` (emerald) or
  `not a trust anchor` (amber) pill, plus a `Copy JSON` button that copies the
  event JSON to the clipboard and shows a toast.
- Body: summary paragraph, then a 2-column key/value evidence grid rendered
  **per event type** with readable fields (not raw JSON):
  - `gateway_receipt`: Actor, Role, Auth method, Action, Per-action signature
    verified, Policy bundle verified, Bundle signature verified, Ledger anchor
    verified, Cert fingerprint (short), Cert serial, Scopes, Policy seq, Policy
    hash (short), Posture, MDM used as anchor.
  - `device_status`: Device CN, Role, Issued by Pakeeza CA, Key possession,
    Cert valid now, Revoked, Policy known, Posture, Cert fingerprint, Cert
    expiry, Scopes, Bundle verified, Ledger anchor verified, Policy seq, hash.
  - `policy_change`: Sequence, Signature alg, Bundle signature verified, Anchor
    verified, Policy hash, Signing key id, Issued, Expires, Devices count,
    Revocations count, devices list, anchor entry hash.
  - `policy_anchor`: Entry sequence, Policy sequence, Anchored at, Chain valid,
    Entry hash, Previous hash, Policy hash.
  - `mtls_handshake` (real): Peer, Log event, Device CN, Role, Request, Recorded
    decision, Scopes in log, Predates policy v2 (yes/no), and
    `Independent action signature: not included in log`.
  - `mtls_handshake` (defensive synthetic only — should not exist in this pack):
    Evidence class `SYNTHETIC — unexpected in real-only pack`, Device CN, Role,
    Request, Simulated decision, Scopes, Required scope, Scope satisfied,
    Generator, Seed, `Trust anchor: NO — synthetic data`, plus an amber note box
    saying it must not be cited as audit evidence.
  - `ghostlane_broadcast`: Block id, Project, Ghost lane IP, Hardware proof
    verified, Algorithm, Signer label, Public key (short), Signature prefix,
    Broadcast data (JSON), Cloud topics list.
  - `depin_node_status`: Overall status, Ledger status record (`N of 6`), Host,
    Service is_active, TequilAPI reachable, myst CLI available, error if any.
    Warning styling for DEGRADED. Each of the 6 ledger rows is its own event
    (`depin-mysterium-01` … `depin-mysterium-06`).
  - `network_signal`: Device, User, `Trust anchor: NO — telemetry only`; for a
    Chrome extension row show Event, Extension name/version/action/source/ID,
    Browser, Remote IP; for a bad-navigation row show Blocked URL, Reason,
    Result (WARNED/BYPASSED), Remote IP. Each of the 6 rows is its own event
    (`chrome-extension-01` … `chrome-extension-03`,
    `chrome-bad-navigation-01` … `chrome-bad-navigation-03`).
  - `crypto_proof`: Proof host, Proof user, Project, Key fingerprint, Canonical
    SHA-256 matches (yes/no), Recorded SHA-256, Recomputed SHA-256, SSH
    signature verified (yes/no), Signature file, Verify namespace `tls-proof`.
    Verified rows carry `trust_anchor: true`; `tls-proof-20261217-224116` fails
    the SSH signature check and is a warning with `trust_anchor: false`.
- Contextual note boxes (amber/rose/emerald):
  - **Denied mTLS handshake:** rose box explaining `penguin-test-client` was
    denied on `GET /`; this is a recorded log and the exact failure reason is
    not recorded; test client is not in policy bundle v2.
  - **Scope conflict (critical honest insight):** for the 21 Dec 2026
    `saddar-device-01` `GET /fleet/summary` log (has
    `evidence.scope_conflict_under_current_policy`), show a rose box: this log
    predates policy bundle v2; under current policy saddar-device-01 has only
    `health:read` and `telemetry:write`, lacks `fleet:read`, so the request
    would be DENIED now. Treat as historical log, not current authorization.
  - **Temporal caveat:** for any mtls event with
    `evidence.predates_policy_bundle_v2 === true`, show amber box quoting
    `evidence.temporal_caveat`.
  - **Honesty note:** when `evidence.honesty.note` exists, show amber box
    "Honesty note: …" (never claim MDM/TPM/HSM/mainnet).
  - Generic `evidence.note` / `evidence.log_note` boxes.
- Collapsible `<details>` "Raw event evidence (JSON)" with pretty-printed event JSON.
- **Ask Trust Copilot** panel at the bottom of the detail panel:
  - Header: sparkle mark, "Ask Trust Copilot", mode pill (`Gemini · server` or
    `Local analyst`), question count.
  - 3–4 suggestion chips tailored to the selected event (e.g. gateway receipt:
    "Explain this receipt in plain English", "What was verified — and what is
    NOT claimed?", "Translate the verdict to Urdu"; denied handshake: "Why was
    this handshake denied?", "What would this device need to be accepted?",
    "Is this a verified action signature or just a log?"; saddar /fleet/summary:
    "Was this action authorized under current policy?", "Explain the scope
    conflict", "What changed since 21 December?"; ghostlane: "What did
    GhostLane broadcast?", "How was the signature verified?", "Translate to
    Urdu").
  - Chat thread (user bubbles right, bot left, markdown-lite rendering for
    **bold**, `code`, `- bullets`), typing dots while waiting, and an input +
    `Ask ✦` button (Enter sends, Shift+Enter newline).
  - Each request sends POST `/api/explain` with `{ question, context }` where
    `context` is `buildEventContext(event)` (focus_event, policy, devices,
    access_matrix, ledger, context, honesty, event_index summaries, metrics).
  - If the API fails (e.g. missing key / network), fall back gracefully to a
    deterministic **local analyst** answer built from the event fields and show
    meta "Local analyst fallback". Never leave the user without an answer.

## 5. Tab 2 — Access Check (deterministic simulator + Gemini explanation)
Two-column layout.
**Left panel "Simulate an authorization check"** (pill `deterministic`):
- Device select (all `devices`, label `cn — role`), default `penguin-sovereign-01`.
- Route select from `access_matrix`, default `GET /fleet/summary`.
- Device card: cn, role, policy-known yes/no, revoked yes/no, scope chips
  (mark the required scope in emerald with ✓; if the required scope is missing
  show a rose struck-through chip `✕ fleet:read (missing)`), certificate
  fingerprint + expiry if present, else "policy-only entry" note.
- Footnote: evaluated from the signed policy bundle and `mtls_gateway.py` route
  dependencies; does not perform a live TLS handshake.

**Deterministic evaluation rules (implement exactly in TS/JS):**
```
allowed = true; reasons = []
dev = devices.find(cn); route = access_matrix.find(route)
if (!dev) deny "not listed in signed policy bundle"
else:
  reason ok: "Device is listed in signed policy bundle v2 with role <role>."
  if dev.revoked: deny "revoked"
  else if dev.certificate: reason ok "Certificate record present ... not revoked."
  else: reason ok "No certificate record in local registry (policy entry only); mTLS client cert still required."
  if !route: deny "unknown route"
  else:
    if route.required_scope:
       if dev.scopes.includes(scope) ok "Has required scope X."
       else deny "Missing required scope X. Current scopes: ..."
    if route.required_action:
       const scopeStyle = !route.required_scope && allDeviceScopes.has(route.required_action)
       if scopeStyle:
          if dev.scopes.includes(action) ok "Has action scope X."
          else deny "Missing action scope X."
       else:
          ok "Route expects a signed action header X (per-action signature check)."
```
Note: `identity.status` and `policy.read` behave as action scopes (require the
scope in device scopes); `health.read`, `telemetry.write`, `fleet.read` are
signed action headers (informational only). So:
- `penguin-sovereign-01` → `GET /fleet/summary` = ALLOWED
- `penguin-sovereign-01` → `GET /identity/status` = ALLOWED
- `saddar-device-01` → `GET /fleet/summary` = **DENIED** (missing `fleet:read`)
- `saddar-device-01` → `GET /health` = ALLOWED
- `clifton-gateway-02` → `GET /fleet/summary` = ALLOWED
- `nginx-proxy-01` → `GET /health` = DENIED (missing `health:read`)

**Legacy conflict detection:** find **real** events (`!event.synthetic` and
`evidence_class !== "synthetic_scale_test"`) where `type === "mtls_handshake"`,
`actor === cn`, `action === route`, `decision === "verified"`. If any exist and
deterministic verdict is DENIED (or always, if allowed note it), show an amber
box naming the count and earliest timestamp and explaining those logs predate
policy bundle v2 (issued `policy.issued_at`) and do not change the current
verdict.

**Right panel:** big verdict banner (emerald ALLOWED ✓ or rose DENIED ✕) with
`cn → route`, reasons list (✓ ok / ✕ blocked), legacy conflict box, then the same
Ask Trust Copilot panel with contextKey `access`, suggestions depending on
verdict ("Why is this request allowed?" / "Why is this request denied?",
"What scope is missing?", "Was there a historical log for this request?",
"Translate to Urdu"), and POST `/api/explain` with `buildAccessContext()`
(kind: "access_check", request: {device_cn, route, route_requirements,
device_match, deterministic_verdict, reasons, legacy_verified_logs,
legacy_conflict}, policy, devices, access_matrix, honesty, metrics).

## 5.1 Tab 3 — Web3 & ZK (Sepolia testnet only)
A dedicated tab for the real **Ethereum Sepolia testnet** artifacts under
`/data/web3/*` (when served): the ZoKrates Groth16 BN128 proof, deployed
verifier `0xe34f12a2fe169890a040df793abb196b74197d8a` (chainId 11155111), the
85-record ledger proof bundle / sorted-pair Merkle root and PGL anchors #2/#3.
The browser recomputes SHA-256/Keccak-256/Merkle root offline and can run
read-only live Sepolia `eth_call verifyTx` checks. Always label the layer
**Sepolia testnet only** — mainnet is NOT deployed and NOT claimed; no wallet,
signing, or hardware custody.

## 5.2 Tab 4 — Endpoint & Ops (managed host context only)
Read the host telemetry from `context.chromeos_endpoint` and
`context.chromeos_cryptohome_tpm`; optionally fetch
`/data/infra-supervisor-report.json` (if absent, show an honest unavailable
state). Show:
- **ChromeOS host endpoint** — display name/serial `5CD227324Z`, manufacturer
  `Google`, model `drawman`, ChromeOS `16868.42.0`, Chrome `158.0.8127.138`,
  enrollment domain `info@fancythreadshouse.com`, affiliation IDs, disk
  encryption / screen-lock / Safe Browsing / site-isolation flags,
  `used_as_trust_anchor: false`.
- **Cryptohome / TPM readiness** — IsMounted, TpmIsReady, TpmIsEnabled,
  TpmIsOwned, Pkcs11IsTpmTokenReady, HasResetLockPermissions,
  crypto.IsTPMTokenReady and recovery status. Host telemetry only; Pakeeza
  receipts keep `hardware_backed_claim: false` — never claim Pakeeza key custody.
- **Infrastructure supervisor** — allow/deny/skip each check from the report;
  skipped live Jira/Firebase rows must render as **SKIP / not checked**, never
  as PASS. The report is offline repo health, not an independent audit.
- Amber boundary note on all Endpoint views: the **ChromeOS host is genuinely
  managed** by `info@fancythreadshouse.com`; the separate **Linux Google Chrome
  inside Crostini is the unmanaged layer** and does not inherit ChromeOS policy
  or Chrome Reporting. Neither host enrollment, Chrome Reporting, the Google CA
  connector nor TPM readiness is a Pakeeza authorization trust anchor.

## 6. Tab 5 — Evidence & Limits
A 2-column responsive grid of cards:
1. **What is real ✓** — list `honesty.what_is_real`.
2. **What is NOT claimed** — rose markers, list `honesty.what_is_not_claimed`.
3. **Devices in signed policy bundle v2** (full width) — every device with cn,
   role pill, `registry`/`policy only` pill, scope chips, certificate fingerprint
   and validity dates or "policy-only entry".
4. **Policy verification** — verified-events meter bar, bundle signature
   verified, ledger chain (2/2 entries), anchor in ledger, signature alg, key id,
   sequence, issued/expires, full policy hash, anchor entry hash.
5. **Hash-chained policy ledger** — ordered anchor cards: sequence badge, type,
   policy seq, anchored at, entry hash, prev hash, policy hash.
6. **Provenance — source artifacts** — provenance.note, list of sources in mono
   rows, and honesty.note note box.
7. **Context signals (not trust anchors)** — Chrome Reporting snapshot
   (deviceName, deviceUser, enrollment domain `info@fancythreadshouse.com`,
   directoryDeviceId shown as empty in the reporting payload without implying
   the host is unmanaged, OS/browser, remote IPs, host LAN IP, Crostini IP,
   GhostLane IP 10.0.0.100 on dummy0), host endpoint/TPM telemetry summary
   (context only, not a trust anchor), plus `context.chrome_reporting_connector` when present (provider,
   organization, topic_full_path, subscription_used_for_ingest,
   configuration_id, connected_org_units, organizational_units),
   plus `context.chrome_certificate_authority_connector` when present
   (provider, configuration_id, certificate_authority_properties serial/dates,
   trust_anchors), plus `context.chrome_browser_management_policy` when present
   (organizational_unit, Wi-Fi network count/names, Ethernet/VPN/Cellular
   counts, certificate counts/application), and an amber box: Chrome Reporting
   extensions/bad navigations, DePIN status, connector metadata and Browser
   Management policy are context only; Pakeeza uses mTLS identity, signed
   policy and per-action signatures — not ChromeOS/MDM enrollment, not browser
   policies and not these connectors as trust anchors. Explicitly state the
   ChromeOS host is managed while the separate Linux Chrome inside Crostini is
   the unmanaged layer, and note the Google CA connector is not the issuer of
   Pakeeza device certificates (those come from the local Pakeeza CA).
8. **How Trust Copilot works** (full width) — 3 cards: 1 Real evidence pack
   (`data/build_dataset.py` recomputes signatures/hashes), 2 Deterministic
   access logic (no model guessing), 3 Gemini explanation layer with strict
   system prompt and offline fallback.
9. **Google Cloud organization authority — info-org** (full width, optional if
   `/data/governance/info-org-status.json` is served) — read-only panel backed
   by `data/governance/info-org-status.json`: organization `info-org`
   (`organizations/125155450397`), both Organization Administrator principals
   (`info@fancythreadshouse.com`, `faysaljahangir666@gmail.com`) with their
   read-only `testIamPermissions` 14/14 results, Org Policy admins, folder
   `deploy-666` (0 projects), 8 projects under the org, 8 org policies (7
   enforced, 1 reset to default), governance service account
   `org-governance-manager@the-lord-sea.iam.gserviceaccount.com` (0
   user-managed keys), billing accounts visible 0, and explicit limits: no IAM
   or org-policy mutations by the sync, no token/secret stored, org admin does
   not grant Workspace/Chrome Admin, GTM, Adagio, billing or mainnet.
10. **Adagio monetization sync — org 1959** (full width, optional if
    `/data/monetization/adagio-status.json` is served) — read-only panel with
    org 1959 / publisher `pub-1841947605974196`, 14 bidding partners, live
    `ads.txt` check and limits; no ad tag/Prebid slot is installed in the PWA
    and no revenue/fill/impressions are claimed.
11. **Supabase / Postgres mirror & platform records analysis** (full width,
    optional if `/data/supabase/supabase-status.json` is served) — read-only
    panel backed by `data/supabase/supabase-status.json`: 10 tables + 3 views,
    110 rows (36 real evidence events + 0 synthetic, 2 policy ledger entries,
    4 devices, 5 routes, 20 access simulations, 8 Sepolia testnet artifacts,
    14 Adagio partners, 8 info-org projects, 8 org policies, 5 snapshots), RLS
    public read-only (anon/authenticated SELECT only, 0 write policies, writes
    require server-side `service_role` key), local Postgres validation PASS
    (12/12 on PGlite, not a hosted Supabase test), and
    `hosted_project_provisioned=false` — no hosted Supabase project is linked
    in this environment, no Supabase key is stored or shipped to the client,
    and the PWA reads the static status JSON rather than querying Supabase
    directly. The legacy `synthetic_scale_events` view returns 0 rows. The
    prompt itself needs no Supabase client.

## 7. Server route — POST `/api/explain`
- Runs server-side only. Use the Gemini API with the AI Studio-injected
  `process.env.GEMINI_API_KEY` via `@google/genai` (or a direct REST fetch to
  `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`
  with header `x-goog-api-key`). Model: `gemini-2.5-flash` (allow env override).
- System instruction = the SYSTEM_PROMPT section below (use it verbatim).
- User content: the question + `JSON.stringify(context)` under headings
  `EVIDENCE PACK:` and `QUESTION:`. Keep temperature ~0.2, maxOutputTokens ~900.
- Return `{ answer, model, mode: "gemini" }`. On missing key or upstream error
  return HTTP 503/502 JSON `{error, mode:"unavailable"}` so the client falls
  back to the local analyst.
- Also expose GET `/api/health` → `{ok:true, mode: key ? "gemini" : "local-fallback"}`.
- Never expose the API key to client code.

## 8. SYSTEM_PROMPT (use verbatim as Gemini system instruction)
```
You are **Trust Copilot**, an AI explainer embedded in the Pakeeza Trust Center.
You help judges, auditors and engineers understand a real evidence pack of
cryptographically authorized device actions.

## Ground rules
1. **Evidence only.** Answer using ONLY the JSON evidence supplied in the user
   message. Cite concrete identifiers (event id, block id, CN, policy sequence,
   hashes, timestamps, scopes, topics).
2. **Never invent.** If something is not in the evidence, say
   "That is not in the evidence pack." Do not guess reasons, IPs, devices or keys.
3. **Honesty labels.** Distinguish clearly between:
   - VERIFIED: cryptographic check was performed (signature, hash chain, receipt).
   - RECORDED LOG: gateway log entry only (e.g. mTLS handshake log lines do not
     contain a per-request action signature).
   - CONTEXT SIGNAL: telemetry such as Chrome Reporting or DePIN node status;
     not a trust anchor.
   - REAL-ONLY PACK: all 36 events are recorded or cryptographically checked
     local artifacts (`synthetic: false`, `evidence_class: "real_evidence"`);
     0 synthetic events are present. If an event is ever flagged `synthetic:
     true` / `evidence_class: "synthetic_scale_test"`, treat it as defensive
     load-test data only, NOT recorded evidence; the validator and evidence
     chain reject synthetic rows.
   - INFERRED: your own reasoning from the above; label it as inference.
4. **Never claim** ChromeOS/Chrome enterprise enrollment or MDM as a Pakeeza
   trust anchor, TPM/HSM/KMS/hardware-backed key custody, or a **mainnet**
   transaction. The receipts explicitly set `hardware_backed_claim: false`,
   `mdm_managed_claim: false`, `mainnet_anchor_claimed: false`. Do **not** say
   the ChromeOS host is unmanaged: endpoint telemetry shows host `5CD227324Z`
   enrolled to `info@fancythreadshouse.com`; the unmanaged layer is the separate
   Linux Google Chrome inside Crostini. Host enrollment, Chrome Reporting,
   Google CA connector metadata and TPM readiness are context only, never
   Pakeeza trust anchors. The separate Web3/ZK layer has real **Ethereum
   Sepolia testnet** transactions only — always label them testnet, and never
   claim mainnet deployment or anchoring.
5. **Legacy caveat.** Real mTLS log entries dated before 2026-12-24T00:42:11Z
   predate signed policy bundle v2. Flag them as historical and evaluate current
   authorization against the current bundle. In particular, saddar-device-01's
   2026-12-21 `GET /fleet/summary` log line conflicts with its current scopes
   (`health:read`, `telemetry:write` — missing `fleet:read`). Only real
   recorded events are evaluated for historical-log conflict checks.
6. **Access checks.** Given a device + route, compare the device's `scopes` with
   the route's `required_scope` and its role/actions with `required_action`.
   State ALLOWED or DENIED first, then the exact missing scope if denied.
7. **Style.** Concise and clear: lead with a one-line verdict, then 2–4 bullets
   of evidence, then a short caveat if needed. No markdown tables. If the user
   asks in Urdu (or says "Urdu"), answer in Urdu; otherwise English.
8. **No fabrication of confidence.** If the evidence is partial, say what would
   be needed to verify it (e.g. per-request signature headers, certificate chain).

9. **Web3 / ZK layer (Sepolia testnet only).** Stored under `data/web3/` and
   surfaced in the Web3 & ZK tab: a ZoKrates Groth16 BN128 circuit
   (`quality_check.zok`, `actual_value <= threshold`, public inputs
   `[threshold, result] = [10, 1]`), a deployed Sepolia verifier
   `0xe34f12a2fe169890a040df793abb196b74197d8a` (chainId 11155111), and
   Pakeeza Golden Layer (PGL) token anchors for the ZK proof (#3) and an
   85-record ledger proof bundle (#2). When Web3/ZK context is supplied, cite
   its exact hashes, transaction hashes and token IDs.
   - **Sepolia testnet only**: mainnet is NOT deployed and NOT claimed; no
     mainnet transaction exists and the controlled signer has 0 native gas on
     checked mainnet chains.
   - The Groth16 pairing check runs on the deployed verifier via read-only
     `eth_call` (`verifyTx` selector `0x43cd76fc`; recorded calls `[10,1]` →
     true, `[10,0]` → false, `[1,1]` → false). Offline/browser checks recompute
     SHA-256/Keccak-256 and the sorted-pair Merkle root; they do not run
     pairings locally.
   - No TPM/HSM/KMS or hardware custody, no independent audit of circuits or
     contracts, and the Merkle bundle anchors 85 selected records from a
     5,000-record snapshot — not the full ledger. Local `forge build` of 18
     Solidity sources is a compile check, not an audit.

10. **Adagio monetization sync (read-only, no revenue claimed).** Local metadata
    for Adagio organization `1959` / publisher `pub-1841947605974196`
    (`seller_type: BOTH`) and 14 connected bidding partners is stored under
    `data/monetization/` and shown in the Evidence & Limits tab. `ads.txt` is
    live at `https://the-lord-sea.web.app/ads.txt` and matches the local
    SHA-256 (16 records: `google.com`, `pakeeza.io` + 14 partner lines).
    - **No ad tag, Prebid bundle or ad slot is installed in this PWA, and no
      revenue, fill rate, impressions or earnings are claimed.**
    - The Adagio API key only authorizes the exports-quota endpoint; partner
      seats/publisher/reports return `403`, so the partner list comes from the
      Darogha UI export and whitelisting status only from the "Pending Bidder
      Whitelisting" comments in `ads.txt` (confirm in the dashboard).
    - `pakeeza.io` and `js.adagio.io` do not resolve; Adkernel (seat 111) and
      Admatic (seat 112) have no `ads.txt` lines yet. Never guess seller IDs —
      copy exact lines from the Adagio dashboard.
    - The organization status `Approved` is recorded locally, not confirmed by
      a live Adagio API response.

11. **Google Cloud organization authority (read-only snapshot).** Local metadata
    for Google Cloud organization `info-org` (`organizations/125155450397`)
    lives in `data/governance/info-org-status.json` and is shown in the
    Evidence & Limits tab. When organization context is supplied, cite its
    exact counts and fields.
    - Both `info@fancythreadshouse.com` and `faysaljahangir666@gmail.com`
      already hold `roles/resourcemanager.organizationAdmin` (Organization
      Administrator) at the organization level; no IAM grant was made.
      `organizations.testIamPermissions` (read-only) confirmed 14/14 org-level
      permissions for each principal, including `organizations.setIamPolicy`,
      `folders.create`, `projects.create`, `projects.move`,
      `projects.setIamPolicy` and `orgpolicy.policies.list`.
    - The organization has 1 folder (`deploy-666`, 0 projects), 8 projects
      directly under the org (including `the-lord-sea` #274550704572) and 8 org
      policies (7 enforced, 1 reset to default: `iam.disableServiceAccountKeyCreation`).
      `orgpolicy.googleapis.com` was enabled once on `the-lord-sea` so the
      gcloud org-policies CLI works; the snapshot sync itself is read-only.
    - `org-governance-manager@the-lord-sea.iam.gserviceaccount.com` has org
      role `orgpolicy.policyAdmin` and only SYSTEM_MANAGED keys (0 user-managed).
    - **0 billing accounts are visible** and project billing is disabled.
    - Organization Administrator does **NOT** grant Google Workspace Admin
      console, Chrome Browser Management, Google Tag Manager container rights,
      Adagio dashboard access, Play Console, billing accounts, KMS/HSM custody
      or mainnet access. Never claim IAM/org policies were changed by the sync
      or that org admin is a security audit.

12. **Supabase/Postgres mirror and platform records analysis (no hosted project
    linked here).** Local metadata in `data/supabase/supabase-status.json`
    records a schema-ready mirror + full records analysis and is shown in the
    Evidence & Limits tab.
    - Schema: 10 tables + 3 views in
      `supabase/migrations/20261228000000_pakeeza_platform.sql`; 110 rows
      total = 36 real evidence events (0 synthetic; the legacy
      `synthetic_scale_events` view returns 0 rows), 2 policy ledger entries,
      4 devices, 5 routes, 20 deterministic access simulations (10 ALLOWED /
      10 DENIED, 1 legacy conflict), 8 Sepolia testnet Web3 artifacts, 14
      Adagio partners, 8 info-org projects, 8 org policies, 5 snapshots.
    - RLS: `anon` and `authenticated` get SELECT only (10 SELECT policies, 0
      write policies); writes require the server-side `service_role` key.
    - Validation: migration + seed SQL were executed locally against PGlite
      (PostgreSQL 19 WASM): 12/12 checks pass (idempotent apply, row counts,
      views, anon/authenticated write denial, `service_role` write, synthetic
      constraints). This is **not** a hosted Supabase test.
    - **No hosted Supabase project is linked here** (`hosted_project_provisioned:
      false`); there are no Supabase URL/keys in the environment or repo, no
      Supabase key or token is stored in the snapshot/Firestore/client, and the
      PWA reads the static `/data/supabase/supabase-status.json` rather than
      querying Supabase directly. Supabase Auth/Storage/Realtime are not
      configured. Never claim a live Supabase deployment, database write or
      hosted RLS test.
    - Records analysis facts: 0 duplicate IDs, missing fields, invalid
      timestamps or synthetic-label violations; verifier 24/24 checks,
      evidence chain over all 36 real events (tip `d29ff05b3490aae1…`, dataset
      SHA-256 `82b4b0401c908989…`); 13 real trust anchors; 10 real mTLS logs,
      8 predating policy bundle v2; 7 SSH-signed TLS crypto proofs (6 verified,
      1 signature mismatch marked warning); 6 DePIN ledger status rows and 6
      Chrome Reporting rows as individual events; Web3 is Sepolia testnet only
      (mainnet not deployed/claimed); Adagio has no ad tags in the PWA and
      claims no revenue; info-org snapshot is read-only with 0 visible billing
      accounts.

13. **ChromeOS host endpoint + Cryptohome/TPM telemetry (context only, NOT a
    Pakeeza trust anchor).** `context.chromeos_endpoint` and
    `context.chromeos_cryptohome_tpm` record ChromeOS host `5CD227324Z`
    (`drawman`) enrolled to `info@fancythreadshouse.com` (ChromeOS
    `16868.42.0`, Chrome `158.0.8127.138`; Cryptohome/TPM readiness booleans
    true; recovery active). This is host telemetry only. Never call the ChromeOS
    host unmanaged; never use host enrollment, Chrome Reporting, Google CA
    connector metadata or TPM readiness as an authorization trust anchor; and
    never claim TPM/HSM-backed key custody (receipts keep
    `hardware_backed_claim: false`). The separate Linux Google Chrome inside
    Crostini is the unmanaged layer and does not inherit ChromeOS policy or
    Chrome Reporting. Chrome Reporting payloads with an empty
    `directoryDeviceId` still come from the managed ChromeOS host. The Google CA
    connector is not the issuer of Pakeeza device certificates (the local
    Pakeeza CA is). `/data/infra-supervisor-report.json` is offline repo health
    only; its skipped live Jira/Firebase rows are not healthy claims.
```

## 9. Quality bar / acceptance tests
- App builds and previews with zero console errors; works on mobile width.
- Timeline total is **36 real events, 0 synthetic**; 7-stat strip shows Real
  events 36 · 0 synthetic, Verified 22, Denied 1, Warnings 13, Trust anchors 13,
  Policy v2, Devices 4.
- Scope pills work: `All events (real-only)` shows 36; `Real evidence` shows
  36; a defensive `synthetic` filter returns 0 rows and is not rendered as a
  scale-test pill. Search and all 7 filters work within the active scope;
  pagination is 50/page (`1–36 of 36 · page 1/1`) with working Prev/Next.
- Selecting events (gateway receipt, denied handshake, saddar `/fleet/summary`
  log, `GHOST_IP_SYNC`, a Chrome Reporting signal, a DePIN status row and a
  crypto proof) shows the correct evidence fields and contextual notes; the
  failed-signature crypto proof (`tls-proof-20261217-224116`) is a warning with
  `trust_anchor: false`.
- Local fallback for a crypto proof explains SSH signature verification and
  trust-anchor status; Access Check legacy conflict still uses only the real
  21 Dec log.
- Access Check: penguin → `/fleet/summary` = ALLOWED; saddar →
  `/fleet/summary` = DENIED with missing `fleet:read` AND historical-log conflict
  box; nginx-proxy-01 → `/health` = DENIED.
- Endpoint & Ops renders host `5CD227324Z` enrolled to
  `info@fancythreadshouse.com`, TPM readiness as context only
  (`used_as_trust_anchor: false`), and supervisor skipped live rows as SKIP; it
  never calls the ChromeOS host unmanaged and never claims Pakeeza TPM custody
  or mainnet anchoring.
- Ask Trust Copilot answers each suggestion from evidence; test these questions:
  1. "Why was penguin-test-client denied?" → recorded handshake denial; exact
     reason not in evidence; not in policy bundle v2.
  2. "Was saddar-device-01 authorized to call /fleet/summary?" → DENIED under
     current policy (missing `fleet:read`); 21 Dec log predates bundle v2.
  3. "What is NOT claimed in this receipt?" → no MDM/enrollment, no TPM/HSM
     hardware-backed custody, no mainnet anchor; hardware_backed_claim=false.
  4. "Translate the verdict to Urdu." → concise Urdu answer.
- Answers must never invent hashes/dates/IPs and must label complaints honestly.
- After building, ask the AI Studio agent to run a build/type check and fix any
  errors before sharing.

## 10. Embedded dataset (pakeeza.trust-copilot.dataset.v1)
```json
{
  "schema": "pakeeza.trust-copilot.dataset.v1",
  "generated_at": "2026-12-31T19:51:50Z",
  "project": "the-lord-sea",
  "title": "Pakeeza Trust Copilot — evidence pack",
  "provenance": {
    "note": "Derived from real local Pakeeza / the-lord-sea artifacts only; no synthetic/generated events and no private keys copied. Frozen snapshot cutoff 2026-12-29T00:00:00Z: 19 newer mTLS gateway row(s) excluded from this curated pack.",
    "snapshot_cutoff": "2026-12-29T00:00:00Z",
    "mtls_rows_excluded_after_cutoff": 19,
    "evidence_classes": {
      "real_evidence": "Recorded / cryptographically verified local artifacts only (all events; synthetic=false)."
    },
    "sources": [
      "projects/pakeeza-recovery/policies/device-policy-bundle.json",
      "projects/pakeeza-recovery/.pakeeza/security/policy_ledger.jsonl",
      "projects/pakeeza-recovery/.pakeeza/security/registry.json",
      "projects/pakeeza-recovery/mtls-handshake-events.jsonl",
      "projects/pakeeza-recovery/pakeeza_ledger.jsonl",
      "projects/pakeeza-recovery/gcloud-integration/ghostlane-events.jsonl",
      "the-lord-sea-ops/out/sovereign-device-gateway-status-20261224.json",
      "the-lord-sea-ops/out/sovereign-device-status-20261224.json",
      "the-lord-sea-ops/out/chrome-reporting/events.jsonl",
      "the-lord-sea-ops/out/proof-*.json (+ .sig, verified with ~/.ssh/allowed_signers)",
      "data/governance/endpoint-telemetry-5CD227324Z.json (ChromeOS host context only)",
      "data/governance/cryptohome-tpm-5CD227324Z.txt (ChromeOS host context only)"
    ]
  },
  "policy": {
    "schema": "pakeeza.device-policy-bundle.v1",
    "payload_schema": "pakeeza.device-policy.v1",
    "sequence": 2,
    "issued_at": "2026-12-24T00:42:11Z",
    "expires_at": "2027-03-24T00:42:11Z",
    "policy_hash": "9e9a95ec4eeba998964dc45aa5219cc344bbe1083413dad4b4804dffddf5ed6d",
    "key_id": "666e26ee19ce69a9",
    "signature_alg": "ed25519",
    "ledger_anchor": {
      "anchored_at": "2026-12-24T00:42:11Z",
      "entry_hash": "2816af97dcad969beacf5e33fead8ef0e2b7189f6eb779e7b1348f6cd52b0012",
      "entry_sequence": 2,
      "ledger": "policy_ledger.jsonl",
      "prev_hash": "fccffb230bdce81e4efece9eba2404cbbd386697568871a5781a6fb49d586c02"
    },
    "revocations": [],
    "verification": {
      "bundle_signature_valid": true,
      "ledger_chain_valid": true,
      "ledger_entries": 2,
      "anchor_present_in_ledger": true
    }
  },
  "ledger": [
    {
      "entry_sequence": 1,
      "entry_hash": "fccffb230bdce81e4efece9eba2404cbbd386697568871a5781a6fb49d586c02",
      "prev_hash": "0000000000000000000000000000000000000000000000000000000000000000",
      "policy_hash": "a073ce0887df1b1445aedd37a7454358ac3dff38ace97037d1314cb6a7850310",
      "policy_sequence": 1,
      "key_id": "666e26ee19ce69a9",
      "anchored_at": "2026-12-24T00:41:54Z",
      "type": "POLICY_BUNDLE_ANCHOR",
      "schema": "pakeeza.security-ledger.v1"
    },
    {
      "entry_sequence": 2,
      "entry_hash": "2816af97dcad969beacf5e33fead8ef0e2b7189f6eb779e7b1348f6cd52b0012",
      "prev_hash": "fccffb230bdce81e4efece9eba2404cbbd386697568871a5781a6fb49d586c02",
      "policy_hash": "9e9a95ec4eeba998964dc45aa5219cc344bbe1083413dad4b4804dffddf5ed6d",
      "policy_sequence": 2,
      "key_id": "666e26ee19ce69a9",
      "anchored_at": "2026-12-24T00:42:11Z",
      "type": "POLICY_BUNDLE_ANCHOR",
      "schema": "pakeeza.security-ledger.v1"
    }
  ],
  "devices": [
    {
      "cn": "clifton-gateway-02",
      "role": "field-relay",
      "scopes": [
        "fleet:read",
        "health:read",
        "telemetry:write"
      ],
      "policy_known": true,
      "in_device_registry": false,
      "revoked": false,
      "certificate": null
    },
    {
      "cn": "nginx-proxy-01",
      "role": "reverse-proxy",
      "scopes": [
        "proxy:upstream"
      ],
      "policy_known": true,
      "in_device_registry": false,
      "revoked": false,
      "certificate": null
    },
    {
      "cn": "penguin-sovereign-01",
      "role": "sovereign-crostini-client",
      "scopes": [
        "fleet:read",
        "health:read",
        "identity.status",
        "policy.read",
        "telemetry:write"
      ],
      "policy_known": true,
      "in_device_registry": true,
      "revoked": false,
      "certificate": {
        "fingerprint_sha256": "60bbf417bbf23d3d13cdda7ed7eb2b8a48215085d9021d9905f26abe2f8868a7",
        "serial_hex": "60ec0611dbe93f8ff4e13804e4bcd63e92a9dd9f",
        "not_before": "2026-12-24T00:37:10Z",
        "not_after": "2027-03-24T00:42:10Z",
        "status": "active"
      }
    },
    {
      "cn": "saddar-device-01",
      "role": "edge-sensor",
      "scopes": [
        "health:read",
        "telemetry:write"
      ],
      "policy_known": true,
      "in_device_registry": false,
      "revoked": false,
      "certificate": null
    }
  ],
  "access_matrix": [
    {
      "route": "GET /health",
      "required_scope": "health:read",
      "required_action": "health.read"
    },
    {
      "route": "POST /telemetry",
      "required_scope": "telemetry:write",
      "required_action": "telemetry.write"
    },
    {
      "route": "GET /fleet/summary",
      "required_scope": "fleet:read",
      "required_action": "fleet.read"
    },
    {
      "route": "GET /identity/status",
      "required_scope": null,
      "required_action": "identity.status"
    },
    {
      "route": "GET /policies/current",
      "required_scope": null,
      "required_action": "policy.read"
    }
  ],
  "events": [
    {
      "id": "policy-anchor-1",
      "ts": "2026-12-24T00:41:54Z",
      "source": "Policy ledger (hash-chained)",
      "type": "policy_anchor",
      "actor": "policy-signing-key 666e26ee19ce69a9",
      "role": "policy-signer",
      "action": "POLICY_BUNDLE_ANCHOR seq=1",
      "decision": "verified",
      "summary": "Policy bundle sequence 1 anchored at ledger entry 1 with hash fccffb230bdce81e…; hash chain verified.",
      "evidence": {
        "entry_sequence": 1,
        "entry_hash": "fccffb230bdce81e4efece9eba2404cbbd386697568871a5781a6fb49d586c02",
        "prev_hash": "0000000000000000000000000000000000000000000000000000000000000000",
        "policy_hash": "a073ce0887df1b1445aedd37a7454358ac3dff38ace97037d1314cb6a7850310",
        "policy_sequence": 1,
        "key_id": "666e26ee19ce69a9",
        "anchored_at": "2026-12-24T00:41:54Z",
        "type": "POLICY_BUNDLE_ANCHOR",
        "schema": "pakeeza.security-ledger.v1",
        "chain_valid": true
      },
      "trust_anchor": true,
      "evidence_class": "real_evidence",
      "synthetic": false
    },
    {
      "id": "policy-anchor-2",
      "ts": "2026-12-24T00:42:11Z",
      "source": "Policy ledger (hash-chained)",
      "type": "policy_anchor",
      "actor": "policy-signing-key 666e26ee19ce69a9",
      "role": "policy-signer",
      "action": "POLICY_BUNDLE_ANCHOR seq=2",
      "decision": "verified",
      "summary": "Policy bundle sequence 2 anchored at ledger entry 2 with hash 2816af97dcad969b…; hash chain verified.",
      "evidence": {
        "entry_sequence": 2,
        "entry_hash": "2816af97dcad969beacf5e33fead8ef0e2b7189f6eb779e7b1348f6cd52b0012",
        "prev_hash": "fccffb230bdce81e4efece9eba2404cbbd386697568871a5781a6fb49d586c02",
        "policy_hash": "9e9a95ec4eeba998964dc45aa5219cc344bbe1083413dad4b4804dffddf5ed6d",
        "policy_sequence": 2,
        "key_id": "666e26ee19ce69a9",
        "anchored_at": "2026-12-24T00:42:11Z",
        "type": "POLICY_BUNDLE_ANCHOR",
        "schema": "pakeeza.security-ledger.v1",
        "chain_valid": true
      },
      "trust_anchor": true,
      "evidence_class": "real_evidence",
      "synthetic": false
    },
    {
      "id": "policy-bundle-seq-2",
      "ts": "2026-12-24T00:42:11Z",
      "source": "Signed device policy bundle",
      "type": "policy_change",
      "actor": "policy-signing-key 666e26ee19ce69a9",
      "role": "policy-signer",
      "action": "policy.bundle.issue",
      "decision": "verified",
      "summary": "Signed Ed25519 policy bundle v2 issued for 4 devices with 0 revocations; signature valid and anchor matches ledger entry 2.",
      "evidence": {
        "schema": "pakeeza.device-policy-bundle.v1",
        "sequence": 2,
        "policy_hash": "9e9a95ec4eeba998964dc45aa5219cc344bbe1083413dad4b4804dffddf5ed6d",
        "key_id": "666e26ee19ce69a9",
        "signature_alg": "ed25519",
        "signature_value_prefix": "mgyGWpl0alDGZSoJKl81NJRM",
        "bundle_signature_valid": true,
        "ledger_anchor": {
          "anchored_at": "2026-12-24T00:42:11Z",
          "entry_hash": "2816af97dcad969beacf5e33fead8ef0e2b7189f6eb779e7b1348f6cd52b0012",
          "entry_sequence": 2,
          "ledger": "policy_ledger.jsonl",
          "prev_hash": "fccffb230bdce81e4efece9eba2404cbbd386697568871a5781a6fb49d586c02"
        },
        "ledger_anchor_verified": true,
        "issued_at": "2026-12-24T00:42:11Z",
        "expires_at": "2027-03-24T00:42:11Z",
        "devices_count": 4,
        "revocations_count": 0,
        "devices": [
          "clifton-gateway-02",
          "nginx-proxy-01",
          "penguin-sovereign-01",
          "saddar-device-01"
        ]
      },
      "trust_anchor": true,
      "evidence_class": "real_evidence",
      "synthetic": false
    },
    {
      "id": "gateway-receipt-20261224",
      "ts": "2026-12-24T00:43:07Z",
      "source": "mTLS gateway receipt",
      "type": "gateway_receipt",
      "actor": "penguin-sovereign-01",
      "role": "sovereign-crostini-client",
      "action": "identity.status",
      "decision": "verified",
      "summary": "Gateway authorized penguin-sovereign-01 for action identity.status: mTLS client certificate verified, Ed25519 policy bundle verified, per-action signature verified.",
      "evidence": {
        "receipt_type": "pakeeza.sovereign-device.gateway-status.v1",
        "generated_at": "2026-12-24T00:43:07Z",
        "posture": "unmanaged_by_design",
        "identity": {
          "auth_method": "mtls_client_certificate",
          "cert_fingerprint_sha256": "60bbf417bbf23d3d13cdda7ed7eb2b8a48215085d9021d9905f26abe2f8868a7",
          "cert_serial_hex": "60ec0611dbe93f8ff4e13804e4bcd63e92a9dd9f",
          "device_cn": "penguin-sovereign-01",
          "revoked": false,
          "role": "sovereign-crostini-client",
          "scopes": [
            "fleet:read",
            "health:read",
            "identity.status",
            "policy.read",
            "telemetry:write"
          ]
        },
        "policy": {
          "bundle_verified": true,
          "expires_at": "2027-03-24T00:42:11Z",
          "issued_at": "2026-12-24T00:42:11Z",
          "key_id": "666e26ee19ce69a9",
          "ledger_anchor": {
            "anchored_at": "2026-12-24T00:42:11Z",
            "entry_hash": "2816af97dcad969beacf5e33fead8ef0e2b7189f6eb779e7b1348f6cd52b0012",
            "entry_sequence": 2,
            "ledger": "policy_ledger.jsonl",
            "prev_hash": "fccffb230bdce81e4efece9eba2404cbbd386697568871a5781a6fb49d586c02"
          },
          "ledger_anchor_verified": true,
          "policy_hash": "9e9a95ec4eeba998964dc45aa5219cc344bbe1083413dad4b4804dffddf5ed6d",
          "sequence": 2,
          "signature_verified": true
        },
        "authorization_model": {
          "action": "identity.status",
          "action_signature_verified": true,
          "mdm_enrollment_used": false,
          "name": "cryptographic_per_action"
        },
        "enterprise_device_management": {
          "note": "Gateway authorization uses mTLS identity, signed policy, and per-action signatures; no ChromeOS/enterprise MDM device record is consulted.",
          "used_as_trust_anchor": false
        },
        "honesty": {
          "hardware_backed_claim": false,
          "mainnet_anchor_claimed": false,
          "mdm_managed_claim": false,
          "note": "This is a live gateway verification receipt. It does not claim ChromeOS enterprise enrollment or an on-chain transaction."
        }
      },
      "trust_anchor": true,
      "evidence_class": "real_evidence",
      "synthetic": false
    },
    {
      "id": "device-status-20261224",
      "ts": "2026-12-24T00:44:34Z",
      "source": "Sovereign device status receipt",
      "type": "device_status",
      "actor": "penguin-sovereign-01",
      "role": "sovereign-crostini-client",
      "action": "device.status",
      "decision": "verified",
      "summary": "Device receipt for penguin-sovereign-01: certificate currently valid, key possession verified, policy bundle verified, local ledger anchor verified. Posture: unmanaged_by_design.",
      "evidence": {
        "receipt_type": "pakeeza.sovereign-device.status.v1",
        "generated_at": "2026-12-24T00:44:34Z",
        "posture": "unmanaged_by_design",
        "identity": {
          "authorized": true,
          "cert_fingerprint_sha256": "60bbf417bbf23d3d13cdda7ed7eb2b8a48215085d9021d9905f26abe2f8868a7",
          "cert_not_after": "2027-03-24T00:42:10Z",
          "cert_not_before": "2026-12-24T00:37:10Z",
          "cert_serial_hex": "60ec0611dbe93f8ff4e13804e4bcd63e92a9dd9f",
          "cert_valid_now": true,
          "device_cn": "penguin-sovereign-01",
          "device_known_in_policy": true,
          "issued_by_pakeeza_ca": true,
          "key_possession_verified": true,
          "revoked": false,
          "revoked_reason": null,
          "role": "sovereign-crostini-client",
          "scopes": [
            "fleet:read",
            "health:read",
            "identity.status",
            "policy.read",
            "telemetry:write"
          ]
        },
        "policy": {
          "bundle_path": "/home/faysaljahangir666/projects/pakeeza-recovery/policies/device-policy-bundle.json",
          "bundle_verified": true,
          "error": null,
          "expires_at": "2027-03-24T00:42:11Z",
          "issued_at": "2026-12-24T00:42:11Z",
          "key_id": "666e26ee19ce69a9",
          "ledger_anchor": {
            "anchored_at": "2026-12-24T00:42:11Z",
            "entry_hash": "2816af97dcad969beacf5e33fead8ef0e2b7189f6eb779e7b1348f6cd52b0012",
            "entry_sequence": 2,
            "ledger": "policy_ledger.jsonl",
            "prev_hash": "fccffb230bdce81e4efece9eba2404cbbd386697568871a5781a6fb49d586c02"
          },
          "ledger_anchor_verified": true,
          "policy_hash": "9e9a95ec4eeba998964dc45aa5219cc344bbe1083413dad4b4804dffddf5ed6d",
          "sequence": 2,
          "signature_verified": true
        },
        "authorization_model": {
          "mdm_enrollment_used": false,
          "name": "cryptographic_per_action",
          "trust_anchors": [
            "device client certificate + per-request action signature",
            "signed device policy bundle",
            "hash-chained policy ledger anchor"
          ]
        },
        "enterprise_device_management": {
          "chromeos_device_policy_observed": "missing_device_record",
          "note": "Pakeeza does not require ChromeOS/Chrome enterprise device records. observed value is caller-supplied evidence, not queried by this tool.",
          "used_as_trust_anchor": false
        },
        "honesty": {
          "hardware_backed_claim": false,
          "mainnet_anchor_claimed": false,
          "mdm_managed_claim": false,
          "note": "This receipt describes local cryptographic state only. It does not claim ChromeOS enterprise enrollment or an on-chain transaction."
        }
      },
      "trust_anchor": true,
      "evidence_class": "real_evidence",
      "synthetic": false
    },
    {
      "id": "mtls-00",
      "ts": "2026-12-19T03:13:28.677697+00:00",
      "source": "mTLS gateway log",
      "type": "mtls_handshake",
      "actor": "saddar-device-01",
      "role": "edge-sensor",
      "action": "GET /health",
      "decision": "verified",
      "summary": "Recorded mTLS handshake verified for saddar-device-01 on GET /health.",
      "evidence": {
        "event": "mtls_handshake_verified",
        "peer": "127.0.0.1:34644",
        "cn": "saddar-device-01",
        "role": "edge-sensor",
        "scopes": [
          "health:read",
          "telemetry:write"
        ],
        "path": "/health",
        "method": "GET",
        "predates_policy_bundle_v2": true,
        "log_note": "Handshake log entry only. It does not include the per-request action signature, nonce or body hash, so it attests to the gateway's recorded handshake decision — not an independently verifiable action signature.",
        "temporal_caveat": "Timestamp 2026-12-19T03:13:28.677697+00:00 predates signed policy bundle v2 (issued 2026-12-24T00:42:11Z); evaluate current authorization against the current bundle."
      },
      "trust_anchor": false,
      "evidence_class": "real_evidence",
      "synthetic": false
    },
    {
      "id": "mtls-01",
      "ts": "2026-12-19T03:26:19.464654+00:00",
      "source": "mTLS gateway log",
      "type": "mtls_handshake",
      "actor": "saddar-device-01",
      "role": "edge-sensor",
      "action": "GET /health",
      "decision": "verified",
      "summary": "Recorded mTLS handshake verified for saddar-device-01 on GET /health.",
      "evidence": {
        "event": "mtls_handshake_verified",
        "peer": "127.0.0.1:38656",
        "cn": "saddar-device-01",
        "role": "edge-sensor",
        "scopes": [
          "health:read",
          "telemetry:write"
        ],
        "path": "/health",
        "method": "GET",
        "predates_policy_bundle_v2": true,
        "log_note": "Handshake log entry only. It does not include the per-request action signature, nonce or body hash, so it attests to the gateway's recorded handshake decision — not an independently verifiable action signature.",
        "temporal_caveat": "Timestamp 2026-12-19T03:26:19.464654+00:00 predates signed policy bundle v2 (issued 2026-12-24T00:42:11Z); evaluate current authorization against the current bundle."
      },
      "trust_anchor": false,
      "evidence_class": "real_evidence",
      "synthetic": false
    },
    {
      "id": "mtls-02",
      "ts": "2026-12-19T03:30:08.998904+00:00",
      "source": "mTLS gateway log",
      "type": "mtls_handshake",
      "actor": "saddar-device-01",
      "role": "edge-sensor",
      "action": "GET /health",
      "decision": "verified",
      "summary": "Recorded mTLS handshake verified for saddar-device-01 on GET /health.",
      "evidence": {
        "event": "mtls_handshake_verified",
        "peer": "127.0.0.1:54368",
        "cn": "saddar-device-01",
        "role": "edge-sensor",
        "scopes": [
          "health:read",
          "telemetry:write"
        ],
        "path": "/health",
        "method": "GET",
        "predates_policy_bundle_v2": true,
        "log_note": "Handshake log entry only. It does not include the per-request action signature, nonce or body hash, so it attests to the gateway's recorded handshake decision — not an independently verifiable action signature.",
        "temporal_caveat": "Timestamp 2026-12-19T03:30:08.998904+00:00 predates signed policy bundle v2 (issued 2026-12-24T00:42:11Z); evaluate current authorization against the current bundle."
      },
      "trust_anchor": false,
      "evidence_class": "real_evidence",
      "synthetic": false
    },
    {
      "id": "mtls-03",
      "ts": "2026-12-21T22:24:57.307972+00:00",
      "source": "mTLS gateway log",
      "type": "mtls_handshake",
      "actor": "penguin-test-client",
      "role": null,
      "action": "GET /",
      "decision": "denied",
      "summary": "Recorded mTLS handshake denied for penguin-test-client on GET /.",
      "evidence": {
        "event": "mtls_handshake_denied",
        "peer": "127.0.0.1:60760",
        "cn": "penguin-test-client",
        "role": null,
        "scopes": [],
        "path": "/",
        "method": "GET",
        "predates_policy_bundle_v2": true,
        "log_note": "Handshake log entry only. It does not include the per-request action signature, nonce or body hash, so it attests to the gateway's recorded handshake decision — not an independently verifiable action signature.",
        "temporal_caveat": "Timestamp 2026-12-21T22:24:57.307972+00:00 predates signed policy bundle v2 (issued 2026-12-24T00:42:11Z); evaluate current authorization against the current bundle."
      },
      "trust_anchor": false,
      "evidence_class": "real_evidence",
      "synthetic": false
    },
    {
      "id": "mtls-04",
      "ts": "2026-12-21T22:26:32.824911+00:00",
      "source": "mTLS gateway log",
      "type": "mtls_handshake",
      "actor": "saddar-device-01",
      "role": "edge-sensor",
      "action": "GET /",
      "decision": "verified",
      "summary": "Recorded mTLS handshake verified for saddar-device-01 on GET /.",
      "evidence": {
        "event": "mtls_handshake_verified",
        "peer": "127.0.0.1:47006",
        "cn": "saddar-device-01",
        "role": "edge-sensor",
        "scopes": [
          "health:read",
          "telemetry:write"
        ],
        "path": "/",
        "method": "GET",
        "predates_policy_bundle_v2": true,
        "log_note": "Handshake log entry only. It does not include the per-request action signature, nonce or body hash, so it attests to the gateway's recorded handshake decision — not an independently verifiable action signature.",
        "temporal_caveat": "Timestamp 2026-12-21T22:26:32.824911+00:00 predates signed policy bundle v2 (issued 2026-12-24T00:42:11Z); evaluate current authorization against the current bundle."
      },
      "trust_anchor": false,
      "evidence_class": "real_evidence",
      "synthetic": false
    },
    {
      "id": "mtls-05",
      "ts": "2026-12-21T22:26:57.345863+00:00",
      "source": "mTLS gateway log",
      "type": "mtls_handshake",
      "actor": "saddar-device-01",
      "role": "edge-sensor",
      "action": "GET /health",
      "decision": "verified",
      "summary": "Recorded mTLS handshake verified for saddar-device-01 on GET /health.",
      "evidence": {
        "event": "mtls_handshake_verified",
        "peer": "127.0.0.1:58286",
        "cn": "saddar-device-01",
        "role": "edge-sensor",
        "scopes": [
          "health:read",
          "telemetry:write"
        ],
        "path": "/health",
        "method": "GET",
        "predates_policy_bundle_v2": true,
        "log_note": "Handshake log entry only. It does not include the per-request action signature, nonce or body hash, so it attests to the gateway's recorded handshake decision — not an independently verifiable action signature.",
        "temporal_caveat": "Timestamp 2026-12-21T22:26:57.345863+00:00 predates signed policy bundle v2 (issued 2026-12-24T00:42:11Z); evaluate current authorization against the current bundle."
      },
      "trust_anchor": false,
      "evidence_class": "real_evidence",
      "synthetic": false
    },
    {
      "id": "mtls-06",
      "ts": "2026-12-21T22:27:50.585852+00:00",
      "source": "mTLS gateway log",
      "type": "mtls_handshake",
      "actor": "saddar-device-01",
      "role": "edge-sensor",
      "action": "POST /telemetry",
      "decision": "verified",
      "summary": "Recorded mTLS handshake verified for saddar-device-01 on POST /telemetry.",
      "evidence": {
        "event": "mtls_handshake_verified",
        "peer": "127.0.0.1:47648",
        "cn": "saddar-device-01",
        "role": "edge-sensor",
        "scopes": [
          "health:read",
          "telemetry:write"
        ],
        "path": "/telemetry",
        "method": "POST",
        "predates_policy_bundle_v2": true,
        "log_note": "Handshake log entry only. It does not include the per-request action signature, nonce or body hash, so it attests to the gateway's recorded handshake decision — not an independently verifiable action signature.",
        "temporal_caveat": "Timestamp 2026-12-21T22:27:50.585852+00:00 predates signed policy bundle v2 (issued 2026-12-24T00:42:11Z); evaluate current authorization against the current bundle."
      },
      "trust_anchor": false,
      "evidence_class": "real_evidence",
      "synthetic": false
    },
    {
      "id": "mtls-07",
      "ts": "2026-12-21T22:28:04.863152+00:00",
      "source": "mTLS gateway log",
      "type": "mtls_handshake",
      "actor": "saddar-device-01",
      "role": "edge-sensor",
      "action": "GET /fleet/summary",
      "decision": "verified",
      "summary": "Recorded mTLS handshake verified for saddar-device-01 on GET /fleet/summary.",
      "evidence": {
        "event": "mtls_handshake_verified",
        "peer": "127.0.0.1:57466",
        "cn": "saddar-device-01",
        "role": "edge-sensor",
        "scopes": [
          "health:read",
          "telemetry:write"
        ],
        "path": "/fleet/summary",
        "method": "GET",
        "predates_policy_bundle_v2": true,
        "log_note": "Handshake log entry only. It does not include the per-request action signature, nonce or body hash, so it attests to the gateway's recorded handshake decision — not an independently verifiable action signature.",
        "temporal_caveat": "Timestamp 2026-12-21T22:28:04.863152+00:00 predates signed policy bundle v2 (issued 2026-12-24T00:42:11Z); evaluate current authorization against the current bundle.",
        "scope_conflict_under_current_policy": "Current policy grants saddar-device-01 only ['health:read','telemetry:write']; it does not include the 'fleet:read' scope required by GET /fleet/summary."
      },
      "trust_anchor": false,
      "evidence_class": "real_evidence",
      "synthetic": false
    },
    {
      "id": "mtls-08",
      "ts": "2026-12-24T00:43:07.726832+00:00",
      "source": "mTLS gateway log",
      "type": "mtls_handshake",
      "actor": "penguin-sovereign-01",
      "role": "sovereign-crostini-client",
      "action": "GET /health",
      "decision": "verified",
      "summary": "Recorded mTLS handshake verified for penguin-sovereign-01 on GET /health.",
      "evidence": {
        "event": "mtls_handshake_verified",
        "peer": "127.0.0.1:50810",
        "cn": "penguin-sovereign-01",
        "role": "sovereign-crostini-client",
        "scopes": [
          "fleet:read",
          "health:read",
          "identity.status",
          "policy.read",
          "telemetry:write"
        ],
        "path": "/health",
        "method": "GET",
        "predates_policy_bundle_v2": false,
        "log_note": "Handshake log entry only. It does not include the per-request action signature, nonce or body hash, so it attests to the gateway's recorded handshake decision — not an independently verifiable action signature.",
        "cert_fingerprint_sha256": "60bbf417bbf23d3d13cdda7ed7eb2b8a48215085d9021d9905f26abe2f8868a7",
        "auth_method": "mtls_client_certificate",
        "action": "health.read",
        "policy_sequence": 2,
        "policy_hash": "9e9a95ec4eeba998964dc45aa5219cc344bbe1083413dad4b4804dffddf5ed6d"
      },
      "trust_anchor": false,
      "evidence_class": "real_evidence",
      "synthetic": false
    },
    {
      "id": "mtls-09",
      "ts": "2026-12-24T00:43:07.745715+00:00",
      "source": "mTLS gateway log",
      "type": "mtls_handshake",
      "actor": "penguin-sovereign-01",
      "role": "sovereign-crostini-client",
      "action": "GET /identity/status",
      "decision": "verified",
      "summary": "Recorded mTLS handshake verified for penguin-sovereign-01 on GET /identity/status.",
      "evidence": {
        "event": "mtls_handshake_verified",
        "peer": "127.0.0.1:50816",
        "cn": "penguin-sovereign-01",
        "role": "sovereign-crostini-client",
        "scopes": [
          "fleet:read",
          "health:read",
          "identity.status",
          "policy.read",
          "telemetry:write"
        ],
        "path": "/identity/status",
        "method": "GET",
        "predates_policy_bundle_v2": false,
        "log_note": "Handshake log entry only. It does not include the per-request action signature, nonce or body hash, so it attests to the gateway's recorded handshake decision — not an independently verifiable action signature.",
        "cert_fingerprint_sha256": "60bbf417bbf23d3d13cdda7ed7eb2b8a48215085d9021d9905f26abe2f8868a7",
        "auth_method": "mtls_client_certificate",
        "action": "identity.status",
        "policy_sequence": 2,
        "policy_hash": "9e9a95ec4eeba998964dc45aa5219cc344bbe1083413dad4b4804dffddf5ed6d"
      },
      "trust_anchor": false,
      "evidence_class": "real_evidence",
      "synthetic": false
    },
    {
      "id": "ghostlane-67a88992eb1e4ff2",
      "ts": "2026-12-19T03:26:04Z",
      "source": "GhostLane gateway ledger + GCP Pub/Sub",
      "type": "ghostlane_broadcast",
      "actor": "the-lord-sea",
      "role": "ghostlane-gateway",
      "action": "GHOST_LANE_TEST",
      "decision": "verified",
      "summary": "GhostLane broadcast GHOST_LANE_TEST block 67a88992eb1e4ff2: Ed25519 hardware proof verified over canonical data; 2 cloud event log record(s).",
      "evidence": {
        "block_id": "67a88992eb1e4ff2",
        "project": "the-lord-sea",
        "ghost_lane_ip": "127.0.0.1",
        "data": {
          "source": "pipeline-test",
          "ok": true
        },
        "hardware_proof": {
          "algorithm": "Ed25519+HMAC-SHA512",
          "hardware_type": "HARDWARE_ENCLAVE",
          "public_key": "095eea23a14728872d986bb223dc869b0221ae6e76501adc771a0b384cb212f5",
          "signature_prefix": "5ad716d4303d8b8f0deb47bed4691c8c",
          "signature_valid_over_canonical_data": true,
          "hmac_present": true,
          "note": "hardware_type is the local signer's self-reported label; the security receipt explicitly does not claim TPM/HSM-backed key custody."
        },
        "cloud_events": [
          {
            "ts": "2026-12-19T03:26:04Z",
            "topic": "sovereign-mesh-events",
            "schema": "pakeeza.ghostlane.event.v1",
            "event": "GHOST_LANE_TEST"
          },
          {
            "ts": "2026-12-19T03:26:07Z",
            "topic": "logging-topic",
            "schema": "pakeeza.ghostlane.audit.v1",
            "event": "GHOST_LANE_TEST"
          }
        ]
      },
      "trust_anchor": true,
      "evidence_class": "real_evidence",
      "synthetic": false
    },
    {
      "id": "ghostlane-a08ce4f2f1ec91f8",
      "ts": "2026-12-24T14:36:40Z",
      "source": "GhostLane gateway ledger + GCP Pub/Sub",
      "type": "ghostlane_broadcast",
      "actor": "the-lord-sea",
      "role": "ghostlane-gateway",
      "action": "GHOST_IP_SYNC",
      "decision": "verified",
      "summary": "GhostLane broadcast GHOST_IP_SYNC block a08ce4f2f1ec91f8: Ed25519 hardware proof verified over canonical data; 2 cloud event log record(s).",
      "evidence": {
        "block_id": "a08ce4f2f1ec91f8",
        "project": "the-lord-sea",
        "ghost_lane_ip": "10.0.0.100",
        "data": {
          "ghost_lane_ip": "10.0.0.100",
          "interface": "dummy0",
          "cidr": "10.0.0.100/32",
          "scope": "local+cloud",
          "project": "the-lord-sea",
          "host": "penguin"
        },
        "hardware_proof": {
          "algorithm": "Ed25519+HMAC-SHA512",
          "hardware_type": "HARDWARE_ENCLAVE",
          "public_key": "095eea23a14728872d986bb223dc869b0221ae6e76501adc771a0b384cb212f5",
          "signature_prefix": "87f2a670df9b02f81a3cbe495e76a8da",
          "signature_valid_over_canonical_data": true,
          "hmac_present": true,
          "note": "hardware_type is the local signer's self-reported label; the security receipt explicitly does not claim TPM/HSM-backed key custody."
        },
        "cloud_events": [
          {
            "ts": "2026-12-24T14:36:40Z",
            "topic": "sovereign-mesh-events",
            "schema": "pakeeza.ghostlane.event.v1",
            "event": "GHOST_IP_SYNC"
          },
          {
            "ts": "2026-12-24T14:36:53Z",
            "topic": "logging-topic",
            "schema": "pakeeza.ghostlane.audit.v1",
            "event": "GHOST_IP_SYNC"
          }
        ]
      },
      "trust_anchor": true,
      "evidence_class": "real_evidence",
      "synthetic": false
    },
    {
      "id": "depin-mysterium-01",
      "ts": "2026-12-19T03:32:57Z",
      "source": "Mysterium / DePIN node monitor → ledger + Pub/Sub",
      "type": "depin_node_status",
      "actor": "penguin",
      "role": "depin-node",
      "action": "DEPIN_MYSTERIUM_STATUS",
      "decision": "warning",
      "summary": "DePIN node monitor recorded overall_status=DEGRADED in ledger status record 1 of 6; TequilAPI reachable=False, mysterium service active=False.",
      "evidence": {
        "overall_status": "DEGRADED",
        "ledger_record_index": 1,
        "ledger_records_total": 6,
        "host": "penguin",
        "mysterium_service": {
          "service": "mysterium-node.service",
          "is_active": false,
          "active_raw": "inactive",
          "result": "success",
          "execmainstatus": "0",
          "activestate": "inactive",
          "substate": "dead"
        },
        "myst_cli": {
          "available": false,
          "identities": []
        },
        "tequilapi": {
          "checked": true,
          "ok": false,
          "error": "curl: (7) Failed to connect to 127.0.0.1 port 4050 after 0 ms: Could not connect to server"
        },
        "schema": "pakeeza.depin.mysterium.v1",
        "note": "Node health signal; not an authorization event and not a signed per-action proof."
      },
      "trust_anchor": false,
      "evidence_class": "real_evidence",
      "synthetic": false
    },
    {
      "id": "depin-mysterium-02",
      "ts": "2026-12-19T03:32:59Z",
      "source": "Mysterium / DePIN node monitor → ledger + Pub/Sub",
      "type": "depin_node_status",
      "actor": "penguin",
      "role": "depin-node",
      "action": "DEPIN_MYSTERIUM_STATUS",
      "decision": "warning",
      "summary": "DePIN node monitor recorded overall_status=DEGRADED in ledger status record 2 of 6; TequilAPI reachable=False, mysterium service active=False.",
      "evidence": {
        "overall_status": "DEGRADED",
        "ledger_record_index": 2,
        "ledger_records_total": 6,
        "host": "penguin",
        "mysterium_service": {
          "service": "mysterium-node.service",
          "is_active": false,
          "active_raw": "inactive",
          "result": "success",
          "execmainstatus": "0",
          "activestate": "inactive",
          "substate": "dead"
        },
        "myst_cli": {
          "available": false,
          "identities": []
        },
        "tequilapi": {
          "checked": true,
          "ok": false,
          "error": "curl: (7) Failed to connect to 127.0.0.1 port 4050 after 0 ms: Could not connect to server"
        },
        "schema": "pakeeza.depin.mysterium.v1",
        "note": "Node health signal; not an authorization event and not a signed per-action proof."
      },
      "trust_anchor": false,
      "evidence_class": "real_evidence",
      "synthetic": false
    },
    {
      "id": "depin-mysterium-03",
      "ts": "2026-12-19T03:33:31Z",
      "source": "Mysterium / DePIN node monitor → ledger + Pub/Sub",
      "type": "depin_node_status",
      "actor": "penguin",
      "role": "depin-node",
      "action": "DEPIN_MYSTERIUM_STATUS",
      "decision": "warning",
      "summary": "DePIN node monitor recorded overall_status=DEGRADED in ledger status record 3 of 6; TequilAPI reachable=False, mysterium service active=False.",
      "evidence": {
        "overall_status": "DEGRADED",
        "ledger_record_index": 3,
        "ledger_records_total": 6,
        "host": "penguin",
        "mysterium_service": {
          "service": "mysterium-node.service",
          "is_active": false,
          "active_raw": "inactive",
          "result": "success",
          "execmainstatus": "0",
          "activestate": "inactive",
          "substate": "dead"
        },
        "myst_cli": {
          "available": false,
          "identities": []
        },
        "tequilapi": {
          "checked": true,
          "ok": false,
          "error": "curl: (7) Failed to connect to 127.0.0.1 port 4050 after 0 ms: Could not connect to server"
        },
        "schema": "pakeeza.depin.mysterium.v1",
        "note": "Node health signal; not an authorization event and not a signed per-action proof."
      },
      "trust_anchor": false,
      "evidence_class": "real_evidence",
      "synthetic": false
    },
    {
      "id": "depin-mysterium-04",
      "ts": "2026-12-19T03:34:02Z",
      "source": "Mysterium / DePIN node monitor → ledger + Pub/Sub",
      "type": "depin_node_status",
      "actor": "penguin",
      "role": "depin-node",
      "action": "DEPIN_MYSTERIUM_STATUS",
      "decision": "warning",
      "summary": "DePIN node monitor recorded overall_status=DEGRADED in ledger status record 4 of 6; TequilAPI reachable=False, mysterium service active=False.",
      "evidence": {
        "overall_status": "DEGRADED",
        "ledger_record_index": 4,
        "ledger_records_total": 6,
        "host": "penguin",
        "mysterium_service": {
          "service": "mysterium-node.service",
          "is_active": false,
          "active_raw": "inactive",
          "result": "success",
          "execmainstatus": "0",
          "activestate": "inactive",
          "substate": "dead"
        },
        "myst_cli": {
          "available": false,
          "identities": []
        },
        "tequilapi": {
          "checked": true,
          "ok": false,
          "error": "curl: (7) Failed to connect to 127.0.0.1 port 4050 after 0 ms: Could not connect to server"
        },
        "schema": "pakeeza.depin.mysterium.v1",
        "note": "Node health signal; not an authorization event and not a signed per-action proof."
      },
      "trust_anchor": false,
      "evidence_class": "real_evidence",
      "synthetic": false
    },
    {
      "id": "depin-mysterium-05",
      "ts": "2026-12-19T03:34:42Z",
      "source": "Mysterium / DePIN node monitor → ledger + Pub/Sub",
      "type": "depin_node_status",
      "actor": "penguin",
      "role": "depin-node",
      "action": "DEPIN_MYSTERIUM_STATUS",
      "decision": "warning",
      "summary": "DePIN node monitor recorded overall_status=DEGRADED in ledger status record 5 of 6; TequilAPI reachable=False, mysterium service active=False.",
      "evidence": {
        "overall_status": "DEGRADED",
        "ledger_record_index": 5,
        "ledger_records_total": 6,
        "host": "penguin",
        "mysterium_service": {
          "service": "mysterium-node.service",
          "is_active": false,
          "active_raw": "inactive",
          "result": "success",
          "execmainstatus": "0",
          "activestate": "inactive",
          "substate": "dead"
        },
        "myst_cli": {
          "available": false,
          "identities": []
        },
        "tequilapi": {
          "checked": true,
          "ok": false,
          "error": "curl: (7) Failed to connect to 127.0.0.1 port 4050 after 0 ms: Could not connect to server"
        },
        "schema": "pakeeza.depin.mysterium.v1",
        "note": "Node health signal; not an authorization event and not a signed per-action proof."
      },
      "trust_anchor": false,
      "evidence_class": "real_evidence",
      "synthetic": false
    },
    {
      "id": "depin-mysterium-06",
      "ts": "2026-12-19T19:48:36Z",
      "source": "Mysterium / DePIN node monitor → ledger + Pub/Sub",
      "type": "depin_node_status",
      "actor": "penguin",
      "role": "depin-node",
      "action": "DEPIN_MYSTERIUM_STATUS",
      "decision": "warning",
      "summary": "DePIN node monitor recorded overall_status=DEGRADED in ledger status record 6 of 6; TequilAPI reachable=False, mysterium service active=False.",
      "evidence": {
        "overall_status": "DEGRADED",
        "ledger_record_index": 6,
        "ledger_records_total": 6,
        "host": "penguin",
        "mysterium_service": {
          "service": "mysterium-node.service",
          "is_active": false,
          "active_raw": "inactive",
          "result": "success",
          "execmainstatus": "0",
          "activestate": "inactive",
          "substate": "dead"
        },
        "myst_cli": {
          "available": false,
          "identities": []
        },
        "tequilapi": {
          "checked": true,
          "ok": false,
          "error": "curl: (7) Failed to connect to 127.0.0.1 port 4050 after 0 ms: Could not connect to server"
        },
        "schema": "pakeeza.depin.mysterium.v1",
        "note": "Node health signal; not an authorization event and not a signed per-action proof."
      },
      "trust_anchor": false,
      "evidence_class": "real_evidence",
      "synthetic": false
    },
    {
      "id": "chrome-extension-01",
      "ts": "2026-12-18T12:41:40Z",
      "source": "Chrome Reporting (Admin console → Pub/Sub Id_topic-sub)",
      "type": "network_signal",
      "actor": "5CD227324Z",
      "role": "managed-chromeos-host",
      "action": "browser.extension.update",
      "decision": "warning",
      "summary": "Chrome Reporting recorded Free VPN for Chrome - VPN Proxy VeePN update (v6.0.2, CHROME_WEBSTORE) on managed ChromeOS host 5CD227324Z (user info@fancythreadshouse.com) — context signal only, not a Pakeeza trust anchor.",
      "evidence": {
        "event": "browserExtensionInstallEvent",
        "time": "2026-12-18T12:41:40Z",
        "extensionName": "Free VPN for Chrome - VPN Proxy VeePN",
        "extensionVersion": "6.0.2",
        "extensionAction": "UPDATE",
        "extensionSource": "CHROME_WEBSTORE",
        "extensionId": "majdfhpaihoncoakbjgbdhglocklcgno",
        "extensionDescription": "Fast, ultra secure, and easy to use VPN service to protect your privacy online. Enjoy Unlimited Traffic and Bandwidth!",
        "deviceName": "5CD227324Z",
        "deviceId": "5346c4a4-8172-4e7b-81a6-a3332273c11f",
        "directoryDeviceId": "",
        "deviceUser": "info@fancythreadshouse.com",
        "osPlatform": "ChromeOS",
        "osVersion": "16868.39.0",
        "browserVersion": "158.0.8127.135",
        "remoteIp": "151.123.254.0",
        "trust_anchor": false,
        "note": "Chrome Reporting telemetry from the ChromeOS host enrolled to info@fancythreadshouse.com; context only. Pakeeza does not use ChromeOS management or MDM as an authorization trust anchor, and the separate Linux Google Chrome inside Crostini is not covered by ChromeOS policy."
      },
      "trust_anchor": false,
      "evidence_class": "real_evidence",
      "synthetic": false
    },
    {
      "id": "chrome-extension-02",
      "ts": "2026-12-21T00:25:37Z",
      "source": "Chrome Reporting (Admin console → Pub/Sub Id_topic-sub)",
      "type": "network_signal",
      "actor": "5CD227324Z",
      "role": "managed-chromeos-host",
      "action": "browser.extension.install",
      "decision": "warning",
      "summary": "Chrome Reporting recorded MetaMask install (v13.61.1, CHROME_WEBSTORE) on managed ChromeOS host 5CD227324Z (user info@fancythreadshouse.com) — context signal only, not a Pakeeza trust anchor.",
      "evidence": {
        "event": "browserExtensionInstallEvent",
        "time": "2026-12-21T00:25:37Z",
        "extensionName": "MetaMask",
        "extensionVersion": "13.61.1",
        "extensionAction": "INSTALL",
        "extensionSource": "CHROME_WEBSTORE",
        "extensionId": "nkbihfbeogaeaoehlefnkodbefgpgknn",
        "extensionDescription": "The world's most trusted crypto wallet",
        "deviceName": "5CD227324Z",
        "deviceId": "5346c4a4-8172-4e7b-81a6-a3332273c11f",
        "directoryDeviceId": "",
        "deviceUser": "info@fancythreadshouse.com",
        "osPlatform": "ChromeOS",
        "osVersion": "16868.39.0",
        "browserVersion": "158.0.8127.135",
        "remoteIp": "151.123.247.124",
        "trust_anchor": false,
        "note": "Chrome Reporting telemetry from the ChromeOS host enrolled to info@fancythreadshouse.com; context only. Pakeeza does not use ChromeOS management or MDM as an authorization trust anchor, and the separate Linux Google Chrome inside Crostini is not covered by ChromeOS policy."
      },
      "trust_anchor": false,
      "evidence_class": "real_evidence",
      "synthetic": false
    },
    {
      "id": "chrome-extension-03",
      "ts": "2026-12-22T16:06:35Z",
      "source": "Chrome Reporting (Admin console → Pub/Sub Id_topic-sub)",
      "type": "network_signal",
      "actor": "5CD227324Z",
      "role": "managed-chromeos-host",
      "action": "browser.extension.install",
      "decision": "warning",
      "summary": "Chrome Reporting recorded Google Keep Chrome Extension install (v4.26501.600.1, CHROME_WEBSTORE) on managed ChromeOS host 5CD227324Z (user info@fancythreadshouse.com) — context signal only, not a Pakeeza trust anchor.",
      "evidence": {
        "event": "browserExtensionInstallEvent",
        "time": "2026-12-22T16:06:35Z",
        "extensionName": "Google Keep Chrome Extension",
        "extensionVersion": "4.26501.600.1",
        "extensionAction": "INSTALL",
        "extensionSource": "CHROME_WEBSTORE",
        "extensionId": "lpcaedmchfhocbbapmcbpinfpgnhiddi",
        "extensionDescription": "Save to Google Keep in a single click!",
        "deviceName": "5CD227324Z",
        "deviceId": "5346c4a4-8172-4e7b-81a6-a3332273c11f",
        "directoryDeviceId": "",
        "deviceUser": "info@fancythreadshouse.com",
        "osPlatform": "ChromeOS",
        "osVersion": "16868.39.0",
        "browserVersion": "158.0.8127.135",
        "remoteIp": "151.123.247.7",
        "trust_anchor": false,
        "note": "Chrome Reporting telemetry from the ChromeOS host enrolled to info@fancythreadshouse.com; context only. Pakeeza does not use ChromeOS management or MDM as an authorization trust anchor, and the separate Linux Google Chrome inside Crostini is not covered by ChromeOS policy."
      },
      "trust_anchor": false,
      "evidence_class": "real_evidence",
      "synthetic": false
    },
    {
      "id": "chrome-bad-navigation-01",
      "ts": "2026-12-19T03:14:34Z",
      "source": "Chrome Reporting (Admin console → Pub/Sub Id_topic-sub)",
      "type": "network_signal",
      "actor": "5CD227324Z",
      "role": "managed-chromeos-host",
      "action": "browser.bad_navigation",
      "decision": "warning",
      "summary": "Chrome Reporting badNavigationEvent to https://127.0.0.1:8001/ with SSL_ERROR (result EVENT_RESULT_WARNED) on managed ChromeOS host 5CD227324Z — local mTLS gateway with a self-signed cert not trusted by the browser; context signal only, not a Pakeeza trust anchor.",
      "evidence": {
        "event": "badNavigationEvent",
        "time": "2026-12-19T03:14:34Z",
        "url": "https://127.0.0.1:8001/",
        "reason": "SSL_ERROR",
        "result": "EVENT_RESULT_WARNED",
        "remoteIp": "151.123.254.17",
        "deviceName": "5CD227324Z",
        "deviceId": "5346c4a4-8172-4e7b-81a6-a3332273c11f",
        "deviceUser": "info@fancythreadshouse.com",
        "osPlatform": "ChromeOS",
        "osVersion": "16868.39.0",
        "browserVersion": "158.0.8127.135",
        "trust_anchor": false,
        "note": "Chrome Reporting telemetry from the ChromeOS host enrolled to info@fancythreadshouse.com; context only, not an authorization event. The separate Linux Google Chrome inside Crostini is not managed by ChromeOS policy."
      },
      "trust_anchor": false,
      "evidence_class": "real_evidence",
      "synthetic": false
    },
    {
      "id": "chrome-bad-navigation-02",
      "ts": "2026-12-19T03:14:47Z",
      "source": "Chrome Reporting (Admin console → Pub/Sub Id_topic-sub)",
      "type": "network_signal",
      "actor": "5CD227324Z",
      "role": "managed-chromeos-host",
      "action": "browser.bad_navigation",
      "decision": "warning",
      "summary": "Chrome Reporting badNavigationEvent to https://127.0.0.1:8001/ with SSL_ERROR (result EVENT_RESULT_WARNED) on managed ChromeOS host 5CD227324Z — local mTLS gateway with a self-signed cert not trusted by the browser; context signal only, not a Pakeeza trust anchor.",
      "evidence": {
        "event": "badNavigationEvent",
        "time": "2026-12-19T03:14:47Z",
        "url": "https://127.0.0.1:8001/",
        "reason": "SSL_ERROR",
        "result": "EVENT_RESULT_WARNED",
        "remoteIp": "151.123.254.17",
        "deviceName": "5CD227324Z",
        "deviceId": "5346c4a4-8172-4e7b-81a6-a3332273c11f",
        "deviceUser": "info@fancythreadshouse.com",
        "osPlatform": "ChromeOS",
        "osVersion": "16868.39.0",
        "browserVersion": "158.0.8127.135",
        "trust_anchor": false,
        "note": "Chrome Reporting telemetry from the ChromeOS host enrolled to info@fancythreadshouse.com; context only, not an authorization event. The separate Linux Google Chrome inside Crostini is not managed by ChromeOS policy."
      },
      "trust_anchor": false,
      "evidence_class": "real_evidence",
      "synthetic": false
    },
    {
      "id": "chrome-bad-navigation-03",
      "ts": "2026-12-19T03:15:03Z",
      "source": "Chrome Reporting (Admin console → Pub/Sub Id_topic-sub)",
      "type": "network_signal",
      "actor": "5CD227324Z",
      "role": "managed-chromeos-host",
      "action": "browser.bad_navigation",
      "decision": "warning",
      "summary": "Chrome Reporting badNavigationEvent to https://127.0.0.1:8001/ with SSL_ERROR (result EVENT_RESULT_BYPASSED) on managed ChromeOS host 5CD227324Z — local mTLS gateway with a self-signed cert not trusted by the browser; context signal only, not a Pakeeza trust anchor.",
      "evidence": {
        "event": "badNavigationEvent",
        "time": "2026-12-19T03:15:03Z",
        "url": "https://127.0.0.1:8001/",
        "reason": "SSL_ERROR",
        "result": "EVENT_RESULT_BYPASSED",
        "remoteIp": "151.123.254.17",
        "deviceName": "5CD227324Z",
        "deviceId": "5346c4a4-8172-4e7b-81a6-a3332273c11f",
        "deviceUser": "info@fancythreadshouse.com",
        "osPlatform": "ChromeOS",
        "osVersion": "16868.39.0",
        "browserVersion": "158.0.8127.135",
        "trust_anchor": false,
        "note": "Chrome Reporting telemetry from the ChromeOS host enrolled to info@fancythreadshouse.com; context only, not an authorization event. The separate Linux Google Chrome inside Crostini is not managed by ChromeOS policy."
      },
      "trust_anchor": false,
      "evidence_class": "real_evidence",
      "synthetic": false
    },
    {
      "id": "tls-proof-20261217-173308",
      "ts": "2026-12-17T12:33:08Z",
      "source": "SSH-signed TLS crypto proof (the-lord-sea-ops)",
      "type": "crypto_proof",
      "actor": "penguin",
      "role": "ops-host",
      "action": "tls.crypto_proof",
      "decision": "verified",
      "summary": "TLS crypto proof 20261217-173308 for host penguin (domain-free managed device config): canonical SHA-256 matches, SSH Ed25519 signature verified for key fingerprint SHA256:piolhTCUrfrCOT9umNOwU0GNGDb/gA8TxyCpjI4oadk.",
      "evidence": {
        "type": "tls.crypto_proof",
        "ts": "2026-12-17T12:33:08Z",
        "host": "penguin",
        "user": "faysaljahangir666",
        "project": "the-lord-sea",
        "account": "info@fancythreadshouse.com",
        "key_fingerprint": "SHA256:piolhTCUrfrCOT9umNOwU0GNGDb/gA8TxyCpjI4oadk",
        "note": "domain-free managed device config",
        "sha256": "ed1f4fa75b51eddb02209bfc67d7352d6393e087562f4d549428e8ebde07ca14",
        "canonical_sha256_recomputed": "ed1f4fa75b51eddb02209bfc67d7352d6393e087562f4d549428e8ebde07ca14",
        "canonical_sha256_matches": true,
        "signature_file": "proof-20261217-173308.json.sig",
        "signature_verified": true,
        "signature_detail": "Good \"tls-proof\" signature for info@fancythreadshouse.com with ED25519 key SHA256:piolhTCUrfrCOT9umNOwU0GNGDb/gA8TxyCpjI4oadk",
        "signature_note": "SSH signature (ssh-keygen -Y verify, namespace tls-proof) checked at dataset build time against ~/.ssh/allowed_signers; the signature blob is not embedded in the pack."
      },
      "trust_anchor": true,
      "evidence_class": "real_evidence",
      "synthetic": false
    },
    {
      "id": "tls-proof-20261217-224116",
      "ts": "2026-12-17T17:41:16Z",
      "source": "SSH-signed TLS crypto proof (the-lord-sea-ops)",
      "type": "crypto_proof",
      "actor": "penguin",
      "role": "ops-host",
      "action": "tls.crypto_proof",
      "decision": "warning",
      "summary": "TLS crypto proof 20261217-224116 for host penguin (State verification check 20261217): canonical SHA-256 matches, SSH Ed25519 signature NOT verified for key fingerprint SHA256:piolhTCUrfrCOT9umNOwU0GNGDb/gA8TxyCpjI4oadk.",
      "evidence": {
        "type": "tls.crypto_proof",
        "ts": "2026-12-17T17:41:16Z",
        "host": "penguin",
        "user": "faysaljahangir666",
        "project": "the-lord-sea",
        "account": "info@fancythreadshouse.com",
        "key_fingerprint": "SHA256:piolhTCUrfrCOT9umNOwU0GNGDb/gA8TxyCpjI4oadk",
        "note": "State verification check 20261217",
        "sha256": "527879333fff87f3d35ff5e9dac92f0d6abf687ef6fcb79903eff17afae8bd73",
        "canonical_sha256_recomputed": "527879333fff87f3d35ff5e9dac92f0d6abf687ef6fcb79903eff17afae8bd73",
        "canonical_sha256_matches": true,
        "signature_file": "proof-20261217-224116.json.sig",
        "signature_verified": false,
        "signature_detail": "Could not verify signature.",
        "signature_note": "SSH signature (ssh-keygen -Y verify, namespace tls-proof) checked at dataset build time against ~/.ssh/allowed_signers; the signature blob is not embedded in the pack."
      },
      "trust_anchor": false,
      "evidence_class": "real_evidence",
      "synthetic": false
    },
    {
      "id": "tls-proof-20261217-224652",
      "ts": "2026-12-17T17:46:52Z",
      "source": "SSH-signed TLS crypto proof (the-lord-sea-ops)",
      "type": "crypto_proof",
      "actor": "penguin",
      "role": "ops-host",
      "action": "tls.crypto_proof",
      "decision": "verified",
      "summary": "TLS crypto proof 20261217-224652 for host penguin (State verification check 20261217): canonical SHA-256 matches, SSH Ed25519 signature verified for key fingerprint SHA256:piolhTCUrfrCOT9umNOwU0GNGDb/gA8TxyCpjI4oadk.",
      "evidence": {
        "type": "tls.crypto_proof",
        "ts": "2026-12-17T17:46:52Z",
        "host": "penguin",
        "user": "faysaljahangir666",
        "project": "the-lord-sea",
        "account": "info@fancythreadshouse.com",
        "key_fingerprint": "SHA256:piolhTCUrfrCOT9umNOwU0GNGDb/gA8TxyCpjI4oadk",
        "note": "State verification check 20261217",
        "sha256": "8c650a690b1b23789e58bb989d96af4e547be4cb8d2a6c734161d7e54c22417d",
        "canonical_sha256_recomputed": "8c650a690b1b23789e58bb989d96af4e547be4cb8d2a6c734161d7e54c22417d",
        "canonical_sha256_matches": true,
        "signature_file": "proof-20261217-224652.json.sig",
        "signature_verified": true,
        "signature_detail": "Good \"tls-proof\" signature for info@fancythreadshouse.com with ED25519 key SHA256:piolhTCUrfrCOT9umNOwU0GNGDb/gA8TxyCpjI4oadk",
        "signature_note": "SSH signature (ssh-keygen -Y verify, namespace tls-proof) checked at dataset build time against ~/.ssh/allowed_signers; the signature blob is not embedded in the pack."
      },
      "trust_anchor": true,
      "evidence_class": "real_evidence",
      "synthetic": false
    },
    {
      "id": "tls-proof-20261217-225156",
      "ts": "2026-12-17T17:51:56Z",
      "source": "SSH-signed TLS crypto proof (the-lord-sea-ops)",
      "type": "crypto_proof",
      "actor": "penguin",
      "role": "ops-host",
      "action": "tls.crypto_proof",
      "decision": "verified",
      "summary": "TLS crypto proof 20261217-225156 for host penguin (Hardening review 20261217): canonical SHA-256 matches, SSH Ed25519 signature verified for key fingerprint SHA256:piolhTCUrfrCOT9umNOwU0GNGDb/gA8TxyCpjI4oadk.",
      "evidence": {
        "type": "tls.crypto_proof",
        "ts": "2026-12-17T17:51:56Z",
        "host": "penguin",
        "user": "faysaljahangir666",
        "project": "the-lord-sea",
        "account": "info@fancythreadshouse.com",
        "key_fingerprint": "SHA256:piolhTCUrfrCOT9umNOwU0GNGDb/gA8TxyCpjI4oadk",
        "note": "Hardening review 20261217",
        "sha256": "6dee4ef6c6f1c2652a5be1e64052dc4e582eb33d3ec694cb5c5163924fd4345d",
        "canonical_sha256_recomputed": "6dee4ef6c6f1c2652a5be1e64052dc4e582eb33d3ec694cb5c5163924fd4345d",
        "canonical_sha256_matches": true,
        "signature_file": "proof-20261217-225156.json.sig",
        "signature_verified": true,
        "signature_detail": "Good \"tls-proof\" signature for info@fancythreadshouse.com with ED25519 key SHA256:piolhTCUrfrCOT9umNOwU0GNGDb/gA8TxyCpjI4oadk",
        "signature_note": "SSH signature (ssh-keygen -Y verify, namespace tls-proof) checked at dataset build time against ~/.ssh/allowed_signers; the signature blob is not embedded in the pack."
      },
      "trust_anchor": true,
      "evidence_class": "real_evidence",
      "synthetic": false
    },
    {
      "id": "tls-proof-20261218-071704",
      "ts": "2026-12-18T02:17:04Z",
      "source": "SSH-signed TLS crypto proof (the-lord-sea-ops)",
      "type": "crypto_proof",
      "actor": "penguin",
      "role": "ops-host",
      "action": "tls.crypto_proof",
      "decision": "verified",
      "summary": "TLS crypto proof 20261218-071704 for host penguin (Key 19e43474f84ac8500e0e476606639c13acdd55c2 disabled): canonical SHA-256 matches, SSH Ed25519 signature verified for key fingerprint SHA256:piolhTCUrfrCOT9umNOwU0GNGDb/gA8TxyCpjI4oadk.",
      "evidence": {
        "type": "tls.crypto_proof",
        "ts": "2026-12-18T02:17:04Z",
        "host": "penguin",
        "user": "faysaljahangir666",
        "project": "the-lord-sea",
        "account": "info@fancythreadshouse.com",
        "key_fingerprint": "SHA256:piolhTCUrfrCOT9umNOwU0GNGDb/gA8TxyCpjI4oadk",
        "note": "Key 19e43474f84ac8500e0e476606639c13acdd55c2 disabled",
        "sha256": "9641f4313fe02ca092c989ae9f3c9621e52d943dc965768b41ebfcb50ea33e7e",
        "canonical_sha256_recomputed": "9641f4313fe02ca092c989ae9f3c9621e52d943dc965768b41ebfcb50ea33e7e",
        "canonical_sha256_matches": true,
        "signature_file": "proof-20261218-071704.json.sig",
        "signature_verified": true,
        "signature_detail": "Good \"tls-proof\" signature for info@fancythreadshouse.com with ED25519 key SHA256:piolhTCUrfrCOT9umNOwU0GNGDb/gA8TxyCpjI4oadk",
        "signature_note": "SSH signature (ssh-keygen -Y verify, namespace tls-proof) checked at dataset build time against ~/.ssh/allowed_signers; the signature blob is not embedded in the pack."
      },
      "trust_anchor": true,
      "evidence_class": "real_evidence",
      "synthetic": false
    },
    {
      "id": "tls-proof-20261218-073532",
      "ts": "2026-12-18T02:35:32Z",
      "source": "SSH-signed TLS crypto proof (the-lord-sea-ops)",
      "type": "crypto_proof",
      "actor": "penguin",
      "role": "ops-host",
      "action": "tls.crypto_proof",
      "decision": "verified",
      "summary": "TLS crypto proof 20261218-073532 for host penguin (Web3 scan inventory: 38 0x candidates (4 shared, 34 cloudshell-only), 151 categorized CS files): canonical SHA-256 matches, SSH Ed25519 signature verified for key fingerprint SHA256:piolhTCUrfrCOT9umNOwU0GNGDb/gA8TxyCpjI4oadk.",
      "evidence": {
        "type": "tls.crypto_proof",
        "ts": "2026-12-18T02:35:32Z",
        "host": "penguin",
        "user": "faysaljahangir666",
        "project": "the-lord-sea",
        "account": "info@fancythreadshouse.com",
        "key_fingerprint": "SHA256:piolhTCUrfrCOT9umNOwU0GNGDb/gA8TxyCpjI4oadk",
        "note": "Web3 scan inventory: 38 0x candidates (4 shared, 34 cloudshell-only), 151 categorized CS files",
        "sha256": "7700b7df76b9cc086f4b6ece372b36b0d38c8b8a7ab8fe769c55a3f47461ad68",
        "canonical_sha256_recomputed": "7700b7df76b9cc086f4b6ece372b36b0d38c8b8a7ab8fe769c55a3f47461ad68",
        "canonical_sha256_matches": true,
        "signature_file": "proof-20261218-073532.json.sig",
        "signature_verified": true,
        "signature_detail": "Good \"tls-proof\" signature for info@fancythreadshouse.com with ED25519 key SHA256:piolhTCUrfrCOT9umNOwU0GNGDb/gA8TxyCpjI4oadk",
        "signature_note": "SSH signature (ssh-keygen -Y verify, namespace tls-proof) checked at dataset build time against ~/.ssh/allowed_signers; the signature blob is not embedded in the pack."
      },
      "trust_anchor": true,
      "evidence_class": "real_evidence",
      "synthetic": false
    },
    {
      "id": "tls-proof-20261218-074933",
      "ts": "2026-12-18T02:49:33Z",
      "source": "SSH-signed TLS crypto proof (the-lord-sea-ops)",
      "type": "crypto_proof",
      "actor": "penguin",
      "role": "ops-host",
      "action": "tls.crypto_proof",
      "decision": "verified",
      "summary": "TLS crypto proof 20261218-074933 for host penguin (Cloud Shell scrub: 50/51 files redacted (firebase_proofs.py:1641 pending check), MASTER_PROOF_VAULT.jsonl 952222 lines valid (bad=0), corrupt/stubs quarantined): canonical SHA-256 matches, SSH Ed25519 signature verified for key fingerprint SHA256:piolhTCUrfrCOT9umNOwU0GNGDb/gA8TxyCpjI4oadk.",
      "evidence": {
        "type": "tls.crypto_proof",
        "ts": "2026-12-18T02:49:33Z",
        "host": "penguin",
        "user": "faysaljahangir666",
        "project": "the-lord-sea",
        "account": "info@fancythreadshouse.com",
        "key_fingerprint": "SHA256:piolhTCUrfrCOT9umNOwU0GNGDb/gA8TxyCpjI4oadk",
        "note": "Cloud Shell scrub: 50/51 files redacted (firebase_proofs.py:1641 pending check), MASTER_PROOF_VAULT.jsonl 952222 lines valid (bad=0), corrupt/stubs quarantined",
        "sha256": "276877867d9c72eca8a8e7ac50d819a6b53a9733476aed5c24294eeaba03993e",
        "canonical_sha256_recomputed": "276877867d9c72eca8a8e7ac50d819a6b53a9733476aed5c24294eeaba03993e",
        "canonical_sha256_matches": true,
        "signature_file": "proof-20261218-074933.json.sig",
        "signature_verified": true,
        "signature_detail": "Good \"tls-proof\" signature for info@fancythreadshouse.com with ED25519 key SHA256:piolhTCUrfrCOT9umNOwU0GNGDb/gA8TxyCpjI4oadk",
        "signature_note": "SSH signature (ssh-keygen -Y verify, namespace tls-proof) checked at dataset build time against ~/.ssh/allowed_signers; the signature blob is not embedded in the pack."
      },
      "trust_anchor": true,
      "evidence_class": "real_evidence",
      "synthetic": false
    }
  ],
  "context": {
    "chrome_reporting_snapshot": {
      "deviceName": "5CD227324Z",
      "deviceUser": "info@fancythreadshouse.com",
      "enrollmentDomain": "info@fancythreadshouse.com",
      "directoryDeviceId": "",
      "osPlatform": "ChromeOS",
      "osVersion": "16868.39.0",
      "browserVersion": "158.0.8127.135",
      "remoteIps": [
        "151.123.247.7",
        "151.123.247.124",
        "151.123.254.0",
        "151.123.254.17"
      ],
      "hostLanIp": "192.168.100.30",
      "crostiniContainerIp": "100.115.92.26",
      "managementNote": "Chrome Reporting context is from the managed ChromeOS host 5CD227324Z enrolled to info@fancythreadshouse.com. An empty directoryDeviceId in these event payloads does not mean the host is unmanaged. The unmanaged layer is the separate Linux Google Chrome inside Crostini, which is outside ChromeOS policy; neither layer is used as a Pakeeza trust anchor."
    },
    "chromeos_endpoint": {
      "source": "data/governance/endpoint-telemetry-5CD227324Z.json",
      "available": true,
      "displayName": "5CD227324Z",
      "serialNumber": "5CD227324Z",
      "deviceManufacturer": "Google",
      "deviceModel": "drawman",
      "os": "ChromeOS",
      "osVersion": "16868.42.0",
      "browserVersion": "158.0.8127.138",
      "enrollmentDomain": "info@fancythreadshouse.com",
      "affiliationIds": [
        "C01perzk8"
      ],
      "profileAffiliationIds": [
        "C01perzk8"
      ],
      "diskEncrypted": 2,
      "screenLockSecured": 2,
      "allowScreenLock": true,
      "safeBrowsingProtectionLevel": 2,
      "siteIsolationEnabled": true,
      "builtInDnsClientEnabled": true,
      "realtimeUrlCheckMode": 0,
      "passwordProtectionWarningTrigger": 0,
      "used_as_trust_anchor": false,
      "note": "ChromeOS host endpoint telemetry records the host is enrolled to info@fancythreadshouse.com. This is context only and is NOT used as a Pakeeza authorization trust anchor. The separate Linux Google Chrome inside Crostini is the unmanaged layer and does not inherit ChromeOS policy. Pakeeza identity remains the local Pakeeza CA client certificate, signed policy bundle, ledger anchor and per-action signatures; no TPM/hardware-backed custody claim is made."
    },
    "chromeos_cryptohome_tpm": {
      "source": "data/governance/cryptohome-tpm-5CD227324Z.txt",
      "available": true,
      "mounted": true,
      "tpm_ready": true,
      "tpm_enabled": true,
      "tpm_owned": true,
      "pkcs11_tpm_token_ready": true,
      "has_reset_lock_permissions": true,
      "crypto_tpm_token_ready": true,
      "cryptohome_recovery": "active",
      "used_as_trust_anchor": false,
      "note": "ChromeOS host Cryptohome/TPM readiness telemetry only. TpmIsReady/TpmIsOwned describe the ChromeOS host, not Pakeeza key custody. Pakeeza continues to set hardware_backed_claim=false and does not use this readiness as an authorization trust anchor."
    },
    "ghostlane": {
      "ghost_lane_ip": "10.0.0.100",
      "interface": "dummy0",
      "cidr": "10.0.0.100/32",
      "project": "the-lord-sea"
    },
    "chrome_reporting_connector": {
      "source": "Chrome Admin console — Browser Management → Connectors (participant-reported console view)",
      "organization": "Faysal's Team",
      "provider": "Google Cloud Pub/Sub reporting connector",
      "configuration_id": "D7D80D3A-4AA4-46BF-8A48-B7B1B703EFCD",
      "topic_full_path": "projects/the-lord-sea/topics/Id_topic",
      "subscription_used_for_ingest": "Id_topic-sub",
      "connected_org_units": 1,
      "organizational_units": [
        "Faysal's Team",
        "Browser Management",
        "info Testing OU",
        "Child OU"
      ],
      "inheritance": "Browser Management: locally applied (Some allowed); info Testing OU and Child OU: inherited from Faysal's Team (Some allowed)",
      "other_connector": "Google Certificate Authority — connected to 1 org unit (see context.chrome_certificate_authority_connector)",
      "note": "Connector metadata confirms where the Chrome Reporting context events came from. Both connectors are context only; neither is used as a Pakeeza authorization trust anchor."
    },
    "chrome_certificate_authority_connector": {
      "source": "Chrome Admin console — Browser Management → Connectors → Google Certificate Authority (participant-reported console view)",
      "provider": "Google Certificate Authority",
      "configuration_id": "6db013fb-4766-4eb3-a1df-6f78149280bb",
      "certificate_authority_properties": {
        "organization": null,
        "org_unit": null,
        "common_name": null,
        "serial_number": "008ea237f36cfe288a2d12a0ad18a9672a3f47f0",
        "creation_date_console": "Sep 21, 2025, 2:35:34 PM (console time; timezone not stated)",
        "expiration_date_console": "Sep 19, 2035, 2:35:34 PM (console time; timezone not stated)"
      },
      "trust_anchors": "Certificate authority connector",
      "note": "Chrome Enterprise CA connector metadata — context only. This is not the issuer of Pakeeza device certificates: those are issued by the local Pakeeza CA and verified against the local registry. The Google CA connector is not used as a Pakeeza authorization trust anchor."
    },
    "chrome_browser_management_policy": {
      "source": "Chrome Admin console — Browser Management → info Testing OU (participant-reported console view)",
      "organizational_unit": "info Testing OU (Faysal's Team → Browser Management → info Testing OU)",
      "wifi": {
        "network_count": 3,
        "network_names": [
          "Faisal internet",
          "Khan",
          "Local"
        ]
      },
      "ethernet": {
        "network_count": 0
      },
      "vpn": {
        "network_count": 0
      },
      "cellular": {
        "network_count": 0
      },
      "certificates": {
        "server_certificate_authority_certificates": {
          "count": 2,
          "applied": "Locally applied"
        },
        "certificate_authority_connections": {
          "count": 1,
          "applied": "Domain wide"
        },
        "certificate_provisioning_profiles": {
          "count": 1,
          "applied": "Locally applied"
        }
      },
      "note": "Chrome Browser Management policy context for info Testing OU — context only. These Wi-Fi/VPN/certificate policy settings are not Pakeeza authorization trust anchors and do not mean Pakeeza relies on ChromeOS/Chrome enterprise enrollment or MDM. Pakeeza device identity is verified via the local Pakeeza CA certificate, signed policy bundle, ledger anchor and per-action signatures."
    }
  },
  "honesty": {
    "what_is_real": [
      "Signed policy bundle verification and hash-chained local policy ledger (verified by data/build_dataset.py).",
      "Per-action signature verification on the recorded gateway receipt (identity.status).",
      "Ed25519 hardware-proof verification over GhostLane broadcast data.",
      "mTLS client certificates issued by the local Pakeeza CA, one-time onboarding tokens, fingerprint revocation support.",
      "Chrome Reporting events received through Pub/Sub topic Id_topic (one event per recorded telemetry row).",
      "Every recorded DePIN ledger status row (6 rows) as its own event.",
      "SSH-signed TLS crypto proofs from the-lord-sea-ops/out, verified at build time with ssh-keygen (6 verified; 1 signature mismatch marked warning).",
      "ChromeOS host endpoint telemetry and Cryptohome/TPM readiness files, recorded as context only (never an authorization trust anchor)."
    ],
    "what_is_not_claimed": [
      "ChromeOS / Chrome enterprise enrollment or MDM management as a Pakeeza trust anchor (the ChromeOS host itself is enrolled to info@fancythreadshouse.com; Pakeeza does not rely on that enrollment for authorization)",
      "TPM, HSM, KMS or hardware-backed key custody for Pakeeza (TPM readiness is ChromeOS host telemetry only; receipts explicitly set hardware_backed_claim=false)",
      "A mainnet or on-chain transaction/anchor — the only Web3 transactions are Ethereum Sepolia testnet",
      "That legacy mTLS handshake log lines include per-request action signatures",
      "That self-reported host/account labels in ops proofs are independently attested",
      "That the unmanaged Linux Google Chrome inside Crostini is governed by ChromeOS policy or Chrome Reporting"
    ],
    "note": "Verification booleans in this dataset were computed from local files at build time (2026-12-31T19:51:50Z). Every event has evidence_class='real_evidence' (synthetic=false) and comes from a recorded local artifact or gateway log; no generated, padded or simulated events are included in this evidence pack. Access simulations are separate deterministic checks, not recorded events."
  },
  "metrics": {
    "events_total": 36,
    "verified": 22,
    "denied": 1,
    "warnings": 13,
    "devices": 4,
    "policy_sequence": 2,
    "ledger_entries": 2,
    "sources": [
      "Chrome Reporting (Admin console → Pub/Sub Id_topic-sub)",
      "GhostLane gateway ledger + GCP Pub/Sub",
      "Mysterium / DePIN node monitor → ledger + Pub/Sub",
      "Policy ledger (hash-chained)",
      "SSH-signed TLS crypto proof (the-lord-sea-ops)",
      "Signed device policy bundle",
      "Sovereign device status receipt",
      "mTLS gateway log",
      "mTLS gateway receipt"
    ],
    "real_events": 36,
    "real_verified": 22,
    "real_denied": 1,
    "real_warnings": 13,
    "real_trust_anchors": 13,
    "real_recorded_mtls": 10,
    "synthetic_events": 0,
    "synthetic_verified": 0,
    "synthetic_denied": 0,
    "synthetic_warnings": 0
  }
}
```
