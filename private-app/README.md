# Pakeeza Trust Copilot — Google Play private app

This directory packages the hosted **Pakeeza Trust Copilot** web app as an Android
Trusted Web Activity (TWA) for distribution as a **Google Play private app** through
Managed Google Play.

| Field | Value |
|---|---|
| App name | Pakeeza Trust Copilot |
| Application ID | `com.fancythreadshouse.pakeezatrustcopilot` |
| Hosted PWA | <https://the-lord-sea.web.app/> |
| Firebase / GCP project | `the-lord-sea` (canonical; avoids the duplicate `com.pakeeza.app` Firebase registrations) |
| Version | `1.0.0` (versionCode `1`) |
| Min / target SDK | 23 / 35 |
| TWA launcher | `private-app/twa/app/src/main/java/com/fancythreadshouse/pakeezatrustcopilot/MainActivity.java` |
| Release output | `private-app/twa/app/build/outputs/bundle/release/app-release.aab` |
| Debug/sideload APK | `private-app/twa/app/build/outputs/apk/release/app-release.apk` |
| Saved build artifacts | `~/.pakeeza/private-app/artifacts/pakeeza-trust-copilot-1.0.0-release.{aab,apk}` + `SHA256SUMS.txt` (pre-root-migration 1.0.0 builds; rebuild if you need the TWA to start directly at `/`) |
| Upload key SHA-256 | `F9:76:E6:9D:84:82:BE:66:E3:B2:99:BE:DA:DD:53:3E:72:0A:53:C7:5C:15:84:57:50:DA:B6:5F:F7:F5:D3:36` |
| Hosted status (31 Dec 2026) | Firebase Hosting `the-lord-sea` at root `/`: PWA with scope filters, search, 50/page pagination, **Web3 & ZK** and **Endpoint & Ops** tabs, `/data/trust-events.json` real-only 36-event pack (36 real + 0 synthetic), `/data/evidence-chain.json`, `/data/infra-supervisor-report.json`, `/data/governance/endpoint-telemetry-5CD227324Z.json`, `/data/governance/cryptohome-tpm-5CD227324Z.txt`; legacy `/prototype/*` 301-redirects to `/`; `/.well-known/assetlinks.json` and `/ads.txt` preserved |
| Build status (25 Dec 2026) | `bundleRelease assembleRelease` succeeded; AAB (`412K`) `jar verified`; APK (`439K`) verifies with `apksigner` (v1 + v2); both signed by the upload key above |

## What gets deployed

`python3 tools/build_hosting.py` assembles the git-ignored `private-app/hosting/`
bundle from tracked sources:

- `app/` → `/` (PWA shell, manifest, service worker, icons; timeline with filters + pagination, Web3 & ZK, Endpoint & Ops)
- `data/trust-events.json` → `/data/trust-events.json` (real-only pack: 36 real evidence events, 0 synthetic)
- `data/evidence-chain.json` → `/data/evidence-chain.json` (derived SHA-256 chain over the 36 real events)
- `data/infra-supervisor-report.json` → `/data/infra-supervisor-report.json` (offline supervisor report; skipped live checks stay skipped)
- `data/governance/endpoint-telemetry-5CD227324Z.json` and `data/governance/cryptohome-tpm-5CD227324Z.txt` → `/data/governance/*` (managed host endpoint + TPM context only, not a Pakeeza trust anchor)
- `private-app/assetlinks.json` → `/.well-known/assetlinks.json` (Digital Asset Links for TWA)
- `private-app/ads.txt` → `/ads.txt` (preserves the existing AdSense/ads.txt content on the site)
- `firebase.json` 301-redirects the legacy `/prototype` and `/prototype/**` paths to `/`

Deploy with `firebase deploy --only hosting --project the-lord-sea`.

> **AI federation note:** Firebase Hosting serves the static PWA, the committed
> chain manifest and its deterministic local analyst fallback. `/api/explain` and
> `/api/verify` are not hosted there, so live federated AI answers require either
> the local Node server or the shared Google AI Studio app. The MCP evidence
> server (`mcp/server.mjs`), verifier utility (`tools/verify.mjs`), grounded CLI
> and GitHub Actions AI workflows run from the repository and are not part of the
> static hosting bundle. See `docs/ai-tools.md`, `docs/architecture.md` and the
> root README for the AI Studio build/submission step.

## 1. Signing key

The release upload key lives **outside the repo** and is never committed:

- Keystore: `~/.pakeeza/private-app/pakeeza-trust-copilot-upload.jks`
- Environment file (chmod 600): `~/.pakeeza/private-app/keystore.env`
- Alias: `upload`

Back up both files somewhere safe. Losing the upload key prevents uploading updates
(you can only request an upload-key reset through Play Console). The keystore path is
git-ignored via `*.jks`, `*.keystore`, `*.p12`, `*.aab`, `*.apk` and local build dirs.

```bash
source ~/.pakeeza/private-app/keystore.env
export JAVA_HOME=/path/to/jdk-17
export ANDROID_HOME=/path/to/android-sdk   # needs platforms;android-35 + build-tools;35.0.0
cd private-app/twa
./gradlew bundleRelease assembleRelease
```

The project uses Android Gradle Plugin `8.7.3`, Gradle `8.10.2` (wrapper committed),
`compileSdk`/`targetSdk` `35`, `minSdk` `23`, `buildToolsVersion "35.0.0"`, and
`androidx.browser:browser:1.7.0` (the newest Java-only Browser release with
`TrustedWebActivityIntentBuilder`; `1.8.0` pulls Kotlin stdlib via
`annotation-experimental`). The first build needs network access to download AGP/AndroidX
dependencies. If the machine is memory/CPU-constrained, add `--no-daemon --max-workers=1`.

Required environment variables (set by `keystore.env`):

| Variable | Meaning |
|---|---|
| `PAKEEZA_KEYSTORE_FILE` | Absolute path to the upload keystore |
| `PAKEEZA_KEYSTORE_PASSWORD` | Keystore password |
| `PAKEEZA_KEY_ALIAS` | `upload` |
| `PAKEEZA_KEY_PASSWORD` | Key password |

If `PAKEEZA_KEYSTORE_FILE` is unset, Gradle produces an unsigned release bundle
instead of failing.

## 2. Digital Asset Links (TWA verification)

`private-app/assetlinks.json` must list the SHA-256 certificate fingerprint(s) of the
key that **signs the installed APK**:

- **Before first Play upload / for local sideloads:** the upload key fingerprint.
- **After Play App Signing re-signs the app:** the **app signing key** fingerprint from
  Play Console → your app → *Test and release* → *Setup* → *App signing*. Add it
  **alongside** the upload fingerprint and redeploy hosting:

```bash
python3 tools/write_assetlinks.py \
  "$(keytool -list -v -keystore "$PAKEEZA_KEYSTORE_FILE" -alias upload -storepass "$PAKEEZA_KEYSTORE_PASSWORD" | awk '/SHA256:/{print $2; exit}')" \
  "<PLAY_APP_SIGNING_SHA256>"
python3 tools/build_hosting.py
firebase deploy --only hosting --project the-lord-sea
```

Verify:

```bash
curl -s https://the-lord-sea.web.app/.well-known/assetlinks.json | python3 -m json.tool
curl -s https://the-lord-sea.web.app/manifest.webmanifest | python3 -m json.tool
```

TWA verification is evaluated per app-signing certificate. Until the Play app signing
fingerprint is in `assetlinks.json`, a Play-installed build may open as a Custom Tab
(with a URL bar) instead of a full-screen TWA.

## 3. Publish as a Play private app

These steps require the organization’s Google Play Console and Google Admin console
access; they cannot be performed from the shell.

1. In **Google Play Console** (organization account), create the app / private app with
   package name `com.fancythreadshouse.pakeezatrustcopilot` and app name
   **Pakeeza Trust Copilot**. (Do not reuse `com.pakeeza.app`; it is registered in two
   Firebase projects and may already belong to an existing Play app.)
2. Upload the signed **`app-release.aab`** from
   `private-app/twa/app/build/outputs/bundle/release/`. Accept Play App Signing.
3. Complete the required app content declarations for a private/internal app:
   no ads, no in-app purchases, not directed at children, app access available to the
   organization, and describe the data handling accurately (static PWA + local fallback;
   user-entered questions are processed by Gemini only when a Gemini backend/AI Studio
   app is used).
4. Save/review the release, make it available to your organization, and add the app in
   **Google Admin console → Apps → Web and mobile apps → Add app → Google Play app**
   (or through your EMM). Assign it to the intended users/OUs/groups.
5. Copy the **app signing key SHA-256** from Play Console into `assetlinks.json` (step 2)
   and redeploy hosting. This is what enables full-screen TWA mode on Play-installed builds.

### Managed Google Play prerequisites and current gaps

- The earlier stored Admin sync (17 Dec 2026) showed **0 managed ChromeOS devices and
  0 managed Chrome browsers**; mobile device count was not verified because the Admin
  API token lacked scope. Newer host telemetry shows ChromeOS host `5CD227324Z` is
  genuinely managed by `info@fancythreadshouse.com`; the separate Linux Google Chrome
  inside Crostini is the unmanaged layer. Live Admin console/Chrome Policy API queries
  from this environment currently return `403 ACCESS_TOKEN_SCOPE_INSUFFICIENT`, so live
  management authority is not claimed.
- A Play private app assigned from Admin console only reaches **managed** Android or
  ChromeOS devices (ChromeOS devices need Play Store/Android apps support and the app
  allowlisted/assigned). For a device not yet assigned in the org, test with:
  `adb install -r private-app/twa/app/build/outputs/apk/release/app-release.apk`
  (or install the Play private app after assigning the device to the org).
- The Play Console organization account and Managed Google Play association were not
  accessible from this workspace; verify them before creating the app.

## 4. Verification checklist

- [x] `assetlinks.json` served as `application/json` from `/.well-known/assetlinks.json` (upload key fingerprint live)
- [x] `/` loads the Pakeeza Trust Copilot UI at root (real-only 36-event timeline, scope chips, 50/page pagination, Web3 & ZK and Endpoint & Ops tabs); service worker `pakeeza-trust-copilot-v11` registers at `/sw.js`
- [x] `/data/trust-events.json` returns the real-only 36-event pack (36 real evidence + 0 synthetic) and is tagged honestly
- [x] `/data/evidence-chain.json` returns the derived real-evidence chain; `node tools/verify.mjs` passes
- [x] `/data/infra-supervisor-report.json` and `/data/governance/endpoint-telemetry-5CD227324Z.json` + `cryptohome-tpm-5CD227324Z.txt` are served as context-only ops data
- [x] `/ads.txt` still returns the existing 1190-byte ads.txt
- [x] `app-release.aab` exists and is signed (`jarsigner -verify` → `jar verified`); `app-release.apk` verifies with `apksigner` (v1 + v2)
- [ ] Upload `app-release.aab` to Play Console (organization account) and accept Play App Signing
- [ ] Play app signing SHA-256 added to `assetlinks.json` after first upload and hosting redeployed
- [ ] Private app assigned to the target managed devices in Admin console/EMM
