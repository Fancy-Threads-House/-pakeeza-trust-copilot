# Submission runbook — Cloud DevFest 2026 Buildathon (Islamabad)

Last checked against the live official page: **25 Dec 2026** — <https://gdgcloud.pk/buildathon>.

## Official rules at a glance

- **Solo / individuals only** — one person per project, one entry per CNIC. Resubmitting replaces your earlier entry.
- **Opens:** Friday, 25 December 2026, **6:00 PM** (when the daily cloud-credits link appears and the submission form opens).
- **Deadline:** Sunday, 27 December 2026, **11:59 PM** — the form closes after that.
- **All approved submissions** get a certificate; the **best 3** get premium DevFest swag + certificate delivered by TCS.
- **The entry must be built in Google AI Studio and shared as Public** so judges can open it.
- Official form asks for: **CNIC, app link, Project ID, a short description, a screenshot** (of the app open in AI Studio).
- Official page does **not** ask for a GitHub repo; the participant's pasted announcement says **live link + public GitHub/GitLab repo**. Publish this repo publicly to satisfy both.

> Do not paste your CNIC or Google credentials into the repo, docs or chat. Fill them only in the official form.

## Step-by-step checklist (do these in order on 25–27 Dec)

- [ ] **1. Open today's credits link** on <https://gdgcloud.pk/buildathon> when it appears at 6:00 PM. A new link is posted daily; if one is full/expired, return next day.
- [ ] **2. Claim Credits** — sign in with your Google account (`faysaljahangir666@gmail.com`), accept terms, tick captcha.
- [ ] **3. Create Project** — press → then **Create Project**. Google creates an event project on a temporary billing account with ~12h "Event credit" timer.
- [ ] **4. Copy the Project ID** (`gdp-event-…`) from **You're all set!**. Keep it for both AI Studio and the form. Your project stays after the temporary billing closes.
- [ ] **5. Import into AI Studio** — go to <https://aistudio.google.com> signed in with the same Google account → menu **Dashboard** → **Import projects** → search for the `gdp-event-…` Project ID → import.
- [ ] **6. Build in AI Studio** — open **Build**. Paste the entire contents of [`prompts/ai-studio-build-prompt.md`](../prompts/ai-studio-build-prompt.md) and let Gemini build it. (AI Studio configures `GEMINI_API_KEY` server-side; do not hard-code any API key in client code.)
- [ ] **7. Test the built app** against the acceptance checks below. Keep iterating in the Build chat until all pass.
- [ ] **8. Take screenshot of the app open in AI Studio** → save as `docs/screenshots/ai-studio-app.png`.
- [ ] **9. Share** — open **Share** → under **General access** choose **Public: Anyone with the link can view** → **Copy link**.
- [ ] **10. Verify judge access** — open the copied link in an incognito window (not signed in) and confirm the app loads and the chat answers.
- [ ] **11. Publish this repo publicly** (see below) and replace README placeholders if any (there are currently none; add the live links once known).
- [ ] **12. Submit the form** with CNIC, Public app link, Project ID, description, screenshot. Save the confirmation. If you improve the app later, resubmit before the deadline.

## Acceptance checks for the AI Studio build

> The reference implementation is live at <https://the-lord-sea.web.app/> (static PWA, real-only **36-event pack** with 0 synthetic events) and uses **Firebase AI Logic + App Check** for browser Gemini plus a read-only Firestore status snapshot (see [`firebase.md`](firebase.md)). The AI Studio build embeds the same 36 real events (0 synthetic, no client-side synthetic generator), a **Web3 & ZK** tab (Sepolia testnet only), and an **Endpoint & Ops** tab (managed ChromeOS host telemetry, TPM/cryptohome readiness, offline supervisor report — all context only, not Pakeeza trust anchors).

- [ ] Timeline total is **36 real events, 0 synthetic**: stats strip shows Total 36, Verified 22, Denied 1, Warnings 13, Trust anchors 13, Policy v2, Devices 4.
- [ ] Scope pills show **All events (real-only) 36** and **Real evidence 36**; filters/search respect the active scope; pagination is 50/page (`1–36 of 36 · page 1/1`). No synthetic scale-test pill is rendered; a defensive synthetic filter yields 0 rows.
- [ ] There is no synthetic padding: every event carries `synthetic: false` and `evidence_class: "real_evidence"`.
- [ ] Clicking device chips jumps to **Access Check** with that device selected.
- [ ] `penguin-sovereign-01` → `GET /fleet/summary` = **ALLOWED**.
- [ ] `saddar-device-01` → `GET /fleet/summary` = **DENIED** (missing `fleet:read`) **and** shows the historical-log conflict box for the 1 real 21 Dec log.
- [ ] `nginx-proxy-01` → `GET /health` = **DENIED** (missing `health:read`).
- [ ] Selecting the gateway receipt shows per-action signature, bundle signature, ledger anchor verified, and the explicit not-claimed fields.
- [ ] Selecting the 21 Dec `saddar-device-01` `/fleet/summary` log shows the **scope conflict** box.
- [ ] Copilot answers these correctly (Gemini live or fallback):
  1. "Why was `penguin-test-client` denied?" → recorded handshake denial; exact reason not in evidence; not in policy bundle v2.
  2. "Was `saddar-device-01` authorized to call `/fleet/summary`?" → DENIED under current policy (missing `fleet:read`); historical log predates bundle v2.
  3. "What is NOT claimed in this receipt?" → no MDM/enterprise enrollment as a Pakeeza trust anchor, no TPM/HSM hardware-backed custody, no mainnet anchor.
  4. "Translate the verdict to Urdu." → concise Urdu answer.
  5. "Is the ChromeOS host unmanaged?" → No — host `5CD227324Z` is genuinely managed by `info@fancythreadshouse.com`; the separate Linux Google Chrome inside Crostini is the unmanaged layer; host enrollment/TPM are context only, never Pakeeza trust anchors.
- [ ] **Web3 & ZK** renders the Sepolia testnet-only layer and labels mainnet NOT deployed / NOT claimed.
- [ ] **Endpoint & Ops** renders managed host telemetry, TPM/cryptohome readiness as context only (`used_as_trust_anchor: false`), and the offline supervisor report with skipped live Jira/Firebase rows shown as **SKIP**, not PASS.
- [ ] Evidence & Limits shows **What is real**, **What is NOT claimed**, devices, policy verification, ledger anchors, the evidence chain panel, the **Firebase & Google Cloud integration** panel, provenance, context signals and the 3-step "How Trust Copilot works".
- [ ] `/api/explain` context is capped (focus event + ≤40 relevant/recent events + `event_index_total`), not the whole dataset.
- [ ] No console errors; mobile width has no horizontal overflow.
- [ ] No secret/API key appears in browser source or network responses.

The hosted reference PWA's real-only UI logic is also covered by a Node harness (boot → 36 real events / 50 cards / page 1 of 1 → scope chips → search → Access Check saddar conflict = 1 real log → Endpoint & Ops skip rendering).

## Copy-paste submission text

### One-line pitch

> **Pakeeza Trust Copilot** turns real signed device-authorization evidence into plain-language answers and deterministic access checks — with an honest line between cryptographic proof, recorded logs and context telemetry.

### Short description (~160 words)

> Pakeeza Trust Copilot is a Gemini-powered explainer for real cryptographic device-authorization evidence from the Pakeeza security stack. It presents a real-only Trust Timeline of 36 events — 22 verified, 1 denied, 13 warnings, 13 trust anchors — covering signed mTLS gateway and device receipts, an Ed25519 signed policy bundle anchored in a hash-chained ledger, recorded mTLS handshake logs, GhostLane broadcasts, SSH-signed TLS proofs and context telemetry, with search, scope filters and pagination so judges can ask Gemini what happened and why with every answer grounded only in the evidence pack. A deterministic Access Check simulates device → route authorization from policy scopes and the gateway's route map, and surfaces an honest anomaly: a 21 Dec log for `saddar-device-01` on `GET /fleet/summary` predates policy bundle v2 and is DENIED under current policy. The app also shows a Sepolia-testnet-only Web3/ZK layer and an Endpoint & Ops tab for managed ChromeOS host telemetry, TPM readiness and an offline infrastructure-supervisor report — all explicitly context only. It is explicit about what is real versus what is not claimed (no Pakeeza management authority, no TPM/HSM custody, no mainnet anchor). It also answers in Urdu and falls back to a local analyst when Gemini is unavailable.

### Extended description (~260 words, if the form allows)

> **Pakeeza Trust Copilot — ask your audit trail what happened, and why.**
>
> Pakeeza authorizes device actions using mTLS client certificates, signed device-policy bundles, a hash-chained policy ledger and per-action Ed25519 signatures, plus a GhostLane broadcast gateway. The problem is that this evidence is hard to read and easy to over-claim. Trust Copilot makes it legible.
>
> The app runs on a verified real-only evidence pack of 36 events from the Pakeeza stack: 22 verified, 1 denied, 13 warnings, 13 trust anchors, 4 devices, policy bundle v2 and a 2-entry policy ledger — with zero synthetic padding. Gemini answers questions grounded strictly in that evidence, citing concrete identifiers and separating VERIFIED cryptographic checks from RECORDED logs and CONTEXT telemetry.
>
> Highlights:
> - **Trust Timeline:** filter, search and paginate across 36 real events, inspect per-type evidence fields and raw JSON, and see honesty notes inline.
> - **Access Check:** a deterministic device → route simulator. `saddar-device-01` → `GET /fleet/summary` is DENIED today (missing `fleet:read`), even though a 21 Dec log says verified — that log predates policy v2 and is clearly flagged as historical. `penguin-sovereign-01` → `GET /fleet/summary` is ALLOWED.
> - **Web3 & ZK:** real Ethereum Sepolia testnet artifacts — ZoKrates Groth16 proof, deployed verifier, Merkle proof bundle and PGL anchors — recomputed offline in the browser; mainnet is NOT deployed and NOT claimed.
> - **Endpoint & Ops:** managed ChromeOS host `5CD227324Z` telemetry (enrolled to `info@fancythreadshouse.com`), cryptohome/TPM readiness and an offline infrastructure-supervisor report. All context only, never Pakeeza trust anchors; skipped live checks render as SKIP. The separate Linux Chrome inside Crostini is the unmanaged layer.
> - **Honest limits:** no Pakeeza management authority, no TPM/HSM-backed custody, no mainnet anchor. Chrome Reporting, host telemetry and DePIN status are labelled context only.
> - **Bilingual:** explanations are also available in Urdu.
> - **AI everywhere:** the same evidence pack is exposed through an MCP server, a grounded CLI, and GitHub Actions AI triage/review.
>
> Built with Google AI Studio Build and Gemini; the public web app, offline verifier utility, provider-agnostic AI federation, evidence builder, MCP server and strict system prompt are public for verification.

If the form has a separate "technology" field: `Google AI Studio Build, Gemini API (gemini-2.5-flash), Ed25519, mTLS, hash-chained ledger, Node.js, React/TypeScript`.

## Public repo publication

The public repository is live and has been verified unauthenticated (HTTP 200):

**https://github.com/Fancy-Threads-House/-pakeeza-trust-copilot**

- Owner/org: `Fancy-Threads-House`; visibility: **Public**; default branch: `main`.
- Latest commit at last check: see `git log -1` (real-only 36-event pack, Web3 & ZK, Endpoint & Ops with managed host telemetry and offline supervisor, evidence chain, AI integrations). Earlier milestone: `0dba2aa` (Play private-app TWA + hosted PWA).
- AI integrations are documented in [`docs/ai-tools.md`](ai-tools.md): MCP evidence server, grounded CLI, GitHub Actions AI triage/digest (optional `GEMINI_API_KEY` repo secret) and Copilot agent setup.
- This machine pushes via SSH as `faysaljahangeer` with the `buildathon` key
  (`~/.ssh/id_ed25519_github`); commits use the GitHub noreply address
  `201453305+faysaljahangeer@users.noreply.github.com` so GitHub email privacy
  protection accepts the push.
- The repository was created with the **SHA-256** object format, so the local
  repo was reinitialized with `git init --object-format=sha256` (the previous
  SHA-1 `.git` backup is at `/tmp/opencode/trust-copilot-git-sha1-backup`).

> **Name note:** the repo URL contains a leading hyphen (`-pakeeza-trust-copilot`).
> If you rename it in **Settings → General → Repository name** to
> `pakeeza-trust-copilot`, GitHub redirects the old URL, but update the remote:
>
> ```bash
> git remote set-url origin git@github.com:Fancy-Threads-House/pakeeza-trust-copilot.git
> ```
>
> and replace the repo URL in `README.md` and this file.

Remote setup and push commands (already completed):

```bash
cd ~/projects/pakeeza-trust-copilot
git remote -v   # origin git@github.com:Fancy-Threads-House/-pakeeza-trust-copilot.git
git push -u origin main
```

Before sharing widely:

- [ ] Review [`README.md`](../README.md#privacy-and-public-release-notes). `data/trust-events.json` contains real logs including a user email, IPs and public keys/fingerprints. The repo is already public; if you want those redacted, edit `data/build_dataset.py`, rebuild the dataset and prompt, commit and push, and note the redaction.
- [ ] Confirm no `.env`, API keys, private keys or CNIC are tracked: `git ls-files | grep -Ei 'env|key|pem|cnic'` should show only docs/expected files.
- [ ] Add the final public AI Studio link to the README once known, and commit/push that update.

## Final pre-submit check (5 minutes before submitting)

- [ ] App link opens in incognito and is **Public** (not restricted).
- [ ] Project ID starts with `gdp-event-` and matches the project imported into AI Studio.
- [ ] Screenshot clearly shows the app open in AI Studio.
- [ ] Description mentions Google AI Studio / Gemini and the honest-limits angle.
- [ ] CNIC entered correctly (one entry per CNIC; resubmission replaces earlier entry).
- [ ] Submission completed before **Sunday 27 December 2026, 11:59 PM**.
