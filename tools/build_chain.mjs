#!/usr/bin/env node
/**
 * Build (or check) data/evidence-chain.json from data/trust-events.json.
 *
 * Usage:
 *   node tools/build_chain.mjs            # write data/evidence-chain.json
 *   node tools/build_chain.mjs --check    # verify file is in sync (no write)
 */
import { readFile, writeFile } from "node:fs/promises";
import { CHAIN_PATH, DATASET_PATH, buildChainManifest, verifyEvidenceChain } from "./evidence_chain.mjs";

const check = process.argv.includes("--check");
const datasetArg = process.argv.indexOf("--dataset");
const chainArg = process.argv.indexOf("--output");
const datasetPath = datasetArg > 0 ? process.argv[datasetArg + 1] : DATASET_PATH;
const chainPath = chainArg > 0 ? process.argv[chainArg + 1] : CHAIN_PATH;

const raw = await readFile(datasetPath, "utf8");
const computed = buildChainManifest(raw);
const text = JSON.stringify(computed, null, 2) + "\n";

if (check) {
  let current = null;
  try {
    current = await readFile(chainPath, "utf8");
  } catch (err) {
    console.error(`build_chain --check: missing ${chainPath}: ${err.message}`);
    process.exit(1);
  }
  const parsed = JSON.parse(current);
  const res = verifyEvidenceChain(parsed, raw);
  const exact = current === text;
  if (!res.ok || !exact) {
    console.error("build_chain --check: data/evidence-chain.json is out of sync. Run: node tools/build_chain.mjs");
    for (const c of res.checks.filter((x) => !x.ok)) console.error(` - ${c.id}: ${c.detail}`);
    if (!exact && res.ok) console.error(" - file formatting differs from canonical output");
    process.exit(1);
  }
  console.log(`build_chain --check: OK (${computed.event_count} real events, tip ${computed.tip.slice(0, 16)}…)`);
} else {
  await writeFile(chainPath, text, "utf8");
  console.log(`wrote ${chainPath}`);
  console.log(`  real events: ${computed.event_count} | synthetic excluded: ${computed.synthetic_excluded}`);
  console.log(`  ledger anchors: ${JSON.stringify(computed.anchors)}`);
  console.log(`  chain tip: ${computed.tip}`);
}
