#!/usr/bin/env node
/**
 * Pakeeza Web3 / ZK verifier (Node built-ins only, read-only).
 *
 * What this verifies:
 *   1. OFFLINE (tracked files in data/web3/, deterministic, no network):
 *      - circuit source SHA-256, proof.json SHA-256 + Keccak-256;
 *      - proof public inputs and recorded verifier tests;
 *      - 85-record ledger proof bundle: bundle SHA-256, every leaf
 *        keccak256(leaf_preimage), recomputed sorted-pair Merkle root,
 *        role breakdown, ui_six flags, attestation message binding;
 *      - receipt/manifest cross-consistency (Sepolia chainId 11155111,
 *        verifier address + deploy tx, token anchors #2 and #3);
 *      - explicit "mainnet not deployed / not claimed" status.
 *   2. LIVE (optional, read-only JSON-RPC to a Sepolia RPC):
 *      - chainId, verifier runtime code + selector;
 *      - verifyTx eth_call for [10,1]=true, [10,0]=false, [1,1]=false;
 *      - deployment + anchor transaction receipts (status, contract, ERC-721
 *        Transfer token IDs 2 and 3, sender);
 *      - anchor transaction input contains the recorded Merkle root + token CID;
 *      - deployer native balance (recorded only, not a condition).
 *
 * It never signs, never sends a transaction, never needs a private key, and
 * never claims mainnet deployment or hardware/KMS custody.
 *
 * Usage:
 *   node tools/web3_zk.mjs                # offline checks (same as --check)
 *   node tools/web3_zk.mjs --check        # offline checks only
 *   node tools/web3_zk.mjs --live         # offline + live Sepolia RPC checks
 *   node tools/web3_zk.mjs --write        # offline + live, write data/web3/zk-status.json
 *   node tools/web3_zk.mjs --json         # JSON output
 *   node tools/web3_zk.mjs --rpc <url>    # override Sepolia RPC (or SEPOLIA_RPC_URL)
 */
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import web3 from "../app/web3-zk.js";

const { verifyMerkleBundle, encodeVerifyTx, decodeBoolResult, keccak256Hex, hexToBytes, bytesToHex } = web3;

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const WEB3_DIR = path.join(REPO_ROOT, "data", "web3");
export const STATUS_PATH = path.join(WEB3_DIR, "zk-status.json");
export const SEPOLIA_RPC_URL = process.env.SEPOLIA_RPC_URL || "https://sepolia.gateway.tenderly.co";
export const SEPOLIA_CHAIN_ID = 11155111;
export const ZK_STATUS_SCHEMA = "pakeeza.web3-zk-status/v1";

const ARTIFACTS = {
  circuit: "quality_check.zok",
  proof: "proof.json",
  zkVerification: "zk-verification.json",
  anchorReceipt: "anchor-receipt.json",
  deploymentManifest: "deployment-manifest.json",
  bundle: "pakeeza-ledger-proof-bundle.json",
  mainnetStatus: "mainnet-status.json",
};
const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

function sha256Hex(data) {
  return createHash("sha256").update(data).digest("hex");
}
function strip0x(h) {
  return String(h || "").toLowerCase().replace(/^0x/, "");
}
function sameHex(a, b) {
  return !!a && !!b && strip0x(a) === strip0x(b);
}
function hexToNumber(h) {
  return h ? Number(BigInt(h)) : null;
}
function formatEth(wei) {
  const n = Number(BigInt(wei)) / 1e18;
  return n.toFixed(6);
}

export async function loadWeb3Files(dir = WEB3_DIR) {
  const raw = {};
  for (const [key, file] of Object.entries(ARTIFACTS)) {
    const buf = await readFile(path.join(dir, file));
    raw[key] = { file, buf, text: buf.toString("utf8"), sha256: sha256Hex(buf) };
  }
  const json = (key) => JSON.parse(raw[key].text);
  return {
    dir,
    raw,
    circuit: raw.circuit.text,
    proof: json("proof"),
    zkVerification: json("zkVerification"),
    anchorReceipt: json("anchorReceipt"),
    deploymentManifest: json("deploymentManifest"),
    bundle: json("bundle"),
    mainnetStatus: json("mainnetStatus"),
  };
}

export async function verifyOffline(dir = WEB3_DIR) {
  let files;
  try {
    files = await loadWeb3Files(dir);
  } catch (err) {
    return { ok: false, checks: [{ id: "artifacts.load", ok: false, detail: String(err?.message || err) }], summary: null };
  }
  const { proof, zkVerification: zk, anchorReceipt: anchor, deploymentManifest: manifest, bundle, mainnetStatus: mainnet } = files;
  const liveManifest = manifest.new_live_deployments_and_anchors || {};
  const checks = [];
  const add = (id, ok, detail) => checks.push({ id, ok: !!ok, detail });
  const raw = files.raw;

  // 1. Circuit source binding
  const circuitSha = sha256Hex(Buffer.from(files.circuit, "utf8"));
  add("circuit.source_sha256", circuitSha === zk.circuit?.source_sha256, `quality_check.zok sha256 ${circuitSha.slice(0, 16)}…`);
  add("circuit.source_text_matches", files.circuit === zk.circuit?.source_text, "circuit file equals zk-verification source_text");

  // 2. Proof artifact binding
  const proofSha = raw.proof.sha256;
  const proofKeccak = keccak256Hex(new Uint8Array(raw.proof.buf));
  add("proof.sha256", proofSha === zk.proof_artifact?.sha256, `proof.json sha256 ${proofSha.slice(0, 16)}…`);
  add("proof.keccak256", sameHex(proofKeccak, zk.proof_artifact?.keccak256), `proof.json keccak256 ${proofKeccak.slice(0, 18)}…`);
  add(
    "proof.zk_anchor_hash_binding",
    sameHex(proofKeccak, zk.anchor?.merkle_root) && sameHex(proofKeccak, liveManifest.zk_proof_anchor?.merkle_root),
    "proof keccak256 equals ZK anchor merkle_root in zk-verification + manifest"
  );
  const inputsHex = Array.isArray(proof.inputs) ? proof.inputs : [];
  const inputsBind =
    inputsHex.length === 2 &&
    Array.isArray(zk.proof_artifact?.public_inputs) &&
    inputsHex.every((v, i) => sameHex(v, zk.proof_artifact.public_inputs[i]));
  add("proof.public_inputs", inputsBind, `public inputs [threshold, result] = [${inputsHex.map((h) => hexToNumber(h)).join(", ")}]`);
  add("proof.scheme_curve", proof.scheme === "g16" && proof.curve === "bn128" && zk.circuit?.scheme === "g16" && zk.circuit?.curve === "bn128", "Groth16 over BN128");

  // 3. Recorded on-chain verification tests
  const recTests = zk.onchain_verification?.tests || [];
  const recTestsOk =
    zk.onchain_verification?.proof_valid_on_deployed_verifier === true &&
    recTests.length === 3 &&
    recTests.every((t) => t.expected === t.observed) &&
    recTests[0]?.expected === true &&
    recTests[1]?.expected === false &&
    recTests[2]?.expected === false;
  add("zk.recorded_eth_call_tests", recTestsOk, "recorded verifyTx tests: [10,1]=true, [10,0]=false, [1,1]=false");

  // 4. Ledger proof bundle integrity + Merkle root recomputation
  const bundleSha = raw.bundle.sha256;
  add(
    "bundle.sha256",
    bundleSha === anchor.bundle_sha256 && bundleSha === liveManifest.ledger_merkle_anchor?.bundle_sha256,
    `bundle sha256 ${bundleSha.slice(0, 16)}…`
  );
  const records = bundle.records || [];
  const roleCounts = records.reduce((acc, r) => {
    acc[r.role] = (acc[r.role] || 0) + 1;
    return acc;
  }, {});
  const expectedBreakdown = bundle.source?.selected_breakdown || {};
  const breakdownOk = Object.keys(expectedBreakdown).every((k) => roleCounts[k] === expectedBreakdown[k]) && records.length === 85;
  add("bundle.record_count_breakdown", breakdownOk, `${records.length} records — lease ${roleCounts.lease || 0}, settlement ${roleCounts.settlement || 0}, vault_withdraw ${roleCounts.vault_withdraw || 0}`);
  const uiSix = records.filter((r) => r.ui_six === true).length;
  add("bundle.ui_six", uiSix === 18, `${uiSix} ui_six records (6 UI chains)`);
  const merkle = verifyMerkleBundle(bundle);
  const merkleBound =
    merkle.ok &&
    sameHex(merkle.computed_root, bundle.merkle?.root) &&
    sameHex(merkle.computed_root, anchor.merkle_root) &&
    sameHex(merkle.computed_root, liveManifest.ledger_merkle_anchor?.merkle_root);
  add("bundle.merkle_root_recomputed", merkleBound, `${merkle.leaf_count} leaves recomputed → root ${merkle.computed_root || "—"}`);

  // 5. Attestation binding (signature recovery is recorded; independently checked with cast)
  const att = anchor.attestation || {};
  const attMsgSha = sha256Hex(Buffer.from(att.message || "", "utf8"));
  const attMsgBind =
    attMsgSha === att.message_sha256 &&
    typeof att.message === "string" &&
    sameHex(att.message.match(/root=(0x[0-9a-fA-F]{64})/)?.[1], merkle.computed_root) &&
    /leaves=85/.test(att.message) &&
    att.signature && att.scheme === "EIP-191 personal_sign";
  add("bundle.attestation_message_sha256", attMsgBind, `message sha256 ${attMsgSha.slice(0, 16)}… binds root + leaves=85`);
  const signer = manifest.controlled_signer?.address || "";
  add(
    "bundle.attestation_signer_binding",
    att.verified === true &&
      sameHex(att.signer, signer) &&
      sameHex(att.recovered_address, signer) &&
      sameHex(liveManifest.ledger_merkle_anchor?.transaction?.from, signer),
    `signer ${signer} matches bundle recovered_address and anchor tx sender`
  );

  // 6. Receipt / manifest cross-consistency
  add(
    "chain.sepolia_only",
    zk.chain?.chainId === SEPOLIA_CHAIN_ID && anchor.chain?.chainId === SEPOLIA_CHAIN_ID && bundle.chain?.chainId === SEPOLIA_CHAIN_ID && manifest.network?.chainId === SEPOLIA_CHAIN_ID,
    `chainId ${SEPOLIA_CHAIN_ID} (Ethereum Sepolia) is consistent across artifacts`
  );
  const verifierAddr = zk.verifier_contract?.address;
  const deployTx = zk.verifier_contract?.deployment_transaction?.transactionHash;
  add(
    "verifier.deploy_consistency",
    sameHex(verifierAddr, liveManifest.zk_verifier_contract?.address) &&
      sameHex(deployTx, liveManifest.zk_verifier_contract?.deployment_transaction?.transactionHash) &&
      sameHex(zk.verifier_contract?.deployment_transaction?.contractAddress, verifierAddr) &&
      zk.verifier_contract?.deployment_transaction?.status === "0x1" &&
      liveManifest.zk_verifier_contract?.verifyTx_proof_valid === true,
    `verifier ${verifierAddr} deploy tx ${String(deployTx).slice(0, 18)}…`
  );
  const zkAnchor = zk.anchor || {};
  const mZkAnchor = liveManifest.zk_proof_anchor || {};
  add(
    "zk_anchor.consistency",
    zkAnchor.token_id === 3 &&
      mZkAnchor.token_id === 3 &&
      sameHex(zkAnchor.contract_address, mZkAnchor.contract) &&
      sameHex(zkAnchor.contract_address, bundle.target_contract?.address) &&
      sameHex(zkAnchor.transaction?.transactionHash, mZkAnchor.transaction?.transactionHash) &&
      sameHex(zkAnchor.merkle_root, proofKeccak) &&
      zkAnchor.transaction?.status === "0x1",
    `ZK proof anchored in token #3 at ${zkAnchor.contract_address} tx ${String(zkAnchor.transaction?.transactionHash).slice(0, 18)}…`
  );
  const ledgerAnchor = liveManifest.ledger_merkle_anchor || {};
  add(
    "ledger_anchor.consistency",
    anchor.token_id === 2 &&
      ledgerAnchor.token_id === 2 &&
      sameHex(anchor.contract?.address, ledgerAnchor.contract) &&
      sameHex(anchor.contract?.address, bundle.target_contract?.address) &&
      sameHex(anchor.transaction?.transactionHash, ledgerAnchor.transaction?.transactionHash) &&
      sameHex(anchor.merkle_root, merkle.computed_root) &&
      anchor.transaction?.status === "0x1" &&
      anchor.onchain_verification?.verifyData_true === 85 &&
      anchor.onchain_verification?.total_records === 85 &&
      anchor.onchain_verification?.ui_six_verified === 18 &&
      anchor.onchain_verification?.ui_six_total === 18,
    `ledger bundle anchored in token #2 tx ${String(anchor.transaction?.transactionHash).slice(0, 18)}… (85/85 verifyData)`
  );

  // 7. Honest mainnet status
  add(
    "mainnet.not_deployed_not_claimed",
    mainnet.mainnet_deployed === false &&
      mainnet.mainnet_claimed === false &&
      Array.isArray(mainnet.mainnet_transactions) &&
      mainnet.mainnet_transactions.length === 0 &&
      mainnet.testnet_only === true,
    "mainnet_deployed=false, mainnet_claimed=false, no mainnet transactions"
  );

  // 8. No private key material in public artifacts
  const secretScan = Object.values(raw).every((r) => !/-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(r.text) && !/"private_key"\s*:/.test(r.text));
  add("artifacts.no_private_keys", secretScan, "no private key blocks or private_key fields in data/web3 artifacts");

  // 9. Verifier contract source selector/interface check
  add(
    "verifier.recorded_interface",
    zk.onchain_verification?.function?.includes("verifyTx") && zk.verifier_contract?.artifact_contract_name === "Verifier",
    `recorded function ${zk.onchain_verification?.function || "—"} selector ${zk.onchain_verification?.selector || "—"}`
  );

  const summary = buildSummary(files, { proofKeccak, bundleSha, merkle, roleCounts, uiSix, merkle });
  return { ok: checks.every((c) => c.ok), checks, summary };
}

function buildSummary(files, { proofKeccak, bundleSha, merkle }) {
  const { proof, zkVerification: zk, anchorReceipt: anchor, deploymentManifest: manifest, bundle, mainnetStatus: mainnet, raw } = files;
  const liveManifest = manifest.new_live_deployments_and_anchors || {};
  const artifacts = {};
  for (const [key, r] of Object.entries(raw)) artifacts[r.file] = { sha256: r.sha256, bytes: r.buf.length };
  const blockHex = (h) => h || null;
  return {
    schema: "pakeeza.web3-zk-summary/v1",
    network: "ethereum-sepolia",
    chain_id: SEPOLIA_CHAIN_ID,
    scheme: zk.circuit?.scheme || "g16",
    curve: zk.circuit?.curve || "bn128",
    circuit: {
      source: zk.circuit?.source || "quality_check.zok",
      source_sha256: zk.circuit?.source_sha256 || null,
      source_text: zk.circuit?.source_text || "",
      description: zk.circuit?.description || "",
    },
    proof: {
      sha256: raw.proof.sha256,
      keccak256: proofKeccak,
      public_inputs: proof.inputs || [],
      public_inputs_decimal: (proof.inputs || []).map((h) => hexToNumber(h)),
      groth16: proof.proof,
    },
    verifier: {
      address: zk.verifier_contract?.address || null,
      artifact_contract_name: zk.verifier_contract?.artifact_contract_name || "Verifier",
      bytecode_sha256: zk.verifier_contract?.bytecode_sha256 || null,
      deployer: zk.verifier_contract?.deployer || null,
      deployment_tx: zk.verifier_contract?.deployment_transaction?.transactionHash || null,
      deployment_block_hex: blockHex(zk.verifier_contract?.deployment_transaction?.blockNumber),
      deployment_block: hexToNumber(zk.verifier_contract?.deployment_transaction?.blockNumber),
      verification_function: zk.onchain_verification?.function || null,
      verification_selector: zk.onchain_verification?.selector || null,
    },
    zk_anchor: {
      contract_address: zk.anchor?.contract_address || null,
      contract_name: zk.anchor?.contract_name || null,
      token_id: zk.anchor?.token_id ?? null,
      merkle_root: zk.anchor?.merkle_root || null,
      token_cid: zk.anchor?.token_cid || null,
      transaction_hash: zk.anchor?.transaction?.transactionHash || null,
      block_number_hex: blockHex(zk.anchor?.transaction?.blockNumber),
      block_number: hexToNumber(zk.anchor?.transaction?.blockNumber),
    },
    ledger_anchor: {
      contract_address: anchor.contract?.address || null,
      contract_name: anchor.contract?.name || null,
      token_id: anchor.token_id ?? null,
      merkle_root: anchor.merkle_root || null,
      token_cid: anchor.token_cid || null,
      bundle_sha256: bundleSha,
      transaction_hash: anchor.transaction?.transactionHash || null,
      block_number_hex: blockHex(anchor.transaction?.blockNumber),
      block_number: hexToNumber(anchor.transaction?.blockNumber),
      block_hash: anchor.transaction?.blockHash || null,
    },
    ledger_bundle: {
      schema: bundle.schema || null,
      generated_at: bundle.generated_at || null,
      records: (bundle.records || []).length,
      breakdown: bundle.source?.selected_breakdown || {},
      ui_six_records: (bundle.records || []).filter((r) => r.ui_six === true).length,
      merkle_algorithm: bundle.merkle?.algorithm || null,
      merkle_leaf: bundle.merkle?.leaf || null,
      computed_merkle_root: merkle.computed_root,
      source_jsonl_sha256: bundle.source?.source_jsonl_sha256 || null,
      source_ledger_json_sha256: bundle.source?.ledger_json_sha256 || null,
      record_roles: (bundle.records || []).reduce((acc, r) => {
        acc[r.role] = (acc[r.role] || 0) + 1;
        return acc;
      }, {}),
    },
    attestation: {
      scheme: anchor.attestation?.scheme || null,
      signer: anchor.attestation?.signer || null,
      recovered_address: anchor.attestation?.recovered_address || null,
      message_sha256: anchor.attestation?.message_sha256 || null,
      message: anchor.attestation?.message || null,
      verified_recorded: anchor.attestation?.verified === true,
    },
    deployer: manifest.controlled_signer?.address || null,
    deployed_contracts: (manifest.already_deployed_contracts_synced || []).map((c) => ({
      address: c.address,
      name: c.name,
      role: c.role,
      network: c.network,
    })),
    contracts: {
      source_repo: "fancy-threads/contracts (18 Solidity sources, solc 0.8.24)",
      local_compile_verified: true,
      zk_gated_contract: "PakeezaCertificateHardened.sol",
      zk_gate:
        "mintCertificate(to, proof, input) calls IZKVerifier(zkVerifierAddress).verifyTx(proof, input) and reverts InvalidZKProof when false; usedProofs[keccak256(abi.encode(to, proof, input))] blocks replay; mintCertificate/setZKVerifier are owner-only.",
      verifier_source: "verifier.sol (Groth16 BN128 pairing verifier, verifyTx selector 0x43cd76fc)",
      anchor_contract: "Pakeeza Golden Layer (PGL), ERC-721-style proof anchor via mintDataShard(bytes32,string) selector 0x7cfd5cd5",
    },
    mainnet: {
      deployed: mainnet.mainnet_deployed === true,
      claimed: mainnet.mainnet_claimed === true,
      transactions: mainnet.mainnet_transactions || [],
      checked_at_utc: mainnet.checked_at_utc || null,
      testnet_only: mainnet.testnet_only === true,
      note: mainnet.note || "",
    },
    recorded_onchain_verification: zk.onchain_verification || null,
    artifacts,
  };
}

/* ------------------------------------------------------------------ */
/* Live read-only Sepolia checks                                      */
/* ------------------------------------------------------------------ */

async function rpcRequest(fetchImpl, rpcUrl, chunk, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(1000, timeoutMs));
  try {
    const payload = chunk.map((c, i) => ({ jsonrpc: "2.0", id: i + 1, method: c.method, params: c.params }));
    const res = await fetchImpl(rpcUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    if (!res.ok) {
      const err = new Error(`RPC HTTP ${res.status}`);
      err.httpStatus = res.status;
      throw err;
    }
    const data = await res.json();
    if (!Array.isArray(data)) throw new Error("RPC batch response was not an array");
    const byId = new Map(data.map((d) => [d.id, d]));
    return chunk.map((c, i) => {
      const d = byId.get(i + 1);
      if (!d) throw new Error(`RPC missing response for id ${i + 1} (${c.key})`);
      if (d.error) throw new Error(`${c.key || c.method}: ${d.error.message || JSON.stringify(d.error)}`);
      return d.result;
    });
  } catch (err) {
    if (err?.name === "AbortError") throw new Error(`RPC timeout after ${timeoutMs}ms`);
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function rpcBatch(fetchImpl, rpcUrl, calls, timeoutMs) {
  // Public gateways rate-limit large batches and heavy eth_call batches. Send
  // small chunks sequentially with a short backoff on 429/5xx/timeouts.
  const chunkSize = 4;
  const out = [];
  for (let i = 0; i < calls.length; i += chunkSize) {
    const chunk = calls.slice(i, i + chunkSize);
    let lastErr = null;
    let done = false;
    for (let attempt = 0; attempt < 3 && !done; attempt++) {
      try {
        out.push(...(await rpcRequest(fetchImpl, rpcUrl, chunk, timeoutMs)));
        done = true;
      } catch (err) {
        lastErr = err;
        if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 600 * (attempt + 1)));
      }
    }
    if (!done) throw lastErr || new Error("RPC request failed");
    if (i + chunkSize < calls.length) await new Promise((resolve) => setTimeout(resolve, 200));
  }
  return out;
}

function hasNftTransferTo(receipt, contract, to, tokenId) {
  if (!receipt || !Array.isArray(receipt.logs)) return false;
  const toTopic = "0x" + strip0x(to).padStart(64, "0");
  const wantToken = BigInt(tokenId);
  return receipt.logs.some((log) => {
    if (!sameHex(log.address, contract)) return false;
    if (strip0x(log.topics?.[0]) !== strip0x(TRANSFER_TOPIC)) return false;
    if (!log.topics || log.topics.length < 4) return false;
    if (strip0x(log.topics[2]) !== strip0x(toTopic)) return false;
    try {
      return BigInt(log.topics[3]) === wantToken;
    } catch {
      return false;
    }
  });
}

function inputHasBytes32(input, hexValue) {
  return typeof input === "string" && input.toLowerCase().includes(strip0x(hexValue));
}
function inputHasUtf8(input, text) {
  if (typeof input !== "string" || !text) return false;
  try {
    const decoded = Buffer.from(input.replace(/^0x/i, ""), "hex").toString("utf8");
    return decoded.includes(text);
  } catch {
    return false;
  }
}

export async function verifyLive({ dir = WEB3_DIR, files = null, offline = null, rpcUrl = SEPOLIA_RPC_URL, timeoutMs = 12000, fetchImpl = fetch } = {}) {
  const checkedAt = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
  if (!files) {
    try {
      files = await loadWeb3Files(dir);
    } catch (err) {
      return { ok: false, checked_at: checkedAt, rpc_url: rpcUrl, error: String(err?.message || err), checks: [], values: null };
    }
  }
  if (!offline) offline = await verifyOffline(dir);
  const summary = offline.summary;
  if (!summary) return { ok: false, checked_at: checkedAt, rpc_url: rpcUrl, error: "offline summary unavailable", checks: [], values: null };

  const { proof } = files;
  const verifier = summary.verifier.address;
  const deployTx = summary.verifier.deployment_tx;
  const zkAnchorTx = summary.zk_anchor.transaction_hash;
  const ledgerAnchorTx = summary.ledger_anchor.transaction_hash;
  const pgl = summary.zk_anchor.contract_address;
  const signer = summary.deployer;
  const proofObj = proof.proof;

  const calls = [
    { key: "chainId", method: "eth_chainId", params: [] },
    { key: "latestBlock", method: "eth_blockNumber", params: [] },
    { key: "code", method: "eth_getCode", params: [verifier, "latest"] },
    { key: "verify_10_1", method: "eth_call", params: [{ to: verifier, data: encodeVerifyTx(proofObj, [10, 1]) }, "latest"] },
    { key: "verify_10_0", method: "eth_call", params: [{ to: verifier, data: encodeVerifyTx(proofObj, [10, 0]) }, "latest"] },
    { key: "verify_1_1", method: "eth_call", params: [{ to: verifier, data: encodeVerifyTx(proofObj, [1, 1]) }, "latest"] },
    { key: "deployReceipt", method: "eth_getTransactionReceipt", params: [deployTx] },
    { key: "zkAnchorReceipt", method: "eth_getTransactionReceipt", params: [zkAnchorTx] },
    { key: "ledgerAnchorReceipt", method: "eth_getTransactionReceipt", params: [ledgerAnchorTx] },
    { key: "zkAnchorTx", method: "eth_getTransactionByHash", params: [zkAnchorTx] },
    { key: "ledgerAnchorTx", method: "eth_getTransactionByHash", params: [ledgerAnchorTx] },
    { key: "balance", method: "eth_getBalance", params: [signer, "latest"] },
  ];

  let results;
  try {
    results = await rpcBatch(fetchImpl, rpcUrl, calls, timeoutMs);
  } catch (err) {
    return { ok: false, checked_at: checkedAt, rpc_url: rpcUrl, error: String(err?.message || err), checks: [], values: null };
  }
  const [
    chainIdHex, latestBlockHex, code, verify_10_1, verify_10_0, verify_1_1,
    deployReceipt, zkAnchorReceipt, ledgerAnchorReceipt, zkAnchorTxObj, ledgerAnchorTxObj, balanceHex,
  ] = results;

  const checks = [];
  const add = (id, ok, detail) => checks.push({ id, ok: !!ok, detail });

  const chainId = hexToNumber(chainIdHex);
  add("live.chain_id", chainId === SEPOLIA_CHAIN_ID, `eth_chainId → ${chainId}`);

  const codeOk = typeof code === "string" && code.length > 2 && code.toLowerCase().includes(summary.verifier.verification_selector.replace(/^0x/, ""));
  const runtimeCodeBytes = typeof code === "string" ? Math.max(0, (code.length - 2) / 2) : 0;
  const runtimeCodeKeccak = typeof code === "string" && code.length > 2 ? keccak256Hex(hexToBytes(code)) : null;
  add("live.verifier_runtime_code", codeOk, `${runtimeCodeBytes} bytes, selector ${summary.verifier.verification_selector} present, keccak ${runtimeCodeKeccak ? runtimeCodeKeccak.slice(0, 18) + "…" : "—"}`);

  const r1 = decodeBoolResult(verify_10_1);
  const r2 = decodeBoolResult(verify_10_0);
  const r3 = decodeBoolResult(verify_1_1);
  add("live.verifyTx_10_1_true", r1 === true, `eth_call verifyTx([10,1]) → ${r1}`);
  add("live.verifyTx_10_0_false", r2 === false, `eth_call verifyTx([10,0]) → ${r2}`);
  add("live.verifyTx_1_1_false", r3 === false, `eth_call verifyTx([1,1]) → ${r3}`);

  add(
    "live.deploy_receipt",
    deployReceipt &&
      deployReceipt.status === "0x1" &&
      sameHex(deployReceipt.from, signer) &&
      sameHex(deployReceipt.contractAddress, verifier) &&
      sameHex(deployReceipt.transactionHash, deployTx) &&
      hexToNumber(deployReceipt.blockNumber) === summary.verifier.deployment_block,
    `deploy tx status=${deployReceipt?.status} contract=${deployReceipt?.contractAddress} block=${hexToNumber(deployReceipt?.blockNumber)}`
  );

  add(
    "live.zk_anchor_receipt",
    zkAnchorReceipt &&
      zkAnchorReceipt.status === "0x1" &&
      sameHex(zkAnchorReceipt.from, signer) &&
      sameHex(zkAnchorReceipt.to, pgl) &&
      hexToNumber(zkAnchorReceipt.blockNumber) === summary.zk_anchor.block_number &&
      hasNftTransferTo(zkAnchorReceipt, pgl, signer, summary.zk_anchor.token_id),
    `zk anchor receipt status=${zkAnchorReceipt?.status} tokenId #${summary.zk_anchor.token_id} → ${signer} block=${hexToNumber(zkAnchorReceipt?.blockNumber)}`
  );

  add(
    "live.ledger_anchor_receipt",
    ledgerAnchorReceipt &&
      ledgerAnchorReceipt.status === "0x1" &&
      sameHex(ledgerAnchorReceipt.from, signer) &&
      sameHex(ledgerAnchorReceipt.to, pgl) &&
      hexToNumber(ledgerAnchorReceipt.blockNumber) === summary.ledger_anchor.block_number &&
      hasNftTransferTo(ledgerAnchorReceipt, pgl, signer, summary.ledger_anchor.token_id),
    `ledger anchor receipt status=${ledgerAnchorReceipt?.status} tokenId #${summary.ledger_anchor.token_id} → ${signer} block=${hexToNumber(ledgerAnchorReceipt?.blockNumber)}`
  );

  const zkTxInput = zkAnchorTxObj?.input || "";
  add(
    "live.zk_anchor_tx_input",
    zkAnchorTxObj &&
      sameHex(zkAnchorTxObj.from, signer) &&
      sameHex(zkAnchorTxObj.to, pgl) &&
      zkTxInput.toLowerCase().startsWith("0x" + "7cfd5cd5") &&
      inputHasBytes32(zkTxInput, summary.zk_anchor.merkle_root) &&
      inputHasUtf8(zkTxInput, summary.zk_anchor.token_cid),
    `mintDataShard selector 0x7cfd5cd5; input contains proof keccak root + token CID`
  );

  const ledgerTxInput = ledgerAnchorTxObj?.input || "";
  add(
    "live.ledger_anchor_tx_input",
    ledgerAnchorTxObj &&
      sameHex(ledgerAnchorTxObj.from, signer) &&
      sameHex(ledgerAnchorTxObj.to, pgl) &&
      ledgerTxInput.toLowerCase().startsWith("0x" + "7cfd5cd5") &&
      inputHasBytes32(ledgerTxInput, summary.ledger_anchor.merkle_root) &&
      inputHasUtf8(ledgerTxInput, summary.ledger_anchor.token_cid),
    `mintDataShard selector 0x7cfd5cd5; input contains ledger Merkle root + token CID`
  );

  const balanceWei = typeof balanceHex === "string" ? BigInt(balanceHex).toString() : null;
  add("live.deployer_balance_read", balanceWei !== null, `deployer ${signer} Sepolia balance ${balanceWei === null ? "—" : formatEth(balanceWei)} ETH (recorded, not a condition)`);

  const ok = checks.every((c) => c.ok);
  return {
    ok,
    checked_at: checkedAt,
    rpc_url: rpcUrl,
    checks,
    values: {
      chain_id: chainId,
      latest_block: hexToNumber(latestBlockHex),
      verifier_runtime_code_bytes: runtimeCodeBytes,
      verifier_runtime_code_keccak256: runtimeCodeKeccak,
      verify_10_1: r1,
      verify_10_0: r2,
      verify_1_1: r3,
      deployer_balance_wei: balanceWei,
      deployer_balance_eth: balanceWei === null ? null : formatEth(balanceWei),
    },
  };
}

export async function verifyWeb3({ dir = WEB3_DIR, live = false, rpcUrl = SEPOLIA_RPC_URL, timeoutMs = 12000, fetchImpl = fetch } = {}) {
  const offline = await verifyOffline(dir);
  let liveRes = null;
  if (live) {
    try {
      liveRes = await verifyLive({ dir, offline, rpcUrl, timeoutMs, fetchImpl });
    } catch (err) {
      liveRes = { ok: false, checked_at: new Date().toISOString(), rpc_url: rpcUrl, error: String(err?.message || err), checks: [], values: null };
    }
  }
  return {
    ok: offline.ok && (!live || (liveRes && liveRes.ok)),
    checked_at: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
    network: "ethereum-sepolia",
    chain_id: SEPOLIA_CHAIN_ID,
    offline,
    live: liveRes,
    summary: offline.summary,
  };
}

export async function writeStatusFile(result, outPath = STATUS_PATH) {
  const status = {
    schema: ZK_STATUS_SCHEMA,
    generated_at: result.checked_at,
    network: result.network,
    chain_id: result.chain_id,
    offline: result.offline,
    live: result.live,
    summary: result.summary,
    external_checks: [
      "EIP-191 attestation signature independently verified with Foundry `cast wallet verify` on 2026-12-28 (recovered signer 0x20226680EC0747e9FbD295b1C4Faa967458EA6F3).",
      "Solidity sources in local repo fancy-threads/contracts (18 files including PakeezaCertificateHardened.sol and verifier.sol) compiled locally with `forge build` (solc 0.8.24) on 2026-12-28.",
    ],
  };
  await writeFile(outPath, JSON.stringify(status, null, 2) + "\n", "utf8");
  return status;
}

/* ------------------------------------------------------------------ */
/* CLI                                                                */
/* ------------------------------------------------------------------ */

function argValue(flag, fallback) {
  const i = process.argv.indexOf(flag);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const asJson = args.has("--json");
  const doWrite = args.has("--write");
  const doLive = args.has("--live") || doWrite;
  const rpcUrl = argValue("--rpc", SEPOLIA_RPC_URL);

  const result = await verifyWeb3({ live: doLive, rpcUrl });
  let writtenPath = null;
  if (doWrite) {
    await writeStatusFile(result);
    writtenPath = STATUS_PATH;
  }

  if (asJson) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    const offlinePass = result.offline.checks.filter((c) => c.ok).length;
    console.log(`Pakeeza Web3/ZK verifier — ${result.ok ? "VERIFIED ✓" : "FAILED ✕"}`);
    console.log(`  offline: ${offlinePass}/${result.offline.checks.length} checks passed (Sepolia chainId ${SEPOLIA_CHAIN_ID}; mainnet NOT deployed/claimed)`);
    for (const c of result.offline.checks) console.log(`    ${c.ok ? "PASS" : "FAIL"} ${c.id}: ${c.detail}`);
    if (result.live) {
      const livePass = result.live.checks.filter((c) => c.ok).length;
      console.log(`  live: ${result.live.ok ? "VERIFIED ✓" : "UNAVAILABLE/FAILED ✕"} ${livePass}/${result.live.checks.length} checks via ${result.live.rpc_url}`);
      if (result.live.error) console.log(`    error: ${result.live.error}`);
      for (const c of result.live.checks) console.log(`    ${c.ok ? "PASS" : "FAIL"} ${c.id}: ${c.detail}`);
      if (result.live.values && result.live.values.deployer_balance_eth) console.log(`    deployer Sepolia balance: ${result.live.values.deployer_balance_eth} ETH (recorded only)`);
    }
    if (writtenPath) console.log(`  wrote ${path.relative(REPO_ROOT, writtenPath)}`);
  }

  const ok = result.offline.ok && (!doLive || (result.live && result.live.ok));
  process.exit(ok ? 0 : 1);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`web3_zk: ${err?.stack || err}`);
    process.exit(2);
  });
}
