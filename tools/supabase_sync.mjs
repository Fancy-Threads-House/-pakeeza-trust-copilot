#!/usr/bin/env node
/**
 * Pakeeza Supabase / Postgres integration + platform records analysis (zero deps).
 *
 * What this tool does:
 *   1. Analyzes the entire Pakeeza evidence pack and read-only status snapshots
 *      (10,000 events = 20 real + 9,980 synthetic, policy ledger, access
 *      simulations, Web3/ZK Sepolia testnet artifacts, Adagio org 1959 +
 *      14 partners, Google Cloud info-org governance).
 *   2. Defines the Supabase/Postgres mirror schema in
 *      supabase/migrations/20261228000000_pakeeza_platform.sql (10 tables,
 *      3 views, RLS read-only for anon/authenticated, service_role writes).
 *   3. Writes data/supabase/supabase-status.json (no secrets) and can export a
 *      deterministic seed SQL file for the Supabase SQL editor / psql.
 *   4. Optionally pushes rows via Supabase PostgREST when credentials exist:
 *        SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (write), SUPABASE_ANON_KEY (read)
 *      Keys are read from env only and are never printed or written.
 *
 * CLI:
 *   node tools/supabase_sync.mjs                         # human local summary
 *   node tools/supabase_sync.mjs --check [--json]        # offline CI check
 *   node tools/supabase_sync.mjs --live [--json]         # + read-only Supabase REST probe
 *   node tools/supabase_sync.mjs --live --write          # regenerate status snapshot
 *   node tools/supabase_sync.mjs --push --live --write   # upsert rows (needs service key)
 *   node tools/supabase_sync.mjs --export-sql <path>     # write deterministic seed SQL
 *
 * Honesty / safety:
 *   - No hosted Supabase project was provisioned in this environment (no
 *     SUPABASE_URL / anon / service role key, no Supabase CLI login, no Docker).
 *     The snapshot records hosted_project_provisioned=false honestly.
 *   - The schema + seed SQL were executed against a local Postgres-compatible
 *     engine (PGlite) and RLS/read-only behavior was verified; see
 *     data/supabase/local-pg-validation.json.
 *   - The live sync/push only talks to Supabase when credentials are present in
 *     env. No key, JWT, token or service-account secret is stored in this repo,
 *     the status snapshot, the PWA or Firestore.
 *   - Synthetic scale-test events stay synthetic=true, trust_anchor=false and
 *     are excluded from real-evidence views; no MDM/TPM/HSM/mainnet claims.
 */
import { readFile, writeFile, mkdir, readdir, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  accessMatrixSummary,
  adagioSummary,
  evaluateAccess,
  isReal,
  isSynthetic,
  loadDataset,
  loadAdagioStatusSync,
  loadOrgStatusSync,
  loadWeb3StatusSync,
} from "./ai/evidence.mjs";
import { verifyPack } from "./evidence_chain.mjs";
import { verifyWeb3 } from "./web3_zk.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(HERE, "..");
export const CONFIG_PATH = path.join(REPO_ROOT, "data", "supabase", "supabase.json");
export const STATUS_PATH = path.join(REPO_ROOT, "data", "supabase", "supabase-status.json");
export const LOCAL_VALIDATION_PATH = path.join(REPO_ROOT, "data", "supabase", "local-pg-validation.json");
export const MIGRATION_PATH = path.join(REPO_ROOT, "supabase", "migrations", "20261228000000_pakeeza_platform.sql");
export const SUPABASE_CONFIG_PATH = path.join(REPO_ROOT, "supabase", "config.toml");
export const WEB3_DIR = path.join(REPO_ROOT, "data", "web3");
export const SCHEMA = "pakeeza.supabase-status/v1";
export const CONFIG_SCHEMA = "pakeeza.supabase-config/v1";
export const ANALYSIS_SCHEMA = "pakeeza.platform-analysis/v1";

const TABLES = [
  "evidence_events",
  "policy_ledger",
  "devices",
  "access_matrix",
  "access_simulations",
  "web3_artifacts",
  "adagio_partners",
  "org_projects",
  "org_policies",
  "platform_snapshots",
];
const VIEWS = ["real_evidence_events", "synthetic_scale_events", "platform_counts"];
const SNAPSHOT_IDS = ["evidence_chain", "web3_zk", "adagio_status", "info_org_status", "platform_analysis"];

const WEB3_KINDS = {
  "quality_check.zok": "circuit",
  "proof.json": "proof",
  "zk-verification.json": "verification",
  "anchor-receipt.json": "receipt",
  "deployment-manifest.json": "deployment_manifest",
  "pakeeza-ledger-proof-bundle.json": "ledger_proof_bundle",
  "mainnet-status.json": "mainnet_status",
  "zk-status.json": "status",
};

const LIMITS = [
  "This is a public, read-only data mirror of the local evidence pack and status snapshots; it is not a security audit, blockchain or mainnet anchor.",
  "Of the 10,000 evidence events, only 20 are real recorded/cryptographically checked artifacts; 9,980 are deterministic synthetic scale-test events (synthetic=true, evidence_class=synthetic_scale_test, trust_anchor=false) and are excluded from real-evidence views and the evidence chain.",
  "Access simulations are deterministic scope checks, not live TLS handshakes; 8 real mTLS logs predate signed policy bundle v2 and one (saddar-device-01 GET /fleet/summary) conflicts with current scopes.",
  "Web3/ZK data is Ethereum Sepolia testnet only (chainId 11155111); mainnet is NOT deployed and NOT claimed, and no TPM/HSM/KMS custody is claimed.",
  "Adagio data is read-only org 1959 / 14 bidding partners metadata; no ad tag, Prebid bundle or placement is installed in the PWA and no revenue, fill or impressions are claimed.",
  "Google Cloud info-org data is a read-only governance snapshot (no IAM or org-policy mutation by sync); Organization Administrator does not grant Workspace/Chrome Admin, GTM, Adagio, billing or mainnet access.",
  "RLS grants anon/authenticated SELECT only. Any write requires the server-side service_role key, which is read from SUPABASE_SERVICE_ROLE_KEY only and never stored, printed or shipped to the browser.",
  "No hosted Supabase project was provisioned in this environment; schema execution and RLS behavior were validated locally with PGlite (PostgreSQL WASM), not on a hosted Supabase project.",
];

const BLOCKERS = [
  "Hosted Supabase project not linked: SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are not set in the environment, no Supabase CLI login exists, and Docker is unavailable for a local Supabase stack.",
  "Push to a hosted project requires the user to create/link a Supabase project (supabase link --project-ref <ref>, supabase db push) and provide SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY + SUPABASE_ANON_KEY to run tools/supabase_sync.mjs --push --live --write.",
  "Supabase Auth/Storage/Realtime are not configured and no Supabase client key is shipped to the PWA; the app continues to read static JSON + Firestore, with the Supabase panel backed by data/supabase/supabase-status.json.",
  "Adagio no Adagio/Prebid tags in the PWA, GTM API, billing-dependent Google Cloud services and mainnet Web3 anchoring remain blocked as documented elsewhere.",
];

const sha256Hex = (data) => createHash("sha256").update(data).digest("hex");

function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}
function sameJson(a, b) {
  return stableStringify(a) === stableStringify(b);
}
function countBy(list, field) {
  const out = {};
  for (const item of list) {
    const key = item?.[field] ?? "null";
    out[key] = (out[key] || 0) + 1;
  }
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => String(a).localeCompare(String(b))));
}
function minMaxIso(list) {
  const ts = list.map((x) => Date.parse(x)).filter((n) => Number.isFinite(n));
  if (!ts.length) return { earliest: null, latest: null };
  return { earliest: new Date(Math.min(...ts)).toISOString(), latest: new Date(Math.max(...ts)).toISOString() };
}
function publicSupabaseEnv(env = process.env) {
  const url = String(env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  return {
    url,
    anonKey: String(env.SUPABASE_ANON_KEY || "").trim(),
    serviceKey: String(env.SUPABASE_SERVICE_ROLE_KEY || "").trim(),
  };
}
function validateSupabaseUrl(raw) {
  if (!raw) return { ok: false, url: null, error: "SUPABASE_URL not set" };
  try {
    const u = new URL(raw);
    if (!["https:", "http:"].includes(u.protocol)) return { ok: false, url: null, error: "SUPABASE_URL must be http(s)" };
    if (u.username || u.password) return { ok: false, url: null, error: "SUPABASE_URL must not contain credentials" };
    return { ok: true, url: `${u.origin}`, error: null };
  } catch {
    return { ok: false, url: null, error: "SUPABASE_URL is not a valid URL" };
  }
}
function redact(text, secrets) {
  let out = String(text || "");
  for (const s of secrets) {
    if (s && s.length >= 8) out = out.split(s).join("[redacted]");
  }
  out = out.replace(/eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, "[redacted-jwt]");
  out = out.replace(/sb_(?:secret|publishable)_[A-Za-z0-9_-]{8,}/g, "[redacted-key]");
  return out;
}
function secretsPatternHit(text) {
  const s = String(text || "");
  return (
    /PRIVATE KEY-----/.test(s) ||
    /"private_key"\s*:/.test(s) ||
    /"client_secret"\s*:/.test(s) ||
    /Bearer\s+[A-Za-z0-9._-]{16,}/.test(s) ||
    /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/.test(s) ||
    /sb_(?:secret|publishable)_[A-Za-z0-9_-]{10,}/.test(s) ||
    /ya29\.[A-Za-z0-9._-]{10,}/.test(s)
  );
}

export async function loadConfig() {
  const config = JSON.parse(await readFile(CONFIG_PATH, "utf8"));
  if (config.schema !== CONFIG_SCHEMA) throw new Error(`unexpected config schema: ${config.schema}`);
  return config;
}

async function readWeb3Artifacts() {
  const names = (await readdir(WEB3_DIR)).filter((n) => !n.startsWith(".")).sort();
  const out = [];
  for (const name of names) {
    const full = path.join(WEB3_DIR, name);
    const st = await stat(full);
    if (!st.isFile()) continue;
    const bytes = await readFile(full);
    out.push({
      name,
      bytes: st.size,
      sha256: sha256Hex(bytes),
      kind: WEB3_KINDS[name] || "artifact",
      note: name === "mainnet-status.json" ? "mainnet deployed=false, claimed=false (Sepolia testnet only)" : null,
    });
  }
  return out;
}

function redactedOrgSnapshot(orgStatus, summary) {
  const org = orgStatus.organization || {};
  const admin = orgStatus.administrator_authority || {};
  const policies = orgStatus.org_policies || {};
  const gsa = orgStatus.governance_service_account || {};
  return {
    schema: "pakeeza.info-org-summary/v1",
    source_schema: orgStatus.schema,
    checked_at: orgStatus.checked_at,
    organization: org,
    administrator_authority: {
      role: admin.role,
      role_title: admin.role_title,
      role_stage: admin.role_stage,
      role_included_permissions_count: admin.role_included_permissions_count,
      permission_probe: admin.permission_probe,
      permissions_tested: admin.permissions_tested || [],
      org_admin_principal_count: admin.org_admin_principal_count,
      org_admin_bindings_match_expected: admin.org_admin_bindings_match_expected === true,
      all_permission_probes_passed: admin.all_permission_probes_passed === true,
      org_policy_admin_role: admin.org_policy_admin_role,
      principals: (admin.principals || []).map((p) => ({
        label: p.label,
        is_org_admin: p.is_org_admin === true,
        role_count_at_org: p.role_count_at_org,
        folder_roles: p.folder_roles || {},
        permission_test: p.permission_test
          ? {
              method: p.permission_test.method,
              http_status: p.permission_test.http_status,
              requested_count: p.permission_test.requested_count,
              granted_count: p.permission_test.granted_count,
              missing: p.permission_test.missing || [],
              ok: p.permission_test.ok === true,
            }
          : null,
      })),
    },
    folders: (orgStatus.folders || []).map((f) => ({
      id: f.id,
      display_name: f.display_name,
      lifecycle_state: f.lifecycle_state,
      projects_count: f.projects_count,
    })),
    projects: orgStatus.projects || [],
    org_policies: {
      total: policies.total,
      enforced_count: policies.enforced_count,
      reset_to_default_count: policies.reset_to_default_count,
      enforced_constraints: policies.enforced_constraints || [],
      reset_to_default_constraints: policies.reset_to_default_constraints || [],
      policies: (policies.policies || []).map((p) => ({
        constraint: p.constraint,
        mode: p.mode,
        state: p.state,
        enforced: p.enforced,
        rules: p.rules,
        update_time: p.update_time,
      })),
    },
    governance_service_account: gsa
      ? {
          email: gsa.email,
          display_name: gsa.display_name,
          disabled: gsa.disabled === true,
          project_id: gsa.project_id,
          org_roles: gsa.org_roles || [],
          project_roles: gsa.project_roles || [],
          keys: {
            total: gsa.keys?.total ?? 0,
            system_managed: gsa.keys?.system_managed ?? 0,
            user_managed: gsa.keys?.user_managed ?? 0,
            key_types: gsa.keys?.key_types || [],
          },
        }
      : null,
    billing: orgStatus.billing || null,
    implementation: orgStatus.implementation || null,
    summary,
    limits: orgStatus.limits || [],
    blockers: orgStatus.blockers || [],
  };
}

export async function computeLocal({ checkedAt } = {}) {
  const checked_at = checkedAt || new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
  const config = await loadConfig();
  const dataset = await loadDataset();
  const chain = JSON.parse(await readFile(path.join(REPO_ROOT, "data", "evidence-chain.json"), "utf8"));
  const web3Status = loadWeb3StatusSync();
  const adagio = loadAdagioStatusSync();
  const orgStatus = loadOrgStatusSync();
  const migrationBytes = await readFile(MIGRATION_PATH);
  const migrationSha = sha256Hex(migrationBytes);
  const migrationText = migrationBytes.toString("utf8");
  const artifactRows = await readWeb3Artifacts();
  const pack = await verifyPack();
  const web3Verify = await verifyWeb3({ live: false });

  const events = dataset.events || [];
  const real = events.filter(isReal);
  const synthetic = events.filter(isSynthetic);
  const requiredFields = ["id", "ts", "source", "type", "actor", "action", "decision", "summary", "evidence", "trust_anchor", "evidence_class", "synthetic"];
  let missingRequired = 0;
  let invalidTimestamps = 0;
  let syntheticLabelMismatches = 0;
  let syntheticTrustAnchorViolations = 0;
  let evidenceNotObject = 0;
  const ids = new Set();
  let duplicateIds = 0;
  for (const e of events) {
    if (requiredFields.some((f) => !(f in e))) missingRequired += 1;
    if (!Number.isFinite(Date.parse(e.ts))) invalidTimestamps += 1;
    const syn = isSynthetic(e);
    if (e.synthetic !== syn || (syn && e.evidence_class !== "synthetic_scale_test") || (!syn && e.evidence_class !== "real_evidence")) {
      syntheticLabelMismatches += 1;
    }
    if (syn && e.trust_anchor === true) syntheticTrustAnchorViolations += 1;
    if (!e.evidence || typeof e.evidence !== "object" || Array.isArray(e.evidence)) evidenceNotObject += 1;
    if (ids.has(e.id)) duplicateIds += 1;
    ids.add(e.id);
  }

  const accessRows = accessMatrixSummary(dataset);
  const simulations = accessRows.map((r) => {
    const ev = evaluateAccess(dataset, r.device, r.route);
    return {
      device_cn: r.device,
      route: r.route,
      verdict: r.verdict,
      missing_or_gate: r.missing_or_gate,
      reasons: (ev.reasons || []).map((x) => ({ ok: x.ok === true, text: x.text })),
      legacy_conflict: ev.legacy_conflict === true,
    };
  });
  const allowedCount = simulations.filter((s) => s.verdict === "ALLOWED").length;
  const deniedCount = simulations.filter((s) => s.verdict === "DENIED").length;
  const legacyConflicts = simulations
    .filter((s) => s.legacy_conflict)
    .map((s) => ({ device: s.device_cn, route: s.route, verdict: s.verdict }));

  const policy = dataset.policy || {};
  const policyVerification = policy.verification || {};
  const web3Summary = web3Status?.summary || {};
  const web3Offline = web3Status?.offline || {};
  const web3Live = web3Status?.live || {};
  const mainnet = web3Summary.mainnet || {};
  const web3OfflineChecks = web3Offline.checks || [];
  const web3LiveChecks = (web3Live && Array.isArray(web3Live.checks) && web3Live.checks) || [];
  const web3OfflinePassed = web3OfflineChecks.filter((c) => c.ok).length;
  const web3LivePassed = web3LiveChecks.filter((c) => c.ok).length;

  const datasetAnalysis = {
    schema: dataset.schema,
    generated_at: dataset.generated_at,
    project: dataset.project,
    title: dataset.title,
    events_total: events.length,
    real_events: real.length,
    synthetic_events: synthetic.length,
    real_by_decision: countBy(real, "decision"),
    real_by_type: countBy(real, "type"),
    real_by_actor: countBy(real, "actor"),
    synthetic_by_decision: countBy(synthetic, "decision"),
    synthetic_by_type: countBy(synthetic, "type"),
    synthetic_by_actor: countBy(synthetic, "actor"),
    real_trust_anchors: real.filter((e) => e.trust_anchor === true).length,
    synthetic_trust_anchors: synthetic.filter((e) => e.trust_anchor === true).length,
    real_mtls_logs: real.filter((e) => e.type === "mtls_handshake").length,
    legacy_mtls_predating_policy_v2: real.filter((e) => e.evidence?.predates_policy_bundle_v2 === true).length,
    duplicate_ids: duplicateIds,
    missing_required_fields: missingRequired,
    invalid_timestamps: invalidTimestamps,
    evidence_not_object: evidenceNotObject,
    synthetic_label_mismatches: syntheticLabelMismatches,
    synthetic_trust_anchor_violations: syntheticTrustAnchorViolations,
    real_time_range: minMaxIso(real.map((e) => e.ts)),
    synthetic_time_range: minMaxIso(synthetic.map((e) => e.ts)),
    all_time_range: minMaxIso(events.map((e) => e.ts)),
    scale_test: dataset.metrics?.scale_test || null,
    real_events_index: real.map((e) => ({
      id: e.id,
      ts: e.ts,
      type: e.type,
      decision: e.decision,
      actor: e.actor,
      trust_anchor: e.trust_anchor === true,
    })),
  };

  const integrity = {
    verifier_ok: pack.ok === true,
    verifier_checks_total: (pack.checks || []).length,
    verifier_checks_passed: (pack.checks || []).filter((c) => c.ok).length,
    dataset_sha256: pack.dataset_sha256 || chain.dataset_sha256,
    chain_schema: chain.schema,
    chain_root: chain.root,
    chain_tip: chain.tip,
    chain_event_count: chain.event_count,
    chain_links: (chain.links || []).length,
    synthetic_excluded: chain.synthetic_excluded,
    ledger_entries: (dataset.ledger || []).length,
    ledger_chain_valid: policyVerification.ledger_chain_valid === true,
    bundle_signature_valid: policyVerification.bundle_signature_valid === true,
    anchor_present_in_ledger: policyVerification.anchor_present_in_ledger === true,
    policy_sequence: policy.sequence,
    policy_hash: policy.policy_hash,
    key_id: policy.key_id,
    signature_alg: policy.signature_alg,
    issued_at: policy.issued_at,
    expires_at: policy.expires_at,
    revocations: (policy.revocations || []).length,
    chain_tip_matches_verifier: chain.tip === pack.summary?.chain_tip,
    limitation: "Ed25519 bundle/receipt signature verification is performed at dataset build time; the derived evidence chain is a local tamper-evidence aid, not a blockchain or mainnet anchor.",
  };

  const access = {
    devices: (dataset.devices || []).length,
    devices_in_registry: (dataset.devices || []).filter((d) => d.in_device_registry === true).length,
    devices_policy_only: (dataset.devices || []).filter((d) => d.in_device_registry !== true).length,
    devices_revoked: (dataset.devices || []).filter((d) => d.revoked === true).length,
    routes: (dataset.access_matrix || []).length,
    simulations: simulations.length,
    allowed: allowedCount,
    denied: deniedCount,
    legacy_conflicts: legacyConflicts,
    legacy_conflict_count: legacyConflicts.length,
    note: "Deterministic scope checks only; not live TLS handshakes. Legacy conflict detection uses real mTLS logs only.",
  };

  const orgSummary = orgStatus?.summary || {};
  const web3Analysis = {
    schema: web3Status?.schema || null,
    generated_at: web3Status?.generated_at || null,
    network: web3Status?.network || web3Summary.network || "ethereum-sepolia",
    chain_id: web3Status?.chain_id || web3Summary.chain_id || 11155111,
    testnet_only: mainnet.testnet_only === true,
    mainnet_deployed: mainnet.deployed === true,
    mainnet_claimed: mainnet.claimed === true,
    mainnet_transactions: (mainnet.transactions || []).length,
    offline_ok: web3Status?.offline?.ok === true && web3Verify.offline?.ok === true,
    offline_checks_passed: web3OfflinePassed,
    offline_checks_total: web3OfflineChecks.length,
    recomputed_offline_ok: web3Verify.offline?.ok === true,
    recorded_live_ok: web3Status?.live?.ok === true,
    recorded_live_checks_passed: web3LivePassed,
    recorded_live_checks_total: web3LiveChecks.length,
    verifier_address: web3Summary.verifier?.address || null,
    verifier_deploy_tx: web3Summary.verifier?.deployment_tx || null,
    proof_sha256: web3Summary.proof?.sha256 || null,
    ledger_merkle_root: web3Summary.ledger_bundle?.computed_merkle_root || null,
    ledger_bundle_records: web3Summary.ledger_bundle?.records ?? null,
    zk_anchor_token_id: web3Summary.zk_anchor?.token_id ?? null,
    ledger_anchor_token_id: web3Summary.ledger_anchor?.token_id ?? null,
    artifacts: artifactRows.length,
    artifacts_sha256: Object.fromEntries(artifactRows.map((a) => [a.name, a.sha256])),
  };

  const mon = adagio || {};
  const monSummary = mon.partner_summary || {};
  const monIntegration = mon.integration || {};
  const monAds = mon.ads_txt || {};
  const adagioAnalysis = {
    schema: mon.schema || null,
    checked_at: mon.checked_at || null,
    organization_id: mon.organization?.organization_id || null,
    publisher_id: mon.organization?.publisher_id || null,
    seller_type: mon.organization?.seller_type || null,
    partners_total: monSummary.total ?? 0,
    partners_with_ads_txt_lines: monSummary.with_ads_txt_lines ?? 0,
    partners_active_ads_txt: monSummary.active_ads_txt_lines ?? 0,
    partners_pending_whitelisting: monSummary.pending_whitelisting_recorded_in_ads_txt ?? 0,
    partners_not_listed: monSummary.not_listed_in_ads_txt ?? 0,
    ads_txt_records: monAds.records_total ?? 0,
    ads_txt_sha256: monAds.sha256 || null,
    ads_txt_live_verified: monIntegration.ads_txt_live_verified === true,
    ads_txt_live_http_status: monAds.live?.http_status ?? null,
    ad_tag_installed_in_pwa: monIntegration.adagio_ad_tag_installed_in_pwa === true,
    placements_rendered_in_pwa: monIntegration.placements_rendered_in_pwa === true,
    revenue_claimed: monIntegration.revenue_claimed === true,
    api_quota_http_status: mon.api?.quota?.http_status ?? null,
    api_seats_http_status: mon.api?.seats?.http_status ?? null,
  };

  const orgAnalysis = {
    schema: orgStatus?.schema || null,
    checked_at: orgStatus?.checked_at || null,
    organization_id: orgSummary.organization_id || null,
    display_name: orgSummary.display_name || null,
    lifecycle_state: orgStatus?.organization?.lifecycle_state || null,
    org_admin_role: orgSummary.org_admin_role || null,
    org_admin_principals: orgSummary.org_admin_principals ?? 0,
    permission_probes_passed: orgSummary.permission_probes_passed ?? 0,
    permissions_per_probe: orgSummary.permissions_per_probe ?? 0,
    organization_admin_verified: orgSummary.organization_admin_verified === true,
    folders: orgSummary.folders ?? 0,
    folder_names: (orgStatus?.folders || []).map((f) => f.display_name),
    projects: orgSummary.projects ?? 0,
    project_ids: (orgStatus?.projects || []).map((p) => p.project_id),
    org_policies: orgSummary.org_policies ?? 0,
    org_policies_enforced: orgSummary.org_policies_enforced ?? 0,
    org_policies_reset_to_default: orgSummary.org_policies_reset_to_default ?? 0,
    governance_service_account: orgSummary.governance_service_account || null,
    governance_service_account_org_policy_admin: orgSummary.governance_service_account_org_policy_admin === true,
    governance_service_account_user_managed_keys: orgSummary.governance_service_account_user_managed_keys ?? 0,
    billing_accounts_visible: orgSummary.billing_accounts_visible ?? 0,
    read_only_snapshot: orgSummary.read_only_snapshot === true,
    iam_modified_by_sync: orgStatus?.implementation?.iam_modified_by_sync === true,
    org_policies_modified_by_sync: orgStatus?.implementation?.org_policies_modified_by_sync === true,
    no_secrets: orgSummary.no_secrets === true,
  };

  const analysis = {
    schema: ANALYSIS_SCHEMA,
    checked_at,
    dataset: datasetAnalysis,
    integrity,
    access,
    web3_zk: web3Analysis,
    monetization_adagio: adagioAnalysis,
    governance_info_org: orgAnalysis,
  };

  // ---- table rows (deterministic, exactly what gets pushed/exported) ----
  const evidenceEvents = events.map((e) => ({
    id: e.id,
    ts: e.ts,
    source: e.source,
    type: e.type,
    actor: e.actor,
    role: e.role ?? null,
    action: e.action,
    decision: e.decision,
    summary: e.summary,
    evidence: e.evidence ?? {},
    trust_anchor: e.trust_anchor === true,
    evidence_class: e.evidence_class || (isSynthetic(e) ? "synthetic_scale_test" : "real_evidence"),
    synthetic: isSynthetic(e),
    predates_policy_bundle_v2: e.evidence?.predates_policy_bundle_v2 === true,
  }));
  const policyLedger = (dataset.ledger || []).map((l) => ({
    entry_sequence: l.entry_sequence,
    entry_hash: l.entry_hash,
    prev_hash: l.prev_hash,
    policy_hash: l.policy_hash,
    policy_sequence: l.policy_sequence,
    key_id: l.key_id,
    anchored_at: l.anchored_at,
    type: l.type,
    schema: l.schema,
    raw: l,
  }));
  const devices = (dataset.devices || []).map((d) => ({
    cn: d.cn,
    role: d.role ?? null,
    scopes: d.scopes || [],
    policy_known: d.policy_known !== false,
    in_device_registry: d.in_device_registry === true,
    revoked: d.revoked === true,
    revoked_reason: d.revoked_reason ?? null,
    certificate: d.certificate ?? null,
    raw: d,
  }));
  const accessMatrix = (dataset.access_matrix || []).map((r) => ({
    route: r.route,
    required_scope: r.required_scope ?? null,
    required_action: r.required_action ?? null,
    raw: r,
  }));
  const adagioPartners = (mon.bidding_partners || []).map((p) => ({
    seat_id: p.seat_id,
    bidder_key: p.bidder_key,
    partner: p.partner,
    shared: p.shared === true,
    ads_txt_status: p.ads_txt_status,
    ads_txt_domains: p.ads_txt_domains || [],
    ads_txt_lines: p.ads_txt_lines || [],
  }));
  const orgProjects = (orgStatus?.projects || []).map((p) => ({
    project_id: p.project_id,
    project_number: p.project_number,
    name: p.name || null,
    lifecycle_state: p.lifecycle_state || null,
    parent_id: p.parent_id || orgStatus?.organization?.id || null,
    parent_type: p.parent_type || "organization",
    created_at: p.created_at || null,
  }));
  const orgPolicies = (orgStatus?.org_policies?.policies || []).map((p) => ({
    constraint_name: p.constraint,
    mode: p.mode,
    state: p.state,
    enforced: typeof p.enforced === "boolean" ? p.enforced : null,
    rules: p.rules ?? null,
    update_time: p.update_time || null,
    raw: p,
  }));

  const counts = {
    evidence_events_total: events.length,
    real_events: real.length,
    synthetic_events: synthetic.length,
    real_verified: real.filter((e) => e.decision === "verified").length,
    real_denied: real.filter((e) => e.decision === "denied").length,
    real_warning: real.filter((e) => e.decision === "warning").length,
    synthetic_verified: synthetic.filter((e) => e.decision === "verified").length,
    synthetic_denied: synthetic.filter((e) => e.decision === "denied").length,
    real_trust_anchors: datasetAnalysis.real_trust_anchors,
    synthetic_trust_anchors: datasetAnalysis.synthetic_trust_anchors,
    real_mtls_logs: datasetAnalysis.real_mtls_logs,
    legacy_mtls_predating_policy_v2: datasetAnalysis.legacy_mtls_predating_policy_v2,
    devices_total: devices.length,
    routes_total: accessMatrix.length,
    access_simulations_total: simulations.length,
    access_allowed: allowedCount,
    access_denied: deniedCount,
    policy_ledger_entries: policyLedger.length,
    policy_sequence: Math.max(0, ...policyLedger.map((l) => Number(l.policy_sequence) || 0)),
    web3_artifacts_total: artifactRows.length,
    adagio_partners_total: adagioPartners.length,
    adagio_partners_active_ads_txt: adagioPartners.filter((p) => p.ads_txt_status === "active_ads_txt_line").length,
    adagio_partners_pending_whitelisting: adagioPartners.filter((p) => p.ads_txt_status === "pending_bidder_whitelisting").length,
    adagio_partners_not_listed: adagioPartners.filter((p) => p.ads_txt_status === "not_listed_in_ads_txt").length,
    org_projects_total: orgProjects.length,
    org_policies_total: orgPolicies.length,
    org_policies_enforced: orgPolicies.filter((p) => p.state === "enforced").length,
    org_policies_reset_to_default: orgPolicies.filter((p) => p.state === "reset_to_default").length,
    platform_snapshots_total: SNAPSHOT_IDS.length,
  };

  const platformSnapshots = [
    { id: "evidence_chain", schema: chain.schema || "pakeeza.evidence-chain.v1", checked_at: dataset.generated_at, payload: chain, no_secrets: true },
    {
      id: "web3_zk",
      schema: web3Status?.schema || "pakeeza.web3-zk-status/v1",
      checked_at: web3Status?.generated_at || checked_at,
      payload: { schema: web3Status?.schema, generated_at: web3Status?.generated_at, network: web3Status?.network, chain_id: web3Status?.chain_id, summary: web3Summary, offline_ok: web3Status?.offline?.ok === true, recorded_live_ok: web3Status?.live?.ok === true },
      no_secrets: true,
    },
    { id: "adagio_status", schema: "pakeeza.adagio-summary/v1", checked_at: mon.checked_at || checked_at, payload: adagioSummary(mon), no_secrets: true },
    { id: "info_org_status", schema: "pakeeza.info-org-summary/v1", checked_at: orgStatus?.checked_at || checked_at, payload: redactedOrgSnapshot(orgStatus || {}, orgSummary), no_secrets: true },
    { id: "platform_analysis", schema: ANALYSIS_SCHEMA, checked_at, payload: analysis, no_secrets: true },
  ];

  const tableRows = {
    evidence_events: evidenceEvents,
    policy_ledger: policyLedger,
    devices,
    access_matrix: accessMatrix,
    access_simulations: simulations,
    web3_artifacts: artifactRows,
    adagio_partners: adagioPartners,
    org_projects: orgProjects,
    org_policies: orgPolicies,
    platform_snapshots: platformSnapshots,
  };

  const schemaText = migrationText;
  const createTableCount = (schemaText.match(/create table if not exists public\./g) || []).length;
  const rlsEnableCount = (schemaText.match(/enable row level security/g) || []).length;
  const selectPolicyCount = (schemaText.match(/for select to anon, authenticated using \(true\)/g) || []).length;
  const writePolicyLines = (schemaText.match(/for (?:insert|update|delete|all)\s+to\s+(?:anon|authenticated)/gi) || []).length;

  const tables = config.tables.map((t) => ({
    name: t.name,
    expected_rows: t.expected_rows,
    rows: (tableRows[t.name] || []).length,
    primary_key: t.primary_key,
    public_read: t.public_read === true,
    rls: t.rls === true,
  }));
  const totalRows = tables.reduce((n, t) => n + t.rows, 0);

  let localValidation = null;
  if (existsSync(LOCAL_VALIDATION_PATH)) {
    try {
      localValidation = JSON.parse(await readFile(LOCAL_VALIDATION_PATH, "utf8"));
    } catch {
      localValidation = { ok: false, error: "unreadable data/supabase/local-pg-validation.json" };
    }
  }

  const env = publicSupabaseEnv();
  const urlCheck = validateSupabaseUrl(env.url);
  const urlConfigured = urlCheck.ok;
  const keyConfigured = !!(env.anonKey || env.serviceKey);

  const status = {
    schema: SCHEMA,
    checked_at,
    collection_mode:
      "local read-only analysis of dataset + evidence chain + Web3/ZK/Adagio/info-org snapshots + Supabase schema validation; optional Supabase REST probe/push only when env credentials are present; no secret is stored",
    project: {
      name: config.project.name,
      config_source: "SUPABASE_URL / SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY environment variables",
      url_configured: urlConfigured && !!env.url,
      url_error: env.url && !urlConfigured ? urlCheck.error : null,
      project_url_public: urlConfigured ? urlCheck.url : null,
      anon_key_configured: !!env.anonKey,
      service_role_key_configured: !!env.serviceKey,
      hosted_project_provisioned: !!(urlConfigured && keyConfigured),
      hosted_push_performed: false,
    },
    schema_info: {
      config_path: "supabase/config.toml",
      config_present: existsSync(SUPABASE_CONFIG_PATH),
      migration_path: "supabase/migrations/20261228000000_pakeeza_platform.sql",
      migration_sha256: migrationSha,
      migration_bytes: migrationBytes.length,
      tables: tables.map((t) => t.name),
      table_count: tables.length,
      views: VIEWS,
      view_count: VIEWS.length,
      rls_enabled_tables: rlsEnableCount,
      public_select_policies: selectPolicyCount,
      write_policies_for_anon_authenticated: writePolicyLines,
      public_read_only: selectPolicyCount === tables.length && writePolicyLines === 0,
      synthetic_separated: true,
      expected_total_rows: totalRows,
    },
    platform_analysis: analysis,
    records: {
      total_rows: totalRows,
      tables,
      views_expected: {
        real_evidence_events: counts.real_events,
        synthetic_scale_events: counts.synthetic_events,
        platform_counts: counts,
      },
      local_pg_validation: localValidation,
    },
    integration: {
      schema_present: true,
      migration_sql_validated_locally: localValidation?.ok === true,
      local_validation_engine: localValidation?.engine || null,
      local_validation_ok: localValidation?.ok === true,
      hosted_project_provisioned: !!(urlConfigured && keyConfigured),
      hosted_push_performed: false,
      pwa_reads_local_status: true,
      pwa_reads_supabase_directly: false,
      client_write_access: false,
      write_requires_service_role_key: true,
      secrets_stored: false,
      status:
        `Schema-ready (${tables.length} tables, ${VIEWS.length} views, RLS public read-only) and locally Postgres-validated=${localValidation?.ok === true}; ` +
        `hosted Supabase project provisioned=${!!(urlConfigured && keyConfigured)}; ` +
        "no Supabase key is shipped to the PWA; all writes would require the server-side service_role key.",
    },
    local_validation: localValidation,
    live: {
      configured: !!(urlConfigured && keyConfigured),
      checked_at: null,
      ok: null,
      probe: null,
      push: null,
      error: urlConfigured && keyConfigured ? null : "SUPABASE_URL plus SUPABASE_ANON_KEY or SUPABASE_SERVICE_ROLE_KEY not set; hosted Supabase project not linked",
    },
    limits: LIMITS,
    blockers: [...BLOCKERS],
    // internal rows for push/export (removed before JSON write)
    _rows: tableRows,
  };
  return status;
}

function stripInternal(status) {
  const { _rows, ...rest } = status;
  return rest;
}

export async function offlineCheck() {
  const checks = [];
  const add = (id, ok, detail) => checks.push({ id, ok: !!ok, detail });
  let config = null;
  let status = null;
  let migrationText = "";
  try {
    config = await loadConfig();
    add("config.file_present", true, "data/supabase/supabase.json");
    add(
      "config.schema_and_tables",
      config.schema === CONFIG_SCHEMA &&
        Array.isArray(config.tables) &&
        config.tables.length === 10 &&
        sameJson(config.tables.map((t) => t.name), TABLES) &&
        config.expected_total_rows === 10074,
      `schema ${config.schema}; ${config.tables?.length} tables; expected_total_rows ${config.expected_total_rows}`
    );
  } catch (err) {
    add("config.file_present", false, `missing/unreadable data/supabase/supabase.json: ${err?.message || err}`);
  }
  try {
    migrationText = await readFile(MIGRATION_PATH, "utf8");
    add("schema.migration_present", true, "supabase/migrations/20261228000000_pakeeza_platform.sql");
  } catch (err) {
    add("schema.migration_present", false, `missing migration: ${err?.message || err}`);
  }
  try {
    status = JSON.parse(await readFile(STATUS_PATH, "utf8"));
    add("status.file_present", true, "data/supabase/supabase-status.json");
  } catch (err) {
    add("status.file_present", false, `missing/unreadable data/supabase/supabase-status.json: ${err?.message || err}`);
  }
  if (!config || !status || !migrationText) return { ok: false, checks, status: null };

  const local = await computeLocal({ checkedAt: status.checked_at || undefined });
  const analysis = local.platform_analysis;
  const ds = analysis.dataset;
  const integrity = analysis.integrity;
  const access = analysis.access;
  const web3 = analysis.web3_zk;
  const adagio = analysis.monetization_adagio;
  const org = analysis.governance_info_org;
  const schemaInfo = status.schema_info || {};
  const md5like = sha256Hex(migrationText);

  add("schema.migration_sha256", schemaInfo.migration_sha256 === md5like, `sha256 ${md5like.slice(0, 16)}…`);
  add("schema.config_toml_present", existsSync(SUPABASE_CONFIG_PATH), "supabase/config.toml");
  add(
    "schema.tables_defined",
    TABLES.every((t) => new RegExp(`create table if not exists public\\.${t}\\b`).test(migrationText)),
    `${TABLES.length} tables expected in migration`
  );
  add(
    "schema.rls_enabled",
    TABLES.every((t) => new RegExp(`alter table public\\.${t} enable row level security;`).test(migrationText)),
    "RLS enabled on all 10 tables"
  );
  add(
    "schema.public_select_policies",
    (migrationText.match(/for select to anon, authenticated using \(true\)/g) || []).length === 10,
    "10 SELECT-only policies for anon+authenticated"
  );
  add(
    "schema.no_public_write_policies",
    !/for (?:insert|update|delete|all)\s+to\s+(?:anon|authenticated)/i.test(migrationText) &&
      /revoke all on table/.test(migrationText) &&
      /grant select on table/.test(migrationText),
    "no anon/authenticated write policies; public write grants revoked"
  );
  add(
    "schema.views_defined",
    VIEWS.every((v) => new RegExp(`create or replace view public\\.${v}\\b`).test(migrationText)),
    VIEWS.join(", ")
  );
  add("schema.no_secrets", !secretsPatternHit(migrationText), "migration contains no token/key/private-key material");

  add("status.schema", status.schema === SCHEMA, String(status.schema));
  add("status.migration_sha256_match", schemaInfo.migration_sha256 === md5like, "status matches migration sha256");
  add(
    "status.schema_counts",
    schemaInfo.table_count === 10 &&
      schemaInfo.view_count === 3 &&
      schemaInfo.rls_enabled_tables === 10 &&
      schemaInfo.public_select_policies === 10 &&
      schemaInfo.write_policies_for_anon_authenticated === 0 &&
      schemaInfo.public_read_only === true,
    `${schemaInfo.table_count} tables / ${schemaInfo.view_count} views / ${schemaInfo.public_select_policies} read policies / ${schemaInfo.write_policies_for_anon_authenticated} write policies`
  );

  add(
    "records.dataset_counts",
    ds.events_total === 10000 && ds.real_events === 20 && ds.synthetic_events === 9980 && ds.schema === "pakeeza.trust-copilot.dataset.v1",
    `${ds.events_total} events = ${ds.real_events} real + ${ds.synthetic_events} synthetic`
  );
  add(
    "records.decisions",
    ds.real_by_decision.verified === 16 &&
      ds.real_by_decision.denied === 1 &&
      ds.real_by_decision.warning === 3 &&
      ds.synthetic_by_decision.verified === 6178 &&
      ds.synthetic_by_decision.denied === 3802,
    `real 16/1/3; synthetic 6178/3802`
  );
  add(
    "records.trust_anchors_and_mtls",
    ds.real_trust_anchors === 7 && ds.synthetic_trust_anchors === 0 && ds.real_mtls_logs === 10 && ds.legacy_mtls_predating_policy_v2 === 8,
    `7 real trust anchors; 10 real mTLS logs (8 predate policy v2)`
  );
  add(
    "records.data_quality",
    ds.duplicate_ids === 0 &&
      ds.missing_required_fields === 0 &&
      ds.invalid_timestamps === 0 &&
      ds.evidence_not_object === 0 &&
      ds.synthetic_label_mismatches === 0 &&
      ds.synthetic_trust_anchor_violations === 0,
    "0 duplicate ids / missing fields / invalid timestamps / synthetic label violations"
  );
  add(
    "records.integrity_verified",
    integrity.verifier_ok === true &&
      integrity.ledger_chain_valid === true &&
      integrity.bundle_signature_valid === true &&
      integrity.anchor_present_in_ledger === true &&
      integrity.chain_tip_matches_verifier === true &&
      integrity.ledger_entries === 2 &&
      integrity.chain_event_count === 20 &&
      integrity.chain_links === 20,
    `chain tip ${String(integrity.chain_tip).slice(0, 16)}…; ${integrity.ledger_entries} ledger entries; ${integrity.chain_event_count} chain links`
  );
  add(
    "records.access_simulations",
    access.devices === 4 &&
      access.routes === 5 &&
      access.simulations === 20 &&
      access.allowed === 10 &&
      access.denied === 10 &&
      access.legacy_conflict_count === 1 &&
      access.legacy_conflicts[0]?.device === "saddar-device-01" &&
      access.legacy_conflicts[0]?.route === "GET /fleet/summary",
    `4 devices x 5 routes = 20 simulations (10 ALLOWED / 10 DENIED), 1 legacy conflict`
  );
  add(
    "records.web3_sepolia_testnet_only",
    web3.network === "ethereum-sepolia" &&
      web3.chain_id === 11155111 &&
      web3.mainnet_deployed === false &&
      web3.mainnet_claimed === false &&
      web3.mainnet_transactions === 0 &&
      web3.offline_ok === true &&
      web3.offline_checks_passed === web3.offline_checks_total &&
      web3.offline_checks_total >= 21 &&
      web3.artifacts === 8,
    `Sepolia ${web3.chain_id}; offline ${web3.offline_checks_passed}/${web3.offline_checks_total}; mainnet deployed/claimed=false; ${web3.artifacts} artifacts`
  );
  add(
    "records.adagio_read_only",
    adagio.organization_id === "1959" &&
      adagio.partners_total === 14 &&
      adagio.partners_active_ads_txt === 5 &&
      adagio.partners_pending_whitelisting === 7 &&
      adagio.partners_not_listed === 2 &&
      adagio.ads_txt_record_count === undefined &&
      adagio.ads_txt_records === 16 &&
      adagio.ad_tag_installed_in_pwa === false &&
      adagio.placements_rendered_in_pwa === false &&
      adagio.revenue_claimed === false,
    `org 1959; 14 partners (5 active / 7 pending / 2 not listed); no ad tags in PWA; no revenue claimed`
  );
  add(
    "records.governance_read_only",
    org.organization_id === "125155450397" &&
      org.org_admin_principals === 2 &&
      org.organization_admin_verified === true &&
      org.permission_probes_passed === 2 &&
      org.permissions_per_probe === 14 &&
      org.folders === 1 &&
      org.projects === 8 &&
      org.org_policies === 8 &&
      org.org_policies_enforced === 7 &&
      org.org_policies_reset_to_default === 1 &&
      org.billing_accounts_visible === 0 &&
      org.read_only_snapshot === true &&
      org.iam_modified_by_sync === false &&
      org.org_policies_modified_by_sync === false,
    `info-org 125155450397; 2 org admins x 14 permissions; 1 folder / 8 projects / 8 policies; 0 billing; read-only`
  );

  const records = status.records || {};
  const tableMap = Object.fromEntries((records.tables || []).map((t) => [t.name, t]));
  add(
    "records.table_counts_match_config",
    config.tables.every((t) => tableMap[t.name]?.rows === t.expected_rows) &&
      records.total_rows === 10074 &&
      sameJson((records.tables || []).map((t) => t.name), TABLES),
    `10 tables, total rows ${records.total_rows}`
  );
  add(
    "records.platform_analysis_in_sync",
    sameJson(status.platform_analysis, analysis),
    "status platform_analysis matches freshly recomputed analysis"
  );
  add(
    "records.views_expected",
    records.views_expected?.real_evidence_events === 20 &&
      records.views_expected?.synthetic_scale_events === 9980 &&
      sameJson(records.views_expected?.platform_counts, {
        evidence_events_total: 10000,
        real_events: 20,
        synthetic_events: 9980,
        real_verified: 16,
        real_denied: 1,
        real_warning: 3,
        synthetic_verified: 6178,
        synthetic_denied: 3802,
        real_trust_anchors: 7,
        synthetic_trust_anchors: 0,
        real_mtls_logs: 10,
        legacy_mtls_predating_policy_v2: 8,
        devices_total: 4,
        routes_total: 5,
        access_simulations_total: 20,
        access_allowed: 10,
        access_denied: 10,
        policy_ledger_entries: 2,
        policy_sequence: 2,
        web3_artifacts_total: 8,
        adagio_partners_total: 14,
        adagio_partners_active_ads_txt: 5,
        adagio_partners_pending_whitelisting: 7,
        adagio_partners_not_listed: 2,
        org_projects_total: 8,
        org_policies_total: 8,
        org_policies_enforced: 7,
        org_policies_reset_to_default: 1,
        platform_snapshots_total: 5,
      }),
    "view row expectations match computed counts"
  );

  const integration = status.integration || {};
  add(
    "integration.honesty_flags",
    integration.schema_present === true &&
      integration.pwa_reads_local_status === true &&
      integration.pwa_reads_supabase_directly === false &&
      integration.client_write_access === false &&
      integration.write_requires_service_role_key === true &&
      integration.secrets_stored === false &&
      typeof integration.hosted_project_provisioned === "boolean",
    `hosted_project_provisioned=${integration.hosted_project_provisioned}; no client write; no secrets stored`
  );
  add(
    "status.no_secrets",
    !secretsPatternHit(JSON.stringify(status)),
    "status snapshot contains no key/token/JWT/private-key material"
  );

  const lv = status.local_validation;
  add(
    "local_validation.present_and_ok",
    lv && lv.ok === true && lv.engine && lv.row_counts,
    lv ? `${lv.engine}; ${lv.checks_passed}/${lv.checks_total} checks; ${lv.validated_at}` : "missing data/supabase/local-pg-validation.json"
  );
  add(
    "local_validation.matches_schema_and_rows",
    !!lv &&
      lv.migration_sha256 === md5like &&
      sameJson(lv.row_counts, Object.fromEntries((records.tables || []).map((t) => [t.name, t.rows]))) &&
      lv.rls?.anon_select_ok === true &&
      lv.rls?.anon_insert_denied === true &&
      lv.rls?.anon_update_denied === true &&
      lv.rls?.anon_delete_denied === true &&
      lv.rls?.authenticated_insert_denied === true &&
      lv.rls?.service_role_write_ok === true,
    "PGlite execution matches migration sha + row counts + anon read-only / service_role write"
  );
  add(
    "integration.status_matches_validation",
    integration.migration_sql_validated_locally === (lv?.ok === true) &&
      integration.local_validation_ok === (lv?.ok === true) &&
      integration.local_validation_engine === (lv?.engine || null),
    `migration_sql_validated_locally=${integration.migration_sql_validated_locally}`
  );
  add(
    "limits_and_blockers_present",
    Array.isArray(status.limits) && status.limits.length >= 6 && Array.isArray(status.blockers) && status.blockers.length >= 3,
    `${status.limits?.length} limits, ${status.blockers?.length} blockers`
  );
  if (integration.hosted_project_provisioned === false) {
    add(
      "status.unprovisioned_honest",
      status.project?.hosted_project_provisioned === false &&
        status.project?.hosted_push_performed === false &&
        status.live?.configured === false &&
        status.blockers?.some((b) => /Hosted Supabase project not linked/.test(b)),
      "hosted_project_provisioned=false and blocker recorded"
    );
  }
  return { ok: checks.every((c) => c.ok), checks, status };
}

// ---------------------------------------------------------------------------
// Deterministic seed SQL generation
// ---------------------------------------------------------------------------
const TABLE_DEFS = {
  evidence_events: {
    columns: [
      ["id", "text"], ["ts", "timestamptz"], ["source", "text"], ["type", "text"], ["actor", "text"],
      ["role", "text"], ["action", "text"], ["decision", "text"], ["summary", "text"], ["evidence", "jsonb"],
      ["trust_anchor", "bool"], ["evidence_class", "text"], ["synthetic", "bool"], ["predates_policy_bundle_v2", "bool"],
    ],
    pk: ["id"],
    batch: 150,
  },
  policy_ledger: {
    columns: [["entry_sequence", "int"], ["entry_hash", "text"], ["prev_hash", "text"], ["policy_hash", "text"], ["policy_sequence", "int"], ["key_id", "text"], ["anchored_at", "timestamptz"], ["type", "text"], ["schema", "text"], ["raw", "jsonb"]],
    pk: ["entry_sequence"],
    batch: 50,
  },
  devices: {
    columns: [["cn", "text"], ["role", "text"], ["scopes", "text[]"], ["policy_known", "bool"], ["in_device_registry", "bool"], ["revoked", "bool"], ["revoked_reason", "text"], ["certificate", "jsonb"], ["raw", "jsonb"]],
    pk: ["cn"],
    batch: 50,
  },
  access_matrix: {
    columns: [["route", "text"], ["required_scope", "text"], ["required_action", "text"], ["raw", "jsonb"]],
    pk: ["route"],
    batch: 50,
  },
  access_simulations: {
    columns: [["device_cn", "text"], ["route", "text"], ["verdict", "text"], ["missing_or_gate", "text"], ["reasons", "jsonb"], ["legacy_conflict", "bool"]],
    pk: ["device_cn", "route"],
    batch: 50,
  },
  web3_artifacts: {
    columns: [["name", "text"], ["bytes", "int"], ["sha256", "text"], ["kind", "text"], ["note", "text"]],
    pk: ["name"],
    batch: 50,
  },
  adagio_partners: {
    columns: [["seat_id", "int"], ["bidder_key", "text"], ["partner", "text"], ["shared", "bool"], ["ads_txt_status", "text"], ["ads_txt_domains", "text[]"], ["ads_txt_lines", "jsonb"]],
    pk: ["seat_id"],
    batch: 50,
  },
  org_projects: {
    columns: [["project_id", "text"], ["project_number", "text"], ["name", "text"], ["lifecycle_state", "text"], ["parent_id", "text"], ["parent_type", "text"], ["created_at", "timestamptz"]],
    pk: ["project_id"],
    batch: 50,
  },
  org_policies: {
    columns: [["constraint_name", "text"], ["mode", "text"], ["state", "text"], ["enforced", "bool"], ["rules", "jsonb"], ["update_time", "timestamptz"], ["raw", "jsonb"]],
    pk: ["constraint_name"],
    batch: 50,
  },
  platform_snapshots: {
    columns: [["id", "text"], ["schema", "text"], ["checked_at", "timestamptz"], ["payload", "jsonb"], ["no_secrets", "bool"]],
    pk: ["id"],
    batch: 20,
  },
};

function sqlLiteral(value, type) {
  if (value === null || value === undefined) return "NULL";
  if (type === "bool") return value ? "TRUE" : "FALSE";
  if (type === "int") {
    if (!Number.isFinite(Number(value))) throw new Error(`invalid int value: ${value}`);
    return String(Math.trunc(Number(value)));
  }
  if (type === "jsonb") {
    const json = typeof value === "string" ? value : JSON.stringify(value);
    return `'${String(json).replace(/'/g, "''")}'::jsonb`;
  }
  if (type === "text[]") {
    const arr = Array.isArray(value) ? value : [];
    if (!arr.length) return "'{}'::text[]";
    return `ARRAY[${arr.map((x) => `'${String(x).replace(/'/g, "''")}'`).join(",")}]::text[]`;
  }
  return `'${String(value).replace(/'/g, "''")}'`;
}

export function generateSeedSql(status) {
  const rows = status._rows;
  const out = [];
  out.push("-- Pakeeza Trust Copilot — generated Supabase seed SQL");
  out.push(`-- Source: data/trust-events.json + read-only status snapshots; schema ${status.schema}`);
  out.push("-- Deterministic, idempotent (upsert on primary key). Contains no secrets.");
  out.push("-- Apply after supabase/migrations/20261228000000_pakeeza_platform.sql");
  out.push("begin;");
  for (const table of TABLES) {
    const def = TABLE_DEFS[table];
    const data = rows[table] || [];
    if (!def) throw new Error(`no table def for ${table}`);
    const cols = def.columns.map(([c]) => `"${c}"`).join(", ");
    const pkCols = def.pk.map((c) => `"${c}"`).join(", ");
    const nonPk = def.columns.map(([c]) => c).filter((c) => !def.pk.includes(c));
    const updateSet = nonPk.map((c) => `"${c}" = excluded."${c}"`).join(", ");
    out.push(`-- ${table}: ${data.length} rows`);
    for (let i = 0; i < data.length; i += def.batch) {
      const batch = data.slice(i, i + def.batch);
      const valueRows = batch.map((row) => `(${def.columns.map(([c, t]) => sqlLiteral(row[c], t)).join(", ")})`);
      out.push(`insert into public."${table}" (${cols}) values\n${valueRows.join(",\n")}\non conflict (${pkCols}) do update set ${updateSet};`);
    }
    if (!data.length) out.push(`-- (no rows for ${table})`);
  }
  out.push("commit;");
  out.push("");
  return out.join("\n");
}

// ---------------------------------------------------------------------------
// Optional live Supabase REST (PostgREST) probe / push
// ---------------------------------------------------------------------------
async function fetchJson(url, { method = "GET", headers = {}, body, timeoutMs = 30000 } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method,
      headers,
      ...(body !== undefined ? { body } : {}),
      signal: ctrl.signal,
    });
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    return { status: res.status, data, text };
  } finally {
    clearTimeout(timer);
  }
}

async function probeCounts(url, key, secrets) {
  const headers = { apikey: key, Authorization: `Bearer ${key}`, Accept: "application/json" };
  const resp = await fetchJson(`${url}/rest/v1/platform_counts?select=*`, { headers, timeoutMs: 20000 });
  if (resp.status !== 200 || !Array.isArray(resp.data) || !resp.data[0]) {
    return {
      http_status: resp.status,
      ok: false,
      counts: null,
      error: redact((resp.data && (resp.data.message || resp.data.error || resp.data.hint)) || resp.text || `HTTP ${resp.status}`, secrets).slice(0, 400),
    };
  }
  return { http_status: resp.status, ok: true, counts: resp.data[0], error: null };
}

async function pushRows(url, serviceKey, status, secrets) {
  const rows = status._rows;
  const headers = {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    "Content-Type": "application/json",
    Prefer: "resolution=merge-duplicates,return=minimal",
    Accept: "application/json",
  };
  const tables = [];
  let ok = true;
  for (const table of TABLES) {
    const def = TABLE_DEFS[table];
    const data = rows[table] || [];
    let batches = 0;
    let pushed = 0;
    let error = null;
    for (let i = 0; i < data.length; i += def.batch) {
      const chunk = data.slice(i, i + def.batch);
      try {
        const resp = await fetchJson(`${url}/rest/v1/${table}`, {
          method: "POST",
          headers,
          body: JSON.stringify(chunk),
          timeoutMs: 60000,
        });
        batches += 1;
        if (resp.status !== 200 && resp.status !== 201 && resp.status !== 204) {
          ok = false;
          error = redact((resp.data && (resp.data.message || resp.data.error || resp.data.hint)) || resp.text || `HTTP ${resp.status}`, secrets).slice(0, 400);
          break;
        }
        pushed += chunk.length;
      } catch (err) {
        ok = false;
        error = redact(String(err?.message || err), secrets).slice(0, 400);
        break;
      }
    }
    tables.push({ name: table, rows: pushed, expected_rows: data.length, batches, ok: error === null, error });
    if (error) break;
  }
  return { performed: true, ok, tables, pushed_rows: tables.reduce((n, t) => n + t.rows, 0) };
}

export async function runLive(status, { push = false } = {}) {
  const env = publicSupabaseEnv();
  const secrets = [env.anonKey, env.serviceKey].filter(Boolean);
  const urlCheck = validateSupabaseUrl(env.url);
  const checked_at = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
  const readKey = env.anonKey || env.serviceKey;
  const url = urlCheck.url;
  const configured = !!(url && readKey);
  const project = status.project;
  project.url_configured = !!env.url && urlCheck.ok;
  project.url_error = env.url && !urlCheck.ok ? urlCheck.error : null;
  project.project_url_public = url || null;
  project.anon_key_configured = !!env.anonKey;
  project.service_role_key_configured = !!env.serviceKey;
  project.hosted_project_provisioned = configured;
  status.live = {
    configured,
    checked_at,
    ok: null,
    probe: null,
    push: null,
    error: null,
  };
  if (!configured) {
    status.live.error = urlCheck.error || "SUPABASE_ANON_KEY or SUPABASE_SERVICE_ROLE_KEY not set; hosted Supabase project not linked";
    status.integration.hosted_project_provisioned = false;
    return status;
  }

  if (push) {
    if (!env.serviceKey) {
      status.live.ok = false;
      status.live.error = "SUPABASE_SERVICE_ROLE_KEY is required for --push (never ship this key to the browser or repo)";
      status.integration.hosted_push_performed = false;
    } else {
      const pushResult = await pushRows(url, env.serviceKey, status, secrets);
      status.live.push = pushResult;
      status.project.hosted_push_performed = pushResult.ok === true;
      status.integration.hosted_push_performed = pushResult.ok === true;
      if (!pushResult.ok) {
        status.live.error = "push failed; see live.push.tables for the first error (keys redacted)";
      }
    }
  }

  const probe = await probeCounts(url, readKey, secrets);
  const expected = status.records?.views_expected?.platform_counts;
  const countsMatch = probe.ok && sameJson(probe.counts, expected);
  status.live.probe = {
    endpoint: "/rest/v1/platform_counts?select=*",
    auth_role: env.anonKey ? "anon (read-only)" : "service_role (read-only probe)",
    http_status: probe.http_status,
    counts: probe.counts,
    counts_match_local: countsMatch,
    error: probe.error,
  };
  status.live.ok = probe.ok && countsMatch && (status.live.error === null);
  if (!probe.ok && !status.live.error) status.live.error = probe.error;
  if (probe.ok && !countsMatch && !status.live.error) status.live.error = "platform_counts returned rows that do not match local expectations";
  status.integration.hosted_project_provisioned = true;
  status.integration.hosted_push_performed = status.project.hosted_push_performed === true;
  status.integration.status =
    `Schema-ready (${status.schema_info.table_count} tables, ${status.schema_info.view_count} views, RLS public read-only) and locally Postgres-validated=${status.integration.local_validation_ok}; ` +
    `hosted Supabase project linked=true; push performed=${status.project.hosted_push_performed}; live probe ok=${status.live.ok}; ` +
    "no Supabase key is stored or shipped to the PWA; writes require service_role.";
  if (status.live.ok && status.project.hosted_push_performed) {
    status.blockers = status.blockers.filter((b) => !/Hosted Supabase project not linked/.test(b) && !/Push to a hosted project/.test(b));
  }
  return status;
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------
function printHuman(status) {
  const a = status.platform_analysis;
  const ds = a.dataset;
  const rec = status.records;
  console.log(`Pakeeza Supabase integration — ${status.schema}`);
  console.log(`  schema: ${status.schema_info.table_count} tables, ${status.schema_info.view_count} views, RLS public read-only=${status.schema_info.public_read_only}, migration sha256 ${status.schema_info.migration_sha256.slice(0, 16)}…`);
  console.log(`  records: ${rec.total_rows} rows across ${rec.tables.length} tables`);
  console.log(`    events ${ds.events_total} = real ${ds.real_events} (verified ${ds.real_by_decision.verified}, denied ${ds.real_by_decision.denied}, warning ${ds.real_by_decision.warning}) + synthetic ${ds.synthetic_events} (verified ${ds.synthetic_by_decision.verified}, denied ${ds.synthetic_by_decision.denied})`);
  console.log(`    integrity: verifier=${a.integrity.verifier_ok}, ledger=${a.integrity.ledger_entries}, chain tip=${String(a.integrity.chain_tip).slice(0, 16)}…`);
  console.log(`    access: ${a.access.devices} devices x ${a.access.routes} routes = ${a.access.simulations} simulations (${a.access.allowed} ALLOWED / ${a.access.denied} DENIED), legacy conflicts ${a.access.legacy_conflict_count}`);
  console.log(`    web3: ${a.web3_zk.network} chain ${a.web3_zk.chain_id}, offline ${a.web3_zk.offline_checks_passed}/${a.web3_zk.offline_checks_total}, mainnet deployed=${a.web3_zk.mainnet_deployed} claimed=${a.web3_zk.mainnet_claimed}`);
  console.log(`    adagio: org ${a.monetization_adagio.organization_id}, ${a.monetization_adagio.partners_total} partners (${a.monetization_adagio.partners_active_ads_txt} active), ad_tag_in_pwa=${a.monetization_adagio.ad_tag_installed_in_pwa}, revenue_claimed=${a.monetization_adagio.revenue_claimed}`);
  console.log(`    info-org: ${a.governance_info_org.display_name} (${a.governance_info_org.organization_id}), admins ${a.governance_info_org.org_admin_principals}, projects ${a.governance_info_org.projects}, policies ${a.governance_info_org.org_policies}, billing visible ${a.governance_info_org.billing_accounts_visible}`);
  console.log(`  local Postgres validation (PGlite): ${status.local_validation?.ok === true ? "PASS" : "MISSING/FAIL"} ${status.local_validation?.engine || ""}`);
  console.log(`  hosted Supabase project provisioned: ${status.project.hosted_project_provisioned}; push performed: ${status.project.hosted_push_performed}`);
  if (status.live?.error) console.log(`  live note: ${status.live.error}`);
}

async function main() {
  const argv = process.argv.slice(2);
  const args = new Set(argv);
  if (args.has("--help") || args.has("-h")) {
    console.log("usage: node tools/supabase_sync.mjs [--check] [--live] [--push] [--write] [--json] [--export-sql <path>]");
    return;
  }
  const exportIdx = argv.indexOf("--export-sql");
  const exportPath = exportIdx >= 0 ? argv[exportIdx + 1] : null;
  if (args.has("--check")) {
    const result = await offlineCheck();
    if (args.has("--json")) {
      const s = result.status || {};
      console.log(
        JSON.stringify(
          {
            ok: result.ok,
            checks: result.checks,
            checked_at: s.checked_at || null,
            schema: s.schema_info || null,
            project: s.project || null,
            integration: s.integration || null,
            records: s.records
              ? { total_rows: s.records.total_rows, tables: s.records.tables, views_expected: s.records.views_expected }
              : null,
            dataset: s.platform_analysis?.dataset
              ? {
                  events_total: s.platform_analysis.dataset.events_total,
                  real_events: s.platform_analysis.dataset.real_events,
                  synthetic_events: s.platform_analysis.dataset.synthetic_events,
                  real_by_decision: s.platform_analysis.dataset.real_by_decision,
                  synthetic_by_decision: s.platform_analysis.dataset.synthetic_by_decision,
                  real_trust_anchors: s.platform_analysis.dataset.real_trust_anchors,
                  legacy_mtls_predating_policy_v2: s.platform_analysis.dataset.legacy_mtls_predating_policy_v2,
                }
              : null,
            integrity: s.platform_analysis?.integrity || null,
            access: s.platform_analysis?.access || null,
            web3_zk: s.platform_analysis?.web3_zk || null,
            monetization_adagio: s.platform_analysis?.monetization_adagio || null,
            governance_info_org: s.platform_analysis?.governance_info_org || null,
            local_validation: s.local_validation || null,
          },
          null,
          2
        )
      );
    } else {
      for (const c of result.checks) console.log(`  ${c.ok ? "PASS" : "FAIL"} ${c.id}: ${c.detail}`);
    }
    if (!result.ok) process.exit(1);
    return;
  }

  let status = await computeLocal();
  if (exportPath) {
    const sql = generateSeedSql(status);
    await mkdir(path.dirname(path.resolve(exportPath)), { recursive: true });
    await writeFile(path.resolve(exportPath), sql, "utf8");
    console.log(`wrote ${exportPath} (${sql.split("\n").length} lines, ${Buffer.byteLength(sql)} bytes, sha256 ${sha256Hex(sql).slice(0, 16)}…)`);
    if (!args.has("--write") && !args.has("--json")) printHuman(status);
    return;
  }
  if (args.has("--live") || args.has("--push")) {
    status = await runLive(status, { push: args.has("--push") });
  }
  if (args.has("--write")) {
    await mkdir(path.dirname(STATUS_PATH), { recursive: true });
    const clean = stripInternal(status);
    await writeFile(STATUS_PATH, JSON.stringify(clean, null, 2) + "\n", "utf8");
    console.log(`wrote data/supabase/supabase-status.json (${Buffer.byteLength(JSON.stringify(clean))} bytes)`);
  }
  if (args.has("--json")) console.log(JSON.stringify(stripInternal(status), null, 2));
  else printHuman(status);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((err) => {
    console.error("supabase_sync:", err?.stack || err);
    process.exit(1);
  });
}
