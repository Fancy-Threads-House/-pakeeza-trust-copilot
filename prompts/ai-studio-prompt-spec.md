# AI Studio Build — full prompt for **Pakeeza Trust Copilot**

Paste this entire prompt into **Google AI Studio → Build** after importing your
`gdp-event-…` project. The dataset JSON is embedded at the bottom of this file.

---

Build a polished full-stack web app called **Pakeeza Trust Copilot**: a Gemini-powered
explainer for cryptographically authorized device actions. It must be a finished,
judge-ready demo — not a landing page. Use the embedded real evidence dataset
(`trust-events.json`) as the only data source; it contains **20 real evidence events**
plus `scale_test` metadata used to generate **9,980 clearly-labelled synthetic
scale-test events** client-side so the timeline operates at **10,000 events**.
No login, no database, no external images, no external API keys other than the
Gemini API key that AI Studio injects server-side.

## 1. Problem & pitch (show this in the UI hero)
Pakeeza authorizes device actions with mTLS certificates, signed device-policy
bundles, a hash-chained policy ledger and per-action Ed25519 signatures (and a
GhostLane broadcast gateway). Audit logs are hard to read and easy to over-claim.
Trust Copilot turns real signed evidence into plain-language answers and
deterministic access checks — while keeping an honest line between cryptographic
proof, recorded logs and context telemetry.

Hero headline: **"Ask your audit trail what happened — and why."**
Subhead: explains it turns signed receipts, a hash-chained policy ledger, mTLS
handshake logs and GhostLane broadcasts into plain-language answers grounded in
the real evidence pack, with an honest line between proof and telemetry.
Chips: `16 verified real events`, `10,000 events · 9,980 synthetic load-test`,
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
  3 pill tabs (**Trust Timeline**, **Access Check**, **Evidence & Limits**) +
  right-side pills `✓ Policy v2 · chain 2/2`, `the-lord-sea`, and model status
  pill (`Gemini · server key` or `Local analyst fallback`).
- Below header on every tab: hero, then a 7-stat strip (Total events 10,000;
  Real evidence 20 · 16 verified; Real denied 1; Real warnings 3; Synthetic
  load-test 9,980; Policy seq v2; Devices 4). The strip must be derived from
  dataset `metrics` + generated scale count, never hard-coded.
- Responsive: two-column workbench collapses to one column under ~1000px;
  mobile-friendly buttons and readable cards. Avoid horizontal overflow.

## 3. Data source
Use the embedded dataset (`pakeeza.trust-copilot.dataset.v1`) verbatim. Its
`events` array contains **only the 20 real evidence events**; `metrics` holds
real-only counts (`events_total: 20`, `verified: 16`, `denied: 1`,
`warnings: 3`, etc.) and `scale_test` holds:
`{seed, synthetic_count, total_with_scale, source, start_ts, derived_from, sample_events}`.
Do NOT hard-code totals when they can be derived from the dataset (events
count, verified/denied/warning counts, devices, policy sequence, ledger
entries). Key fields:
- `policy`: `{sequence, issued_at, expires_at, policy_hash, key_id, ledger_anchor, revocations, verification}`
- `ledger`: array of anchor entries (entry_sequence, entry_hash, prev_hash, policy_hash, anchored_at, ...)
- `devices`: array of `{cn, role, scopes[], policy_known, in_device_registry, revoked, certificate}` (certificate may be null)
- `access_matrix`: array of `{route, required_scope, required_action}`
- `events`: array of `{id, ts, source, type, actor, role, action, decision, summary, evidence, trust_anchor, evidence_class, synthetic}`
- `scale_test`: metadata + 2 `sample_events` showing the exact synthetic event shape
- `context`, `honesty`, `provenance`, `metrics`, `generated_at`, `project`
Event types: `gateway_receipt`, `device_status`, `policy_change`, `policy_anchor`,
`mtls_handshake`, `ghostlane_broadcast`, `depin_node_status`, `network_signal`.
Decision values: `verified`, `denied`, `warning`, `info`.

### 3b. Deterministic synthetic scale test (10,000-event timeline)
At app startup, after loading the embedded dataset, generate
`scale_test.synthetic_count` (9,980) synthetic load-test events in the browser
using a seeded PRNG (`mulberry32(scale_test.seed)`) and the REAL `devices` +
`access_matrix` from the dataset. Combine `events` (20 real) + generated
(9,980 synthetic) and sort by `ts` descending (real events stay on top because
their timestamps are newer). This mirrors the Python generator
`data/scale_events.py` (the hosted reference implementation ships the full
10,000-event JSON). Keep it fast: build once at load, index by id and a
lowercased search string, and render only one page of 50 cards.

Exact synthetic generation algorithm:
```
const rng = mulberry32(scale_test.seed);            // mulberry32 standard
const allScopes = new Set(devices.flatMap(d => d.scopes));
const weights = devices.map(d => (d.revoked ? 1 : 5) + d.scopes.length + (d.cn === "penguin-sovereign-01" ? 4 : 0));
let t = Date.parse(scale_test.start_ts);            // 2026-12-18T23:59:59Z
for (let i = 1; i <= scale_test.synthetic_count; i++) {
  const dev = weightedPick(devices, weights, rng);
  const routeInfo = access_matrix[Math.floor(rng() * access_matrix.length)];
  const route = routeInfo.route;
  const [method, ...rest] = route.split(" "); const path = rest.join(" ");
  // Same deterministic rule as Access Check:
  // if dev.revoked -> denied; else if required_scope -> dev.scopes.includes(required_scope);
  // else if required_action && allScopes.has(required_action) -> dev.scopes.includes(required_action);
  // else -> allowed (signed action header checked at request time).
  const allowed = evaluateScopeRule(dev, routeInfo, allScopes);
  const jitter = Math.floor(rng() * 25) - 12;
  const ts = new Date(t).toISOString().replace(/\.\d{3}Z$/, "Z");
  events.push({
    id: `synthetic-mtls-${String(i).padStart(6, "0")}`,
    ts,
    source: "Synthetic scale-test replay (not real gateway data)",
    type: "mtls_handshake",
    actor: dev.cn, role: dev.role, action: route,
    decision: allowed ? "verified" : "denied",
    summary: `[SYNTHETIC LOAD TEST] Simulated mTLS handshake for ${dev.cn} on ${route}: ${allowed ? "verified" : "denied"} by deterministic policy-scope check. Not a recorded gateway event.`,
    evidence: { event: "synthetic_handshake_simulation", synthetic: true, generator: "data/scale_events.py",
      seed: scale_test.seed, cn: dev.cn, role: dev.role, method, path, scopes: dev.scopes,
      required_scope: <gating scope or null>, scope_satisfied: allowed,
      note: "Generated synthetic event for scale/load testing. Not a recorded gateway log and not cryptographic evidence." },
    trust_anchor: false, evidence_class: "synthetic_scale_test", synthetic: true,
  });
  t -= (45 + jitter) * 1000;
}
```
**Honesty rules for synthetic scale data:**
- Synthetic events must ALWAYS carry `synthetic: true`, `evidence_class: "synthetic_scale_test"`, `trust_anchor: false`.
- They are load-test data only: never label them as recorded gateway logs, cryptographic verification, trust anchors, or real evidence.
- Stats/chips must show real evidence separately (`20 real · 16 verified`) and synthetic count separately (`9,980 synthetic`); total = `events.length` = 10,000.
- Access Check historical-log conflict detection MUST filter to `!event.synthetic` so synthetic rows never create a conflict.
- Local fallback answer for a synthetic event must state clearly it is a synthetic load-test event, not real evidence, and that its verdict is a deterministic scope-rule replay.
- `/api/explain` context for an event must NOT send all 10,000 events: send `focus_event` + at most 40 relevant/recent events in `event_index` plus `event_index_total`, `metrics`, and a note that synthetic events are load-test data only.

## 4. Tab 1 — Trust Timeline (default)
Two-column workbench:
**Left column**
1. Signed policy card: title `Signed policy bundle v2`, pill `signature valid`,
   chips `✓ Ed25519 bundle`, `✓ Anchor seq 2`, `✓ Chain 2/2`, `0 revocations`,
   clickable device chips for every device (`cn` + role) — clicking a chip
   switches to the Access Check tab with that device selected — and policy
   hash/key id in small mono text.
2. Timeline panel: generated scale events are merged before rendering.
   - **Scope pills** (top row, derived counts): `All events 10,000`,
     `Real evidence 20`, `Synthetic scale test 9,980` (default `All events`).
   - Search input (filters live across all 10,000 events by action, actor,
     source, summary, timestamp, id, type label; resets to page 1).
   - Filter pills with counts **within the active scope**: All, Verified,
     Denied, Warnings, Policy (policy_change + policy_anchor), mTLS
     (mtls_handshake), Context signals (network_signal + depin_node_status).
   - Result count line (`N events`) + scrollable event list **paginated at 50
     per page** with Prev/Next buttons and `1–50 of 10,000 · page 1/200`
     readout. Only render the current page's 50 cards — do not mount 10,000 DOM
     nodes.
   - Each card: colored decision icon/dot (✓ / ✕ / ! / i), action, decision
     badge, `synthetic` badge (amber) for synthetic scale-test events,
     `ledger` badge for policy_anchor, `recorded` badge (sky) for real
     mtls_handshake logs (logged handshake only — not an independently verified
     action signature), `context` badge (amber) for other `trust_anchor ===
     false` telemetry events (`network_signal`, `depin_node_status`), actor in
     mono, short source name (`Synthetic replay` for synthetic source), compact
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
  - `mtls_handshake` (synthetic): Evidence class `SYNTHETIC LOAD TEST — not real
    evidence`, Device CN, Role, Request, Simulated decision, Scopes, Required
    scope, Scope satisfied, Generator, Seed, `Trust anchor: NO — synthetic
    load-test data`, plus an amber note box explaining it is generated load-test
    data, not a recorded handshake, with no signature or ledger proof.
  - `ghostlane_broadcast`: Block id, Project, Ghost lane IP, Hardware proof
    verified, Algorithm, Signer label, Public key (short), Signature prefix,
    Broadcast data (JSON), Cloud topics list.
  - `depin_node_status`: Overall status, Occurrences, Host, Service is_active,
    TequilAPI reachable, myst CLI available, error if any. Warning styling for
    DEGRADED.
  - `network_signal`: Device, User, `Trust anchor: NO — telemetry only`,
    extensions or navigation events, remote IPs.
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

## 6. Tab 3 — Evidence & Limits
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
   (deviceName, deviceUser, empty directoryDeviceId labeled "unmanaged",
   OS/browser, remote IPs, host LAN IP, Crostini IP, GhostLane IP 10.0.0.100 on
   dummy0), plus `context.chrome_reporting_connector` when present (provider,
   organization, topic_full_path, subscription_used_for_ingest,
   configuration_id, connected_org_units, organizational_units),
   plus `context.chrome_certificate_authority_connector` when present
   (provider, configuration_id, certificate_authority_properties serial/dates,
   trust_anchors), plus `context.chrome_browser_management_policy` when present
   (organizational_unit, Wi-Fi network count/names, Ethernet/VPN/Cellular
   counts, certificate counts/application), and an amber box: Chrome Reporting
   extensions/bad navigations, DePIN status, connector metadata and Browser
   Management policy are context only; Pakeeza uses mTLS identity, signed
   policy and per-action signatures — not MDM enrollment, not browser policies
   and not these connectors as trust anchors. Explicitly note the Google CA
   connector is not the issuer of Pakeeza device certificates (those come from
   the local Pakeeza CA).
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
    10,074 rows (10,000 events = 20 real + 9,980 synthetic, 2 policy ledger
    entries, 4 devices, 5 routes, 20 access simulations, 8 Sepolia testnet
    artifacts, 14 Adagio partners, 8 info-org projects, 8 org policies, 5
    snapshots), RLS public read-only (anon/authenticated SELECT only, 0 write
    policies, writes require server-side `service_role` key), local Postgres
    validation PASS (12/12 on PGlite, not a hosted Supabase test), and
    `hosted_project_provisioned=false` — no hosted Supabase project is linked
    in this environment, no Supabase key is stored or shipped to the client,
    and the PWA reads the static status JSON rather than querying Supabase
    directly. The prompt itself needs no Supabase client.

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
{{SYSTEM_PROMPT}}
```

## 9. Quality bar / acceptance tests
- App builds and previews with zero console errors; works on mobile width.
- Timeline total is **10,000 events** = 20 real + 9,980 synthetic; 7-stat strip
  shows Total 10,000, Real evidence 20 · 16 verified, Real denied 1, Real
  warnings 3, Synthetic load-test 9,980, Policy v2, Devices 4.
- Scope pills work: `Real evidence` shows exactly 20 events; `Synthetic scale
  test` shows 9,980; `All events` shows 10,000. Search and all 7 filters work
  within the active scope; pagination is 50/page (`1–50 of 10,000 · page
  1/200`) with working Prev/Next.
- Selecting events (gateway receipt, denied handshake, saddar `/fleet/summary`
  log, `GHOST_IP_SYNC`, a Chrome Reporting signal, and a synthetic event) shows
  the correct evidence fields and contextual notes; synthetic detail clearly
  says it is not real evidence.
- Local fallback for a synthetic event says it is synthetic load-test data, not
  a recorded gateway log or cryptographic proof; Access Check legacy conflict
  still uses only the real 21 Dec log.
- Access Check: penguin → `/fleet/summary` = ALLOWED; saddar →
  `/fleet/summary` = DENIED with missing `fleet:read` AND historical-log conflict
  box; nginx-proxy-01 → `/health` = DENIED.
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
{{DATASET_JSON}}
```
