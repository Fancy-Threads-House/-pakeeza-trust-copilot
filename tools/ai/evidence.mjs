/**
 * Shared, zero-dependency evidence helpers used by the local AI CLI, the MCP
 * server and the GitHub Actions AI assistant.
 *
 * Honesty contract:
 *   - The pack is real-only (36 recorded/cryptographically checked events, 0
 *     synthetic); `isSynthetic(event)` remains a defensive check and any
 *     synthetic event would be load-test data only (never proof).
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
export const ADAGIO_STATUS_PATH = path.join(REPO_ROOT, "data", "monetization", "adagio-status.json");
export const ORG_STATUS_PATH = path.join(REPO_ROOT, "data", "governance", "info-org-status.json");
export const SUPABASE_STATUS_PATH = path.join(REPO_ROOT, "data", "supabase", "supabase-status.json");

/** Load the recorded Web3/ZK status synchronously for deterministic offline answers. */
export function loadWeb3StatusSync() {
  try {
    return JSON.parse(readFileSync(WEB3_STATUS_PATH, "utf8"));
  } catch {
    return null;
  }
}

/** Load the recorded Adagio org/partner/ads.txt sync status (read-only, no secrets). */
export function loadAdagioStatusSync() {
  try {
    return JSON.parse(readFileSync(ADAGIO_STATUS_PATH, "utf8"));
  } catch {
    return null;
  }
}

/** Load the recorded Google Cloud info-org authority snapshot (read-only, no secrets). */
export function loadOrgStatusSync() {
  try {
    return JSON.parse(readFileSync(ORG_STATUS_PATH, "utf8"));
  } catch {
    return null;
  }
}

/** Load the recorded Supabase integration + platform records analysis (no secrets). */
export function loadSupabaseStatusSync() {
  try {
    return JSON.parse(readFileSync(SUPABASE_STATUS_PATH, "utf8"));
  } catch {
    return null;
  }
}

/** Compact Supabase + platform records analysis summary for AI context / MCP. */
export function supabaseSummary(status) {
  if (!status) return null;
  const lv = status.local_validation || {};
  return {
    schema: status.schema,
    checked_at: status.checked_at,
    collection_mode: status.collection_mode,
    project: status.project || null,
    schema_info: status.schema_info || null,
    platform_analysis: status.platform_analysis || null,
    records: {
      total_rows: status.records?.total_rows ?? null,
      tables: status.records?.tables || [],
      views_expected: status.records?.views_expected || null,
    },
    local_validation: {
      ok: lv.ok === true,
      engine: lv.engine || null,
      validated_at: lv.validated_at || null,
      checks_passed: lv.checks_passed ?? null,
      checks_total: lv.checks_total ?? null,
      migration_sha256: lv.migration_sha256 || null,
    },
    integration: status.integration || null,
    live: status.live || null,
    limits: status.limits || [],
    blockers: status.blockers || [],
  };
}

/** Compact info-org governance summary for AI context / MCP. */
export function orgSummary(status) {
  if (!status) return null;
  const admin = status.administrator_authority || {};
  const policies = status.org_policies || {};
  return {
    schema: status.schema,
    checked_at: status.checked_at,
    collected_as: status.collected_as,
    collection_mode: status.collection_mode,
    organization: status.organization || null,
    administrator_authority: {
      role: admin.role,
      role_title: admin.role_title,
      role_stage: admin.role_stage,
      role_included_permissions_count: admin.role_included_permissions_count,
      role_key_permissions: admin.role_key_permissions || [],
      permission_probe: admin.permission_probe,
      permissions_tested: admin.permissions_tested || [],
      organization_admin_principals: admin.organization_admin_principals || [],
      org_admin_bindings_match_expected: admin.org_admin_bindings_match_expected === true,
      principals: (admin.principals || []).map((p) => ({
        principal: p.principal,
        email: p.email,
        label: p.label,
        roles_at_org: p.roles_at_org || [],
        role_count_at_org: p.role_count_at_org,
        is_org_admin: p.is_org_admin === true,
        folder_roles: p.folder_roles || {},
        permission_test: p.permission_test || null,
      })),
      all_permission_probes_passed: admin.all_permission_probes_passed === true,
      org_policy_admin_role: admin.org_policy_admin_role,
      org_policy_admins: admin.org_policy_admins || [],
      key_org_role_bindings: admin.key_org_role_bindings || {},
    },
    iam_summary: status.iam_summary || null,
    folders: (status.folders || []).map((f) => ({
      id: f.id,
      display_name: f.display_name,
      lifecycle_state: f.lifecycle_state,
      projects_count: f.projects_count,
      iam_bindings: f.iam_bindings || [],
    })),
    projects: status.projects || [],
    project_summary: status.project_summary || null,
    org_policies: {
      api: policies.api,
      api_enabled_on_the_lord_sea: policies.api_enabled_on_the_lord_sea === true,
      total: policies.total,
      enforced_count: policies.enforced_count,
      reset_to_default_count: policies.reset_to_default_count,
      enforced_constraints: policies.enforced_constraints || [],
      reset_to_default_constraints: policies.reset_to_default_constraints || [],
      policies: policies.policies || [],
    },
    governance_service_account: status.governance_service_account || null,
    billing: status.billing || null,
    implementation: status.implementation || null,
    summary: status.summary || null,
    limits: status.limits || [],
    blockers: status.blockers || [],
  };
}

/** Compact Adagio summary for AI context / MCP (keeps partner + ads.txt details). */
export function adagioSummary(status) {
  if (!status) return null;
  const org = status.organization || {};
  const ads = status.ads_txt || {};
  return {
    schema: status.schema,
    checked_at: status.checked_at,
    organization: {
      organization_id: org.organization_id,
      publisher_id: org.publisher_id,
      seller_type: org.seller_type,
      prebid_bidder: org.prebid_bidder,
      status_recorded_locally: org.status_recorded_locally,
      status_source: org.status_source,
    },
    partner_summary: status.partner_summary || {},
    ads_txt: {
      local_path: ads.local_path,
      sha256: ads.sha256,
      records_total: ads.records_total,
      publisher_records: ads.publisher_records,
      partner_records: ads.partner_records,
      google_line_valid: ads.google_line_valid,
      pakeeza_line_valid: ads.pakeeza_line_valid,
      published_url: ads.published_url,
      live: ads.live || null,
    },
    api: status.api || null,
    domains: status.domains || null,
    external_checks: status.external_checks || null,
    integration: status.integration || null,
    bidding_partners: (status.bidding_partners || []).map((p) => ({
      seat_id: p.seat_id,
      bidder_key: p.bidder_key,
      partner: p.partner,
      shared: p.shared,
      ads_txt_domains: p.ads_txt_domains || [],
      ads_txt_lines: p.ads_txt_lines || [],
      ads_txt_status: p.ads_txt_status,
    })),
    blockers: status.blockers || [],
    limits: status.limits || [],
  };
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
      "and context telemetry (the pack is real-only; synthetic events are never proof). Never claim MDM enrollment, " +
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
        ? "Synthetic events are disabled in this real-only pack (0 rows); any synthetic=true row would be load-test data only, not evidence."
        : "Real evidence events from the real-only Pakeeza evidence pack (0 synthetic events).",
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
      note: "Real-only pack: synthetic_events is 0. Any synthetic: true row would be load-test data only, NOT real evidence.",
      sample_events: syntheticEvents.slice(0, 2).map(summarizeEvent),
    },
    monetization: adagioSummary(loadAdagioStatusSync()),
    organization_authority: orgSummary(loadOrgStatusSync()),
    supabase: supabaseSummary(loadSupabaseStatusSync()),
  };
}

function fmtEventLine(e) {
  const tag = isSynthetic(e) ? " [SYNTHETIC FLAG — not evidence]" : "";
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
      out.push("- This event carries a defensive synthetic flag (`synthetic: true`, `trust_anchor: false`): it would be generated load-test data only, not a recorded gateway log and not cryptographic evidence. The real-only pack should contain 0 such events.");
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
      out.push("**Web3/ZK artifacts are not in this evidence pack.** The Web3/ZK layer is stored under data/web3/ and is separate from the real evidence events in data/trust-events.json.");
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

  // Supabase / Postgres mirror + full platform records analysis questions.
  const supabaseQ = /(supabase|postgres|postgresql|pglite|row[- ]level\s+security|\brls\b|platform\s+(analysis|records|overview)|records?\s+analysis|analy[sz]e\s+(the\s+)?(entire\s+)?(platform|records|data|repo|repository)|full\s+analysis|data\s+quality|audit\s+the\s+records)/i.test(ql);
  if (supabaseQ) {
    const status = loadSupabaseStatusSync();
    if (!status) {
      out.push("**Supabase/platform analysis status is not in this repo.** Expected `data/supabase/supabase-status.json` (run `node tools/supabase_sync.mjs --write`).");
      return out.join("\n");
    }
    const a = status.platform_analysis || {};
    const ds = a.dataset || {};
    const integ = a.integrity || {};
    const acc = a.access || {};
    const w3 = a.web3_zk || {};
    const ad = a.monetization_adagio || {};
    const org = a.governance_info_org || {};
    const lv = status.local_validation || {};
    const si = status.schema_info || {};
    const project = status.project || {};
    const integStatus = status.integration || {};
    out.push(
      `**Supabase/Postgres mirror is schema-ready and locally validated=${integStatus.local_validation_ok === true}, but hosted_project_provisioned=${project.hosted_project_provisioned === true} (no hosted project linked in this environment).** ` +
      `Snapshot ${status.checked_at}; ${si.table_count} tables / ${si.view_count} views / ${status.records?.total_rows ?? "—"} rows; RLS public read-only=${si.public_read_only === true} (${si.public_select_policies} SELECT policies for anon+authenticated, ${si.write_policies_for_anon_authenticated} write policies; writes require the server-side service_role key).`
    );
    out.push(
      `- Events: ${ds.events_total} total = ${ds.real_events} real (${ds.real_by_decision?.verified ?? "—"} verified, ${ds.real_by_decision?.denied ?? "—"} denied, ${ds.real_by_decision?.warning ?? "—"} warning) + ${ds.synthetic_events} synthetic (real-only pack; legacy synthetic view rows ${ds.synthetic_by_decision ? "n/a" : 0}); real trust anchors ${ds.real_trust_anchors}, synthetic trust anchors ${ds.synthetic_trust_anchors}; real mTLS logs ${ds.real_mtls_logs}, of which ${ds.legacy_mtls_predating_policy_v2} predate policy bundle v2.`
    );
    out.push(
      `- Data quality: duplicate ids=${ds.duplicate_ids}, missing required fields=${ds.missing_required_fields}, invalid timestamps=${ds.invalid_timestamps}, synthetic label mismatches=${ds.synthetic_label_mismatches}, synthetic trust-anchor violations=${ds.synthetic_trust_anchor_violations}; real events span ${ds.real_time_range?.earliest} → ${ds.real_time_range?.latest}.`
    );
    out.push(
      `- Integrity: verifier ok=${integ.verifier_ok === true} (${integ.verifier_checks_passed}/${integ.verifier_checks_total} checks), policy ledger ${integ.ledger_entries} entries valid=${integ.ledger_chain_valid === true}, Ed25519 bundle valid=${integ.bundle_signature_valid === true}, chain over ${integ.chain_event_count} real events matches verifier=${integ.chain_tip_matches_verifier === true}, chain tip \`${integ.chain_tip}\`, dataset SHA-256 \`${integ.dataset_sha256}\`.`
    );
    out.push(
      `- Access simulation: ${acc.devices} devices × ${acc.routes} routes = ${acc.simulations} deterministic checks (${acc.allowed} ALLOWED / ${acc.denied} DENIED); legacy conflict: ${(acc.legacy_conflicts || []).map((c) => `${c.device} → ${c.route}`).join(", ") || "none"}.`
    );
    out.push(
      `- Web3/ZK: ${w3.network} chain ${w3.chain_id} testnet only; offline ${w3.offline_checks_passed}/${w3.offline_checks_total}, recorded live ${w3.recorded_live_checks_passed}/${w3.recorded_live_checks_total}, mainnet deployed=${w3.mainnet_deployed}/claimed=${w3.mainnet_claimed} (${w3.mainnet_transactions} mainnet transactions).`
    );
    out.push(
      `- Adagio org ${ad.organization_id} / ${ad.publisher_id}: ${ad.partners_total} partners (${ad.partners_active_ads_txt} active ads.txt, ${ad.partners_pending_whitelisting} pending comment, ${ad.partners_not_listed} not listed); ad tag in PWA=${ad.ad_tag_installed_in_pwa}, revenue claimed=${ad.revenue_claimed}.`
    );
    out.push(
      `- Google Cloud org ${org.display_name} (${org.organization_id}): ${org.org_admin_principals} Organization Administrator principals × ${org.permissions_per_probe} read-only permissions; ${org.folders} folder, ${org.projects} projects, ${org.org_policies} org policies (${org.org_policies_enforced} enforced, ${org.org_policies_reset_to_default} reset), governance SA ${org.governance_service_account}, billing accounts visible ${org.billing_accounts_visible}, read-only snapshot=${org.read_only_snapshot}.`
    );
    out.push(
      `- Local Postgres validation: ${lv.ok === true ? "PASS" : "not validated"} ${lv.checks_passed}/${lv.checks_total} checks on ${lv.engine || "unknown engine"}; migration SHA-256 \`${si.migration_sha256}\`.`
    );
    if (/(supabase|hosted|push|live|connect|setup|how|block)/i.test(ql)) {
      out.push(
        "To link a real hosted Supabase project: create it in the Supabase dashboard (or `supabase link --project-ref <ref>` + `supabase db push`), export `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` in the shell only, then run `node tools/supabase_sync.mjs --push --live --write`. No key is shipped to the browser or stored in the repo, status JSON or Firestore; without credentials the integration stays schema-ready and locally Postgres-validated with hosted_project_provisioned=false."
      );
    }
    out.push("Note: deterministic local analyst fallback grounded in data/supabase/supabase-status.json. No Supabase key or secret is printed or stored.");
    return out.join("\n");
  }

  // Google Cloud organization / info-org administrator authority questions.
  const orgQ = /(info-org|organization\s+admin|org\s+admin|organizationadmin|organizations\/125155450397|125155450397|testiampermissions|google\s+cloud\s+organi[sz]ation|gcloud\s+(org|organi[sz]ation)|organization\s+access|org\s+access|org\s+polic|organization\s+polic|billing\s+account)/i.test(ql);
  if (orgQ) {
    const status = loadOrgStatusSync();
    if (!status) {
      out.push("**info-org authority status is not in this repo.** Expected `data/governance/info-org-status.json` (run `node tools/org_authority.mjs --live --write`).");
      return out.join("\n");
    }
    const org = status.organization || {};
    const admin = status.administrator_authority || {};
    const principals = admin.principals || [];
    const policies = status.org_policies || {};
    const gsa = status.governance_service_account || {};
    const impl = status.implementation || {};
    const probePassed = principals.filter((p) => p.permission_test?.ok === true).length;
    out.push(
      `**Google Cloud organization ${org.display_name} (${org.resource_name}) — Organization Administrator verified for ${probePassed}/${principals.length} principals (${(admin.permissions_tested || []).length} permissions each via read-only testIamPermissions).** ` +
      `Snapshot ${status.checked_at}, collected as ${status.collected_as}; read-only.`
    );
    out.push(`- Organization: ${org.resource_name}, lifecycle ${org.lifecycle_state}, created ${org.created_at}.`);
    for (const p of principals) {
      const t = p.permission_test || {};
      const folderRoles = Object.entries(p.folder_roles || {})
        .map(([folder, roles]) => `${folder}: ${roles.join(", ")}`)
        .join("; ");
      out.push(
        `- ${p.email}: organization admin=${p.is_org_admin === true} with ${p.role_count_at_org} org-level role bindings; ` +
        `permission probe HTTP ${t.http_status ?? "—"} — ${t.granted_count ?? 0}/${t.requested_count ?? (admin.permissions_tested || []).length} granted, missing: ${(t.missing || []).join(", ") || "none"}` +
        (folderRoles ? `; folder roles — ${folderRoles}.` : ".")
      );
    }
    out.push(
      `- Role definition: ${admin.role_title} (${admin.role}, ${admin.role_stage}) includes ${admin.role_included_permissions_count} permissions; ` +
      `key permissions present: ${(admin.role_key_permissions || []).join(", ")}. Combined with the other org-level roles, the read-only probe confirmed ${(admin.permissions_tested || []).join(", ")}.`
    );
    out.push(
      `- Org Policy administrators (${admin.org_policy_admin_role}): ${(admin.org_policy_admins || []).join(", ")}. ` +
      `Governance service account ${gsa.email || "—"}: org roles ${JSON.stringify(gsa.org_roles || [])}, project roles ${JSON.stringify(gsa.project_roles || [])}, ` +
      `keys user-managed=${gsa.keys?.user_managed ?? "—"} / system-managed=${gsa.keys?.system_managed ?? "—"}.`
    );
    out.push(
      `- Folders & projects: ${(status.folders || []).length} folder — ${(status.folders || []).map((f) => `${f.display_name} (${f.projects_count} projects; info@ folderAdmin/folderEditor)`).join(", ")}; ` +
      `${(status.projects || []).length} projects directly under the organization, including the-lord-sea (#${status.project_summary?.the_lord_sea?.project_number || "274550704572"}, ${status.project_summary?.the_lord_sea?.lifecycle_state || "—"}, ${status.project_summary?.the_lord_sea_iam_bindings ?? "—"} IAM bindings).`
    );
    out.push(
      `- Org policies (${policies.total} total): ${policies.enforced_count} enforced — ${(policies.enforced_constraints || []).join(", ")}; ` +
      `${policies.reset_to_default_count} reset to default — ${(policies.reset_to_default_constraints || []).join(", ")}. ` +
      `${policies.api} enabled on the-lord-sea=${policies.api_enabled_on_the_lord_sea === true} (enabled once during setup so the gcloud org-policies CLI works; the live sync itself is read-only).`
    );
    out.push(
      `- Billing: ${status.billing?.visible_accounts ?? "—"} billing accounts visible / ${status.billing?.open_accounts ?? "—"} open; ` +
      `${String(status.billing?.note || "project billing is disabled").replace(/\.$/, "")}.`
    );
    out.push(
      `- Safety: read_only_snapshot=${impl.read_only_snapshot === true}, iam_modified_by_sync=${impl.iam_modified_by_sync === true}, ` +
      `org_policies_modified_by_sync=${impl.org_policies_modified_by_sync === true}, folders_or_projects_modified_by_sync=${impl.folders_or_projects_modified_by_sync === true}; ` +
      `testIamPermissions is a read-only probe; no OAuth token, key or secret is stored.`
    );
    if (/(not|limit|doesn|block|gtm|adagio|billing|workspace|chrome|mainnet|honest)/i.test(ql)) {
      out.push(`- Limits: ${(status.limits || []).join(" ")}`);
    }
    out.push("Note: deterministic local analyst fallback grounded in data/governance/info-org-status.json. No token or secret is printed or stored.");
    return out.join("\n");
  }

  // Adagio / monetization questions (read-only org + partner + ads.txt sync).
  const adagioQ = /(adagio|darogha|bidding\s*partners?|ads\.txt|monetiz|monetis|pub-1841947605974196|org(?:anization)?\s*1959|prebid|whitelist)/i.test(ql);
  if (adagioQ) {
    const status = loadAdagioStatusSync();
    if (!status) {
      out.push("**Adagio monetization status is not in this repo.** Expected `data/monetization/adagio-status.json` (run `node tools/adagio_status.mjs --live --write`).");
      return out.join("\n");
    }
    const org = status.organization || {};
    const s = status.partner_summary || {};
    const ads = status.ads_txt || {};
    const live = ads.live || {};
    const api = status.api || {};
    const quota = api.quota || {};
    const integ = status.integration || {};
    const partners = status.bidding_partners || [];
    const byStatus = (st) => partners.filter((p) => p.ads_txt_status === st);
    const names = (list) => list.map((p) => `${p.partner} (seat ${p.seat_id}, \`${p.bidder_key}\`)`).join(", ") || "none";
    const domains = status.domains || {};
    const dns = (h) => (domains[h] ? (domains[h].resolves ? "resolves" : `does NOT resolve (${domains[h].error || "no A record"})`) : "not checked");
    out.push(
      `**Adagio org ${org.organization_id} / publisher ${org.publisher_id} — ${s.total} connected bidding partners; status synced ${status.checked_at}.** ` +
      `Read-only sync from local Darogha config + Darogha UI partner export + \`ads.txt\`; nothing is earned or installed in the PWA.`
    );
    out.push(
      `- Organization: seller type \`${org.seller_type}\`, Prebid bidder \`${org.prebid_bidder || "adagio"}\`; status \`${org.status_recorded_locally}\` is recorded locally from Darogha UI notes, not confirmed by a live Adagio API response.`
    );
    out.push(
      `- ads.txt: ${ads.records_total} records (${ads.publisher_records} publisher + ${ads.partner_records} partner), SHA-256 \`${ads.sha256}\`; live at ${ads.published_url || "https://the-lord-sea.web.app/ads.txt"} — ` +
      (live.http_status === 200 && live.matches_local ? `HTTP 200 and matches the local SHA-256.` : `not verified live (HTTP ${live.http_status ?? "—"}).`) +
      ` Google line valid=${ads.google_line_valid === true}; pakeeza.io line valid=${ads.pakeeza_line_valid === true}.`
    );
    out.push(
      `- Bidding partners (${s.total}): ${s.active_ads_txt_lines} active ads.txt lines — ${names(byStatus("active_ads_txt_line"))}; ` +
      `${s.pending_whitelisting_recorded_in_ads_txt} pending whitelisting as recorded in ads.txt comments — ${names(byStatus("pending_bidder_whitelisting"))}; ` +
      `${s.not_listed_in_ads_txt} not listed in ads.txt — ${names(byStatus("not_listed_in_ads_txt"))}. Whitelisting status comes only from the "Pending Bidder Whitelisting" comments in the local ads.txt; confirm in the Adagio dashboard.`
    );
    out.push(
      `- Adagio API: exports quota endpoint HTTP ${quota.http_status ?? "—"} (currentCount ${quota.current_count ?? "—"} / monthlyQuota ${quota.monthly_quota ?? "—"}); seats HTTP ${api.seats?.http_status ?? "—"}, publisher HTTP ${api.publisher?.http_status ?? "—"}, reports HTTP ${api.reports?.http_status ?? "—"} — the available key is not permitted to list partner seats, so partner seats come from the Darogha UI export, not the API.`
    );
    out.push(
      `- DNS: pakeeza.io ${dns("pakeeza.io")}; fancythreadshouse.com ${dns("fancythreadshouse.com")}; js.adagio.io ${dns("js.adagio.io")}; api.adagio.io ${dns("api.adagio.io")}; adagio.io ${dns("adagio.io")}.`
    );
    out.push(
      `- Integration: ${integ.status || "—"}. No Adagio tag, Prebid bundle or ad slot is installed in this PWA, no placements are rendered, and no revenue, fill rate or impressions are claimed.`
    );
    if (/(earn|revenue|enable|install|how to|next|todo|fix|block|whitelist|payout)/i.test(ql)) {
      out.push(`- To actually serve ads / earn: publish \`ads.txt\` on \`pakeeza.io\` (domain must resolve and attach hosting), install the Adagio tag or Prebid on live pages (not done here), create/verify sites, placements and traffic in the Adagio dashboard, copy exact seller lines for Adkernel and Admatic from that dashboard (never guessed), and complete payout/tax/banking setup in the Adagio dashboard.`);
    }
    out.push("Note: deterministic local analyst fallback grounded in data/monetization/adagio-status.json. No API key or secret is printed or stored.");
    return out.join("\n");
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
      `**Evidence pack (real-only):** ${metrics.real_events ?? "?"} real events (${metrics.real_verified} verified, ${metrics.real_denied} denied, ${metrics.real_warnings} warnings) + ${metrics.synthetic_events ?? 0} synthetic events; total ${metrics.events_total} events. ` +
      `Policy bundle v${dataset.policy.sequence}, ledger ${dataset.ledger.length} entries, ${dataset.devices.length} devices.`
    );
    out.push(`- Real events: use the MCP tool pakeeza_search_events with scope="real" (default) or pakeeza_get_event for full evidence.`);
  }
  if (!out.length && /synthetic|scale|load test/i.test(ql)) {
    out.push(
      `Synthetic events in this pack: ${metrics.synthetic_events ?? 0}. This is a real-only evidence pack (${metrics.real_events ?? metrics.events_total} recorded/cryptographically checked events) — synthetic scale-test padding has been removed.`
    );
    out.push("- The validator and evidence chain reject any event with `synthetic: true` or `evidence_class: synthetic_scale_test`; the legacy Supabase `synthetic_scale_events` view returns 0 rows.");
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
