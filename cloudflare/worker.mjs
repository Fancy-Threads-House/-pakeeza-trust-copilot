/**
 * Pakeeza Web3/ZK edge verifier — Cloudflare Worker (module syntax).
 *
 * STATUS: NOT DEPLOYED. No Cloudflare API token, account ID, zone or DNS
 * record for pakeeza.io / fancythreadshouse.com was available in this
 * environment. This file is a deployable, locally testable edge endpoint.
 *
 * Endpoints (attach to a route you control, e.g. pakeeza.example/api/web3/*):
 *   GET /api/web3/verify[?live=1]
 *     - Fetches the public Sepolia testnet Web3/ZK artifacts from ORIGIN
 *       (default https://the-lord-sea.web.app).
 *     - Recomputes offline checks at the edge: SHA-256 of circuit/proof/bundle
 *       and attestation message, Keccak-256 of proof.json, all 85 bundle leaves
 *       and the sorted-pair Merkle root, mainnet NOT deployed/claimed.
 *     - With live=1 also performs read-only Sepolia JSON-RPC checks:
 *       eth_chainId, eth_getCode, 3x eth_call verifyTx(proof,[10,1]/[10,0]/[1,1]),
 *       deployment + anchor receipts, anchor transaction inputs, signer balance.
 *   GET /                     -> service card
 *   GET /health               -> liveness card
 *
 * Read-only: no wallet, no private key, no signing, no transactions. It never
 * claims mainnet deployment, TPM/HSM/KMS custody or an independent audit.
 *
 * Variables (wrangler [vars]):
 *   ORIGIN  - static app origin hosting /data/web3/* (default the-lord-sea.web.app)
 *   RPC_URL - Sepolia JSON-RPC endpoint (default sepolia.gateway.tenderly.co)
 */
import web3 from "../app/web3-zk.js";

const { verifyMerkleBundle, encodeVerifyTx, decodeBoolResult, keccak256Hex, utf8Bytes, hexToBytes } = web3;

const DEFAULT_ORIGIN = "https://the-lord-sea.web.app";
const DEFAULT_RPC = "https://sepolia.gateway.tenderly.co";
const CHAIN_ID = 11155111;
const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const ARTIFACT_PATHS = {
  status: "/data/web3/zk-status.json",
  proof: "/data/web3/proof.json",
  bundle: "/data/web3/pakeeza-ledger-proof-bundle.json",
  circuit: "/data/web3/quality_check.zok",
};

function strip0x(h) {
  return String(h || "").toLowerCase().replace(/^0x/, "");
}
function sameHex(a, b) {
  return !!a && !!b && strip0x(a) === strip0x(b);
}
function bytesToHex(bytes) {
  let out = "";
  for (let i = 0; i < bytes.length; i++) out += bytes[i].toString(16).padStart(2, "0");
  return out;
}
async function sha256Hex(bytes) {
  const buf = await crypto.subtle.digest("SHA-256", bytes);
  return bytesToHex(new Uint8Array(buf));
}
function hexToNumber(h) {
  return h ? Number(BigInt(h)) : null;
}
function json(obj, status = 200, headers = {}) {
  return new Response(JSON.stringify(obj, null, 2), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...headers,
    },
  });
}

async function rpcRequest(fetchImpl, rpcUrl, chunk, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const payload = chunk.map((c, i) => ({ jsonrpc: "2.0", id: i + 1, method: c.method, params: c.params }));
    const res = await fetchImpl(rpcUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`RPC HTTP ${res.status}`);
    const data = await res.json();
    if (!Array.isArray(data)) throw new Error("RPC batch response was not an array");
    const byId = new Map(data.map((d) => [d.id, d]));
    return chunk.map((c, i) => {
      const d = byId.get(i + 1);
      if (!d) throw new Error(`RPC missing response for ${c.key}`);
      if (d.error) throw new Error(`${c.key}: ${d.error.message || "RPC error"}`);
      return d.result;
    });
  } finally {
    clearTimeout(timer);
  }
}

async function rpcBatch(fetchImpl, rpcUrl, calls, timeoutMs = 10000) {
  const out = [];
  for (let i = 0; i < calls.length; i += 4) {
    const chunk = calls.slice(i, i + 4);
    let lastErr = null;
    let done = false;
    for (let attempt = 0; attempt < 3 && !done; attempt++) {
      try {
        out.push(...(await rpcRequest(fetchImpl, rpcUrl, chunk, timeoutMs)));
        done = true;
      } catch (err) {
        lastErr = err;
        if (attempt < 2) await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
      }
    }
    if (!done) throw lastErr || new Error("RPC request failed");
    if (i + 4 < calls.length) await new Promise((r) => setTimeout(r, 200));
  }
  return out;
}

function hasNftTransferTo(receipt, contract, to, tokenId) {
  if (!receipt || !Array.isArray(receipt.logs)) return false;
  const toTopic = "0x" + strip0x(to).padStart(64, "0");
  const want = BigInt(tokenId);
  return receipt.logs.some((log) => {
    if (!sameHex(log.address, contract) || !log.topics || log.topics.length < 4) return false;
    if (strip0x(log.topics[0]) !== strip0x(TRANSFER_TOPIC)) return false;
    if (strip0x(log.topics[2]) !== strip0x(toTopic)) return false;
    try {
      return BigInt(log.topics[3]) === want;
    } catch {
      return false;
    }
  });
}

function inputHasUtf8(input, text) {
  if (typeof input !== "string" || !text) return false;
  try {
    return new TextDecoder().decode(hexToBytes(input)).includes(text);
  } catch {
    return false;
  }
}

async function verify({ origin, live, rpcUrl, fetchImpl = fetch, timeoutMs = 10000 }) {
  const checkedAt = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
  let statusDoc, proof, bundle, circuitText, proofBytes, bundleBytes;
  try {
    const [statusRes, proofRes, bundleRes, circuitRes] = await Promise.all([
      fetchImpl(`${origin}${ARTIFACT_PATHS.status}`, { cf: { cacheTtl: 60 } }),
      fetchImpl(`${origin}${ARTIFACT_PATHS.proof}`, { cf: { cacheTtl: 60 } }),
      fetchImpl(`${origin}${ARTIFACT_PATHS.bundle}`, { cf: { cacheTtl: 60 } }),
      fetchImpl(`${origin}${ARTIFACT_PATHS.circuit}`, { cf: { cacheTtl: 60 } }),
    ]);
    for (const [name, res] of [["status", statusRes], ["proof", proofRes], ["bundle", bundleRes], ["circuit", circuitRes]]) {
      if (!res.ok) throw new Error(`${name} HTTP ${res.status}`);
    }
    statusDoc = await statusRes.json();
    proofBytes = new Uint8Array(await proofRes.arrayBuffer());
    bundleBytes = new Uint8Array(await bundleRes.arrayBuffer());
    proof = JSON.parse(new TextDecoder().decode(proofBytes));
    bundle = JSON.parse(new TextDecoder().decode(bundleBytes));
    circuitText = await circuitRes.text();
  } catch (err) {
    return { ok: false, checked_at: checkedAt, network: "ethereum-sepolia", chain_id: CHAIN_ID, origin, error: `artifact fetch failed: ${err?.message || err}`, checks: [] };
  }

  const summary = statusDoc.summary || {};
  const checks = [];
  const add = (id, ok, detail) => checks.push({ id, ok: !!ok, detail });

  const circuitSha = await sha256Hex(utf8Bytes(circuitText));
  const proofSha = await sha256Hex(proofBytes);
  const proofKeccak = keccak256Hex(proofBytes);
  const bundleSha = await sha256Hex(bundleBytes);
  const merkle = verifyMerkleBundle(bundle);
  const attMsg = summary.attestation?.message || "";
  const attMsgSha = await sha256Hex(utf8Bytes(attMsg));
  const records = bundle.records || [];
  const roles = records.reduce((acc, r) => {
    acc[r.role] = (acc[r.role] || 0) + 1;
    return acc;
  }, {});
  const breakdown = bundle.source?.selected_breakdown || {};

  add("circuit.source_sha256", circuitSha === summary.circuit?.source_sha256, `quality_check.zok sha256 ${circuitSha.slice(0, 16)}…`);
  add("proof.sha256", proofSha === summary.proof?.sha256, `proof.json sha256 ${proofSha.slice(0, 16)}…`);
  add("proof.keccak256", sameHex(proofKeccak, summary.proof?.keccak256), `proof.json keccak256 ${proofKeccak.slice(0, 18)}…`);
  add("proof.zk_anchor_hash_binding", sameHex(proofKeccak, summary.zk_anchor?.merkle_root), "proof keccak256 equals ZK anchor merkle_root");
  add("bundle.sha256", bundleSha === summary.ledger_anchor?.bundle_sha256, `bundle sha256 ${bundleSha.slice(0, 16)}…`);
  add(
    "bundle.record_count_breakdown",
    records.length === 85 && Object.keys(breakdown).every((k) => roles[k] === breakdown[k]) && records.filter((r) => r.ui_six === true).length === 18,
    `${records.length} records — lease ${roles.lease || 0}, settlement ${roles.settlement || 0}, vault_withdraw ${roles.vault_withdraw || 0}`
  );
  add(
    "bundle.merkle_root_recomputed",
    merkle.ok &&
      sameHex(merkle.computed_root, bundle.merkle?.root) &&
      sameHex(merkle.computed_root, summary.ledger_bundle?.computed_merkle_root) &&
      sameHex(merkle.computed_root, summary.ledger_anchor?.merkle_root),
    `${merkle.leaf_count} leaves recomputed → root ${merkle.computed_root || "—"}`
  );
  add(
    "bundle.attestation_message_sha256",
    attMsgSha === summary.attestation?.message_sha256 && attMsg.includes(`root=${merkle.computed_root}`) && /leaves=85/.test(attMsg),
    `message sha256 ${attMsgSha.slice(0, 16)}… binds computed root + leaves=85`
  );
  add(
    "mainnet.not_deployed_not_claimed",
    summary.mainnet?.deployed === false &&
      summary.mainnet?.claimed === false &&
      Array.isArray(summary.mainnet?.transactions) &&
      summary.mainnet.transactions.length === 0 &&
      summary.mainnet?.testnet_only === true,
    "mainnet_deployed=false, mainnet_claimed=false, 0 mainnet transactions"
  );
  add("recorded.offline_checks", statusDoc.offline?.ok === true, `recorded server checks ${(statusDoc.offline?.checks || []).filter((c) => c.ok).length}/${(statusDoc.offline?.checks || []).length}`);

  const offlineOk = checks.every((c) => c.ok);
  let liveRes = null;

  if (live) {
    const v = summary.verifier || {};
    const zkA = summary.zk_anchor || {};
    const ledgerA = summary.ledger_anchor || {};
    const proofObj = proof.proof;
    const signer = summary.deployer;
    const pgl = zkA.contract_address;
    const calls = [
      { key: "chainId", method: "eth_chainId", params: [] },
      { key: "latestBlock", method: "eth_blockNumber", params: [] },
      { key: "code", method: "eth_getCode", params: [v.address, "latest"] },
      { key: "verify_10_1", method: "eth_call", params: [{ to: v.address, data: encodeVerifyTx(proofObj, [10, 1]) }, "latest"] },
      { key: "verify_10_0", method: "eth_call", params: [{ to: v.address, data: encodeVerifyTx(proofObj, [10, 0]) }, "latest"] },
      { key: "verify_1_1", method: "eth_call", params: [{ to: v.address, data: encodeVerifyTx(proofObj, [1, 1]) }, "latest"] },
      { key: "deployReceipt", method: "eth_getTransactionReceipt", params: [v.deployment_tx] },
      { key: "zkAnchorReceipt", method: "eth_getTransactionReceipt", params: [zkA.transaction_hash] },
      { key: "ledgerAnchorReceipt", method: "eth_getTransactionReceipt", params: [ledgerA.transaction_hash] },
      { key: "zkAnchorTx", method: "eth_getTransactionByHash", params: [zkA.transaction_hash] },
      { key: "ledgerAnchorTx", method: "eth_getTransactionByHash", params: [ledgerA.transaction_hash] },
      { key: "balance", method: "eth_getBalance", params: [signer, "latest"] },
    ];
    try {
      const results = await rpcBatch(fetchImpl, rpcUrl, calls, timeoutMs);
      const [chainIdHex, blockHex, code, v101, v100, v11, deployReceipt, zkReceipt, ledgerReceipt, zkTx, ledgerTx, balanceHex] = results;
      const lchecks = [];
      const ladd = (id, ok, detail) => lchecks.push({ id, ok: !!ok, detail });
      const chainId = hexToNumber(chainIdHex);
      ladd("live.chain_id", chainId === CHAIN_ID, `eth_chainId → ${chainId}`);
      const selector = strip0x(v.verification_selector || "0x43cd76fc");
      const codeOk = typeof code === "string" && code.length > 2 && code.toLowerCase().includes(selector);
      const runtimeBytes = typeof code === "string" ? Math.max(0, (code.length - 2) / 2) : 0;
      const runtimeKeccak = typeof code === "string" && code.length > 2 ? keccak256Hex(hexToBytes(code)) : null;
      ladd("live.verifier_runtime_code", codeOk, `${runtimeBytes} bytes, selector 0x${selector} present, keccak ${runtimeKeccak ? runtimeKeccak.slice(0, 18) + "…" : "—"}`);
      const r1 = decodeBoolResult(v101);
      const r2 = decodeBoolResult(v100);
      const r3 = decodeBoolResult(v11);
      ladd("live.verifyTx_10_1_true", r1 === true, `eth_call verifyTx([10,1]) → ${r1}`);
      ladd("live.verifyTx_10_0_false", r2 === false, `eth_call verifyTx([10,0]) → ${r2}`);
      ladd("live.verifyTx_1_1_false", r3 === false, `eth_call verifyTx([1,1]) → ${r3}`);
      ladd(
        "live.deploy_receipt",
        deployReceipt &&
          deployReceipt.status === "0x1" &&
          sameHex(deployReceipt.from, signer) &&
          sameHex(deployReceipt.contractAddress, v.address) &&
          sameHex(deployReceipt.transactionHash, v.deployment_tx) &&
          hexToNumber(deployReceipt.blockNumber) === v.deployment_block,
        `deploy tx status=${deployReceipt?.status} contract=${deployReceipt?.contractAddress} block=${hexToNumber(deployReceipt?.blockNumber)}`
      );
      ladd(
        "live.zk_anchor_receipt",
        zkReceipt &&
          zkReceipt.status === "0x1" &&
          sameHex(zkReceipt.from, signer) &&
          sameHex(zkReceipt.to, pgl) &&
          hexToNumber(zkReceipt.blockNumber) === zkA.block_number &&
          hasNftTransferTo(zkReceipt, pgl, signer, zkA.token_id),
        `zk anchor receipt status=${zkReceipt?.status} tokenId #${zkA.token_id} → ${signer} block=${hexToNumber(zkReceipt?.blockNumber)}`
      );
      ladd(
        "live.ledger_anchor_receipt",
        ledgerReceipt &&
          ledgerReceipt.status === "0x1" &&
          sameHex(ledgerReceipt.from, signer) &&
          sameHex(ledgerReceipt.to, pgl) &&
          hexToNumber(ledgerReceipt.blockNumber) === ledgerA.block_number &&
          hasNftTransferTo(ledgerReceipt, pgl, signer, ledgerA.token_id),
        `ledger anchor receipt status=${ledgerReceipt?.status} tokenId #${ledgerA.token_id} → ${signer} block=${hexToNumber(ledgerReceipt?.blockNumber)}`
      );
      const zkInput = zkTx?.input || "";
      ladd(
        "live.zk_anchor_tx_input",
        zkTx &&
          sameHex(zkTx.from, signer) &&
          sameHex(zkTx.to, pgl) &&
          zkInput.toLowerCase().startsWith("0x7cfd5cd5") &&
          zkInput.toLowerCase().includes(strip0x(zkA.merkle_root)) &&
          inputHasUtf8(zkInput, zkA.token_cid),
        "mintDataShard selector 0x7cfd5cd5; input contains proof keccak root + token CID"
      );
      const ledgerInput = ledgerTx?.input || "";
      ladd(
        "live.ledger_anchor_tx_input",
        ledgerTx &&
          sameHex(ledgerTx.from, signer) &&
          sameHex(ledgerTx.to, pgl) &&
          ledgerInput.toLowerCase().startsWith("0x7cfd5cd5") &&
          ledgerInput.toLowerCase().includes(strip0x(ledgerA.merkle_root)) &&
          inputHasUtf8(ledgerInput, ledgerA.token_cid),
        "mintDataShard selector 0x7cfd5cd5; input contains ledger Merkle root + token CID"
      );
      const balanceWei = typeof balanceHex === "string" ? BigInt(balanceHex).toString() : null;
      ladd("live.deployer_balance_read", balanceWei !== null, `deployer ${signer} Sepolia balance ${balanceWei === null ? "—" : (Number(BigInt(balanceWei)) / 1e18).toFixed(6)} ETH (recorded, not a condition)`);
      liveRes = {
        ok: lchecks.every((c) => c.ok),
        rpc_url: rpcUrl,
        checked_at: checkedAt,
        checks: lchecks,
        values: {
          chain_id: chainId,
          latest_block: hexToNumber(blockHex),
          verifier_runtime_code_bytes: runtimeBytes,
          verifier_runtime_code_keccak256: runtimeKeccak,
          verify_10_1: r1,
          verify_10_0: r2,
          verify_1_1: r3,
          deployer_balance_wei: balanceWei,
          deployer_balance_eth: balanceWei === null ? null : (Number(BigInt(balanceWei)) / 1e18).toFixed(6),
        },
      };
    } catch (err) {
      liveRes = { ok: false, rpc_url: rpcUrl, checked_at: checkedAt, error: String(err?.message || err), checks: [], values: null };
    }
  }

  const ok = offlineOk && (!live || (liveRes && liveRes.ok));
  return {
    ok,
    checked_at: checkedAt,
    network: "ethereum-sepolia",
    chain_id: CHAIN_ID,
    mainnet: { deployed: false, claimed: false, testnet_only: true },
    origin,
    offline: { ok: offlineOk, checks },
    live: liveRes,
    summary: {
      verifier_address: summary.verifier?.address || null,
      zk_anchor_token_id: summary.zk_anchor?.token_id ?? null,
      ledger_anchor_token_id: summary.ledger_anchor?.token_id ?? null,
      ledger_records: summary.ledger_bundle?.records ?? null,
      computed_merkle_root: merkle.computed_root,
      proof_keccak256: proofKeccak,
      mainnet_note: summary.mainnet?.note || "Mainnet is NOT deployed and NOT claimed.",
    },
  };
}

export default {
  async fetch(request, env = {}) {
    const url = new URL(request.url);
    const cors = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET,OPTIONS",
      "Access-Control-Allow-Headers": "content-type",
    };
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (request.method !== "GET") return json({ error: "method not allowed" }, 405, cors);

    if (url.pathname === "/api/web3/verify" || url.pathname === "/api/web3/status") {
      const origin = String(env.ORIGIN || DEFAULT_ORIGIN).replace(/\/+$/, "");
      const rpcUrl = String(env.RPC_URL || DEFAULT_RPC);
      const live = ["1", "true", "yes"].includes(String(url.searchParams.get("live") || "").toLowerCase());
      const result = await verify({ origin, live, rpcUrl, fetchImpl: fetch, timeoutMs: Number(env.RPC_TIMEOUT_MS || 10000) });
      const status = result.ok ? 200 : result.offline?.ok ? 503 : 500;
      return json(result, status, { ...cors, "Cache-Control": "no-store" });
    }

    if (url.pathname === "/" || url.pathname === "/api/health" || url.pathname === "/health") {
      return json(
        {
          ok: true,
          service: "pakeeza-web3-zk-edge",
          network: "ethereum-sepolia",
          chain_id: CHAIN_ID,
          mainnet_deployed: false,
          mainnet_claimed: false,
          endpoint: "/api/web3/verify?live=1",
          note: "Read-only edge verifier. No wallet, no signing, no transactions.",
        },
        200,
        { ...cors, "Cache-Control": "no-store" }
      );
    }

    return json({ error: "not found" }, 404, cors);
  },
};
