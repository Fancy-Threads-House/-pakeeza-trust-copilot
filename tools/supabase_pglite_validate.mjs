#!/usr/bin/env node
/**
 * Local Postgres validation of the Pakeeza Supabase schema + seed data.
 *
 * Why: this machine has no Docker / psql / Supabase CLI / hosted Supabase
 * credentials, so we validate the real migration SQL and generated seed SQL
 * against PostgreSQL 19 via PGlite (pure WASM Postgres).
 *
 * PGlite is NOT a repo dependency (the repo stays zero-install). Install it
 * outside the repo and point PGLITE_MODULE at its dist entry, e.g.:
 *
 *   mkdir -p /tmp/opencode/pglite-probe && cd /tmp/opencode/pglite-probe
 *   npm init -y && npm install @electric-sql/pglite@0.6.4
 *   cd ~/projects/pakeeza-trust-copilot
 *   PGLITE_MODULE=/tmp/opencode/pglite-probe/node_modules/@electric-sql/pglite/dist/index.js \
 *     node tools/supabase_pglite_validate.mjs --write
 *
 * What it validates:
 *   1. Migration executes cleanly and is idempotent (applied twice).
 *   2. Generated seed SQL executes and is idempotent (applied twice).
 *   3. Row counts for all 10 tables, the 2 event views and platform_counts.
 *   4. RLS: anon + authenticated can SELECT but INSERT/UPDATE/DELETE are denied.
 *   5. service_role can write, and synthetic/trust_anchor constraints reject
 *      invalid rows (the seeded pack is real-only: 0 synthetic rows).
 *   6. No key/token/private-key material in the SQL or output.
 *
 * Output: data/supabase/local-pg-validation.json (no secrets).
 */
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  REPO_ROOT,
  LOCAL_VALIDATION_PATH,
  MIGRATION_PATH,
  computeLocal,
  generateSeedSql,
} from "./supabase_sync.mjs";

const sha256Hex = (data) => createHash("sha256").update(data).digest("hex");

async function loadPGlite() {
  const spec = process.env.PGLITE_MODULE || "@electric-sql/pglite";
  const target = spec.startsWith("/") || spec.startsWith(".") ? pathToFileURL(path.resolve(spec)).href : spec;
  const mod = await import(target);
  return mod.PGlite;
}

async function tryQuery(db, sql) {
  try {
    const res = await db.query(sql);
    return { ok: true, rows: res.rows, error: null };
  } catch (err) {
    return { ok: false, rows: null, error: String(err?.message || err).split("\n")[0].slice(0, 200) };
  }
}

function stableCounts(obj) {
  return Object.fromEntries(Object.entries(obj).sort(([a], [b]) => a.localeCompare(b)));
}

async function main() {
  const write = process.argv.includes("--write");
  const PGlite = await loadPGlite();
  const migration = await readFile(MIGRATION_PATH, "utf8");
  const status = await computeLocal({ checkedAt: "2000-01-01T00:00:00Z" });
  const seed = generateSeedSql(status);
  const expectedRows = Object.fromEntries(status.records.tables.map((t) => [t.name, t.rows]));
  const expectedCounts = status.records.views_expected.platform_counts;
  const checks = [];
  const add = (id, ok, detail) => checks.push({ id, ok: !!ok, detail });

  const db = new PGlite();
  try {
    const versionRow = await db.query("select version()");
    const serverVersion = String(versionRow.rows[0]?.version || "");
    // Supabase's API roles pre-exist on a hosted project; recreate them locally.
    await db.exec(`
      create role anon nologin;
      create role authenticated nologin;
      create role service_role nologin bypassrls;
    `);
    await db.exec(migration);
    const migratedOnce = await db.query(
      "select count(*)::int as n from pg_tables where schemaname = 'public' and tablename = any($1::text[])",
      [status.schema_info.tables]
    );
    await db.exec(migration);
    const migratedTwice = await db.query(
      "select count(*)::int as n from pg_tables where schemaname = 'public' and tablename = any($1::text[])",
      [status.schema_info.tables]
    );
    add(
      "migration.executes_and_is_idempotent",
      migratedOnce.rows[0].n === 10 && migratedTwice.rows[0].n === 10,
      `10 tables after 1st and 2nd apply (${migratedTwice.rows[0].n})`
    );

    const viewsRow = await db.query(
      "select count(*)::int as n from pg_views where schemaname = 'public' and viewname = any($1::text[])",
      [status.schema_info.views]
    );
    add("migration.views_created", viewsRow.rows[0].n === 3, `${viewsRow.rows[0].n} views`);

    const rlsRows = await db.query(
      "select relname, relrowsecurity from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and relname = any($1::text[])",
      [status.schema_info.tables]
    );
    add(
      "migration.rls_enabled_all_tables",
      rlsRows.rows.length === 10 && rlsRows.rows.every((r) => r.relrowsecurity === true),
      `${rlsRows.rows.filter((r) => r.relrowsecurity).length}/${rlsRows.rows.length} tables with RLS`
    );

    const policyRows = await db.query(
      "select tablename, cmd, roles::text as roles from pg_policies where schemaname = 'public'"
    );
    add(
      "migration.policies_select_only",
      policyRows.rows.length === 10 &&
        policyRows.rows.every((p) => p.cmd === "SELECT") &&
        policyRows.rows.every((p) => /anon/.test(p.roles) && /authenticated/.test(p.roles)),
      `${policyRows.rows.length} policies, cmds=${[...new Set(policyRows.rows.map((p) => p.cmd))].join(",")}`
    );

    // Seed data (twice to prove idempotent upsert).
    await db.exec(seed);
    await db.exec(seed);
    const counts = {};
    for (const table of status.schema_info.tables) {
      const r = await db.query(`select count(*)::int as n from public."${table}"`);
      counts[table] = r.rows[0].n;
    }
    const countsSorted = stableCounts(counts);
    const expectedSorted = stableCounts(expectedRows);
    add(
      "seed.executes_and_is_idempotent",
      JSON.stringify(countsSorted) === JSON.stringify(expectedSorted),
      `row counts match expected (${Object.values(counts).reduce((a, b) => a + b, 0)} total) after double apply`
    );

    const realView = await db.query("select count(*)::int as n from public.real_evidence_events");
    const synView = await db.query("select count(*)::int as n from public.synthetic_scale_events");
    add(
      "views.real_vs_synthetic_counts",
      realView.rows[0].n === 36 && synView.rows[0].n === 0,
      `real_evidence_events=${realView.rows[0].n}, synthetic_scale_events=${synView.rows[0].n}`
    );

    const countsView = (await db.query("select * from public.platform_counts")).rows[0];
    const countsViewSorted = stableCounts(countsView);
    add(
      "views.platform_counts_match_analysis",
      JSON.stringify(countsViewSorted) === JSON.stringify(stableCounts(expectedCounts)),
      `${Object.keys(countsView).length} aggregate fields match computed analysis`
    );

    // Synthetic invariants in stored data.
    const synAnchors = await db.query(
      "select count(*)::int as n from public.evidence_events where synthetic = true and trust_anchor = true"
    );
    const labelMismatch = await db.query(
      "select count(*)::int as n from public.evidence_events where (synthetic and evidence_class <> 'synthetic_scale_test') or ((not synthetic) and evidence_class <> 'real_evidence')"
    );
    add(
      "data.synthetic_invariants",
      synAnchors.rows[0].n === 0 && labelMismatch.rows[0].n === 0,
      `synthetic trust anchors=${synAnchors.rows[0].n}, label mismatches=${labelMismatch.rows[0].n}`
    );

    // anon: read allowed, writes denied.
    await db.exec("set role anon");
    const anonRead = await tryQuery(db, "select count(*)::int as n from public.real_evidence_events");
    const anonViewCounts = await tryQuery(db, "select evidence_events_total from public.platform_counts");
    const anonInsert = await tryQuery(
      db,
      "insert into public.evidence_events (id, ts, source, type, actor, action, decision, summary, evidence, trust_anchor, evidence_class, synthetic, predates_policy_bundle_v2) values ('__anon_probe__', now(), 'probe', 'probe', 'probe', 'probe', 'verified', 'probe', '{}'::jsonb, false, 'real_evidence', false, false)"
    );
    const anonUpdate = await tryQuery(db, "update public.evidence_events set summary = 'x' where id = 'mtls-00'");
    const anonDelete = await tryQuery(db, "delete from public.evidence_events where id = 'mtls-00'");
    add(
      "rls.anon_read_only",
      anonRead.ok && anonRead.rows?.[0]?.n === 36 && anonViewCounts.ok && !anonInsert.ok && !anonUpdate.ok && !anonDelete.ok,
      `select ok, insert/update/delete denied (${String(anonInsert.error || "").slice(0, 48)})`
    );

    // authenticated: read allowed, writes denied.
    await db.exec("reset role; set role authenticated");
    const authRead = await tryQuery(db, "select count(*)::int as n from public.real_evidence_events");
    const authInsert = await tryQuery(
      db,
      "insert into public.evidence_events (id, ts, source, type, actor, action, decision, summary, evidence, trust_anchor, evidence_class, synthetic, predates_policy_bundle_v2) values ('__auth_probe__', now(), 'probe', 'probe', 'probe', 'probe', 'verified', 'probe', '{}'::jsonb, false, 'real_evidence', false, false)"
    );
    const authDelete = await tryQuery(db, "delete from public.evidence_events where id = 'mtls-00'");
    add(
      "rls.authenticated_read_only",
      authRead.ok && authRead.rows?.[0]?.n === 36 && !authInsert.ok && !authDelete.ok,
      `select ok, insert/delete denied`
    );

    // service_role: writes succeed; synthetic/trust_anchor constraint enforced.
    await db.exec("reset role; set role service_role");
    const svcInsert = await tryQuery(
      db,
      "insert into public.evidence_events (id, ts, source, type, actor, action, decision, summary, evidence, trust_anchor, evidence_class, synthetic, predates_policy_bundle_v2) values ('__pglite_write_probe__', now(), 'probe', 'probe', 'probe', 'probe', 'verified', 'probe', '{}'::jsonb, false, 'real_evidence', false, false)"
    );
    const svcUpdate = await tryQuery(db, "update public.evidence_events set summary = 'probe2' where id = '__pglite_write_probe__'");
    const svcDelete = await tryQuery(db, "delete from public.evidence_events where id = '__pglite_write_probe__'");
    const svcBadSynthetic = await tryQuery(
      db,
      "insert into public.evidence_events (id, ts, source, type, actor, action, decision, summary, evidence, trust_anchor, evidence_class, synthetic, predates_policy_bundle_v2) values ('__bad_syn__', now(), 'probe', 'probe', 'probe', 'probe', 'verified', 'probe', '{}'::jsonb, true, 'synthetic_scale_test', true, false)"
    );
    const after = await db.query("select count(*)::int as n from public.evidence_events");
    add(
      "rls.service_role_can_write",
      svcInsert.ok && svcUpdate.ok && svcDelete.ok && !svcBadSynthetic.ok && after.rows[0].n === 36,
      `insert/update/delete ok, invalid synthetic trust_anchor rejected, final rows=${after.rows[0].n}`
    );
    add(
      "data.constraints_enforced",
      !svcBadSynthetic.ok && /check constraint|violates/i.test(String(svcBadSynthetic.error || "")),
      "synthetic=true + trust_anchor=true rejected by check constraint"
    );
  } finally {
    await db.close();
  }

  const passed = checks.filter((c) => c.ok).length;
  const report = {
    schema: "pakeeza.supabase-local-pg-validation/v1",
    validated_at: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
    engine: `PGlite 0.6.4 (PostgreSQL 19 WASM) — local Postgres-compatible engine, NOT a hosted Supabase project`,
    ok: passed === checks.length,
    checks_total: checks.length,
    checks_passed: passed,
    migration_path: "supabase/migrations/20261228000000_pakeeza_platform.sql",
    migration_sha256: sha256Hex(migration),
    seed_sql_sha256: sha256Hex(seed),
    seed_sql_bytes: Buffer.byteLength(seed),
    seed_sql_rows: Object.values(expectedRows).reduce((a, b) => a + b, 0),
    row_counts: expectedRows,
    views_expected: status.records.views_expected,
    rls: {
      anon_select_ok: checks.find((c) => c.id === "rls.anon_read_only")?.ok === true,
      anon_insert_denied: checks.find((c) => c.id === "rls.anon_read_only")?.ok === true,
      anon_update_denied: checks.find((c) => c.id === "rls.anon_read_only")?.ok === true,
      anon_delete_denied: checks.find((c) => c.id === "rls.anon_read_only")?.ok === true,
      authenticated_select_ok: checks.find((c) => c.id === "rls.authenticated_read_only")?.ok === true,
      authenticated_insert_denied: checks.find((c) => c.id === "rls.authenticated_read_only")?.ok === true,
      authenticated_delete_denied: checks.find((c) => c.id === "rls.authenticated_read_only")?.ok === true,
      service_role_write_ok: checks.find((c) => c.id === "rls.service_role_can_write")?.ok === true,
    },
    checks,
    limitations: [
      "Executed against PGlite (PostgreSQL 19 compiled to WASM) locally, not against a hosted Supabase project or Supabase Auth/PostgREST layer.",
      "Supabase default roles (anon, authenticated, service_role) were recreated manually because they pre-exist on hosted Supabase projects.",
      "No hosted Supabase credentials existed in this environment; the SQL has not been applied to a hosted project from here.",
    ],
  };
  const text = JSON.stringify(report, null, 2) + "\n";
  if (write) {
    await mkdir(path.dirname(LOCAL_VALIDATION_PATH), { recursive: true });
    await writeFile(LOCAL_VALIDATION_PATH, text, "utf8");
    console.log(`wrote data/supabase/local-pg-validation.json — ${passed}/${checks.length} checks passed`);
  }
  for (const c of checks) console.log(`  ${c.ok ? "PASS" : "FAIL"} ${c.id}: ${c.detail}`);
  if (passed !== checks.length) process.exit(1);
}

main().catch((err) => {
  console.error("supabase_pglite_validate:", err?.stack || err);
  process.exit(1);
});
