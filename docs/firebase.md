# Firebase & Google Cloud integration (`the-lord-sea`)

This page documents what the hosted app actually uses from Firebase / Google
Cloud, how it was configured, how to verify it, and what it deliberately does
**not** claim or expose. Project: `the-lord-sea` (number `274550704572`).

## What is wired

| Surface | Implementation | Notes |
| --- | --- | --- |
| **Firebase Hosting** | `firebase.json` → site `the-lord-sea`, root `/` | Serves `app/` + dataset + chain manifest + Sepolia Web3/ZK artifacts (`/web3-zk.js`, `/data/web3/*`) + read-only governance snapshot (`/data/governance/*`) + Adagio sync metadata (`/data/monetization/*`); `/prototype` and `/prototype/**` return `301 → /`; security headers applied. |
| **Public web config** | `app/firebase-config.js` (`window.PAKEEZA_FIREBASE`) | Project ID, app ID, web API key, Auth domain, App Check site key, AI model, status doc path. These are **public project identifiers**, not secrets. |
| **Firebase App Check** | `firebase-app-check.js` v13.5.1, `ReCaptchaEnterpriseProvider` | Site key `6LcM_Y8tAAAAAO_jyb8ir50RLcxr-hwf2GiwatTE`; auto token refresh enabled. Firebase AI Logic calls use **limited-use (one-time) App Check tokens** (`useLimitedUseAppCheckTokens: true`). |
| **Firebase AI Logic** | `firebase-ai.js` v13.5.1 → `firebasevertexai.googleapis.com`, backend `googleai` | Model `gemini-3.5-flash-lite`; grounded system instruction + per-question evidence JSON; no Gemini API key is present in the browser. |
| **Firestore public snapshot** | `pakeeza_copilot/public_status` | Read-only for public clients via `firebase/firestore.rules`; published by `tools/firebase_sync.py` using the local `gcloud` admin session. |
| **Firestore rules** | `firebase/firestore.rules` (deployed) | Public read + deny writes for `pakeeza_copilot/*`; other collections remain restricted to authenticated project clients (`request.auth != null`), except the pre-existing public-read telemetry paths. |

### Browser AI route order

`app/app.js` chooses the answer route at question time and labels it honestly:

1. **Local Node AI federation** — only if `GET /api/health` reported a live
   provider on the Node server (`GEMINI_API_KEY` / OpenAI-compatible key
   configured server-side). Label: `AI federation · live`.
2. **Firebase AI Logic** — when the browser SDK + App Check + AI instance
   initialize successfully on the static site. Label:
   `Firebase AI Logic · gemini-3.5-flash-lite · App Check`.
3. **Deterministic local analyst** — when live AI is unavailable or the Firebase
   call fails. Label: `Local analyst fallback · …`.

The **Evidence & Limits** tab includes a *Firebase & Google Cloud integration*
panel showing App Check / AI Logic readiness, the configured model, and values
read from the Firestore snapshot (publisher, timestamp, enabled GCP service
count, service-account and IAM-binding counts, AI backend/model, policy/ledger
verification flags, dataset SHA-256, chain tip).

### Google Tag Manager (hosted analytics)

The hosted PWA loads Google Tag Manager container **`GTM-TFJ2SGZB`**
(account *Fancy Threads House*, container `www.fancythreadshouse.com`) from
`app/index.html` (head script + `<noscript>` iframe). The live container script
inspected on 27 Dec 2026 contains tags for GA4 **`G-01R1686R0J`** and Google
Ads **`AW-18519978145`** (plus the container's built-in/consent setup). The
Firebase measurement ID `G-Z0LKBXF7N8` is present in `app/firebase-config.js`
and appears as a read-only external account link in the container permissions,
but the live container currently has no tag sending to it.

- The app code itself does not push custom `dataLayer` events or user
  identifiers; what gets collected is controlled by the GTM container's tags.
- Managing the container (adding/editing tags, e.g. a GA4 tag for
  `G-Z0LKBXF7N8` or custom Pakeeza event triggers) requires the Tag Manager UI
  or an OAuth token with Tag Manager scopes. The local `gcloud` user token does
  not include Tag Manager/Analytics scopes, so container edits are not
  automated here.
- **Google tag gateway** is **not started / not configured** in the container;
  it requires server-side gateway infrastructure and is not part of this
  static Firebase Hosting setup.
- **Tag Manager API management is blocked.** Both local user accounts and ADC
  lack Tag Manager scopes; minting a service-account token for
  `domain-wide-delegation-of-auth@the-lord-sea.iam.gserviceaccount.com` with
  Tag Manager scopes succeeds, but `tagmanager/v2/accounts` returns `200 {}`
  because that service account has no GTM permissions. Direct OAuth with the
  default gcloud client for sensitive Tag Manager scopes fails with "This app is
  blocked". To manage the container from automation, grant the service account
  (or `info@fancythreadshouse.com`) Account Admin / Edit+Publish in Tag Manager
  and configure the Admin-console OAuth/DWD scopes; until then edits are
  UI-only. The container also has automatic PII collection enabled and a
  hard-coded email in an Ads tag — review/remove those in the GTM UI (the email
  is deliberately not reproduced in this repo).
- **Cloudflare is not wired to Firebase.** The read-only edge Worker in
  [`cloudflare/`](../cloudflare/README.md) is **not deployed**: no Cloudflare API
  token/account/zone or DNS record exists here. See
  [`docs/web3-zk.md`](web3-zk.md).

## Google Cloud / Firebase configuration applied

- **Hosting** deployed to `the-lord-sea` with the static bundle from
  `tools/build_hosting.py` (includes `firebase-config.js`, `web3-zk.js`,
  `/data/web3/*`, `/data/governance/*` (including endpoint telemetry + TPM readiness context), `/data/infra-supervisor-report.json`, `/data/supabase/supabase-status.json`, and service worker cache `pakeeza-trust-copilot-v11`).
- **Firestore rules** deployed with
  `firebase deploy --only firestore:rules --project the-lord-sea`.
- **App Check web provider**: `recaptchaEnterpriseConfig` on web app
  `1:274550704572:web:e1c1fedc02ce4e03b9c3b9` (reCAPTCHA Enterprise site key
  above). The reCAPTCHA Enterprise key's allowed domains were updated to
  `pakeeza.io`, `the-lord-sea.web.app`, `the-lord-sea.firebaseapp.com`.
- **Web API key restrictions**: browser key `AIzaSy…RmUcks` (UID
  `08841edc-07ca-41ae-b6e3-e987a7b9015b`) has API targets for
  `firebasevertexai.googleapis.com`, `firebaseappcheck.googleapis.com`,
  `firestore.googleapis.com`, `identitytoolkit.googleapis.com`,
  `firebaseremoteconfig.googleapis.com` (and the existing Firebase targets),
  and HTTP referrer restrictions including `https://the-lord-sea.web.app/*` and
  `https://the-lord-sea.firebaseapp.com/*` (plus the pre-existing
  `fancythreadshouse.com` / `pakeeza.io` entries).
- **Enabled services used**: Firebase Hosting, Firebase AI Logic
  (`firebasevertexai.googleapis.com`), App Check
  (`firebaseappcheck.googleapis.com`), reCAPTCHA Enterprise, Firestore. The
  project also has 170+ other enabled APIs; the snapshot records only counts and
  selected public API names.
- **Firestore snapshot**: `pakeeza_copilot/public_status` (**140 fields** after
  the Supabase mirror sync: 112 previous = 87 + 25 `org_*`, plus 28
  `supabase_*`; no secrets, no IAM member emails, no service-account keys, no
  tokens, no Supabase keys/URLs). `web3_*` fields summarize
  the Sepolia testnet layer: network, chain id, offline/live check counts,
  verifier address + deploy tx, proof/circuit hashes, anchor token ids/txs,
  ledger bundle/Merkle root, attestation signer and explicit
  `web3_mainnet_deployed=false`, `web3_mainnet_claimed=false`,
  `web3_testnet_only=true`. `adagio_*` fields summarize the read-only Adagio
  sync: organization `1959` / publisher `pub-1841947605974196` / seller type
  `BOTH` / status `Approved` (recorded locally), 14 connected bidding partners
  (12 with `ads.txt` lines — 5 active, 7 pending-whitelisting comments — 2 not
  listed), `ads.txt` records + SHA-256 + live-verified flag, exports quota
  (`200`, 500/month, count 3), seats API status (`403`), `pakeeza.io` DNS
  (`false`), and explicit `adagio_ad_tag_installed_in_pwa=false`,
  `adagio_revenue_claimed=false`. `org_*` fields summarize the read-only
  Google Cloud organization `info-org` (`125155450397`) authority snapshot:
  lifecycle `ACTIVE`, `roles/resourcemanager.organizationAdmin` role, 2 expected
  Organization Administrator principals, 2/2 read-only permission probes with
  14 permissions each, `org_admin_verified=true`, 1 folder (`deploy-666`), 8
  projects, 8 org policies (7 enforced, 1 reset to default),
  `org_policy_api_enabled=true`, the `org-governance-manager` service account
  (`orgpolicy.policyAdmin=true`, 0 user-managed keys), 0 visible billing
  accounts, and explicit `org_read_only_snapshot=true`,
  `org_iam_modified_by_sync=false`, `org_org_policies_modified_by_sync=false`,
  `org_no_secrets=true`. No IAM member email is written. `tools/firebase_sync.py`
  refuses to publish if the offline Web3 checks fail, mainnet flags are not
  false, the Adagio status schema is wrong, partner count is not 14, or
  in-PWA ad tags / revenue claims are flagged true, or if the info-org
  snapshot is not read-only / its verified org-admin, folder, project, policy,
  SA or billing counts do not match. `supabase_*` fields summarize the
  schema-ready Postgres mirror + platform records analysis: schema
  `pakeeza.supabase-status/v1`, 10 tables / 3 views / 110 rows, 36 real
  events + 0 synthetic, real decisions 22/1/13 (synthetic 0/0/0), 13 real trust
  anchors, RLS public read-only (10 SELECT policies, 0 public write
  policies), PGlite local validation 12/12 (engine string included),
  migration SHA-256, `supabase_hosted_project_provisioned=false`,
  `supabase_hosted_push_performed=false`, `supabase_pwa_reads_supabase_directly=false`,
  `supabase_client_write_access=false`,
  `supabase_write_requires_service_role_key=true`,
  `supabase_secrets_stored=false`, and the snapshot timestamp. The publisher
  refuses to run if the Supabase status schema is wrong, the mirror is not
  10 tables / 3 views / read-only RLS (10 SELECT, 0 write policies), local
  validation is not passing, counts do not match 36 real events / 0 synthetic /
  110 rows, or the status contains key/token material.

## Sync the public snapshot

```bash
python3 tools/firebase_sync.py --dry-run   # print snapshot JSON, no write
python3 tools/firebase_sync.py             # publish via gcloud admin OAuth
```

`tools/firebase_sync.py` reads `data/trust-events.json`,
`data/evidence-chain.json`, `data/web3/zk-status.json`,
`data/monetization/adagio-status.json`, `data/governance/info-org-status.json`,
`data/supabase/supabase-status.json`, and `app/firebase-config.js`, queries
project metadata with `gcloud --project=the-lord-sea`, and PATCHes the single
Firestore document using the local admin access token with
`x-goog-user-project: the-lord-sea`. Re-run it whenever the dataset, chain,
Web3/ZK or Adagio status, or service counts change. The read-only Adagio sync
itself is documented in [`monetization.md`](monetization.md): org 1959, 14
bidding partners, live-verified `ads.txt`, no ad tags installed in the PWA and
no revenue claimed.

Deploy flow:

```bash
python3 tools/build_hosting.py
firebase deploy --only firestore:rules --project the-lord-sea
firebase deploy --only hosting --project the-lord-sea
python3 tools/firebase_sync.py
```

## Verification performed

- **Firestore public snapshot**: REST read of `pakeeza_copilot/public_status`
  from the hosted referer with App Check returned HTTP 200 (30 fields before the
  Web3/ZK update). After publishing the Web3/ZK update on 2026-12-28 it had 65
  fields; after the Adagio monetization sync (published `2026-12-28T02:16:49Z`)
  it had 87 fields (65 + 22 `adagio_*`); after the governance snapshot sync
  (published `2026-12-28T12:45:24Z`) it had 112 fields (87 + 25 `org_*`);
  after the Supabase mirror sync (published `2026-12-28T13:16:02Z`) it has
  **140 fields** (112 + 28 `supabase_*`).
  An admin REST read returned HTTP 200 with `web3_mainnet_deployed=false`,
  `web3_mainnet_claimed=false`, `web3_offline_checks_passed=21`,
  `web3_live_checks_passed=11`, the verifier address/Merkle root,
  `adagio_organization_id=1959`, `adagio_publisher_id=pub-1841947605974196`,
  `adagio_partners_total=14`, `adagio_partners_active_ads_txt=5`,
  `adagio_partners_pending_whitelisting=7`, `adagio_partners_not_listed=2`,
  `adagio_ads_txt_live_verified=true`, `adagio_ad_tag_installed_in_pwa=false`,
  `adagio_revenue_claimed=false`, `org_organization_id=125155450397`,
  `org_display_name=info-org`, `org_admin_principals=2`,
  `org_admin_permission_probes_passed=2`, `org_admin_permissions_per_probe=14`,
  `org_admin_verified=true`, `org_folders=1`, `org_folder_name=deploy-666`,
  `org_projects=8`, `org_policies=8`, `org_policies_enforced=7`,
  `org_policies_reset_to_default=1`, `org_policy_api_enabled=true`,
  `org_governance_service_account_org_policy_admin=true`,
  `org_governance_service_account_user_managed_keys=0`,
  `org_billing_accounts_visible=0`, `org_read_only_snapshot=true`,
  `org_iam_modified_by_sync=false`, `org_org_policies_modified_by_sync=false`
  and `org_no_secrets=true`. The same readback confirmed
  `supabase_schema=pakeeza.supabase-status/v1`, `supabase_tables=10`,
  `supabase_views=3`, `supabase_total_rows=110`, `supabase_events_total=36`,
  `supabase_real_events=36`, `supabase_synthetic_events=0`,
  `supabase_real_verified=22`, `supabase_real_denied=1`,
  `supabase_real_warning=13`, `supabase_real_trust_anchors=13`,
  `supabase_synthetic_verified=0`, `supabase_synthetic_denied=0`,
  `supabase_rls_public_read_only=true`,
  `supabase_public_select_policies=10`, `supabase_public_write_policies=0`,
  `supabase_local_validation_ok=true`,
  `supabase_local_validation_checks=12`,
  `supabase_local_validation_checks_total=12`,
  `supabase_hosted_project_provisioned=false`,
  `supabase_hosted_push_performed=false`,
  `supabase_pwa_reads_supabase_directly=false`,
  `supabase_client_write_access=false`,
  `supabase_write_requires_service_role_key=true`,
  `supabase_secrets_stored=false`, and no key/token/private-key material in the
  document.
  An unauthenticated REST read without App Check returns `403 PERMISSION_DENIED`
  (App Check enforcement applies to public clients; the hosted Firebase SDK
  obtains a token via reCAPTCHA Enterprise).
- **Firestore rules**: unauthenticated list of `agents` (internal collection)
  returned `403 PERMISSION_DENIED`; unauthenticated PATCH to
  `pakeeza_copilot/public_status` returned `403 PERMISSION_DENIED`; the public
  read succeeded. Firestore requests without App Check returned `403`.
- **Firebase AI Logic**: `POST firebasevertexai.googleapis.com/v1beta/projects/the-lord-sea/models/gemini-3.5-flash-lite:generateContent`
  with the hosted referer/origin, the web app ID/key, and a **limited-use**
  App Check debug token returned HTTP 200 and model
  `gemini-3.5-flash-lite` output. A non-limited-use token was rejected (401),
  confirming the SDK must use limited-use tokens. All temporary debug tokens
  were deleted (debug token list is empty).
- **Client wiring**: Node VM UI harness (`--experimental-vm-modules`) with
  stubbed Firebase modules exercised boot, Firebase SDK imports, App Check/AI
  init, snapshot rendering, ask → `generateContent` → rendered answer/meta,
  server-federation precedence, missing-snapshot handling, and local fallback
  (all assertions passed). `node --check app/app.js`,
  `node --check app/firebase-config.js`, and `npm run check` pass.
- **Not verified in this environment**: a real headless browser executing
  reCAPTCHA Enterprise to mint an App Check token. The SDK wiring and the
  server-side acceptance paths were verified with the debug-token exchange and
  the VM harness. Open <https://the-lord-sea.web.app/>, check the Evidence &
  Limits panel shows **ready** + a published snapshot timestamp, then ask a
  suggested question and confirm the answer meta says *Firebase AI Logic*.

### Web3 / ZK layer (Sepolia testnet only)

The hosted PWA also serves `/web3-zk.js` and `/data/web3/*` (circuit, Groth16
proof, 85-record ledger proof bundle, receipts, manifest, `mainnet-status.json`,
`zk-status.json`). The **Web3 & ZK** tab recomputes hashes and the Merkle root in
the browser and can run read-only Sepolia checks either directly against
`https://sepolia.gateway.tenderly.co` (static hosting) or via
`/api/web3/verify?live=1` (local Node server). The published Firestore snapshot
includes the `web3_*` summary fields. **Mainnet is not deployed and not
claimed**; no wallet, key or signing capability is shipped. Full details and
limits: [`docs/web3-zk.md`](web3-zk.md).

## Honest limits / non-goals

- **Billing is disabled on `the-lord-sea`** (`billingEnabled: false`), so Cloud
  Functions, Cloud Run, Vertex AI server endpoints, Secret Manager, etc. are
  not deployed there. The hosted app is static; browser Gemini runs through
  Firebase AI Logic's proxy (Gemini Developer API) with App Check. The Node
  server (`/api/explain` federation and `/api/verify`) remains a local /
  self-hosted capability, and the AI Studio Build remains the official
  hackathon entry.
- **No secrets in the client or repo**: the web API key and reCAPTCHA site key
  are public identifiers; no Gemini API key, service-account key, OAuth token,
  or private key is shipped or committed.
- **Existing collections are not exposed**: Firestore currently holds internal
  agent/session state (`agents`, `agent_feed`, `active_tasks`, etc.). This
  integration does **not** add anonymous auth or public reads for those
  collections; only `pakeeza_copilot/*` is public, and its writes are denied.
  Other collections keep the existing authenticated-client rule. Tightening
  those rules further is a separate decision.
- **Debug tokens** are test-only; none remain in the project.
- **Android**: the Firebase Android app registered in the project is
  `com.pakeeza.app` (app ID `1:274550704572:android:6970c5d2b57c576db9c3b9`),
  while the Play private-app TWA package remains
  `com.fancythreadshouse.pakeezatrustcopilot`. The TWA loads the hosted PWA
  over HTTPS and does not ship `google-services.json`; rebuilding/uploading the
  TWA still requires the Play Console steps in `private-app/README.md`.
- **Remote Config** is enabled in the project but currently empty; the app does
  not depend on it.
