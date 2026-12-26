#!/usr/bin/env node
/**
 * Pakeeza evidence verifier — secure, offline utility.
 *
 * Usage:
 *   node tools/verify.mjs                 # human-readable report, exit 0/1
 *   node tools/verify.mjs --json          # full JSON report (for CI / MCP / API)
 *   node tools/verify.mjs --dataset path --chain path
 *
 * Verifies from tracked files only:
 *   - SHA-256 hash-chained policy ledger (recomputed entry hashes + prev_hash links)
 *   - policy bundle metadata binding to the ledger anchor
 *   - derived real-evidence chain (data/evidence-chain.json) from the ledger tip
 *   - explicit synthetic load-test labelling; synthetic events excluded from chain
 */
import { verifyPack, DATASET_PATH, CHAIN_PATH } from "./evidence_chain.mjs";

function argValue(flag, fallback) {
  const i = process.argv.indexOf(flag);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const asJson = process.argv.includes("--json");
const datasetPath = argValue("--dataset", DATASET_PATH);
const chainPath = argValue("--chain", CHAIN_PATH);

try {
  const report = await verifyPack({ datasetPath, chainPath });
  if (asJson) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(`Pakeeza evidence verifier — ${report.ok ? "VERIFIED ✓" : "FAILED ✕"}`);
    if (report.summary) {
      console.log(`  dataset: ${report.summary.total_events} events = ${report.summary.real_events} real + ${report.summary.synthetic_events} synthetic (excluded from chain)`);
      console.log(`  ledger: ${report.summary.ledger_entries} entries · tip ${String(report.summary.ledger_tip).slice(0, 16)}…`);
      console.log(`  policy: v${report.summary.policy_sequence} · hash ${String(report.summary.policy_hash).slice(0, 16)}…`);
      console.log(`  evidence chain: ${report.summary.real_events} real events · tip ${String(report.summary.chain_tip || "—").slice(0, 16)}…`);
    }
    for (const c of report.checks) console.log(`  ${c.ok ? "PASS" : "FAIL"} ${c.id}: ${c.detail}`);
    if (report.limitations) {
      console.log("  Limits:");
      for (const l of report.limitations) console.log(`   - ${l}`);
    }
  }
  process.exit(report.ok ? 0 : 1);
} catch (err) {
  console.error(`verify: ${err?.stack || err}`);
  process.exit(2);
}
