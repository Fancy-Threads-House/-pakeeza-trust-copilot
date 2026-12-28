/**
 * Shared, zero-dependency evidence helpers used by the local AI CLI, the MCP
 * server and the GitHub Actions AI assistant.
 *
 * Honesty contract:
 *   - `isSynthetic(event)` events are load-test data only (never proof).
 *   - Access checks and legacy-log conflict detection use only real events.
 *   - All answers are grounded in data/trust-events.json + prompts/system-prompt.md.
 */
import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(HERE, "../..");
export const DATASET_PATH = path.join(REPO_ROOT, "data", "trust-events.json");
export const SYSTEM_PROMPT_PATH = path.join(REPO_ROOT, "prompts", "system-prompt.md");
export const WEB3_STATUS_PATH = path.join(REPO_ROOT, "data", "web3", "zk-status.json");

/** Load the recorded Web3/ZK status synchronously for deterministic offline answers. */
export function loadWeb3StatusSync() {
  try {
    return JSON.parse(readFileSync(WEB3_STATUS_PATH, "utf8"));
  } catch {
    return null;
  }
}

export function isSynthetic(event) {
  return !!(event && (event.synthetic === true || event.evidence_class === "synthetic_scale_test"));
}
export function isReal(event) {
  return !isSynthetic(event);
}

export async function loadDataset(filePath = DATASET_PATH) {
  const raw = await readFile(filePath, "utf8");
  return JSON.parse(raw);
}

export async function loadSystemPrompt(filePath = SYSTEM_PROMPT_PATH) {
  try {
    return (await readFile(filePath, "utf8")).trim();
  } catch {
    return (
      "You are Trust Copilot. Answer only from the supplied evidence JSON. " +
      "Never invent facts; distinguish real verified cryptographic checks from recorded logs, " +
      "context telemetry and synthetic scale-test data. Never claim MDM enrollment, " +
      "TPM/HSM custody or a mainnet anchor."
    );
  }
}

export function summarizeEvent(e) {
  return {
    id: e.id,
    ts: e.ts,
    source: e.source,
    type: e.type,
    actor: e.actor,
    role: e.role,
    action: e.action,
    decision: e.decision,
    summary: e.summary,
    trust_anchor: e.trust_anchor,
    evidence_class: e.evidence_class || (isSynthetic(e) ? "synthetic_scale_test" : "real_evidence"),
    synthetic: isSynthetic(e),
  };
}

export function searchText(e) {
  return [
    e.id,
    e.ts,
    e.source,
    e.type,
    e.actor,
    e.role,
    e.action,
    e.decision,
    e.summary,
  ]
    .join(" ")
    .toLowerCase();
}

export function searchEvents(dataset, options = {}) {
  const scope = options.scope || "real";
  const query = String(options.query || "").trim().toLowerCase();
  const limit = Math.max(1, Math.min(100, Number(options.limit || 10)));
  const offset = Math.max(0, Number(options.offset || 0));
  const matched = [];
  for (const e of dataset.events || []) {
    if (scope === "real" && !isReal(e)) continue;
    if (scope === "synthetic" && !isSynthetic(e)) continue;
    if (options.decision && e.decision !== options.decision) continue;
    if (options.type && e.type !== options.type) continue;
    if (options.actor && e.actor !== options.actor) continue;
    if (query && !searchText(e).includes(query)) continue;
    matched.push(e);
  }
  const total = matched.length;
  return {
    total,
    offset,
    limit,
    scope,
    query,
    events: matched.slice(offset, offset + limit).map(summarizeEvent),
    note:
      scope === "synthetic"
        ? "Synthetic scale-test events are generated load-test data, not real gateway logs or cryptographic evidence."
        : "Real evidence events from the Pakeeza evidence pack.",
  };
}

export function evaluateAccess(dataset, deviceCn, route) {
  const devices = dataset.devices || [];
  const matrix = dataset.access_matrix || [];
  const dev = devices.find((d) => d.cn === deviceCn) || null;
  const routeInfo = matrix.find((r) => r.route === route) || null;
  const allScopes = new Set();
  for (const d of devices) for (const s of d.scopes || []) allScopes.add(s);

  const reasons = [];
  if (!dev) {
    reasons.push({ ok: false, text: `Device ${deviceCn} is not listed in the signed policy bundle.` });
  } else {
    if (dev.policy_known) {
      reasons.push({
        ok: true,
        text: `Device is listed in signed policy bundle v${dataset.policy.sequence} with role ${dev.role || "—"}.`,
      });
    }
    if (dev.revoked) {
      reasons.push({ ok: false, text: `Device certificate is revoked in the current policy: ${dev.revoked_reason || "revoked"}.` });
    } else if (dev.certificate) {
      reasons.push({
        ok: true,
        text: `Certificate record present: fingerprint ${String(dev.certificate.fingerprint_sha256 || "").slice(0, 12)}…, not revoked.`,
      });
    } else {
      reasons.push({
        ok: true,
        text: "No certificate record in the local registry (policy entry only); an mTLS client cert would still be required at request time.",
      });
    }
    if (!routeInfo) {
      reasons.push({ ok: false, text: `Unknown route ${route} — not in the gateway access matrix.` });
    } else {
      if (routeInfo.required_scope) {
        const has = (dev.scopes || []).includes(routeInfo.required_scope);
        reasons.push({
          ok: has,
          text: has
            ? `Has required scope ${routeInfo.required_scope}.`
            : `Missing required scope ${routeInfo.required_scope}. Current scopes: ${(dev.scopes || []).join(", ")}.`,
        });
      }
      if (routeInfo.required_action) {
        const isScopeStyle = !routeInfo.required_scope && allScopes.has(routeInfo.required_action);
        if (isScopeStyle) {
          const has = (dev.scopes || []).includes(routeInfo.required_action);
          reasons.push({
            ok: has,
            text: has
              ? `Has action scope ${routeInfo.required_action}.`
              : `Missing action scope ${routeInfo.required_action}. Current scopes: ${(dev.scopes || []).join(", ")}.`,
          });
        } else {
          reasons.push({
            ok: true,
            text: `Route expects a signed action header ${routeInfo.required_action} (per-action signature check at request time).`,
          });
        }
      }
      if (!routeInfo.required_scope && !routeInfo.required_action) {
        reasons.push({ ok: true, text: "Route has no additional scope/action requirement." });
      }
    }
  }
  const allowed = reasons.length > 0 && reasons.every((r) => r.ok);
  // Only REAL recorded logs count toward historical conflict detection.
  const legacyLogs = dev
    ? (dataset.events || []).filter(
        (e) =>
          isReal(e) &&
          e.type === "mtls_handshake" &&
          e.actor === deviceCn &&
          e.action === route &&
          e.decision === "verified"
      )
    : [];
  const legacyConflict = legacyLogs.length > 0 && !allowed;
  return {
    device_cn: deviceCn,
    route,
    deterministic_verdict: allowed ? "ALLOWED" : "DENIED",
    reasons,
    device: dev,
    route_requirements: routeInfo,
    legacy_verified_real_logs: legacyLogs.map(summarizeEvent),
    legacy_conflict: legacyConflict,
    legacy_conflict_note: legacyConflict
      ? `${legacyLogs.length} verified real mTLS handshake log(s) exist for this device+route (earliest ${legacyLogs[legacyLogs.length - 1].ts}), but they predate signed policy bundle v${dataset.policy.sequence} (issued ${dataset.policy.issued_at}) and do not change today's DENIED verdict. Synthetic events are excluded.`
      : null,
    simulator_note:
      "Deterministic scope check only; it does not perform a TLS handshake or verify a per-request signature.",
  };
}

export function accessMatrixSummary(dataset) {
  const rows = [];
  for (const dev of dataset.devices || []) {
    for (const route of dataset.access_matrix || []) {
      const r = evaluateAccess(dataset, dev.cn, route.route);
      rows.push({
        device: dev.cn,
        route: route.route,
        verdict: r.deterministic_verdict,
        missing_or_gate: r.reasons.filter((x) => !x.ok).map((x) => x.text).join(" ") || "scope satisfied",
      });
    }
  }
  return rows;
}

export function datasetStats(dataset) {
  const events = dataset.events || [];
  const real = events.filter(isReal);
  const synthetic = events.filter(isSynthetic);
  const countBy = (list, field) => {
    const out = {};
    for (const e of list) out[e[field]] = (out[e[field]] || 0) + 1;
    return out;
  };
  return {
    schema: dataset.schema,
    generated_at: dataset.generated_at,
    project: dataset.project,
    metrics: dataset.metrics,
    computed: {
      total_events: events.length,
      real_events: real.length,
      synthetic_events: synthetic.length,
      real_by_decision: countBy(real, "decision"),
      real_by_type: countBy(real, "type"),
      synthetic_by_decision: countBy(synthetic, "decision"),
    },
    policy: {
      sequence: dataset.policy?.sequence,
      issued_at: dataset.policy?.issued_at,
      expires_at: dataset.policy?.expires_at,
      policy_hash: dataset.policy?.policy_hash,
      key_id: dataset.policy?.key_id,
      verification: dataset.policy?.verification,
    },
    devices: (dataset.devices || []).map((d) => ({
      cn: d.cn,
      role: d.role,
      scopes: d.scopes,
      revoked: d.revoked,
      certificate: d.certificate
        ? { fingerprint_sha256: d.certificate.fingerprint_sha256, not_after: d.certificate.not_after }
        : null,
    })),
    access_matrix: dataset.access_matrix,
    honesty: dataset.honesty,
    scale_test: dataset.metrics?.scale_test,
  };
}

export function buildAskContext(dataset) {
  const realEvents = (dataset.events || []).filter(isReal);
  const syntheticEvents = (dataset.events || []).filter(isSynthetic);
  return {
    kind: "ask_evidence_pack",
    generated_at: dataset.generated_at,
    project: dataset.project,
    policy: dataset.policy,
    ledger: dataset.ledger,
    devices: dataset.devices,
    access_matrix: dataset.access_matrix,
    deterministic_access_matrix: accessMatrixSummary(dataset),
    metrics: dataset.metrics,
    honesty: dataset.honesty,
    real_events: realEvents,
    synthetic_scale_test: {
      count: syntheticEvents.length,
      note: "Synthetic load-test events (synthetic: true) are NOT real evidence. Only a sample is included here.",
      sample_events: syntheticEvents.slice(0, 2).map(summarizeEvent),
    },
  };
}

function fmtEventLine(e) {
  const tag = isSynthetic(e) ? " [SYNTHETIC LOAD TEST — not real evidence]" : "";
  return `- ${e.id} · ${e.ts} · ${e.type} · ${e.decision} · ${e.actor} · ${e.action}${tag}\n  ${e.summary}`;
}

export function offlineAnswer(dataset, question) {
  const q = String(question || "").trim();
  const ql = q.toLowerCase();
  const events = dataset.events || [];
  const metrics = dataset.metrics || {};
  const out = [];

  // Exact event id?
  const idMatch = events.find((e) => q.includes(e.id));
  if (idMatch) {
    out.push(`**${idMatch.decision.toUpperCase()} — ${idMatch.type}.** ${idMatch.summary}`);
    if (isSynthetic(idMatch)) {
      out.push("- This is a **synthetic load-test event** (`synthetic: true`, `trust_anchor: false`): generated data only, not a recorded gateway log and not cryptographic evidence.");
    } else {
      out.push(`- Real evidence event; trust_anchor=${idMatch.trust_anchor}. Source: ${idMatch.source}.`);
    }
  }

  // Web3 / ZK questions (Sepolia testnet only; mainnet NOT deployed/claimed).
  const web3Q = /(web3|zero[- ]?knowledge|\bzk\b|zokrates|groth16|bn128|merkle|sepolia|mainnet|blockchain|smart contract|verifier|proof anchor|\bproof\b|\banchor\b)/i.test(ql);
  if (web3Q) {
    const status = loadWeb3StatusSync();
    const summary = status?.summary;
    if (!summary) {
      out.push("**Web3/ZK artifacts are not in this evidence pack.** The Web3/ZK layer is stored under data/web3/ and is separate from the 20 real mTLS/receipt events.");
    } else {
      const offline = status.offline || {};
      const live = status.live || {};
      const offlinePassed = (offline.checks || []).filter((c) => c.ok).length;
      const livePassed = (live.checks || []).filter((c) => c.ok).length;
      const bundle = summary.ledger_bundle || {};
      const verifier = summary.verifier || {};
      const zkAnchor = summary.zk_anchor || {};
      const ledgerAnchor = summary.ledger_anchor || {};
      const att = summary.attestation || {};
      const mainnetStatus = summary.mainnet || {};
      out.push(
        `**${summary.network || "ethereum-sepolia"} testnet only — mainnet NOT deployed and NOT claimed.** ` +
        `Chain ID ${summary.chain_id || 11155111}; recorded offline checks ${offline.ok ? "passed" : "failed"} (${offlinePassed}/${(offline.checks || []).length}) ` +
        `and build-time read-only live RPC checks ${live.ok ? "passed" : "unavailable/failed"} (${livePassed}/${(live.checks || []).length}) as of ${status.generated_at || "—"}.`
      );
      out.push(
        `- ZK proof: ZoKrates Groth16 over BN128 (${summary.circuit?.source || "quality_check.zok"}). proof.json SHA-256 \`${summary.proof?.sha256}\`; Keccak-256 \`${summary.proof?.keccak256}\`. Public inputs [threshold, result] = [${(summary.proof?.public_inputs_decimal || []).join(", ")}].`
      );
      out.push(
        `- Deployed verifier: \`${verifier.address}\` (deploy tx \`${verifier.deployment_tx}\`, block ${verifier.deployment_block}). Live/recorded read-only eth_call \`verifyTx\` tests (selector ${verifier.verification_selector}): [10,1] → true, [10,0] → false, [1,1] → false. The pairing check runs on-chain; the local/browser verifier encodes calldata and checks the RPC response.`
      );
      out.push(
        `- ZK proof anchor: token #${zkAnchor.token_id} in Pakeeza Golden Layer (PGL) \`${zkAnchor.contract_address}\` via \`mintDataShard(bytes32,string)\` (selector 0x7cfd5cd5), tx \`${zkAnchor.transaction_hash}\` (block ${zkAnchor.block_number}).`
      );
      out.push(
        `- Ledger bundle anchor: ${bundle.records} records (${Object.entries(bundle.record_roles || {}).map(([k, v]) => `${k} ${v}`).join(", ")}) in token #${ledgerAnchor.token_id}, tx \`${ledgerAnchor.transaction_hash}\` (block ${ledgerAnchor.block_number}). Bundle SHA-256 \`${ledgerAnchor.bundle_sha256}\`; recomputed sorted-pair Merkle root \`${bundle.computed_merkle_root}\` (every leaf keccak256(leaf_preimage) recomputed).`
      );
      out.push(
        `- Attestation: ${att.scheme || "EIP-191 personal_sign"} by \`${att.signer}\`; message SHA-256 \`${att.message_sha256}\`; signature recovery was recorded and independently re-checked with Foundry \`cast wallet verify\` (signer ${att.signer}).`
      );
      out.push(
        `- Mainnet status: deployed=${mainnetStatus.deployed === true}, claimed=${mainnetStatus.claimed === true}, mainnet transactions=${(mainnetStatus.transactions || []).length}. ` +
          "No mainnet deployment transaction exists; the controlled signer had 0 native gas on checked mainnet chains; funded third-party wallets are not controlled and were not used. No TPM/HSM/KMS custody is claimed."
      );
      if (/(contract|solidity|hardened|certificate|mint|replay)/i.test(ql)) {
        out.push(
          "- Contracts: 18 Solidity sources in fancy-threads/contracts (solc 0.8.24) compiled locally with `forge build`. `PakeezaCertificateHardened.sol` gates `mintCertificate` with `IZKVerifier.verifyTx(proof, input)` and `usedProofs` replay protection; `verifier.sol` is the Groth16 BN128 pairing verifier. Sources compiled locally; this is not an independent security audit."
        );
      }
      if (/(not claimed|honest|mainnet|limit)/i.test(ql)) {
        out.push("- What is NOT claimed: no mainnet deployment or mainnet anchor; no funded controllable mainnet signer; no TPM/HSM/KMS custody; no independent audit; no production/value-bearing use. Sepolia is a testnet.");
      }
      return out.join("\n");
    }
  }

  // Access-check questions mentioning a known device and route.
  const device = (dataset.devices || []).find((d) => ql.includes(String(d.cn).toLowerCase()));
  const route = (dataset.access_matrix || []).find((r) => {
    const pathPart = r.route.split(" ").slice(1).join(" ").toLowerCase();
    return ql.includes(r.route.toLowerCase()) || ql.includes(pathPart);
  });
  if (device && route) {
    const res = evaluateAccess(dataset, device.cn, route.route);
    out.push(`**${res.deterministic_verdict}** — ${device.cn} → ${route.route} under signed policy bundle v${dataset.policy.sequence}.`);
    for (const r of res.reasons) out.push(`- ${r.ok ? "OK" : "BLOCKED"}: ${r.text}`);
    if (res.legacy_conflict_note) out.push(`- Historical conflict: ${res.legacy_conflict_note}`);
  }

  if (!out.length && /(not claimed|not real|honest|mdm|tpm|hsm|mainnet|claim)/i.test(ql)) {
    out.push("**What is NOT claimed:**");
    for (const item of dataset.honesty?.what_is_not_claimed || []) out.push(`- ${item}`);
  }
  if (!out.length && /(summar|stats|statistics|how many|total|count|overview)/i.test(ql)) {
    out.push(
      `**Evidence pack:** ${metrics.real_events ?? "?"} real events (${metrics.real_verified} verified, ${metrics.real_denied} denied, ${metrics.real_warnings} warnings) + ${metrics.synthetic_events ?? 0} synthetic scale-test events; total ${metrics.events_total} events. ` +
      `Policy bundle v${dataset.policy.sequence}, ledger ${dataset.ledger.length} entries, ${dataset.devices.length} devices.`
    );
    out.push(`- Real events: use the MCP tool pakeeza_search_events with scope="real" (default) or pakeeza_get_event for full evidence.`);
  }
  if (!out.length && /synthetic|scale|load test/i.test(ql)) {
    out.push(
      `Synthetic scale-test events: ${metrics.synthetic_events ?? 0} generated events (${metrics.synthetic_verified ?? 0} simulated verified, ${metrics.synthetic_denied ?? 0} simulated denied) ` +
      "derived deterministically from the real policy devices and gateway access matrix."
    );
    out.push("- They carry `synthetic: true`, `evidence_class: \"synthetic_scale_test\"`, `trust_anchor: false`. They are load-test data only — never cite them as real evidence.");
  }
  if (!out.length) {
    const keywords = ql.split(/\W+/).filter((w) => w.length > 3);
    const real = events.filter(isReal);
    const scored = real
      .map((e) => {
        const text = searchText(e);
        return { e, score: keywords.reduce((n, w) => n + (text.includes(w) ? 1 : 0), 0) };
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 5)
      .map((x) => x.e);
    const picks = scored.length ? scored : real.slice(0, 5);
    out.push("**Most relevant real evidence events:**");
    for (const e of picks) out.push(fmtEventLine(e));
    out.push(`\nTip: set GEMINI_API_KEY (or OPENAI_API_KEY) for a Gemini/OpenAI-grounded answer, or use the pakeeza-evidence MCP tools.`);
  }
  return out.join("\n");
}

export async function callGemini({ apiKey, model, system, user, maxOutputTokens = 900, temperature = 0.2, signal }) {
  if (!apiKey) throw new Error("GEMINI_API_KEY is not set");
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model || "gemini-2.5-flash"
  )}:generateContent`;
  const resp = await fetch(url, {
    method: "POST",
    signal,
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: system }] },
      contents: [{ role: "user", parts: [{ text: user }] }],
      generationConfig: { temperature, maxOutputTokens },
    }),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data?.error?.message || `Gemini request failed with HTTP ${resp.status}`);
  }
  const parts = data?.candidates?.[0]?.content?.parts || [];
  const text = parts.map((p) => p.text || "").join("").trim();
  if (!text) throw new Error("Gemini returned an empty answer");
  return text;
}

export async function callOpenAICompatible({
  apiKey,
  baseUrl = "https://api.openai.com/v1",
  model = "gpt-4o-mini",
  system,
  user,
  maxTokens = 900,
  temperature = 0.2,
  signal,
}) {
  if (!apiKey) throw new Error("OPENAI_API_KEY / GITHUB_TOKEN is not set");
  const url = `${String(baseUrl).replace(/\/+$/, "")}/chat/completions`;
  const resp = await fetch(url, {
    method: "POST",
    signal,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
      Accept: "application/vnd.github+json",
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      temperature,
      max_tokens: maxTokens,
    }),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data?.error?.message || data?.message || `OpenAI-compatible request failed with HTTP ${resp.status}`);
  }
  const text = data?.choices?.[0]?.message?.content?.trim();
  if (!text) throw new Error("OpenAI-compatible endpoint returned an empty answer");
  return text;
}

export function aiProviderInfo(env = process.env) {
  if (env.GEMINI_API_KEY) {
    return {
      provider: "gemini",
      model: env.GEMINI_MODEL || "gemini-2.5-flash",
      call: (system, user, opts = {}) =>
        callGemini({
          apiKey: env.GEMINI_API_KEY,
          model: opts.model || env.GEMINI_MODEL || "gemini-2.5-flash",
          system,
          user,
          maxOutputTokens: opts.maxTokens,
        }),
    };
  }
  const apiKey = env.OPENAI_API_KEY || env.AI_API_KEY || env.GITHUB_TOKEN;
  if (apiKey && (env.OPENAI_API_KEY || env.AI_API_KEY || env.OPENAI_BASE_URL || env.AI_BASE_URL)) {
    const baseUrl = env.AI_BASE_URL || env.OPENAI_BASE_URL || "https://api.openai.com/v1";
    const model = env.AI_MODEL || env.OPENAI_MODEL || "gpt-4o-mini";
    return {
      provider: "openai-compatible",
      model,
      call: (system, user, opts = {}) =>
        callOpenAICompatible({
          apiKey,
          baseUrl,
          model: opts.model || model,
          system,
          user,
          maxTokens: opts.maxTokens,
        }),
    };
  }
  return null;
}
