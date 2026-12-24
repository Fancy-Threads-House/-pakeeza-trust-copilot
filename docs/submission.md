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

- [ ] Timeline loads all **20** events with stats **16 verified / 1 denied / 3 warnings / policy v2 / 4 devices**, search works, all filters work.
- [ ] Clicking device chips jumps to **Access Check** with that device selected.
- [ ] `penguin-sovereign-01` → `GET /fleet/summary` = **ALLOWED**.
- [ ] `saddar-device-01` → `GET /fleet/summary` = **DENIED** (missing `fleet:read`) **and** shows the historical-log conflict box (21 Dec log predates policy v2).
- [ ] `nginx-proxy-01` → `GET /health` = **DENIED** (missing `health:read`).
- [ ] Selecting the gateway receipt shows per-action signature, bundle signature, ledger anchor verified, and the explicit not-claimed fields.
- [ ] Selecting the 21 Dec `saddar-device-01` `/fleet/summary` log shows the rose **scope conflict** box.
- [ ] Copilot answers these correctly (Gemini live or fallback):
  1. "Why was `penguin-test-client` denied?" → recorded handshake denial; exact reason not in evidence; not in policy bundle v2.
  2. "Was `saddar-device-01` authorized to call `/fleet/summary`?" → DENIED under current policy (missing `fleet:read`); historical log predates bundle v2.
  3. "What is NOT claimed in this receipt?" → no MDM/enterprise enrollment, no TPM/HSM hardware-backed custody, no mainnet anchor.
  4. "Translate the verdict to Urdu." → concise Urdu answer.
- [ ] Evidence & Limits shows **What is real**, **What is NOT claimed**, devices, policy verification, ledger anchors, provenance, context signals and the 3-step "How Trust Copilot works".
- [ ] No console errors; mobile width has no horizontal overflow.
- [ ] No secret/API key appears in browser source or network responses.

## Copy-paste submission text

### One-line pitch

> **Pakeeza Trust Copilot** turns real signed device-authorization evidence into plain-language answers and deterministic access checks — with an honest line between cryptographic proof, recorded logs and context telemetry.

### Short description (~160 words)

> Pakeeza Trust Copilot is a Gemini-powered explainer for real cryptographic device-authorization evidence from the Pakeeza security stack. It presents a Trust Timeline of 20 real events — signed mTLS gateway and device receipts, an Ed25519 signed policy bundle anchored in a hash-chained ledger, mTLS handshake logs, GhostLane broadcasts and context telemetry — and lets judges ask Gemini what happened and why, with every answer grounded only in the evidence pack. A deterministic Access Check simulates device → route authorization from policy scopes and the gateway's route map, and surfaces an honest anomaly: a 21 Dec log for `saddar-device-01` on `GET /fleet/summary` predates policy bundle v2 and is DENIED under current policy. The app is explicit about what is real versus what is not claimed (no MDM enrollment, no TPM/HSM custody, no mainnet anchor). It also answers in Urdu and falls back to a local analyst when Gemini is unavailable.

### Extended description (~260 words, if the form allows)

> **Pakeeza Trust Copilot — ask your audit trail what happened, and why.**
>
> Pakeeza authorizes device actions using mTLS client certificates, signed device-policy bundles, a hash-chained policy ledger and per-action Ed25519 signatures, plus a GhostLane broadcast gateway. The problem is that this evidence is hard to read and easy to over-claim. Trust Copilot makes it legible.
>
> The app runs on a verified evidence pack of 20 real events from the Pakeeza stack: 16 verified, 1 denied, 3 warnings, 4 devices, policy bundle v2 and a 2-entry policy ledger. Gemini answers questions grounded strictly in that evidence, citing concrete identifiers and separating VERIFIED cryptographic checks from RECORDED logs and CONTEXT telemetry.
>
> Highlights:
> - **Trust Timeline:** filter and inspect every event, view per-type evidence fields and raw JSON, and see honesty notes inline.
> - **Access Check:** a deterministic device → route simulator. `saddar-device-01` → `GET /fleet/summary` is DENIED today (missing `fleet:read`), even though a 21 Dec log says verified — that log predates policy v2 and is clearly flagged as historical. `penguin-sovereign-01` → `GET /fleet/summary` is ALLOWED.
> - **Honest limits:** no MDM/ChromeOS enterprise enrollment, no TPM/HSM-backed custody, no mainnet anchor. Chrome Reporting and DePIN status are labelled context only.
> - **Bilingual:** explanations are also available in Urdu.
>
> Built with Google AI Studio Build and Gemini; the local prototype, evidence builder and strict system prompt are public for verification.

If the form has a separate "technology" field: `Google AI Studio Build, Gemini API (gemini-2.5-flash), Ed25519, mTLS, hash-chained ledger, Node.js, React/TypeScript`.

## Public repo publication

The repo is initialized locally with a clean commit and `origin` set to
`git@github.com:faysaljahangeer/pakeeza-trust-copilot.git` (SSH). The GitHub
account/repository still needs to be created, and your SSH public key added to
GitHub, before the first push.

GitHub no longer accepts account passwords for `git push`. Use the SSH key
generated for this machine:

```bash
cat ~/.ssh/id_ed25519_github.pub   # copy this public key (never share the private key)
```

Add it at GitHub → **Settings → SSH and GPG keys → New SSH key**, then verify:

```bash
ssh -T git@github.com              # expect: Hi <username>! You've successfully authenticated...
```

Create an empty **PUBLIC** repo named `pakeeza-trust-copilot` on GitHub (no
README/license), then push:

```bash
cd ~/projects/pakeeza-trust-copilot
git remote -v                      # origin git@github.com:faysaljahangeer/pakeeza-trust-copilot.git
git branch -M main
git push -u origin main
```

If `origin` is ever missing, add it with:

```bash
git remote add origin git@github.com:faysaljahangeer/pakeeza-trust-copilot.git
```

<details>
<summary>Alternative: HTTPS with a Personal Access Token (PAT)</summary>

Create a fine-grained PAT with **Contents: Read and write** access to this repo
(never use your account password, and never paste the token into chat or files):

```bash
git remote set-url origin https://github.com/faysaljahangeer/pakeeza-trust-copilot.git
git push -u origin main
# Username: faysaljahangeer
# Password: <paste the PAT>
```

</details>

If `gh` is available/installed and authenticated, this also works:

```bash
gh repo create pakeeza-trust-copilot --public --source=. --remote=origin --push
```

Before pushing publicly:

- [ ] Review [`README.md`](../README.md#privacy-and-public-release-notes). `data/trust-events.json` contains real logs including a user email, IPs and public keys/fingerprints. If you do not want those public, redact them in `data/build_dataset.py`, rebuild the dataset and prompt, and re-commit.
- [ ] Confirm no `.env`, API keys, private keys or CNIC are tracked: `git ls-files | grep -Ei 'env|key|pem|cnic'` should show only docs/expected files.
- [ ] Add the final public AI Studio link and repo link to the README once known, and commit/push that update.

## Final pre-submit check (5 minutes before submitting)

- [ ] App link opens in incognito and is **Public** (not restricted).
- [ ] Project ID starts with `gdp-event-` and matches the project imported into AI Studio.
- [ ] Screenshot clearly shows the app open in AI Studio.
- [ ] Description mentions Google AI Studio / Gemini and the honest-limits angle.
- [ ] CNIC entered correctly (one entry per CNIC; resubmission replaces earlier entry).
- [ ] Submission completed before **Sunday 27 December 2026, 11:59 PM**.
