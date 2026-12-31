# Demo script & recording checklist — Pakeeza Trust Copilot

Target length: **2:30–3:00**. Record the **AI Studio-built app** (required to show the entry is real), not only the hosted web app. Use the web app at `http://localhost:8080/` (or <https://the-lord-sea.web.app/>) for rehearsal until the AI Studio build is live.

## Before recording

- [ ] AI Studio app built, working, and shared **Public: Anyone with the link can view**.
- [ ] Open it in a fresh/incognito window at the public link to confirm judges can access it without login.
- [ ] Browser zoom ~90–100%, 1440×900+ recording, no bookmarks/personal tabs, no notifications.
- [ ] Close/avoid showing any `.env`, keys, terminal tokens or unrelated personal info.
- [ ] Have these facts ready (do not read raw hashes aloud):
  - **36 real events, 0 synthetic**: 22 verified, 1 denied, 13 warnings; 13 trust anchors (10 mTLS logs, 6 DePIN ledger status rows, 6 Chrome Reporting rows, 7 SSH-signed TLS proofs — 6 verified and 1 signature-mismatch warning with `trust_anchor: false`); 4 devices; policy bundle v2; 2-entry hash-chained ledger.
  - Scope pills: `All events (real-only) 36` · `Real evidence 36`; timeline is one page (`1–36 of 36 · page 1/1`, 50/page).
  - Gateway receipt: `penguin-sovereign-01` → `identity.status`, per-action signature verified.
  - `saddar-device-01` → `GET /fleet/summary` is DENIED under current policy (missing `fleet:read`); 21 Dec log predates policy v2.
  - `penguin-test-client` denied handshake on `GET /`; exact reason not recorded.
- [ ] If voiceover: warm, calm, ~140 words/minute; no filler.

## Script

### 0:00–0:20 — Hook

**Screen:** Trust Timeline tab, top of page, `GHOST_IP_SYNC` event selected (default).

**Voiceover:**
> "Every device action in Pakeeza is backed by cryptographic evidence — mTLS identities, a signed policy bundle, a hash-chained ledger and per-action signatures. But can you actually read that evidence? This is Pakeeza Trust Copilot: ask your audit trail what happened — and why."

### 0:20–0:45 — What is on screen

**Screen:** Move cursor over the 7 stats (36 events · 0 synthetic, Verified 22, Denied 1, Warnings 13, Trust anchors 13, Policy v2, Devices 4), then the scope pills and search/filter controls. Click **Real evidence (36)** → show all 36 real events. Then click **Verified**, then **Denied**, then **Warnings**, then **All** within Real evidence.

**Voiceover:**
> "It runs on thirty-six real recorded events from the Pakeeza stack: twenty-two verified, one denied, thirteen warnings, thirteen cryptographic trust anchors. No synthetic padding — every event comes from a recorded artifact or a verified signature, including SSH-signed TLS proofs, DePIN status rows and Chrome Reporting signals. And it refuses to blur the line between proof, logs, and telemetry."

### 0:45–1:15 — Cryptographic proof

**Screen:** Click the `Verified` filter or search `identity.status`; select the **Gateway receipt** event (`identity.status`). Scroll the evidence grid. Click suggestion **"What was verified — and what is NOT claimed?"**; let the answer render.

**Voiceover:**
> "Here is a live gateway receipt for `penguin-sovereign-01` calling `identity.status`. Verified by cryptographic checks: the mTLS client certificate, the Ed25519 policy bundle, its anchor in the hash-chained ledger, and the per-action signature. Now the honest part: this receipt does not claim MDM enrollment, hardware-backed custody, or a mainnet anchor — and neither does the app."

### 1:15–1:35 — Honesty under failure

**Screen:** Click the denied event (`penguin-test-client`, `GET /`) or filter **Denied**. Click **"Why was this handshake denied?"**

**Voiceover:**
> "One handshake was denied for `penguin-test-client`. Could the log tell us exactly why? Copilot says the exact failure reason is not in the evidence pack. It's a recorded handshake log — no per-request signature, no scopes. It says so instead of guessing."

### 1:35–2:15 — The anomaly judges remember

**Screen:** In timeline, select the 21 Dec `saddar-device-01` → `GET /fleet/summary` log. Show the rose **Scope conflict under current policy** box. Then go to **Access Check**, choose `saddar-device-01` + `GET /fleet/summary`; show **DENIED** and the amber historical-log conflict box. Click **"What scope is missing?"** (or ask the same in the input).

**Voiceover:**
> "This is the moment that shows why deterministic checks matter. A 21 December log says `saddar-device-01` was verified on `GET /fleet/summary`. But that log predates policy bundle v2. Today the device has only `health:read` and `telemetry:write` — it lacks `fleet:read`. So the current, deterministic verdict is DENIED, and the old log is clearly labelled historical — not current authorization."

### 2:15–2:35 — Access simulator + Urdu

**Screen:** Stay in Access Check. Switch device to `penguin-sovereign-01`, route `GET /fleet/summary` → **ALLOWED**. Click **"Is this a cryptographically verified decision?"**. Then ask/click **"Translate to Urdu"** and show the Urdu answer.

**Voiceover:**
> "The access simulator evaluates devices against the gateway's route map — and it's honest that this is policy evaluation, not a live TLS handshake. It also answers in Urdu — the same verified facts, for the people who actually operate these devices."

### 2:35–2:55 — Evidence & limits + close

**Screen:** Open **Evidence & Limits**. Slowly scroll past **What is real** and **What is NOT claimed**, the 4 devices, the ledger anchors and provenance. End on the app title/hero.

**Voiceover:**
> "Everything here is grounded in real local artifacts — re-verified at build time, with no private keys copied. Signed policy, hash-chained ledger, mTLS and GhostLane proofs, explained by Gemini with a strict evidence-only prompt. Pakeeza Trust Copilot: proof you can read, and limits you can trust."

## Suggested on-screen title cards (optional)

- 0:00 — **Pakeeza Trust Copilot** · real device-authorization evidence, explained
- 0:45 — **What was verified — and what is NOT claimed**
- 1:35 — **21 Dec log vs policy v2: DENIED now**
- 2:15 — **Deterministic access check · English + Urdu**
- 2:35 — **Real evidence. Honest limits.**

## Backup demo questions (if there is time or a live judge asks)

- "Which devices can call `/fleet/summary` now?" → `clifton-gateway-02` and `penguin-sovereign-01` allowed by scope; `saddar-device-01` and `nginx-proxy-01` lack `fleet:read`.
- "Does ChromeOS management make this TPM-backed?" → No. The ChromeOS host `5CD227324Z` is genuinely managed by `info@fancythreadshouse.com`, but host enrollment and TPM readiness are context only (`used_as_trust_anchor: false`, `hardware_backed_claim: false`). Authorization relies on mTLS identity, signed policy and per-action signatures.
- "How was the GhostLane signature verified?" → Ed25519 over canonical JSON `json.dumps(data, sort_keys=True)`; `hardware_type` is self-reported and does not claim TPM/HSM custody.
- "Why is Chrome Reporting context only?" → it is host telemetry; payloads show an empty `directoryDeviceId` but come from the managed ChromeOS host `5CD227324Z` (the separate Linux Chrome inside Crostini is the unmanaged layer), and it is never used as a trust anchor.
- "Is the policy ledger on-chain?" → No; it is a local hash chain, not a mainnet anchor.
  - "What is the evidence breakdown?" → 36 real events, 0 synthetic: 13 trust anchors (policy anchors/bundle/receipt/status/GhostLane/6 verified TLS proofs), 10 recorded mTLS logs (8 predating policy v2), 6 DePIN ledger status rows (context, warning), 6 Chrome Reporting rows (context, warning), and 1 TLS proof whose SSH signature does not verify (`tls-proof-20261217-224116`, warning, `trust_anchor: false`).
- "How is AI wired into the repo?" → grounded MCP evidence server (`mcp/server.mjs`), CLI assistant (`tools/ai/ask.mjs`), Gemini-backed issue/PR triage + weekly digest workflows, and Copilot agent setup — see `docs/ai-tools.md`.

## Screenshot checklist (for the form and repo)

Required by the official submission form:

- [ ] **App open in AI Studio** (include the AI Studio Build UI/chrome so reviewers see it was built there) → save as `docs/screenshots/ai-studio-app.png`.

Recommended extras (web-app captures already exist; recapture from the AI Studio app once live):

- [ ] Trust Timeline with gateway receipt or GhostLane event selected (and real-only scope pills visible) → `docs/screenshots/ai-studio-timeline.png`
- [ ] Access Check with `saddar-device-01` → `GET /fleet/summary` **DENIED** + historical conflict box → `docs/screenshots/ai-studio-access-denied.png`
- [ ] Evidence & Limits showing **What is real** / **What is NOT claimed** → `docs/screenshots/ai-studio-evidence.png`
- [ ] Optional: Copilot answer in English + Urdu → `docs/screenshots/ai-studio-copilot.png`

Keep files under a few MB each; PNG is fine. Do not include browser tabs with personal data.
