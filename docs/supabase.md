# Supabase / Postgres mirror

Pakeeza Trust Copilot keeps a **public, read-only Postgres mirror** of its
verified evidence pack and read-only status snapshots, defined as SQL migrations
that apply cleanly to Supabase (or any PostgreSQL 15+ database).

> **Current status (2026-12-30): schema-ready and locally Postgres-validated;
> no hosted Supabase project is linked.** The migration and generated seed SQL
> were executed against **PGlite 0.6.4 (PostgreSQL 19 WASM)** locally — 12/12
> checks — because this environment has no `SUPABASE_URL` / keys, no Supabase
> CLI login, and no Docker. `hosted_project_provisioned=false` and
> `hosted_push_performed=false` in `data/supabase/supabase-status.json`. Never
> describe the local PGlite run as a hosted Supabase test.

See [`docs/platform-analysis.md`](platform-analysis.md) for the full platform
and records analysis that this mirror stores.

## Files

| Path | Purpose |
|---|---|
| `supabase/config.toml` | Supabase CLI project config (project id, ports, auth disabled signup, storage off; **no keys**) |
| `supabase/migrations/20261228000000_pakeeza_platform.sql` | Idempotent schema: 10 tables, 3 views, indexes, check constraints, RLS + read-only policies, grants, comments |
| `data/supabase/supabase.json` | Public config + expected table row counts (`pakeeza.supabase-config/v1`) |
| `data/supabase/supabase-status.json` | Generated status + platform records analysis (`pakeeza.supabase-status/v1`, no secrets) |
| `data/supabase/local-pg-validation.json` | Local PGlite validation report (`pakeeza.supabase-local-pg-validation/v1`) |
| `tools/supabase_sync.mjs` | Zero-dependency analyzer / status generator / seed SQL exporter / optional PostgREST probe + push |
| `tools/supabase_pglite_validate.mjs` | Optional local Postgres validation using PGlite (not a repo dependency; point `PGLITE_MODULE` at it) |

The migration copy is not in `hosting/` (the browser only needs
`/data/supabase/supabase-status.json`).

## Schema (10 tables, 3 views)

| Table | Rows | Source |
|---|---:|---|
| `evidence_events` | 36 | `data/trust-events.json` (36 real, 0 synthetic; `synthetic`, `evidence_class`, `trust_anchor`, `predates_policy_bundle_v2`) |
| `policy_ledger` | 2 | `dataset.ledger` (SHA-256 hash chain entries) |
| `devices` | 4 | `dataset.devices` (scopes, registry flag, certificate) |
| `access_matrix` | 5 | `dataset.access_matrix` (route → required scope/action) |
| `access_simulations` | 20 | recomputed deterministic `evaluateAccess` verdicts (10 ALLOWED / 10 DENIED, legacy conflict flags) |
| `web3_artifacts` | 8 | `data/web3/*` files with byte size + SHA-256 (Sepolia testnet only) |
| `adagio_partners` | 14 | `data/monetization/adagio-status.json` bidding partners + `ads.txt` status/lines |
| `org_projects` | 8 | `data/governance/info-org-status.json` projects (no IAM emails) |
| `org_policies` | 8 | `info-org` org policy constraints/state (no IAM emails) |
| `platform_snapshots` | 5 | combined snapshots: evidence chain, Web3/ZK summary, Adagio summary, redacted info-org summary, platform analysis |
| **Total** | **110** | |

Views (all `security_invoker = true`):

- `real_evidence_events` — 36 rows (`synthetic = false`).
- `synthetic_scale_events` — 0 rows (legacy view kept for schema compatibility;
  if a defensive synthetic row ever existed it would never be proof).
- `platform_counts` — single row of 29 aggregate counters used by UI/sync
  verification (`evidence_events_total`, `real_events`, `synthetic_events`,
  `real_verified=22`, `real_denied=1`, `real_warning=13`,
  `synthetic_verified=0`, `synthetic_denied=0`, `real_trust_anchors=13`,
  `synthetic_trust_anchors=0`, `real_mtls_logs=10`,
  `legacy_mtls_predating_policy_v2=8`, `devices_total=4`, `routes_total=5`,
  `access_simulations_total=20`, `access_allowed=10`, `access_denied=10`,
  `policy_ledger_entries=2`, `policy_sequence=2`, `web3_artifacts_total=8`,
  `adagio_partners_total=14`, `adagio_partners_active_ads_txt=5`,
  `adagio_partners_pending_whitelisting=7`, `adagio_partners_not_listed=2`,
  `org_projects_total=8`, `org_policies_total=8`, `org_policies_enforced=7`,
  `org_policies_reset_to_default=1`, `platform_snapshots_total=5`).

Check constraints enforce the honesty invariants in the database itself:

- `evidence_events_class_matches_synthetic`: `synthetic` must match
  `evidence_class` (`synthetic_scale_test` vs `real_evidence`).
- `evidence_events_synthetic_not_trust_anchor`: a synthetic event can never
  have `trust_anchor = true`.
- `decision` limited to `verified | denied | warning | info`.
- SHA-256 hash columns in `policy_ledger` must be 64 lowercase hex chars.

## Security model (RLS)

- RLS enabled on all 10 tables.
- Exactly **10 `SELECT` policies** (`for select to anon, authenticated using
  (true)`) — one per table. **0 write policies** exist for `anon` or
  `authenticated`.
- `revoke all` then `grant select` on tables and views to `anon, authenticated`.
- The server-side `service_role` has table rights; no anon/authenticated write
  path exists. Any future write requires `SUPABASE_SERVICE_ROLE_KEY`, read only
  from the server/CI environment — never committed, never bundled, never
  written to status JSON or Firestore, never sent to the browser.
- No Supabase client key ships in the PWA. The PWA reads the static
  `/data/supabase/supabase-status.json` artifact; it does **not** query
  Supabase directly (`pwa_reads_supabase_directly=false`).
- Supabase Auth, Storage and Realtime are not configured (`config.toml` disables
  signup and storage).

Local PGlite verification (`data/supabase/local-pg-validation.json`, 12/12):

- migration applies twice idempotently (10 tables, 3 views, RLS on all 10,
  10 SELECT-only policies);
- seed SQL (generated, 116 KB) applies twice idempotently with exact counts
  (110 rows);
- views return 36 / 0 and `platform_counts` matches computed analysis;
- `anon` SELECT works; INSERT/UPDATE/DELETE denied (`permission denied for table
  evidence_events`);
- `authenticated` SELECT works; INSERT/DELETE denied;
- `service_role` INSERT/UPDATE/DELETE works and a
  `synthetic=true + trust_anchor=true` row is rejected by the check constraint;
- 0 synthetic trust anchors, 0 label mismatches.

## Commands

```bash
# Offline analysis + status snapshot (no network, no credentials)
node tools/supabase_sync.mjs                    # human summary
node tools/supabase_sync.mjs --write            # regenerate data/supabase/supabase-status.json
node tools/supabase_sync.mjs --check            # 34 offline CI checks
node tools/supabase_sync.mjs --check --json     # machine-readable checks

# Deterministic seed SQL (not committed; ~116 KB)
node tools/supabase_sync.mjs --export-sql supabase/seed.sql
# or: npm run supabase:seed

# Optional live Supabase REST probe (read-only) + regenerate status
SUPABASE_URL=https://<ref>.supabase.co \
SUPABASE_ANON_KEY=... \
node tools/supabase_sync.mjs --live --write
# or: npm run supabase:status  (env only; keys never printed/stored)

# Push the 110 rows (needs server-side service role key) then probe counts
SUPABASE_URL=https://<ref>.supabase.co \
SUPABASE_ANON_KEY=... \
SUPABASE_SERVICE_ROLE_KEY=... \
node tools/supabase_sync.mjs --push --live --write
# or: npm run supabase:push

# Local Postgres validation (PGlite outside the repo)
mkdir -p /tmp/pglite && cd /tmp/pglite && npm init -y && npm i @electric-sql/pglite@0.6.4 && cd -
PGLITE_MODULE=/tmp/pglite/node_modules/@electric-sql/pglite/dist/index.js \
  node tools/supabase_pglite_validate.mjs --write
# or: npm run supabase:validate (requires PGLITE_MODULE)
```

## Linking a hosted Supabase project (not done here)

1. Create a project in the Supabase dashboard (or `supabase projects create
   ...`) and note the project ref.
2. Link and push the schema (Supabase CLI, run from the repo root):

   ```bash
   supabase link --project-ref <your-project-ref>
   supabase db push          # applies supabase/migrations/20261228000000_pakeeza_platform.sql
   ```

   Alternatively paste the migration file into the Supabase SQL editor.
3. Export the seed SQL locally (`node tools/supabase_sync.mjs --export-sql
   supabase/seed.sql`) and apply it via `psql "$DATABASE_URL" -f
   supabase/seed.sql` or run the push command with
   `SUPABASE_URL`/`SUPABASE_SERVICE_ROLE_KEY` (PostgREST upsert in batches).
   Keep `supabase/seed.sql` out of git (it is a generated artifact).
4. Export `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` in
   your shell only and run:

   ```bash
   node tools/supabase_sync.mjs --push --live --write
   ```

   This pushes rows, probes `/rest/v1/platform_counts` with the read-only anon
   key, checks the 29 counters against local expectations, and updates
   `hosted_project_provisioned` / `hosted_push_performed` / `live` in
   `data/supabase/supabase-status.json`. No key is written to disk.
5. Verify RLS from the SQL editor or with anon key:

   ```sql
   -- as anon / authenticated: reads succeed, writes must fail
   select count(*) from public.real_evidence_events;   -- 36
   select * from public.platform_counts;               -- 1 row of counters
   insert into public.evidence_events (id, ts, source, type, actor, action, decision, summary)
     values ('x', now(), 'x', 'x', 'x', 'x', 'verified', 'x'); -- must fail
   ```

6. Rebuild/deploy hosting (`python3 tools/build_hosting.py && firebase deploy
   --only hosting --project the-lord-sea`) and republish Firestore
   (`python3 tools/firebase_sync.py`) so the hosted snapshot reflects the live
   link. If the project settings change, rotate keys and never commit them.

## Where the Supabase status surfaces

- **PWA (Evidence & Limits tab):** "Supabase / Postgres mirror & platform
  records analysis" panel — schema counts, RLS, local validation, hosted
  provisioning status, records analysis, blockers and limits; backed by
  `/data/supabase/supabase-status.json`.
- **Server:** static route `/data/supabase/supabase-status.json`;
  `/api/health` includes a `supabase` summary (schema/rows/RLS/validation/
  hosted flags; no secrets).
- **MCP:** tool `pakeeza_supabase_status` (9 tools total in `mcp/server.mjs`).
- **Offline analyst / CLI:** `node tools/ai/ask.mjs --offline "Analyze the
  entire platform and records"` or ask about Supabase/Postgres/RLS.
- **Firestore:** 28 guarded `supabase_*` fields on
  `pakeeza_copilot/public_status` (published by `tools/firebase_sync.py`; no
  keys, no secrets, no IAM emails).
- **Hosting build:** `tools/build_hosting.py` validates the Supabase status
  schema, read-only flags, validation result, counts and secret patterns before
  copying `data/supabase/supabase-status.json` into the bundle.
- **CI:** syntax checks; 34-check offline verification; PGlite dynamic
  execution (12/12) after installing `@electric-sql/pglite@0.6.4` in `/tmp`;
  hosting build; MCP smoke covering all 9 tools.

## Honesty limits and blockers

1. **No hosted Supabase project is provisioned or linked here.** No
   `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, Supabase
   access token, CLI session, or Docker/local Postgres stack exists in this
   environment. `live.configured=false`, `hosted_project_provisioned=false`.
2. **PGlite ≠ hosted Supabase.** The local run used PostgreSQL 19 WASM with
   manually created `anon`, `authenticated` and `service_role` roles; it does
   not exercise Supabase Auth, PostgREST, API gateway observability or hosted
   role defaults. Re-run live probes after linking.
3. **No Supabase key or secret is stored** in the repo, `data/supabase/*`,
   Firestore, status snapshots, or the browser bundle. There is no Supabase
   client in the PWA and no client write path.
4. **Records analysis scope** is derived only from tracked local evidence:
   36 real events (10 mTLS logs, 8 pre-v2, 1 legacy scope conflict, 6 DePIN
   status warnings, 6 Chrome Reporting warnings, 1 denied handshake, 13 trust
   anchors — including 6 verified SSH-signed TLS proofs and 1 signature-mismatch
   warning), 0 synthetic events, Web3 Sepolia testnet artifacts, Adagio
   read-only org metadata, and the read-only Google Cloud `info-org` snapshot.
   It is not an independent audit and makes no MDM/TPM/HSM/KMS/mainnet/revenue
   claims.
5. **Push path is untested against a live Supabase project** (cannot be, without
   credentials). It uses PostgREST upsert (`Prefer:
   resolution=merge-duplicates`) in batches and a read-only count probe; if the
   hosted project's PostgREST schema cache or RLS differs, the probe returns an
   error (keys redacted) and `live.ok=false` rather than claiming success.
6. **Seed SQL is generated on demand** and not committed (avoids duplicating
   the tracked dataset). `data/supabase/local-pg-validation.json` records the
   generated seed SHA-256 at validation time; regenerate the SQL after a
   dataset/status rebuild.
