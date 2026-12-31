#!/usr/bin/env node
/**
 * Pakeeza Trust Copilot — evidence MCP server (stdio, JSON-RPC 2.0, zero deps).
 *
 * Exposes the local verified evidence pack (data/trust-events.json) to any MCP
 * client (Claude Code, Gemini CLI, VS Code Copilot, Cursor, ...).
 *
 * Transport: newline-delimited JSON-RPC over stdin/stdout (MCP 2025-06-18 stdio).
 * Tools:
 *   - pakeeza_dataset_stats
 *   - pakeeza_search_events
 *   - pakeeza_get_event
 *   - pakeeza_check_access
 *   - pakeeza_verify_evidence
 *   - pakeeza_verify_web3_zk
 *   - pakeeza_adagio_status
 *   - pakeeza_info_org_status
 *   - pakeeza_supabase_status
 *
 * The pack is real-only (36 recorded/cryptographically checked events, 0
 * synthetic); `scope="synthetic"` remains as a defensive filter and returns 0
 * rows. Synthetic events would be clearly tagged and never treated as evidence.
 */
import readline from "node:readline";
import {
  DATASET_PATH,
  adagioSummary,
  datasetStats,
  evaluateAccess,
  isSynthetic,
  loadAdagioStatusSync,
  loadDataset,
  loadOrgStatusSync,
  loadSupabaseStatusSync,
  orgSummary,
  searchEvents,
  supabaseSummary,
} from "../tools/ai/evidence.mjs";
import { verifyPack } from "../tools/evidence_chain.mjs";
import { verifyWeb3 } from "../tools/web3_zk.mjs";

const SERVER_INFO = { name: "pakeeza-evidence", version: "1.0.0" };
const SUPPORTED_PROTOCOLS = ["2025-06-18", "2025-03-26", "2024-11-05"];
const dataset = await loadDataset();
let datasetMtime = null;

const TOOLS = [
  {
    name: "pakeeza_dataset_stats",
    title: "Pakeeza evidence pack stats",
    description:
      "Return real vs synthetic event counts, policy bundle verification, ledger, devices, access matrix, honesty notes and provenance for the real-only Pakeeza Trust Copilot evidence pack (36 real events, 0 synthetic).",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "pakeeza_search_events",
    title: "Search Pakeeza evidence events",
    description:
      "Search the Pakeeza evidence pack (36 real recorded/cryptographically checked events, 0 synthetic). Default scope is 'real'; scope='all' covers every event (all real); scope='synthetic' is a defensive filter that returns 0 rows in this real-only pack. Returns compact event summaries with id, ts, type, actor, action, decision, summary and trust_anchor.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Case-insensitive substring search across action, actor, role, source, summary, id, timestamp, decision and type." },
        scope: { type: "string", enum: ["real", "all", "synthetic"], default: "real", description: "Evidence scope. Default 'real' (36 events, all real); 'synthetic' is a defensive filter yielding 0 rows." },
        decision: { type: "string", enum: ["verified", "denied", "warning", "info"], description: "Optional decision filter." },
        type: { type: "string", description: "Optional event type, e.g. mtls_handshake, gateway_receipt, ghostlane_broadcast, policy_anchor, network_signal, depin_node_status, crypto_proof." },
        actor: { type: "string", description: "Optional exact device CN / actor." },
        limit: { type: "integer", minimum: 1, maximum: 100, default: 10 },
        offset: { type: "integer", minimum: 0, default: 0 },
      },
      additionalProperties: false,
    },
  },
  {
    name: "pakeeza_get_event",
    title: "Get one Pakeeza evidence event",
    description:
      "Fetch the full stored event record (including evidence JSON) by exact id, e.g. 'gateway-receipt-20261224', 'policy-bundle-seq-2', 'mtls-09', 'tls-proof-20261217-224116', 'depin-mysterium-01' or 'chrome-extension-01'. All 36 events are real evidence (0 synthetic).",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string", description: "Exact event id." } },
      required: ["id"],
      additionalProperties: false,
    },
  },
  {
    name: "pakeeza_check_access",
    title: "Deterministic Pakeeza access check",
    description:
      "Deterministically evaluate whether a device CN is allowed to call a gateway route using the signed policy bundle's scopes and the gateway access matrix. Also reports verified REAL legacy mTLS logs that conflict with the current verdict (synthetic events are excluded). This checks scopes, not a live TLS handshake.",
    inputSchema: {
      type: "object",
      properties: {
        device: { type: "string", description: "Device CN from the signed policy bundle, e.g. penguin-sovereign-01." },
        route: { type: "string", description: "Route from the access matrix, e.g. 'GET /fleet/summary'." },
      },
      required: ["device", "route"],
      additionalProperties: false,
    },
  },
  {
    name: "pakeeza_verify_evidence",
    title: "Verify Pakeeza evidence chain and policy ledger",
    description:
      "Recompute the SHA-256 hash-chained policy ledger, verify the policy bundle metadata binding to its ledger anchor, and verify the derived real-evidence chain manifest (data/evidence-chain.json) over all 36 real events (0 synthetic). This is a local tamper-evidence chain, not a blockchain or mainnet anchor; Ed25519 signatures are checked at dataset build time.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "pakeeza_verify_web3_zk",
    title: "Verify Pakeeza Web3/ZK testnet proofs",
    description:
      "Verify the Ethereum Sepolia testnet Web3/ZK artifacts in data/web3: ZoKrates Groth16 BN128 circuit/proof hashes, 85-record ledger proof bundle (every leaf + recomputed sorted-pair Merkle root), EIP-191 attestation message binding, Sepolia deploy/anchor receipts, and the explicit mainnet NOT deployed/NOT claimed status. By default this runs deterministic offline checks only; set live=true to also perform read-only Sepolia JSON-RPC checks (chainId 11155111, verifier runtime code, verifyTx eth_call [10,1]=true / [10,0]=false / [1,1]=false, deployment + anchor transaction receipts, anchor calldata roots). Read-only: never signs or sends transactions. No mainnet deployment or TPM/HSM custody is claimed.",
    inputSchema: {
      type: "object",
      properties: {
        live: { type: "boolean", default: false, description: "Also run read-only Sepolia JSON-RPC checks (default false: offline checks only)." },
      },
      additionalProperties: false,
    },
  },
  {
    name: "pakeeza_adagio_status",
    title: "Pakeeza Adagio org and bidding-partner status",
    description:
      "Return the read-only Adagio monetization sync status from data/monetization/adagio-status.json: organization 1959 / publisher pub-1841947605974196, the 14 connected bidding partners (seats, bidder keys, ads.txt lines/status), the published ads.txt SHA-256 + live verification, Adagio API quota/seat probe results, DNS checks and blockers. Honest limits: no Adagio/Prebid ad tag or slot is installed in the PWA, no revenue/fill/impressions are claimed, partner seat status comes from the Darogha UI export + ads.txt comments (the seats API returns 403), and pakeeza.io / js.adagio.io do not resolve.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "pakeeza_info_org_status",
    title: "Pakeeza Google Cloud info-org authority status",
    description:
      "Return the read-only Google Cloud organization governance snapshot from data/governance/info-org-status.json: organization info-org (organizations/125155450397), the 2 human principals holding roles/resourcemanager.organizationAdmin (Organization Administrator) and their read-only testIamPermissions results (14 org-level permissions each, including organizations.setIamPolicy, folders.create, projects.create/move, projects.setIamPolicy, orgpolicy.policies.list), Org Policy admins, folder deploy-666, the 8 projects under the org, the 8 org policies (7 enforced, 1 reset to default), the org-governance-manager service account (orgpolicy.policyAdmin, 0 user-managed keys), billing visibility (0 accounts) and limits. The snapshot sync itself is read-only (no IAM/org policy/folder/project mutations); org admin does not grant Workspace/Chrome Admin, GTM, Adagio, billing or mainnet access.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "pakeeza_supabase_status",
    title: "Pakeeza Supabase integration and platform records analysis",
    description:
      "Return the Supabase/Postgres integration status and full platform records analysis from data/supabase/supabase-status.json: 10-table schema + 3 public views, 110 rows (36 real evidence events + 0 synthetic, 2 policy ledger entries, 4 devices, 5 routes, 20 deterministic access simulations, 8 Sepolia testnet Web3 artifacts, 14 Adagio partners, 8 info-org projects, 8 org policies, 5 snapshots), row-level security (anon/authenticated SELECT only, 0 public write policies, service_role writes only), PGlite local Postgres validation results, dataset quality/integrity metrics (24/24 verifier checks, evidence-chain tip), Web3/Adagio/info-org summary, limits and blockers. Honest status: no hosted Supabase project is provisioned in this environment (hosted_project_provisioned=false), no Supabase key is stored or shipped to the PWA, and the PWA reads the static status JSON rather than querying Supabase directly. No secrets are returned.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
];

function send(message) {
  process.stdout.write(JSON.stringify(message) + "\n");
}

function ok(id, result) {
  send({ jsonrpc: "2.0", id, result });
}

function fail(id, code, message, data) {
  send({ jsonrpc: "2.0", id, error: { code, message, ...(data ? { data } : {}) } });
}

function toolResult(payload, isError = false) {
  const text = typeof payload === "string" ? payload : JSON.stringify(payload, null, 2);
  return {
    content: [{ type: "text", text }],
    ...(typeof payload === "string" ? {} : { structuredContent: payload }),
    isError,
  };
}

function runTool(name, args = {}) {
  switch (name) {
    case "pakeeza_dataset_stats":
      return toolResult(datasetStats(dataset));
    case "pakeeza_search_events":
      return toolResult(searchEvents(dataset, args));
    case "pakeeza_get_event": {
      const id = String(args.id || "").trim();
      if (!id) return toolResult({ error: "id is required" }, true);
      const event = (dataset.events || []).find((e) => e.id === id);
      if (!event) return toolResult({ error: `event not found: ${id}` }, true);
      return toolResult({
        event,
        synthetic: isSynthetic(event),
        note: isSynthetic(event)
          ? "SYNTHETIC LOAD-TEST EVENT — not real evidence, not a gateway log, not cryptographic proof."
          : "Real evidence event from the Pakeeza evidence pack.",
      });
    }
    case "pakeeza_check_access": {
      const device = String(args.device || "").trim();
      const route = String(args.route || "").trim();
      if (!device || !route) return toolResult({ error: "device and route are required" }, true);
      return toolResult(evaluateAccess(dataset, device, route));
    }
    case "pakeeza_verify_evidence":
      return verifyPack().then((report) => toolResult(report, !report.ok));
    case "pakeeza_verify_web3_zk":
      return verifyWeb3({ live: args.live === true }).then((report) => toolResult(report, !report.ok));
    case "pakeeza_adagio_status": {
      const status = loadAdagioStatusSync();
      if (!status) return toolResult({ error: "data/monetization/adagio-status.json is missing; run node tools/adagio_status.mjs --live --write" }, true);
      return toolResult({
        ...adagioSummary(status),
        note: "Read-only Adagio org/partner sync. No ad tag or placement is installed in the PWA and no revenue is claimed. Seats API returns 403; partner seats come from the Darogha UI export and whitelisting status only from ads.txt comments.",
      });
    }
    case "pakeeza_info_org_status": {
      const status = loadOrgStatusSync();
      if (!status) return toolResult({ error: "data/governance/info-org-status.json is missing; run node tools/org_authority.mjs --live --write" }, true);
      return toolResult({
        ...orgSummary(status),
        note: "Read-only Google Cloud organization authority snapshot. The sync does not modify IAM, org policies, folders or projects; testIamPermissions is a read-only probe. Organization Administrator does not grant Workspace/Chrome Admin, Tag Manager, Adagio, billing accounts, KMS/HSM custody or mainnet access.",
      });
    }
    case "pakeeza_supabase_status": {
      const status = loadSupabaseStatusSync();
      if (!status) return toolResult({ error: "data/supabase/supabase-status.json is missing; run node tools/supabase_sync.mjs --write" }, true);
      const summary = supabaseSummary(status);
      return toolResult({
        ...summary,
        note:
          "Supabase/Postgres mirror + platform records analysis. Schema is ready and validated locally against PGlite (PostgreSQL 19 WASM); no hosted Supabase project is linked in this environment (hosted_project_provisioned=false) and no Supabase key is stored, printed or shipped to the PWA. RLS grants anon/authenticated SELECT only; writes require the server-side service_role key. Synthetic scale-test events stay synthetic=true/trust_anchor=false and are excluded from real-evidence views; Web3 is Sepolia testnet only (mainnet not deployed/claimed); Adagio has no ad tags in the PWA and claims no revenue; info-org is a read-only snapshot.",
      });
    }
    default:
      return null;
  }
}

async function handleRequest(msg) {
  const { id, method, params } = msg;
  if (method === "initialize") {
    const requested = params?.protocolVersion;
    const protocolVersion = SUPPORTED_PROTOCOLS.includes(requested) ? requested : SUPPORTED_PROTOCOLS[0];
    return ok(id, {
      protocolVersion,
      capabilities: { tools: { listChanged: false } },
      serverInfo: SERVER_INFO,
      instructions:
        "Pakeeza Trust Copilot evidence server. The pack is real-only: 36 recorded/cryptographically checked evidence events, 0 synthetic (synthetic=true would be load-test only and never proof). Use scope='real' (default) for grounded answers; never cite synthetic events as proof. Never claim MDM enrollment, TPM/HSM custody or mainnet anchoring. Access checks are deterministic scope checks, not live TLS handshakes. Web3/ZK artifacts are Ethereum Sepolia testnet only (chainId 11155111): use pakeeza_verify_web3_zk; mainnet is NOT deployed or claimed. Adagio monetization sync (org 1959, 14 connected bidding partners, live ads.txt) is read-only via pakeeza_adagio_status; no ad tags are installed in the PWA and no revenue is claimed. Google Cloud organization info-org (organizations/125155450397) administrator authority is a read-only snapshot via pakeeza_info_org_status: 2 Organization Administrator principals verified with 14 read-only testIamPermissions each, 8 org policies, 1 folder, 8 projects, org-governance-manager service account, 0 billing accounts. The sync does not modify IAM or org policies; org admin does not grant GTM, Adagio, Workspace/Chrome Admin or mainnet access. Supabase/Postgres mirror and full platform records analysis are exposed via pakeeza_supabase_status: 10 tables / 3 views / 110 rows, RLS public read-only (anon+authenticated SELECT only, service_role writes), validated locally with PGlite; hosted_project_provisioned=false in this environment (no hosted Supabase project linked, no Supabase key stored or shipped to the PWA).",
    });
  }
  if (method === "ping") return ok(id, {});
  if (method === "tools/list") return ok(id, { tools: TOOLS });
  if (method === "tools/call") {
    const name = params?.name;
    if (!TOOLS.some((t) => t.name === name)) {
      return fail(id, -32602, `unknown tool: ${name}`);
    }
    try {
      return ok(id, await runTool(name, params?.arguments || {}));
    } catch (err) {
      return ok(id, toolResult({ error: err?.message || String(err) }, true));
    }
  }
  if (method === "resources/list") return ok(id, { resources: [] });
  if (method === "prompts/list") return ok(id, { prompts: [] });
  return fail(id, -32601, `method not found: ${method}`);
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
let pending = 0;
let closed = false;
let exiting = false;
function exitWhenDrained() {
  if (closed && pending === 0 && !exiting) {
    exiting = true;
    // Flush any queued JSON-RPC responses before exiting.
    process.stdout.write("", () => process.exit(0));
  }
}
rl.on("line", (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let msg;
  try {
    msg = JSON.parse(trimmed);
  } catch {
    return fail(null, -32700, "parse error");
  }
  // Notifications (no id) get no response.
  if (msg.id === undefined || msg.id === null) return;
  pending++;
  Promise.resolve(handleRequest(msg))
    .catch((err) => fail(msg.id, -32603, err?.message || "internal error"))
    .finally(() => {
      pending--;
      exitWhenDrained();
    });
});
rl.on("close", () => {
  closed = true;
  exitWhenDrained();
});

process.stderr.write(
  `[pakeeza-mcp] evidence server ready (${dataset.events?.length || 0} events from ${DATASET_PATH})\n`
);
