#!/usr/bin/env node
/**
 * Pakeeza Infrastructure Supervisor AI Agent
 *
 * Offline health-check of the Pakeeza Trust Copilot infrastructure:
 *   - Dataset & evidence chain integrity (36 real events, 0 synthetic, real-only pack)
 *   - Evidence-chain manifest sync
 *   - Web3/ZK Sepolia testnet verifier status (mainnet NOT deployed / NOT claimed)
 *   - Adagio monetization sync & ads.txt
 *   - Google Cloud info-org authority snapshot (read-only)
 *   - Supabase/Postgres mirror schema & local PGlite validation
 *   - ChromeOS host endpoint telemetry (context only — NOT a Pakeeza trust anchor)
 *   - Cryptohome/TPM readiness for host 5CD227324Z (context only — NOT Pakeeza key custody)
 *
 * Live Jira and live Firebase/GCloud checks are intentionally NOT claimed as
 * healthy here: they are reported as `skipped` (ok=null) until a live check is
 * actually performed.
 *
 * Usage:
 *   node tools/ai/infra-supervisor.mjs          # run offline supervisor health check
 *   node tools/ai/infra-supervisor.mjs --json   # output JSON supervision report
 *   node tools/ai/infra-supervisor.mjs --write  # save report to data/infra-supervisor-report.json
 */
import { writeFile, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, "../..");
const REPORT_PATH = path.join(REPO_ROOT, "data", "infra-supervisor-report.json");

async function runCmd(cmd, args) {
  try {
    const { stdout, stderr } = await execFileAsync(cmd, args, { cwd: REPO_ROOT, timeout: 30000 });
    return { ok: true, stdout: stdout.trim(), stderr: stderr.trim() };
  } catch (err) {
    return {
      ok: false,
      error: err.message,
      stdout: String(err.stdout || "").trim(),
      stderr: String(err.stderr || "").trim(),
    };
  }
}

async function readRepoFile(rel) {
  return readFile(path.join(REPO_ROOT, rel), "utf8");
}

async function readRepoJson(rel) {
  return JSON.parse(await readRepoFile(rel));
}

function shortFailure(res) {
  return String(res.stderr || res.stdout || res.error || "command failed").trim().split("\n")[0].slice(0, 240);
}

function parseJsonOut(res) {
  try {
    return JSON.parse(res.stdout);
  } catch {
    return null;
  }
}

function parseTpm(text) {
  const fields = {
    mounted: "IsMounted",
    tpm_ready: "TpmIsReady",
    tpm_enabled: "TpmIsEnabled",
    tpm_owned: "TpmIsOwned",
    pkcs11_tpm_token_ready: "Pkcs11IsTpmTokenReady",
    has_reset_lock_permissions: "HasResetLockPermissions",
    crypto_tpm_token_ready: "IsTPMTokenReady",
  };
  const parsed = {};
  for (const [key, label] of Object.entries(fields)) {
    const m = text.match(new RegExp(`^\\s*${label}:\\s*(true|false)\\s*$`, "m"));
    parsed[key] = m ? m[1] === "true" : null;
  }
  const recovery = text.match(/^\s*Cryptohome recovery:\s*(.+?)\s*$/m);
  parsed.cryptohome_recovery = recovery ? recovery[1] : null;
  return parsed;
}

export async function superviseInfra() {
  const checkedAt = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");

  const results = {
    agent: "pakeeza-infra-supervisor/v1",
    schema: "pakeeza.infra-supervisor/v1",
    mode: "offline",
    checked_at: checkedAt,
    project: "the-lord-sea",
    gcloud_project: "the-lord-sea",
    jira_workspace: "fancythreadshouse.atlassian.net",
    checks: {},
    ok: true,
  };
  const checks = results.checks;

  // 1. Validate dataset (real-only 36-event pack)
  const dsRes = await runCmd("python3", ["tools/validate_dataset.py"]);
  if (dsRes.ok) {
    try {
      const ds = await readRepoJson("data/trust-events.json");
      const m = ds.metrics || {};
      const total = m.events_total ?? (ds.events || []).length;
      const real = m.real_events ?? total;
      const synthetic = m.synthetic_events ?? 0;
      const verified = m.real_verified ?? m.verified ?? 0;
      const denied = m.real_denied ?? m.denied ?? 0;
      const warnings = m.real_warnings ?? m.warnings ?? 0;
      checks.dataset = {
        ok: true,
        detail: `${total} real events validated (${verified} verified / ${denied} denied / ${warnings} warnings; ${synthetic} synthetic — real-only pack)`,
      };
    } catch (err) {
      checks.dataset = { ok: false, detail: `dataset readable but summary failed: ${String(err?.message || err)}` };
    }
  } else {
    checks.dataset = { ok: false, detail: `python3 tools/validate_dataset.py failed: ${shortFailure(dsRes)}` };
  }

  // 2. Verify policy ledger + derived evidence chain
  const verifyRes = await runCmd("node", ["tools/verify.mjs", "--json"]);
  if (verifyRes.ok) {
    try {
      const chain = await readRepoJson("data/evidence-chain.json");
      checks.evidence_chain = {
        ok: true,
        detail: `Policy ledger & derived SHA-256 chain verified (${chain.event_count} real events, ${chain.synthetic_excluded} synthetic excluded; tip ${String(chain.tip || "").slice(0, 16)}…)`,
      };
    } catch (err) {
      checks.evidence_chain = { ok: false, detail: `chain manifest unreadable: ${String(err?.message || err)}` };
    }
  } else {
    checks.evidence_chain = { ok: false, detail: `node tools/verify.mjs failed: ${shortFailure(verifyRes)}` };
  }

  // 3. Check the evidence-chain manifest is in sync with the dataset
  const chainRes = await runCmd("node", ["tools/build_chain.mjs", "--check"]);
  checks.chain_manifest = {
    ok: chainRes.ok,
    detail: chainRes.ok
      ? `data/evidence-chain.json is in sync with data/trust-events.json (${chainRes.stdout})`
      : `node tools/build_chain.mjs --check failed: ${shortFailure(chainRes)}`,
  };

  // 4. Web3/ZK verifier (Sepolia testnet only; mainnet not deployed/claimed)
  const web3Res = await runCmd("node", ["tools/web3_zk.mjs", "--check", "--json"]);
  const web3 = web3Res.ok ? parseJsonOut(web3Res) : null;
  if (web3Res.ok && web3?.ok === true) {
    const offlineChecks = web3.offline?.checks || [];
    const passed = offlineChecks.filter((c) => c.ok === true).length;
    const mainnet = web3.summary?.mainnet || {};
    checks.web3_zk = {
      ok: true,
      detail: `Sepolia testnet only: offline ${passed}/${offlineChecks.length} checks; mainnet deployed=${mainnet.deployed === true} / claimed=${mainnet.claimed === true}`,
    };
  } else {
    checks.web3_zk = { ok: false, detail: `node tools/web3_zk.mjs --check failed: ${shortFailure(web3Res)}` };
  }

  // 5. Adagio monetization sync (org 1959 / 14 partners / ads.txt)
  const adagioRes = await runCmd("node", ["tools/adagio_status.mjs", "--check", "--json"]);
  const adagio = adagioRes.ok ? parseJsonOut(adagioRes) : null;
  if (adagioRes.ok && adagio?.ok === true) {
    checks.adagio_monetization = {
      ok: true,
      detail: `Org ${adagio.organization?.organization_id ?? "—"} / ${adagio.partner_summary?.total ?? "—"} bidding partners / ads.txt verified (${adagio.checks?.length ?? 0} checks; no ad tags in PWA, no revenue claimed)`,
    };
  } else {
    checks.adagio_monetization = { ok: false, detail: `node tools/adagio_status.mjs --check failed: ${shortFailure(adagioRes)}` };
  }

  // 6. Google Cloud info-org authority snapshot (read-only)
  const orgRes = await runCmd("node", ["tools/org_authority.mjs", "--check", "--json"]);
  const org = orgRes.ok ? parseJsonOut(orgRes) : null;
  if (orgRes.ok && org?.ok === true) {
    const s = org.summary || {};
    checks.org_authority = {
      ok: true,
      detail: `info-org (${org.organization?.id ?? "—"}) read-only snapshot verified (${s.org_admin_principals ?? "—"} org admins × ${s.permissions_per_probe ?? "—"} read-only probes, ${s.projects ?? "—"} projects, ${s.org_policies ?? "—"} org policies; no IAM/org-policy mutations)`,
    };
  } else {
    checks.org_authority = { ok: false, detail: `node tools/org_authority.mjs --check failed: ${shortFailure(orgRes)}` };
  }

  // 7. Supabase/Postgres mirror + local PGlite validation
  const supRes = await runCmd("node", ["tools/supabase_sync.mjs", "--check", "--json"]);
  const sup = supRes.ok ? parseJsonOut(supRes) : null;
  if (supRes.ok && sup?.ok === true) {
    const schema = sup.schema || {};
    const rec = sup.records || {};
    const ds = sup.dataset || {};
    const lv = sup.local_validation || {};
    checks.supabase_mirror = {
      ok: true,
      detail: `${schema.table_count ?? "—"} tables / ${schema.view_count ?? "—"} views / ${rec.total_rows ?? "—"} rows (${ds.events_total ?? "—"} real events, ${ds.synthetic_events ?? "—"} synthetic) verified; RLS public read-only; local PGlite validation ${lv.checks_passed ?? "—"}/${lv.checks_total ?? "—"}; hosted_project_provisioned=${sup.project?.hosted_project_provisioned === true}`,
    };
  } else {
    checks.supabase_mirror = { ok: false, detail: `node tools/supabase_sync.mjs --check failed: ${shortFailure(supRes)}` };
  }

  // 8. ChromeOS host endpoint telemetry (context only, NOT a Pakeeza trust anchor)
  try {
    const ep = await readRepoJson("data/governance/endpoint-telemetry-5CD227324Z.json");
    const expectedDomain = "info@fancythreadshouse.com";
    const ok =
      ep.deviceEnrollmentDomain === expectedDomain &&
      ep.os === "ChromeOS" &&
      ep.serialNumber === "5CD227324Z";
    checks.endpoint_telemetry = {
      ok,
      context_only: true,
      trust_anchor: false,
      detail: ok
        ? `Managed ChromeOS host ${ep.serialNumber} enrolled to ${ep.deviceEnrollmentDomain} (ChromeOS ${ep.osVersion}, Chrome ${ep.browserVersion}) — context only, NOT a Pakeeza trust anchor; unmanaged layer is Linux Chrome in Crostini`
        : `Endpoint telemetry does not match expected managed host 5CD227324Z / ${expectedDomain} (got ${ep.serialNumber || "—"} / ${ep.deviceEnrollmentDomain || "—"})`,
    };
  } catch (err) {
    checks.endpoint_telemetry = {
      ok: false,
      context_only: true,
      trust_anchor: false,
      detail: `data/governance/endpoint-telemetry-5CD227324Z.json unreadable: ${String(err?.message || err)}`,
    };
  }

  // 9. Cryptohome/TPM readiness (host telemetry only, NOT Pakeeza key custody)
  try {
    const text = await readRepoFile("data/governance/cryptohome-tpm-5CD227324Z.txt");
    const tpm = parseTpm(text);
    const ok =
      tpm.tpm_ready === true &&
      tpm.tpm_owned === true &&
      tpm.tpm_enabled === true &&
      tpm.mounted === true;
    checks.cryptohome_tpm = {
      ok,
      context_only: true,
      trust_anchor: false,
      detail: `Host 5CD227324Z TPM ready=${tpm.tpm_ready} owned=${tpm.tpm_owned} enabled=${tpm.tpm_enabled} mounted=${tpm.mounted}; cryptohome recovery=${tpm.cryptohome_recovery ?? "—"} — host telemetry only, NOT Pakeeza key custody (receipts keep hardware_backed_claim=false)`,
    };
  } catch (err) {
    checks.cryptohome_tpm = {
      ok: false,
      context_only: true,
      trust_anchor: false,
      detail: `data/governance/cryptohome-tpm-5CD227324Z.txt unreadable: ${String(err?.message || err)}`,
    };
  }

  // 10-11. Live-only checks are skipped, not claimed healthy.
  checks.jira_spaces = {
    ok: null,
    skipped: true,
    detail: "Not checked in this offline run — no live Jira API call was performed and no live claim is made.",
  };
  checks.gcloud_firebase = {
    ok: null,
    skipped: true,
    detail: "Not checked in this offline run — no live Firebase/GCLOUD probe was performed and no live claim is made.",
  };

  const values = Object.values(checks);
  const failed = values.filter((c) => !c.skipped && c.ok !== true).length;
  const passed = values.filter((c) => !c.skipped && c.ok === true).length;
  const skipped = values.filter((c) => c.skipped === true).length;
  results.summary = { passed, failed, skipped };
  results.ok = failed === 0;
  return results;
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const asJson = args.has("--json");
  const doWrite = args.has("--write");

  const report = await superviseInfra();
  if (doWrite) {
    await writeFile(REPORT_PATH, JSON.stringify(report, null, 2) + "\n", "utf8");
    console.log(`Wrote infrastructure supervisor report to ${path.relative(REPO_ROOT, REPORT_PATH)}`);
  }

  if (asJson) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(`Pakeeza Infrastructure Supervisor — ${report.ok ? "OFFLINE CHECKS HEALTHY ✓" : "WARNINGS DETECTED ⚠"}`);
    console.log(`  Project: ${report.project} | Mode: ${report.mode} | Checked at: ${report.checked_at}`);
    console.log(`  Summary: ${report.summary.passed} passed, ${report.summary.failed} failed, ${report.summary.skipped} skipped (live checks not run)`);
    for (const [key, check] of Object.entries(report.checks)) {
      const label = check.skipped ? "SKIP" : check.ok ? "PASS" : "FAIL";
      console.log(`    [${label}] ${key}: ${check.detail}`);
    }
  }

  process.exit(report.ok ? 0 : 1);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`infra-supervisor: ${err?.stack || err}`);
    process.exit(2);
  });
}
