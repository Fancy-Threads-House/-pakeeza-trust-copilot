/**
 * Pakeeza evidence integrity chain + offline verifier (zero dependencies).
 *
 * What is mathematically verified from tracked files:
 *   1. The policy ledger is a real SHA-256 hash chain: every entry_hash equals
 *      sha256(canonical_json(entry without entry_hash)) and prev_hash links to
 *      the previous entry (genesis = 64 zero hex chars).
 *   2. The signed policy metadata is bound to the ledger: policy_hash, key_id,
 *      sequence, anchor entry_hash / prev_hash / anchored_at all match the
 *      corresponding ledger entry.
 *   3. A derived evidence chain links the 20 REAL evidence events, oldest
 *      first, from the policy ledger tip, and commits to the canonical dataset
 *      bytes. Synthetic load-test events are excluded.
 *
 * What is NOT claimed by this utility:
 *   - It does not re-verify Ed25519 signatures from original bundles/keys
 *     (those were verified at dataset build time and are recorded as
 *     provenance; the original public key/bundle bytes are not all in the pack).
 *   - The derived evidence chain is a local tamper-evidence aid, NOT a
 *     blockchain, consensus system or mainnet anchor.
 */
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const DATASET_PATH = path.join(REPO_ROOT, "data", "trust-events.json");
export const CHAIN_PATH = path.join(REPO_ROOT, "data", "evidence-chain.json");
export const GENESIS_HASH = "0".repeat(64);
export const CHAIN_SCHEMA = "pakeeza.evidence-chain.v1";
export const CHAIN_DOMAIN = "pakeeza.evidence-chain.v1";

export function sha256Hex(input) {
  return createHash("sha256").update(input).digest("hex");
}

export function canonicalJson(value) {
  if (value === null) return "null";
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error("non-finite number in canonical JSON");
    return JSON.stringify(value);
  }
  if (typeof value === "string") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (typeof value === "object") {
    const keys = Object.keys(value).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(",")}}`;
  }
  throw new Error(`unsupported type in canonical JSON: ${typeof value}`);
}

export function isSynthetic(event) {
  return !!(event && (event.synthetic === true || event.evidence_class === "synthetic_scale_test"));
}
export function isReal(event) {
  return !isSynthetic(event);
}

export function verifyLedgerChain(ledger) {
  const checks = [];
  if (!Array.isArray(ledger) || ledger.length === 0) {
    return { ok: false, entries: 0, checks: [{ id: "ledger.present", ok: false, detail: "ledger is missing or empty" }] };
  }
  let prev = GENESIS_HASH;
  let ok = true;
  for (let i = 0; i < ledger.length; i++) {
    const e = ledger[i];
    const seq = e?.entry_sequence;
    const linkOk = e?.prev_hash === prev;
    const body = { ...e };
    delete body.entry_hash;
    const actual = sha256Hex(canonicalJson(body));
    const hashOk = typeof e?.entry_hash === "string" && e.entry_hash === actual;
    const seqOk = seq === i + 1;
    const rowOk = linkOk && hashOk && seqOk;
    if (!rowOk) ok = false;
    checks.push({
      id: `ledger.entry.${i + 1}`,
      ok: rowOk,
      detail: rowOk
        ? `entry ${i + 1}: prev_hash link ok, entry_hash recomputed ${actual.slice(0, 16)}…`
        : `entry ${i + 1}: seq_ok=${seqOk} prev_hash_ok=${linkOk} entry_hash_ok=${hashOk} (recomputed ${actual.slice(0, 16)}…)`,
    });
    prev = actual;
  }
  return { ok, entries: ledger.length, tip: prev, checks };
}

export function verifyPolicyBinding(policy, ledger) {
  const checks = [];
  if (!policy || !Array.isArray(ledger)) {
    return { ok: false, checks: [{ id: "policy.binding", ok: false, detail: "policy or ledger missing" }] };
  }
  const anchor = policy.ledger_anchor || {};
  const entry = ledger.find((e) => e?.policy_sequence === policy.sequence && e?.type === "POLICY_BUNDLE_ANCHOR");
  const add = (id, ok, detail) => checks.push({ id, ok, detail });
  add("policy.anchor_entry_present", !!entry, entry ? `ledger entry ${entry.entry_sequence} anchors policy sequence ${policy.sequence}` : `no POLICY_BUNDLE_ANCHOR for sequence ${policy.sequence}`);
  if (entry) {
    add("policy.policy_hash_matches_ledger", entry.policy_hash === policy.policy_hash, `policy.policy_hash ${String(policy.policy_hash).slice(0, 16)}… vs ledger ${String(entry.policy_hash).slice(0, 16)}…`);
    add("policy.key_id_matches_ledger", entry.key_id === policy.key_id, `key_id ${policy.key_id} vs ${entry.key_id}`);
    add("policy.anchor_entry_hash_matches_ledger", anchor.entry_hash === entry.entry_hash, `anchor entry_hash ${String(anchor.entry_hash).slice(0, 16)}… vs ledger ${String(entry.entry_hash).slice(0, 16)}…`);
    add("policy.anchor_prev_hash_matches_ledger", anchor.prev_hash === entry.prev_hash, "anchor prev_hash equals ledger prev_hash");
    add("policy.anchor_sequence_matches_ledger", anchor.entry_sequence === entry.entry_sequence, `anchor entry_sequence ${anchor.entry_sequence} vs ledger ${entry.entry_sequence}`);
    add("policy.anchor_time_matches_ledger", anchor.anchored_at === entry.anchored_at, `anchored_at ${anchor.anchored_at} vs ${entry.anchored_at}`);
  }
  const anchorInLedger = ledger.some((e) => e?.entry_hash === anchor.entry_hash);
  add("policy.anchor_present_in_ledger", anchorInLedger, `ledger contains anchor entry_hash ${String(anchor.entry_hash).slice(0, 16)}…`);
  return { ok: checks.every((c) => c.ok), checks };
}

function chainRoot(policyHash, ledgerTip) {
  return sha256Hex(`${CHAIN_DOMAIN}|anchor|${policyHash}|${ledgerTip}`);
}
function eventLeaf(event) {
  return sha256Hex(canonicalJson(event));
}
function eventLink(prev, id, leaf) {
  return sha256Hex(`${CHAIN_DOMAIN}|link|${prev}|${id}|${leaf}`);
}

export function computeEvidenceChain(rawDatasetText) {
  const dataset = JSON.parse(rawDatasetText);
  const events = (dataset.events || []).filter(isReal);
  const ordered = [...events].sort((a, b) => {
    if (a.ts !== b.ts) return a.ts < b.ts ? -1 : 1;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
  const ledger = dataset.ledger || [];
  const ledgerTip = ledger.length ? ledger[ledger.length - 1].entry_hash : null;
  const policyHash = dataset.policy?.policy_hash || null;
  const root = chainRoot(policyHash, ledgerTip);
  let prev = root;
  const links = [];
  ordered.forEach((event, i) => {
    const leaf = eventLeaf(event);
    const link = eventLink(prev, event.id, leaf);
    links.push({ index: i + 1, id: event.id, leaf, link });
    prev = link;
  });
  const tip = sha256Hex(`${CHAIN_DOMAIN}|tip|${prev}|${ordered.length}`);
  return {
    schema: CHAIN_SCHEMA,
    domain: CHAIN_DOMAIN,
    algorithm: "sha256",
    canonicalization: "sorted-key compact JSON (UTF-8)",
    scope: "real_evidence events only; synthetic_scale_test events excluded",
    dataset_generated_at: dataset.generated_at,
    dataset_sha256: sha256Hex(rawDatasetText),
    anchors: {
      policy_sequence: dataset.policy?.sequence ?? null,
      policy_hash: policyHash,
      ledger_entries: ledger.length,
      ledger_tip_entry_hash: ledgerTip,
    },
    root,
    event_count: ordered.length,
    synthetic_excluded: (dataset.events || []).length - ordered.length,
    order: "events sorted ascending by (ts, id)",
    tip,
    links,
    derivation: {
      root: "sha256(domain|anchor|policy_hash|ledger_tip_entry_hash)",
      leaf: "sha256(canonical_json(event))",
      link: "sha256(domain|link|previous_link|event.id|leaf)",
      tip: "sha256(domain|tip|last_link|event_count)",
    },
    note: "Derived local tamper-evidence chain for the REAL evidence events, linked from the verified policy-ledger tip. Synthetic load-test events are excluded. This is not a blockchain, consensus system or mainnet anchor; it does not replace the original Ed25519 receipts and policy-ledger anchors.",
  };
}

export function buildChainManifest(rawDatasetText) {
  return computeEvidenceChain(rawDatasetText);
}

export function verifyEvidenceChain(manifest, rawDatasetText) {
  const expected = computeEvidenceChain(rawDatasetText);
  const checks = [];
  const add = (id, ok, detail) => checks.push({ id, ok, detail });
  add("chain.schema", manifest?.schema === CHAIN_SCHEMA, `schema ${manifest?.schema}`);
  add("chain.dataset_sha256", manifest?.dataset_sha256 === expected.dataset_sha256, `manifest ${String(manifest?.dataset_sha256).slice(0, 16)}… vs dataset ${expected.dataset_sha256.slice(0, 16)}…`);
  add("chain.anchors", canonicalJson(manifest?.anchors) === canonicalJson(expected.anchors), "policy hash + ledger tip anchors match");
  add("chain.root", manifest?.root === expected.root, `root ${String(manifest?.root).slice(0, 16)}…`);
  add("chain.event_count", manifest?.event_count === expected.event_count, `manifest ${manifest?.event_count} vs real events ${expected.event_count}`);
  add("chain.synthetic_excluded", manifest?.synthetic_excluded === expected.synthetic_excluded, `manifest ${manifest?.synthetic_excluded} vs dataset ${expected.synthetic_excluded}`);
  add("chain.tip", manifest?.tip === expected.tip, `tip ${String(manifest?.tip).slice(0, 16)}… vs recomputed ${expected.tip.slice(0, 16)}…`);
  const linksOk = canonicalJson(manifest?.links) === canonicalJson(expected.links);
  add("chain.links", linksOk, linksOk ? `${expected.links.length} event links recomputed and match` : "event link list differs from recomputation");
  const extraKeys = ["domain", "algorithm", "canonicalization", "scope"].every((k) => manifest?.[k] === expected[k]);
  add("chain.declaration", extraKeys, "domain/algorithm/canonicalization/scope declarations match");
  return { ok: checks.every((c) => c.ok), expected, checks };
}

export async function verifyPack({ datasetPath = DATASET_PATH, chainPath = CHAIN_PATH } = {}) {
  const raw = await readFile(datasetPath, "utf8");
  let dataset;
  try {
    dataset = JSON.parse(raw);
  } catch (err) {
    return { ok: false, schema: null, generated_at: null, checks: [{ id: "dataset.json", ok: false, detail: `invalid JSON: ${err.message}` }] };
  }
  const checks = [];
  const add = (id, ok, detail) => checks.push({ id, ok, detail });

  add("dataset.schema", dataset.schema === "pakeeza.trust-copilot.dataset.v1", `schema ${dataset.schema}`);
  add("dataset.project", dataset.project?.project_id === "the-lord-sea" || dataset.project?.site === "the-lord-sea" || JSON.stringify(dataset.project || {}).includes("the-lord-sea"), "project is the-lord-sea");

  const ledgerRes = verifyLedgerChain(dataset.ledger || []);
  checks.push(...ledgerRes.checks);
  const policyRes = verifyPolicyBinding(dataset.policy, dataset.ledger || []);
  checks.push(...policyRes.checks);

  const real = (dataset.events || []).filter(isReal);
  const synthetic = (dataset.events || []).filter(isSynthetic);
  const metrics = dataset.metrics || {};
  add("dataset.real_events_untouched", real.length === metrics.real_events, `${real.length} real events vs metrics.real_events ${metrics.real_events}`);
  add("dataset.synthetic_events_tagged", synthetic.every((e) => e.synthetic === true && e.evidence_class === "synthetic_scale_test" && e.trust_anchor === false && e.evidence?.synthetic === true), `${synthetic.length} synthetic events carry synthetic=true, evidence_class=synthetic_scale_test, trust_anchor=false`);
  add("dataset.synthetic_count", synthetic.length === (metrics.synthetic_events ?? 0), `${synthetic.length} synthetic events vs metrics ${metrics.synthetic_events ?? 0}`);

  let chainManifest = null;
  let chainReadError = null;
  try {
    chainManifest = JSON.parse(await readFile(chainPath, "utf8"));
  } catch (err) {
    chainReadError = err.message;
  }
  if (chainManifest) {
    const chainRes = verifyEvidenceChain(chainManifest, raw);
    checks.push(...chainRes.checks);
  } else {
    add("chain.manifest_present", false, `could not read ${path.basename(chainPath)}: ${chainReadError}`);
  }

  const ok = checks.every((c) => c.ok);
  return {
    ok,
    utility: "pakeeza-evidence-verifier",
    version: "1.0.0",
    schema: dataset.schema,
    generated_at: dataset.generated_at,
    dataset_sha256: sha256Hex(raw),
    summary: {
      total_events: (dataset.events || []).length,
      real_events: real.length,
      synthetic_events: synthetic.length,
      ledger_entries: ledgerRes.entries,
      ledger_tip: ledgerRes.tip,
      policy_sequence: dataset.policy?.sequence ?? null,
      policy_hash: dataset.policy?.policy_hash ?? null,
      chain_tip: chainManifest?.tip ?? null,
    },
    checks,
    limitations: [
      "Recomputes the SHA-256 policy ledger chain, policy-to-ledger binding and derived real-evidence chain from tracked files.",
      "Ed25519 bundle/receipt signature verification is performed at dataset build time from original artifacts and recorded as provenance; original signature bytes/public bundle are not fully embedded in the pack.",
      "The derived evidence chain is a local tamper-evidence aid, not a blockchain, consensus system or mainnet anchor.",
      "Synthetic scale-test events are intentionally excluded from the evidence chain.",
    ],
  };
}
