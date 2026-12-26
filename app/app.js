/* Pakeeza Trust Copilot — app shell (vanilla JS, no build step) */
(() => {
  "use strict";

  const state = {
    dataset: null,
    chain: null,
    tab: "timeline",
    scope: "all",
    filter: "all",
    query: "",
    page: 1,
    pageSize: 50,
    selectedId: null,
    byId: new Map(),
    searchText: new Map(),
    chats: {},
    pending: {},
    access: { device: "penguin-sovereign-01", route: "GET /fleet/summary" },
    serverMode: "local-fallback",
    // Firebase browser integration: App Check (reCAPTCHA Enterprise), Firebase AI
    // Logic (Gemini Developer API, one-time App Check tokens) and the read-only
    // Firestore public status snapshot. All fields are non-secret.
    fb: {
      status: "off",
      aiReady: false,
      appCheckReady: false,
      model: null,
      lastError: null,
      snapshot: null,
      snapshotError: null,
    },
  };

  // ---------- tiny helpers ----------
  const $ = (sel, root = document) => root.querySelector(sel);
  const esc = (s) =>
    String(s ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");

  const shortHash = (h, n = 14) => (h ? `${String(h).slice(0, n)}…` : "—");
  const shortFp = (fp, n = 12) => (fp ? `${fp.slice(0, n)}…` : "—");

  function fmtTs(iso) {
    if (!iso) return "—";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const hh = String(d.getUTCHours()).padStart(2, "0");
    const mm = String(d.getUTCMinutes()).padStart(2, "0");
    const ss = String(d.getUTCSeconds()).padStart(2, "0");
    return `${d.getUTCDate()} ${months[d.getUTCMonth()]} ${d.getUTCFullYear()} · ${hh}:${mm}:${ss} UTC`;
  }

  function fmtTsShort(iso) {
    if (!iso) return "—";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    return `${d.getUTCDate()} ${months[d.getUTCMonth()]} · ${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")} UTC`;
  }

  const DECISION_LABEL = {
    verified: "Verified",
    denied: "Denied",
    warning: "Warning",
    info: "Info",
  };
  const DECISION_ICON = { verified: "✓", denied: "✕", warning: "!", info: "i" };
  const TYPE_LABEL = {
    gateway_receipt: "Gateway receipt",
    device_status: "Device status",
    policy_change: "Policy bundle",
    policy_anchor: "Ledger anchor",
    mtls_handshake: "mTLS handshake",
    ghostlane_broadcast: "GhostLane broadcast",
    depin_node_status: "DePIN status",
    network_signal: "Chrome Reporting",
  };
  const SOURCE_SHORT = {
    "mTLS gateway receipt": "Gateway receipt",
    "Sovereign device status receipt": "Device receipt",
    "Signed device policy bundle": "Policy bundle",
    "Policy ledger (hash-chained)": "Policy ledger",
    "mTLS gateway log": "mTLS log",
    "GhostLane gateway ledger + GCP Pub/Sub": "GhostLane + Pub/Sub",
    "Mysterium / DePIN node monitor → ledger + Pub/Sub": "DePIN monitor",
    "Chrome Reporting (Admin console → Pub/Sub Id_topic-sub)": "Chrome Reporting",
    "Synthetic scale-test replay (not real gateway data)": "Synthetic replay",
  };

  function toast(msg) {
    const el = $("#toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.remove("show"), 1800);
  }

  // ---------- markdown-lite renderer for answers ----------
  function inlineMd(text) {
    return esc(text)
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  }
  function formatAnswer(text) {
    const lines = String(text || "").split(/\r?\n/);
    let html = "";
    let inList = false;
    const closeList = () => {
      if (inList) { html += "</ul>"; inList = false; }
    };
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) { closeList(); continue; }
      if (/^[-*•]\s+/.test(line)) {
        if (!inList) { html += '<ul class="md-list">'; inList = true; }
        html += `<li>${inlineMd(line.replace(/^[-*•]\s+/, ""))}</li>`;
        continue;
      }
      if (/^#{1,4}\s+/.test(line)) {
        closeList();
        html += `<p><strong>${inlineMd(line.replace(/^#{1,4}\s+/, ""))}</strong></p>`;
        continue;
      }
      closeList();
      html += `<p style="margin:0 0 6px">${inlineMd(line)}</p>`;
    }
    closeList();
    return html || "<p></p>";
  }

  // ---------- data queries ----------
  const ds = () => state.dataset;
  const isSynthetic = (e) => !!(e && (e.synthetic === true || e.evidence_class === "synthetic_scale_test"));
  const isReal = (e) => !isSynthetic(e);
  const findEvent = (id) => state.byId.get(id);
  const fmtInt = (n) => Number(n || 0).toLocaleString("en-US");

  function matchScope(e) {
    if (state.scope === "real") return isReal(e);
    if (state.scope === "synthetic") return isSynthetic(e);
    return true;
  }
  function matchFilter(e) {
    switch (state.filter) {
      case "all": return true;
      case "verified": return e.decision === "verified";
      case "denied": return e.decision === "denied";
      case "warning": return e.decision === "warning";
      case "policy": return e.type === "policy_change" || e.type === "policy_anchor";
      case "mtls": return e.type === "mtls_handshake";
      case "signals": return e.type === "network_signal" || e.type === "depin_node_status";
      case "cloud": return e.type === "ghostlane_broadcast" || e.type === "network_signal";
      default: return true;
    }
  }
  function filteredEvents() {
    const q = state.query.trim().toLowerCase();
    const out = [];
    for (const e of ds().events) {
      if (!matchScope(e) || !matchFilter(e)) continue;
      if (q && !(state.searchText.get(e.id) || "").includes(q)) continue;
      out.push(e);
    }
    return out;
  }
  function buildIndex() {
    state.byId = new Map();
    state.searchText = new Map();
    for (const e of ds().events) {
      state.byId.set(e.id, e);
      state.searchText.set(
        e.id,
        [e.action, e.actor, e.role, e.source, e.summary, e.id, e.ts, TYPE_LABEL[e.type]]
          .join(" ")
          .toLowerCase()
      );
    }
  }

  // ---------- access check (deterministic) ----------
  function actionScopesSet() {
    const s = new Set();
    for (const d of ds().devices) for (const sc of d.scopes) s.add(sc);
    return s;
  }
  function evalAccess() {
    const { device: cn, route } = state.access;
    const dev = ds().devices.find((d) => d.cn === cn) || null;
    const routeInfo = ds().access_matrix.find((r) => r.route === route) || null;
    const reasons = [];
    if (!dev) {
      reasons.push({ ok: false, text: `Device \`${cn}\` is not listed in the signed policy bundle.` });
    } else {
      if (dev.policy_known) {
        reasons.push({ ok: true, text: `Device is listed in signed policy bundle v${ds().policy.sequence} with role \`${dev.role || "—"}\`.` });
      }
      if (dev.revoked) {
        reasons.push({ ok: false, text: `Device certificate is revoked in the current policy: ${dev.revoked_reason || "revoked"}.` });
      } else if (dev.certificate) {
        reasons.push({ ok: true, text: `Certificate record present: fingerprint \`${shortFp(dev.certificate.fingerprint_sha256)}\`, not revoked.` });
      } else {
        reasons.push({ ok: true, text: "No certificate record in the local registry (policy entry only); an mTLS client cert would still be required at request time." });
      }
      if (!routeInfo) {
        reasons.push({ ok: false, text: `Unknown route \`${route}\` — not in the gateway access matrix.` });
      } else {
        if (routeInfo.required_scope) {
          const has = dev.scopes.includes(routeInfo.required_scope);
          reasons.push({
            ok: has,
            text: has
              ? `Has required scope \`${routeInfo.required_scope}\`.`
              : `Missing required scope \`${routeInfo.required_scope}\`. Current scopes: ${dev.scopes.map((s) => `\`${s}\``).join(", ")}.`,
          });
        }
        if (routeInfo.required_action) {
          const isScopeStyle = !routeInfo.required_scope && actionScopesSet().has(routeInfo.required_action);
          if (isScopeStyle) {
            const has = dev.scopes.includes(routeInfo.required_action);
            reasons.push({
              ok: has,
              text: has
                ? `Has action scope \`${routeInfo.required_action}\`.`
                : `Missing action scope \`${routeInfo.required_action}\`.`,
            });
          } else {
            reasons.push({
              ok: true,
              text: `Route expects a signed action header \`${routeInfo.required_action}\` (per-action signature check).`,
            });
          }
        }
        if (!routeInfo.required_scope && !routeInfo.required_action) {
          reasons.push({ ok: true, text: "Route has no additional scope/action requirement." });
        }
      }
    }
    const allowed = reasons.length > 0 && reasons.every((r) => r.ok);
    // Synthetic scale-test events must never create a historical-log conflict.
    const legacyLogs = dev
      ? ds().events.filter((e) => isReal(e) && e.type === "mtls_handshake" && e.actor === cn && e.action === route && e.decision === "verified")
      : [];
    const legacyConflict = legacyLogs.length > 0 && !allowed;
    return { device: dev, cn, route, routeInfo, reasons, allowed, legacyLogs, legacyConflict };
  }

  // ---------- context builders for Gemini ----------
  function summarizeEvent(e) {
    return {
      id: e.id, ts: e.ts, source: e.source, type: e.type, actor: e.actor, role: e.role,
      action: e.action, decision: e.decision, summary: e.summary, trust_anchor: e.trust_anchor,
      synthetic: isSynthetic(e),
      evidence_class: isSynthetic(e) ? "synthetic_scale_test" : "real_evidence",
    };
  }
  function buildEventContext(event) {
    const d = ds();
    // Never send a 10,000-item index to Gemini. Include a capped, relevant slice:
    // real peer events + most recent events, then note the full total.
    const picked = [];
    const seen = new Set([event.id]);
    const add = (e) => {
      if (!e || seen.has(e.id) || picked.length >= 40) return;
      seen.add(e.id);
      picked.push(e);
    };
    for (const e of d.events) {
      if (isReal(e) && e.type === event.type) add(e);
    }
    for (const e of d.events) {
      if (isReal(e) && e.actor === event.actor) add(e);
    }
    for (const e of d.events) add(e);
    return {
      kind: "event_explanation",
      generated_at: d.generated_at,
      project: d.project,
      focus_event: event,
      policy: d.policy,
      devices: d.devices,
      access_matrix: d.access_matrix,
      ledger: d.ledger,
      context: d.context,
      honesty: d.honesty,
      event_index: picked.map(summarizeEvent),
      event_index_total: d.events.length,
      event_index_note: "Capped context: at most 40 related/recent events shown; full pack has event_index_total events. Synthetic events (synthetic=true) are load-test data only, never real evidence.",
      metrics: d.metrics,
    };
  }
  function buildAccessContext() {
    const d = ds();
    const res = evalAccess();
    return {
      kind: "access_check",
      generated_at: d.generated_at,
      project: d.project,
      request: {
        device_cn: res.cn,
        route: res.route,
        route_requirements: res.routeInfo,
        device_match: res.device,
        deterministic_verdict: res.allowed ? "ALLOWED" : "DENIED",
        reasons: res.reasons,
        legacy_verified_logs: res.legacyLogs.map(summarizeEvent),
        legacy_conflict: res.legacyConflict,
      },
      policy: d.policy,
      devices: d.devices,
      access_matrix: d.access_matrix,
      honesty: d.honesty,
      metrics: d.metrics,
    };
  }
  function contextFor(ctxKey) {
    if (ctxKey.startsWith("event:")) {
      const ev = findEvent(ctxKey.slice(6));
      return ev ? buildEventContext(ev) : null;
    }
    if (ctxKey === "access") return buildAccessContext();
    return null;
  }

  // ---------- offline local analyst fallback ----------
  function wantsUrdu(q) {
    return /urdu|اردو/i.test(q);
  }
  function localAnswerForEvent(question, event) {
    const q = question.toLowerCase();
    const ev = event;
    const evd = ev.evidence || {};
    const data = ds();
    const dev = data.devices.find((d) => d.cn === ev.actor) || null;
    const lines = [];
    const has = (...words) => words.some((w) => q.includes(w));

    if (isSynthetic(ev)) {
      const isAllowed = ev.decision === "verified";
      if (wantsUrdu(question)) {
        return [
          `**مصنوعی لوڈ ٹیسٹ واقعہ — حقیقی ثبوت نہیں۔** \`${ev.actor}\` → \`${ev.action}\` کا نتیجہ \`${ev.decision}\` ہے۔`,
          "- یہ واقعہ پالیسی اسکوپ کے اصول سے پیدا کیا گیا ہے؛ یہ نہ گیٹ وے لاگ ہے نہ کرپٹوگرافک تصدیق۔",
          "- اصل ثبوت دیکھنے کے لیے 'Real evidence' فلٹر استعمال کریں۔",
          `نوٹ: آف لائن تجزیہ کار۔ Event id: ${ev.id}۔`,
        ].join("\n");
      }
      lines.push(`**SYNTHETIC LOAD-TEST EVENT — not real evidence.** Simulated \`${ev.actor}\` → \`${ev.action}\` is \`${ev.decision}\`.`);
      lines.push(`- The verdict is a deterministic scope-rule replay from signed policy bundle v${data.policy.sequence}: device scopes ${(evd.scopes || []).map((s) => `\`${s}\``).join(", ") || "none"}; ${evd.required_scope ? `required scope \`${evd.required_scope}\` is ${evd.scope_satisfied ? "present" : "missing"}.` : "the route has no scope requirement."}`);
      lines.push(`- Generator \`${evd.generator || "data/scale_events.py"}\`, seed \`${evd.seed ?? "—"}\`. It carries \`synthetic: true\`, \`evidence_class: synthetic_scale_test\`, \`trust_anchor: false\` — it is not a recorded gateway log, not a handshake, and not cryptographic proof.`);
      if (has("real", "recorded", "proof", "prove", "trust", "meaning")) {
        lines.push("- Synthetic events exist only to exercise pagination, search and filters at scale. Exclude them from any audit conclusion; the 20 genuine events are under the **Real evidence** scope filter.");
      }
      lines.push(`Note: Offline local analyst fallback (no Gemini server key detected). Event id: ${ev.id}.`);
      return lines.join("\n");
    }

    if (wantsUrdu(question)) {
      const urduVerdict = evd.scope_conflict_under_current_policy
        ? "یہ پرانا لاگ ہے؛ موجودہ پالیسی کے مطابق اس درخواست کی اجازت نہیں۔"
        : ev.decision === "verified" ? "یہ ثبوت تصدیق شدہ ہے۔" : ev.decision === "denied" ? "یہ درخواست مسترد ہوئی۔" : "یہ ایک انتباہ/سیاق و سباق کا اشارہ ہے۔";
      lines.push(`**اردو خلاصہ:** ${urduVerdict}`);
      lines.push(`- واقعہ: \`${ev.action}\` از \`${ev.actor}\` (${fmtTs(ev.ts)})`);
      lines.push(`- خلاصہ: ${ev.summary}`);
      lines.push("- نوٹ: یہ آف لائن تجزیہ کار کا جواب ہے؛ مکمل گفتگو کے لیے Gemini سرور کی ضرورت ہے۔");
      return lines.join("\n");
    }

    lines.push(`**${DECISION_LABEL[ev.decision]} — ${TYPE_LABEL[ev.type] || ev.type}.** ${ev.summary}`);
    let detailed = false;

    if (ev.decision === "denied" && has("why", "denied", "explain", "accept", "need", "signature", "log", "what would")) {
      detailed = true;
      lines.push(`- The gateway recorded \`${evd.event || "mtls_handshake_denied"}\` for \`${ev.actor}\` on \`${ev.action}\` at ${fmtTs(ev.ts)} (peer \`${evd.peer || "not recorded"}\`).`);
      lines.push("- This is a **recorded handshake log**: it does not include certificate registration, scopes, nonce, body hash or a per-request action signature — so the exact failure reason is **not in the evidence pack**.");
      lines.push(`- \`${ev.actor}\` is not a device in signed policy bundle v${data.policy.sequence}. To be accepted it needs a valid Pakeeza-CA mTLS client certificate, a matching device entry with the required scope in the signed policy bundle, and a valid per-action signature.`);
    } else if (evd.scope_conflict_under_current_policy && has("authoriz", "allow", "scope", "explain", "why", "changed", "current", "policy", "conflict", "denied", "prove")) {
      detailed = true;
      const routeReq = data.access_matrix.find((r) => r.route === ev.action) || null;
      lines.push(`- **Current verdict: DENIED under signed policy bundle v${data.policy.sequence}.** ${evd.scope_conflict_under_current_policy}`);
      lines.push(`- ${evd.temporal_caveat || `The log timestamp ${fmtTs(ev.ts)} predates policy bundle v${data.policy.sequence} (issued ${fmtTs(data.policy.issued_at)}).`}`);
      if (dev) {
        lines.push(`- Current scopes for \`${dev.cn}\`: ${dev.scopes.map((s) => `\`${s}\``).join(", ")}${routeReq?.required_scope ? `; route requires \`${routeReq.required_scope}\`.` : "."}`);
      }
      lines.push("- The historical `mtls_handshake_verified` line only records the gateway's handshake decision at that time; it is not proof of current authorization.");
    } else if (ev.type === "gateway_receipt" && has("explain", "why", "verified", "receipt", "what", "not claimed", "honest")) {
      detailed = true;
      const id = evd.identity || {}, pol = evd.policy || {}, am = evd.authorization_model || {};
      lines.push(`- **Verified:** mTLS client certificate for \`${id.device_cn || ev.actor}\` (role \`${id.role || ev.role}\`, fingerprint \`${shortFp(id.cert_fingerprint_sha256, 20)}\`), Ed25519 policy bundle v${pol.sequence} (signature + anchor at ledger entry ${pol.ledger_anchor?.entry_sequence}), and per-action signature for \`${am.action}\` (\`${boolText(am.action_signature_verified)}\`).`);
      lines.push(`- Scopes: ${(id.scopes || []).map((s) => `\`${s}\``).join(", ")}. Posture: \`${evd.posture || "—"}\`.`);
      lines.push("- **Not claimed:** ChromeOS/Chrome enterprise enrollment or MDM, TPM/HSM/hardware-backed key custody, or a mainnet anchor. The receipt sets `hardware_backed_claim: false`, `mdm_managed_claim: false`, `mainnet_anchor_claimed: false`; MDM used as trust anchor: `false`.");
    } else if (ev.type === "device_status" && has("authoriz", "right now", "why", "unmanaged", "summar", "cert", "policy", "not claimed", "verified")) {
      detailed = true;
      const id = evd.identity || {}, pol = evd.policy || {};
      if (has("authoriz", "right now", "why")) {
        lines.push(`- **${id.authorized ? "YES — authorized right now" : "NO — not authorized"} under signed policy bundle v${pol.sequence}.** Identity \`${id.device_cn}\`: certificate valid now \`${boolText(id.cert_valid_now)}\`, issued by Pakeeza CA \`${boolText(id.issued_by_pakeeza_ca)}\`, key possession verified \`${boolText(id.key_possession_verified)}\`, revoked \`${boolText(id.revoked)}\`.`);
        lines.push(`- Policy bundle verified \`${boolText(pol.bundle_verified)}\`; ledger anchor verified \`${boolText(pol.ledger_anchor_verified)}\` (entry ${pol.ledger_anchor?.entry_sequence}); posture \`${evd.posture || "—"}\`.`);
      } else {
        lines.push(`- Certificate: \`${id.device_cn || ev.actor}\`, SHA-256 fingerprint \`${shortFp(id.cert_fingerprint_sha256, 24)}\`, serial \`${id.cert_serial_hex || "—"}\`, valid ${fmtTs(id.cert_not_before)} → ${fmtTs(id.cert_not_after)}, valid now \`${boolText(id.cert_valid_now)}\`, revoked \`${boolText(id.revoked)}\`.`);
        lines.push(`- Policy: signed bundle v${pol.sequence}, bundle verified \`${boolText(pol.bundle_verified)}\`, anchor verified \`${boolText(pol.ledger_anchor_verified)}\` at ledger entry ${pol.ledger_anchor?.entry_sequence}; scopes ${(id.scopes || []).map((s) => `\`${s}\``).join(", ")}.`);
      }
      if (has("unmanaged")) {
        lines.push("- `unmanaged_by_design` means Pakeeza authorization does not depend on ChromeOS/Chrome enterprise enrollment or an MDM device record; it relies on the mTLS device identity, signed policy and (per action) signatures. It does not claim MDM management or TPM/HSM custody.");
      }
      if (has("not claimed", "honest", "what is real")) {
        lines.push("- **Not claimed:** ChromeOS/Chrome enterprise enrollment or MDM, TPM/HSM/hardware-backed key custody, or a mainnet anchor. The receipt sets `hardware_backed_claim: false`, `mdm_managed_claim: false`, `mainnet_anchor_claimed: false`.");
      }
    } else if (ev.type === "policy_change" && has("changed", "what changed", "policy v", "ledger anchor", "anchor", "fleet/summary", "which device", "explain", "what")) {
      detailed = true;
      if (has("fleet/summary", "which device")) {
        const req = data.access_matrix.find((r) => r.route === "GET /fleet/summary")?.required_scope || "fleet:read";
        const allow = data.devices.filter((d) => !d.revoked && d.scopes.includes(req)).map((d) => `\`${d.cn}\``);
        const deny = data.devices.filter((d) => !allow.includes(`\`${d.cn}\``)).map((d) => `\`${d.cn}\``);
        lines.push(`- Under current signed policy bundle v${data.policy.sequence}, \`GET /fleet/summary\` requires scope \`${req}\`.`);
        lines.push(`- **Allowed by scope:** ${allow.join(", ") || "none"}. **Denied:** ${deny.join(", ") || "none"}.`);
        lines.push("- Caveat: the 21 Dec log for `saddar-device-01` → `GET /fleet/summary` predates policy bundle v2 and does not override this current result.");
      } else if (has("anchor", "ledger")) {
        lines.push(`- Bundle v${evd.sequence} is anchored at ledger entry ${evd.ledger_anchor?.entry_sequence} with entry hash \`${shortHash(evd.ledger_anchor?.entry_hash, 24)}\` (anchor verified \`${boolText(evd.ledger_anchor_verified)}\`).`);
        lines.push(`- The ledger chain links this entry to the previous hash \`${shortHash(evd.ledger_anchor?.prev_hash, 24)}\`; the full chain of ${data.ledger.length} entries verifies locally. It is a local hash chain, not a mainnet anchor.`);
      } else {
        lines.push(`- Signed policy bundle v${evd.sequence} (Ed25519) issued ${fmtTs(evd.issued_at)}, expires ${fmtTs(evd.expires_at)}, key id \`${evd.key_id}\`, policy hash \`${shortHash(evd.policy_hash, 24)}\`; signature valid and anchored at ledger entry ${evd.ledger_anchor?.entry_sequence}.`);
        lines.push(`- Contains ${evd.devices_count} devices (${(evd.devices || []).map((x) => `\`${x}\``).join(", ")}) and ${evd.revocations_count} revocations. The previous bundle's contents are not in the evidence pack, so only v2's contents are stated here.`);
      }
    } else if (ev.type === "policy_anchor" && has("prove", "anchor", "chain", "intact", "explain", "what")) {
      detailed = true;
      lines.push(`- Entry ${evd.entry_sequence} (${evd.type || "POLICY_BUNDLE_ANCHOR"}) anchors policy bundle v${evd.policy_sequence} hash \`${evd.policy_hash}\` at ${fmtTs(evd.anchored_at)}.`);
      lines.push(`- Entry hash \`${evd.entry_hash}\`; previous hash \`${evd.prev_hash}\`; chain valid \`${boolText(evd.chain_valid)}\` across ${data.ledger.length} ledger entries (${data.ledger.map((x) => `seq ${x.entry_sequence}`).join(", ")}).`);
      lines.push("- What it proves: the policy bundle hash was recorded in the ordered, hash-chained local ledger. It is not a mainnet/on-chain anchor.");
    } else if (ev.type === "ghostlane_broadcast" && has("broadcast", "what did", "signature", "verified", "how", "explain")) {
      detailed = true;
      const hp = evd.hardware_proof || {};
      if (has("signature", "verified", "how", "explain")) {
        lines.push(`- Verified locally: Ed25519 signature \`${hp.signature_prefix || "—"}…\` by public key \`${shortFp(hp.public_key, 24)}\` over canonical JSON \`json.dumps(data, sort_keys=True)\`; result \`${boolText(hp.signature_valid_over_canonical_data)}\`.`);
        lines.push(`- \`hardware_type\` is the local signer's self-reported label (\`${hp.hardware_type || "—"}\`); the receipt explicitly does **not** claim TPM/HSM/hardware-backed key custody.`);
      } else {
        lines.push(`- Block \`${evd.block_id}\` in project \`${evd.project}\` broadcast ${JSON.stringify(evd.data || {})}.`);
      }
      lines.push(`- Mirrored to Pub/Sub as ${(evd.cloud_events || []).map((c) => `\`${c.topic}\` (${c.event}, ${fmtTs(c.ts)})`).join(" and ") || "no recorded cloud events"}.`);
    } else if (ev.type === "depin_node_status" && has("degraded", "what", "proof", "authoriz", "explain")) {
      detailed = true;
      lines.push(`- Node monitor recorded \`overall_status=${evd.overall_status}\` in the latest of ${evd.occurrences_in_ledger} ledger status records: TequilAPI reachable \`${boolText(evd.tequilapi?.ok)}\`, Mysterium service active \`${boolText(evd.mysterium_service?.is_active)}\`, myst CLI available \`${boolText(evd.myst_cli?.available)}\`.`);
      lines.push("- This is a **node health signal**, not an authorization event and not a signed per-action proof. DEGRADED means the monitor's health checks were not all passing, not that any device authorization failed.");
    } else if (ev.type === "network_signal" && has("chrome", "context", "why", "device", "say", "trust", "affect", "explain")) {
      detailed = true;
      const detail = evd.extensions
        ? evd.extensions.map((x) => `${x.extensionName} ${x.extensionAction} ${x.extensionVersion}`).join("; ")
        : `${(evd.events || []).length} badNavigationEvent records`;
      lines.push(`- Chrome Reporting telemetry from unmanaged device \`${evd.deviceName || "5CD227324Z"}\` (user \`${evd.deviceUser}\`, empty \`directoryDeviceId\`): ${detail}.`);
      lines.push("- This is **context only, not a trust anchor**: it is Chrome Reporting telemetry from a device with no directory/MDM record, and Pakeeza does not use MDM enrollment for authorization. It does **not** affect allow/deny decisions, which rest on mTLS identity, signed policy and per-action signatures.");
    } else if (ev.type === "mtls_handshake" && has("prove", "signature", "log", "handshake", "explain", "what", "summar")) {
      detailed = true;
      lines.push(`- Log record \`${evd.event}\` · peer \`${evd.peer || "—"}\` · \`${ev.action}\` · CN \`${evd.cn || ev.actor}\` (${evd.role || "—"}) · scopes-in-log ${(evd.scopes || []).map((s) => `\`${s}\``).join(", ") || "none"}.`);
      lines.push("- It attests only to the gateway's recorded handshake decision. It does not include the per-request action signature, nonce or body hash, so it is **not** a per-action authorization proof.");
      if (evd.temporal_caveat) lines.push(`- ${evd.temporal_caveat}`);
    }

    if (!detailed && has("not claimed", "honest", "really verified", "what is real")) {
      if (evd.honesty && evd.honesty.note) {
        lines.push(`- Honesty note from the receipt: ${evd.honesty.note}`);
        lines.push("- Explicitly not claimed: MDM/ChromeOS enterprise enrollment, TPM/HSM/hardware-backed key custody, mainnet anchoring (`hardware_backed_claim=false`, `mdm_managed_claim=false`, `mainnet_anchor_claimed=false`).");
      } else {
        lines.push("- Honesty scope: no MDM enrollment, no TPM/HSM hardware-backed claim, no mainnet anchor. Handshake logs are recorded logs, not per-action signatures.");
      }
    }

    if (q.includes("summar")) {
      const pv = data.policy.verification;
      const m = data.metrics;
      lines.push(`- Real evidence: ${m.real_events ?? m.events_total} events — ${m.real_verified ?? m.verified} verified, ${m.real_denied ?? m.denied} denied, ${m.real_warnings ?? m.warnings} warnings; policy bundle v${m.policy_sequence} signature \`${boolText(pv.bundle_signature_valid)}\`; ledger ${data.ledger.length} entries, hash chain \`${boolText(pv.ledger_chain_valid)}\`.`);
      if (m.synthetic_events) {
        lines.push(`- Scale test: ${fmtInt(m.synthetic_events)} synthetic events (${fmtInt(m.synthetic_verified)} simulated verified, ${fmtInt(m.synthetic_denied)} simulated denied) — load-test data only, total ${fmtInt(m.events_total)} events.`);
      }
    }

    if (!ev.trust_anchor) {
      if (ev.type === "mtls_handshake") {
        lines.push("- Trust label: this item is **not a trust anchor** — it is a recorded gateway handshake log, not an independently verifiable per-action signature.");
      } else {
        lines.push("- Context label: this item is **not a trust anchor** — it is telemetry/observation, not a cryptographic authorization proof.");
      }
    }
    lines.push(`Note: Offline local analyst fallback (no Gemini server key detected). Event id: ${ev.id}.`);
    return lines.join("\n");
  }

  function localAnswerForAccess(question, ctx) {
    const q = question.toLowerCase();
    const r = ctx.request;
    const urdu = wantsUrdu(question);
    const verdict = r.deterministic_verdict;
    const dev = r.device_match;
    const route = r.route_requirements || {};
    if (urdu) {
      return [
        `**نتیجہ: ${verdict === "ALLOWED" ? "اجازت ہے" : "اجازت نہیں"}** — \`${r.device_cn}\` → \`${r.route}\`.`,
        ...r.reasons.map((x) => `- ${x.ok ? "✓" : "✕"} ${x.text}`),
        r.legacy_conflict ? "- نوٹ: پرانا تصدیق شدہ لاگ پالیسی v2 سے پہلے کا ہے اور موجودہ پالیسی کے مطابق فیصلہ تبدیل نہیں کرتا۔" : "",
        "نوٹ: یہ آف لائن تجزیہ کار کا جواب ہے۔",
      ].filter(Boolean).join("\n");
    }
    const out = [`**${verdict}** — \`${r.device_cn}\` requesting \`${r.route}\` under signed policy bundle v${ds().policy.sequence}.`];
    if (q.includes("cryptograph")) {
      out.push("- **No — this simulator is not a live cryptographic verification.** It deterministically compares the device's scopes/role from the signed policy bundle against the gateway's route dependency map. It does not perform a TLS handshake or check a per-request signature; those cryptographic checks are what the gateway receipt and logs in the Trust Timeline record.");
    } else if (q.includes("which scope") || q.includes("what scope") || q.includes("scope makes")) {
      if (route.required_scope) {
        const has = dev && dev.scopes.includes(route.required_scope);
        out.push(`- The route requires scope \`${route.required_scope}\`: ${has ? "**present**" : "**missing**"} for \`${r.device_cn}\`.`);
      } else if (route.required_action) {
        out.push(`- The route has no separate scope requirement; it expects signed action header \`${route.required_action}\` (per-action signature check at request time).`);
      } else {
        out.push("- The route has no recorded scope/action requirement in the access matrix.");
      }
    } else {
      for (const x of r.reasons) out.push(`- ${x.ok ? "Verified" : "Blocked"}: ${x.text}`);
    }
    if (q.includes("historical") || q.includes("legacy") || q.includes("log")) {
      if (r.legacy_verified_logs.length) {
        out.push(`- **Historical logs:** ${r.legacy_verified_logs.length} verified mTLS handshake log(s) exist for this exact device+route (first: ${fmtTs(r.legacy_verified_logs[0].ts)}). ${r.legacy_conflict ? `They predate policy bundle v${ds().policy.sequence} (issued ${fmtTs(ds().policy.issued_at)}), so they do not change today's DENIED verdict.` : "They are recorded handshake decisions only and do not change the current verdict."}`);
      } else {
        out.push("- **Historical logs:** none in the evidence pack show a verified handshake for this exact device+route.");
      }
    } else if (r.legacy_conflict) {
      out.push(`- **Historical conflict:** ${r.legacy_verified_logs.length} verified mTLS log(s) exist for this exact device+route (e.g. ${fmtTs(r.legacy_verified_logs[0].ts)}), but they predate policy bundle v${ds().policy.sequence} (${fmtTs(ds().policy.issued_at)}) and do not change the current verdict.`);
    }
    if (dev) out.push(`- Device scopes: ${dev.scopes.map((s) => `\`${s}\``).join(", ")}.`);
    out.push("Note: Offline local analyst fallback (no Gemini server key detected). Evaluated deterministically from the policy bundle + gateway access matrix.");
    return out.join("\n");
  }

  function localAnswer(question, ctx) {
    if (!ctx) return "No evidence context available.";
    if (ctx.kind === "access_check") return localAnswerForAccess(question, ctx);
    if (ctx.kind === "event_explanation") return localAnswerForEvent(question, ctx.focus_event);
    return "No evidence context available.";
  }

  // ---------- Firebase browser integration (App Check + AI Logic + Firestore) ----------
  // Grounded system instruction for browser-side Gemini calls. Mirrors the
  // server-side rules in prompts/system-prompt.md; the evidence JSON is passed
  // per request and the answer is clearly labelled as Firebase AI Logic.
  const FIREBASE_AI_SYSTEM = [
    "You are Trust Copilot, an AI explainer embedded in the Pakeeza Trust Copilot evidence pack.",
    "Answer using ONLY the JSON evidence supplied in the user message. Cite concrete identifiers (event id, block id, CN, policy sequence, hashes, timestamps, scopes, topics).",
    "Never invent facts. If something is not in the evidence, say: That is not in the evidence pack.",
    "Honesty labels: VERIFIED = cryptographic check performed; RECORDED LOG = gateway log only (mTLS handshake log lines do not contain a per-request action signature); CONTEXT SIGNAL = telemetry (Chrome Reporting, DePIN node status), not a trust anchor; SYNTHETIC SCALE TEST = events with synthetic:true / evidence_class synthetic_scale_test are load-test data only, NOT recorded gateway logs and NOT cryptographic evidence; INFERRED = your own reasoning.",
    "Never claim ChromeOS/Chrome enterprise enrollment or MDM as a trust anchor, TPM/HSM/KMS/hardware-backed key custody, or a mainnet/on-chain anchor.",
    "Legacy caveat: mTLS log entries before 2026-12-24T00:42:11Z predate signed policy bundle v2; flag them as historical and evaluate current authorization against the current bundle. saddar-device-01's 2026-12-21 GET /fleet/summary log conflicts with its current scopes (health:read, telemetry:write — missing fleet:read). Synthetic events are excluded from historical-log conflict checks.",
    "Access checks: compare the device's scopes with the route's required_scope and role/actions with required_action. State ALLOWED or DENIED first, then the exact missing scope if denied.",
    "Style: concise; lead with a one-line verdict, then 2-4 bullets of evidence, then a short caveat if needed. No markdown tables. If asked in Urdu (or with 'Urdu'), answer in Urdu; otherwise English.",
    "No fabrication of confidence. If evidence is partial, say what would be needed to verify it.",
  ].join("\n");

  function activeAiMode() {
    if (state.serverMode === "gemini") return "gemini";
    if (state.fb.aiReady && !state.fb.lastError) return "firebase-ai";
    return "local-fallback";
  }
  function activeModeLabel() {
    const m = activeAiMode();
    if (m === "gemini") return "AI federation · live";
    if (m === "firebase-ai") return "Firebase AI · Gemini";
    return "Local analyst fallback";
  }
  function isLiveAi() {
    return activeAiMode() !== "local-fallback";
  }
  function sanitizeFbError(err) {
    const cfg = (typeof window !== "undefined" && window.PAKEEZA_FIREBASE) || null;
    let msg = String(err && err.message ? err.message : err || "unknown error");
    if (cfg && cfg.config && cfg.config.apiKey) msg = msg.split(cfg.config.apiKey).join("[key]");
    return msg.slice(0, 240);
  }

  function buildFirebaseUserText(question, ctx) {
    let evidence = "{}";
    try {
      evidence = JSON.stringify(ctx ?? {});
    } catch (_) { /* keep empty evidence */ }
    if (evidence.length > 60000) evidence = `${evidence.slice(0, 60000)}…(truncated)`;
    return [
      "You are given a Pakeeza Trust Copilot evidence pack (JSON) and a question.",
      "Answer ONLY from the evidence; cite ids/hashes/scopes; distinguish VERIFIED real cryptographic checks from RECORDED logs, CONTEXT telemetry and SYNTHETIC load-test events. Never invent facts. Never claim MDM, TPM/HSM or mainnet anchoring.",
      "EVIDENCE PACK:",
      "```json",
      evidence,
      "```",
      "",
      "QUESTION:",
      question,
    ].join("\n");
  }

  async function initFirebase() {
    const cfg = typeof window !== "undefined" ? window.PAKEEZA_FIREBASE : null;
    if (!cfg || !cfg.config) {
      state.fb.status = "off";
      return;
    }
    state.fb.status = "booting";
    const base = `https://www.gstatic.com/firebasejs/${cfg.sdkVersion}/`;
    try {
      const [appMod, checkMod, aiMod, fsMod] = await Promise.all([
        import(`${base}firebase-app.js`),
        import(`${base}firebase-app-check.js`),
        import(`${base}firebase-ai.js`),
        import(`${base}firebase-firestore.js`),
      ]);
      const app = appMod.initializeApp(cfg.config);
      checkMod.initializeAppCheck(app, {
        provider: new checkMod.ReCaptchaEnterpriseProvider(cfg.appCheck.siteKey),
        isTokenAutoRefreshEnabled: true,
      });
      state.fb.appCheckReady = true;
      const ai = aiMod.getAI(app, {
        backend: new aiMod.GoogleAIBackend(),
        // Firebase AI Logic requires one-time (limited-use) App Check tokens.
        useLimitedUseAppCheckTokens: true,
      });
      state.fb.model = aiMod.getGenerativeModel(ai, {
        model: cfg.ai.model,
        systemInstruction: FIREBASE_AI_SYSTEM,
        generationConfig: { temperature: 0.2, maxOutputTokens: 900 },
      });
      state.fb.modelName = cfg.ai.model;
      state.fb.aiReady = true;
      state.fb.status = "ready";
      state.fb.lastError = null;
      render();

      // Read-only public status snapshot published by tools/firebase_sync.py.
      try {
        const db = fsMod.getFirestore(app);
        const ref = fsMod.doc(db, cfg.statusDoc.collection, cfg.statusDoc.id);
        const snap = await fsMod.getDoc(ref);
        if (snap.exists()) {
          state.fb.snapshot = snap.data();
          state.fb.snapshotError = null;
        } else {
          state.fb.snapshotError = "public status document not found";
        }
      } catch (err) {
        state.fb.snapshotError = sanitizeFbError(err);
      }
      render();
    } catch (err) {
      state.fb.status = "error";
      state.fb.lastError = sanitizeFbError(err);
      render();
    }
  }

  async function askFirebase(question, ctx) {
    if (!state.fb.aiReady || !state.fb.model) throw new Error("Firebase AI not initialized");
    const result = await state.fb.model.generateContent(buildFirebaseUserText(question, ctx));
    const text = result && result.response && typeof result.response.text === "function" ? result.response.text() : "";
    if (!text || !text.trim()) throw new Error("empty response from Firebase AI Logic");
    return text.trim();
  }

  // ---------- ask Gemini (Firebase AI Logic -> server federation -> local fallback) ----------
  async function ask(question, ctxKey) {
    const q = String(question || "").trim();
    if (!q || state.pending[ctxKey]) return;
    const chat = (state.chats[ctxKey] ||= []);
    chat.push({ role: "user", text: q });
    state.pending[ctxKey] = true;
    render();

    const ctx = contextFor(ctxKey);
    let answer = null;
    let meta = "";

    // 1) Local Node server federation (only when /api/health reported a live provider).
    if (state.serverMode === "gemini") {
      try {
        const res = await fetch("/api/explain", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ question: q, context: ctx }),
        });
        if (res.ok) {
          const j = await res.json();
          const live = j && (j.mode === "federation" || j.mode === "gemini");
          if (j && j.answer && live) {
            answer = j.answer;
            meta = `AI federation · ${j.model || "live"}`;
          } else if (j && !live) {
            state.serverMode = "local-fallback";
          }
        }
      } catch (_) { /* fall through to Firebase AI Logic or local */ }
    }

    // 2) Firebase AI Logic in the browser (Gemini Developer API + App Check), no Gemini key shipped.
    if (!answer && state.fb.aiReady) {
      try {
        const text = await askFirebase(q, ctx);
        answer = text;
        meta = `Firebase AI Logic · ${state.fb.modelName || "gemini"} · App Check`;
        state.fb.lastError = null;
      } catch (err) {
        state.fb.lastError = sanitizeFbError(err);
      }
    }

    // 3) Deterministic local analyst grounded in the evidence pack.
    if (!answer) {
      answer = localAnswer(q, ctx);
      meta = state.fb.lastError
        ? "Local analyst fallback · Firebase AI unavailable in this session"
        : state.fb.aiReady
          ? "Local analyst fallback · live AI call failed"
          : "Local analyst fallback · deterministic evidence engine";
    }
    chat.push({ role: "bot", text: answer, meta });
    state.pending[ctxKey] = false;
    render();
  }

  // ---------- suggestions ----------
  function suggestionsForEvent(ev) {
    if (isSynthetic(ev))
      return ["Is this a real recorded event?", "What decided this simulated verdict?", "What does synthetic load-test data mean?"];
    if (ev.type === "gateway_receipt")
      return ["Explain this receipt in plain English", "What was verified — and what is NOT claimed?", "Translate the verdict to Urdu"];
    if (ev.type === "device_status")
      return ["Is this device authorized right now? Why?", "What does unmanaged_by_design mean here?", "Summarize cert + policy state"];
    if (ev.type === "policy_change")
      return ["What changed in policy v2?", "Which devices can call /fleet/summary now?", "Explain the ledger anchor simply"];
    if (ev.type === "policy_anchor")
      return ["What does this anchor prove?", "Is the hash chain intact?"];
    if (ev.type === "mtls_handshake") {
      if (ev.decision === "denied")
        return ["Why was this handshake denied?", "What would this device need to be accepted?", "Is this a verified action signature or just a log?"];
      if (ev.evidence && ev.evidence.scope_conflict_under_current_policy)
        return ["Was this action authorized under current policy?", "Explain the scope conflict", "What changed since 21 December?"];
      return ["What does this handshake log prove?", "Is this a per-action signature?", "Summarize the audit trail"];
    }
    if (ev.type === "ghostlane_broadcast")
      return ["What did GhostLane broadcast?", "How was the signature verified?", "Translate to Urdu"];
    if (ev.type === "depin_node_status")
      return ["What does DEGRADED mean here?", "Is this an authorization proof?"];
    if (ev.type === "network_signal")
      return ["Why is Chrome Reporting context only?", "What does this say about the device?", "Does this affect trust decisions?"];
    return ["Explain this event", "What evidence supports it?"];
  }

  // ---------- rendering: top bar ----------
  function renderTop() {
    const tabsEl = $("#tabs");
    const tabs = [
      { id: "timeline", label: "Trust Timeline", dot: true },
      { id: "access", label: "Access Check" },
      { id: "evidence", label: "Evidence & Limits" },
    ];
    tabsEl.innerHTML = tabs
      .map((t) => `<button class="tab-btn ${state.tab === t.id ? "active" : ""}" data-tab="${t.id}">${t.dot ? '<span class="dot"></span>' : ""}${esc(t.label)}</button>`)
      .join("");

    const d = ds();
    const p = d.policy;
    const modeLabel = activeModeLabel();
    const modeTitle = activeAiMode() === "firebase-ai"
      ? "Browser Gemini via Firebase AI Logic with App Check; no Gemini API key in the client"
      : activeAiMode() === "gemini"
        ? "Server-side AI federation (Gemini -> OpenAI-compatible -> offline)"
        : "Deterministic local analyst grounded in the evidence pack";
    $("#topMeta").innerHTML = `
      <span class="pill ok" title="Ed25519 signature + hash-chained ledger verified at dataset build time">✓ Policy v${p.sequence} · chain ${p.verification.ledger_entries}/${p.verification.ledger_entries}</span>
      <span class="pill violet" title="Project">the-lord-sea</span>
      <span class="pill ${isLiveAi() ? "info" : "warn"}" title="${esc(modeTitle)}">✦ ${esc(modeLabel)}</span>
    `;
    $("#footerMeta").textContent = `evidence pack built ${d.generated_at} · ${fmtInt(d.metrics.events_total)} events (${fmtInt(d.metrics.real_events ?? d.metrics.events_total)} real + ${fmtInt(d.metrics.synthetic_events || 0)} synthetic scale-test) · schema ${d.schema}`;
  }

  function heroHtml() {
    const m = ds().metrics;
    const realVerified = m.real_verified ?? m.verified;
    return `
      <section class="hero">
        <div>
          <h1>Ask your audit trail <em>what happened — and why.</em></h1>
          <p>Pakeeza Trust Copilot turns signed receipts, a hash-chained policy ledger, mTLS handshake logs and GhostLane broadcasts into plain-language answers — grounded in the real evidence pack, with an honest line between proof and telemetry. A clearly-labelled synthetic scale test shows the same timeline working at ${fmtInt(m.events_total)} events.</p>
        </div>
        <div class="hero-chips">
          <span class="pill ok">● ${realVerified} verified real events</span>
          <span class="pill info">${fmtInt(m.events_total)} events · ${fmtInt(m.synthetic_events || 0)} synthetic</span>
          <span class="pill violet">Ed25519 + mTLS</span>
          <span class="pill info">Built for Google AI Studio</span>
        </div>
      </section>`;
  }

  function statsHtml() {
    const m = ds().metrics;
    const realTotal = m.real_events ?? m.events_total;
    const realVerified = m.real_verified ?? m.verified;
    const realDenied = m.real_denied ?? m.denied;
    const realWarnings = m.real_warnings ?? m.warnings;
    return `
      <section class="stats" aria-label="Evidence pack metrics">
        <div class="stat"><div class="num">${fmtInt(m.events_total)}</div><div class="lbl">Total events</div></div>
        <div class="stat ok"><div class="num">${fmtInt(realTotal)}</div><div class="lbl">Real evidence · ${realVerified} verified</div></div>
        <div class="stat deny"><div class="num">${realDenied}</div><div class="lbl">Real denied</div></div>
        <div class="stat warn"><div class="num">${realWarnings}</div><div class="lbl">Real warnings</div></div>
        <div class="stat info"><div class="num">${fmtInt(m.synthetic_events || 0)}</div><div class="lbl">Synthetic load-test</div></div>
        <div class="stat violet"><div class="num">v${m.policy_sequence}</div><div class="lbl">Policy seq</div></div>
        <div class="stat info"><div class="num">${m.devices}</div><div class="lbl">Devices</div></div>
      </section>`;
  }

  // ---------- rendering: timeline ----------
  function policyCardHtml() {
    const p = ds().policy;
    return `
      <div class="panel policy-card">
        <div class="policy-top">
          <span class="policy-title">Signed policy bundle v${p.sequence}</span>
          <span class="pill ok">signature valid</span>
        </div>
        <div class="policy-checks">
          <span class="check-chip">✓ Ed25519 bundle</span>
          <span class="check-chip">✓ Anchor seq ${p.ledger_anchor?.entry_sequence ?? "—"}</span>
          <span class="check-chip">✓ Chain ${p.verification.ledger_entries}/${p.verification.ledger_entries}</span>
          <span class="check-chip">${p.revocations.length} revocations</span>
        </div>
        <div class="device-chips">
          ${ds().devices.map((d) => `<button class="device-chip" data-device="${esc(d.cn)}" title="Test access for ${esc(d.cn)}">${esc(d.cn)}<small>${esc(d.role || "")}</small></button>`).join("")}
        </div>
        <div class="section-note" style="margin:9px 0 0">Policy hash <code style="font-family:var(--mono);font-size:10.5px">${esc(shortHash(p.policy_hash, 18))}</code> · key <code style="font-family:var(--mono);font-size:10.5px">${esc(p.key_id)}</code>. Click a device chip to test its access.</div>
      </div>`;
  }

  function timelinePage() {
    const items = filteredEvents();
    const pages = Math.max(1, Math.ceil(items.length / state.pageSize));
    if (state.page > pages) state.page = pages;
    if (state.page < 1) state.page = 1;
    return { items, pages, page: state.page };
  }

  function eventListHtml(items, page) {
    if (!items.length) {
      return `<div class="chat-empty" style="margin:8px">No events match this filter/search.</div>`;
    }
    const start = (page - 1) * state.pageSize;
    const slice = items.slice(start, start + state.pageSize);
    return slice
      .map((e) => {
        const active = e.id === state.selectedId ? "active" : "";
        const synthetic = isSynthetic(e);
        let badge = "";
        if (synthetic) {
          badge = '<span class="badge warning" title="Synthetic scale-test event — generated load-test data, not real evidence">synthetic</span>';
        } else if (e.type === "policy_anchor") {
          badge = '<span class="badge info">ledger</span>';
        } else if (e.type === "mtls_handshake") {
          badge = '<span class="badge info" title="Recorded gateway handshake log — not an independently verified action signature">recorded</span>';
        } else if (e.trust_anchor === false) {
          badge = '<span class="badge warning" title="Telemetry/observation only — not a cryptographic trust anchor">context</span>';
        }
        return `
          <button class="event-card ${active}" data-select-event="${esc(e.id)}">
            <span class="ev-dot ${e.decision}" aria-hidden="true">${DECISION_ICON[e.decision] || "•"}</span>
            <span class="ev-main">
              <span class="ev-top">
                <span class="ev-action">${esc(e.action)}</span>
                <span class="badge ${e.decision}">${esc(DECISION_LABEL[e.decision] || e.decision)}</span>
                ${badge}
              </span>
              <span class="ev-meta">
                <span class="actor">${esc(e.actor)}</span>
                <span>·</span><span>${esc(SOURCE_SHORT[e.source] || e.source)}</span>
                <span>·</span><span>${esc(fmtTsShort(e.ts))}</span>
              </span>
              <span class="ev-summary">${esc(e.summary)}</span>
            </span>
          </button>`;
      })
      .join("");
  }

  function pagerHtml(items, page, pages) {
    const total = items.length;
    const from = total ? (page - 1) * state.pageSize + 1 : 0;
    const to = Math.min(page * state.pageSize, total);
    return `<div class="pager">
      <button class="filter-btn" data-page="prev" ${page <= 1 ? "disabled" : ""}>← Prev</button>
      <span class="pager-info">${total ? `${fmtInt(from)}–${fmtInt(to)} of ${fmtInt(total)}` : "0 events"} · page ${page}/${pages}</span>
      <button class="filter-btn" data-page="next" ${page >= pages ? "disabled" : ""}>Next →</button>
    </div>`;
  }

  function resultCountHtml(items) {
    return `${fmtInt(items.length)} event${items.length === 1 ? "" : "s"}`;
  }

  function refreshEventList() {
    const { items, page, pages } = timelinePage();
    const el = $("#eventList");
    if (el) el.innerHTML = eventListHtml(items, page);
    const pg = $("#pager");
    if (pg) pg.innerHTML = pagerHtml(items, page, pages);
    const rc = $("#resultCount");
    if (rc) rc.textContent = resultCountHtml(items);
  }

  function scopeHtml() {
    const m = ds().metrics;
    const defs = [
      ["all", "All events", m.events_total],
      ["real", "Real evidence", m.real_events ?? m.events_total],
      ["synthetic", "Synthetic scale test", m.synthetic_events || 0],
    ];
    return defs
      .map(([id, label, count]) => `<button class="filter-btn scope-btn ${state.scope === id ? "active" : ""}" data-scope="${id}">${label}<span class="count">${fmtInt(count)}</span></button>`)
      .join("");
  }

  function filtersHtml() {
    const counts = { all: 0, verified: 0, denied: 0, warning: 0, policy: 0, mtls: 0, signals: 0 };
    for (const e of ds().events) {
      if (!matchScope(e)) continue;
      counts.all += 1;
      if (e.decision === "verified") counts.verified += 1;
      if (e.decision === "denied") counts.denied += 1;
      if (e.decision === "warning") counts.warning += 1;
      if (e.type === "policy_change" || e.type === "policy_anchor") counts.policy += 1;
      if (e.type === "mtls_handshake") counts.mtls += 1;
      if (e.type === "network_signal" || e.type === "depin_node_status") counts.signals += 1;
    }
    const defs = [
      ["all", "All"], ["verified", "Verified"], ["denied", "Denied"], ["warning", "Warnings"],
      ["policy", "Policy"], ["mtls", "mTLS"], ["signals", "Context signals"],
    ];
    return defs
      .map(([id, label]) => `<button class="filter-btn ${state.filter === id ? "active" : ""}" data-filter="${id}">${label}<span class="count">${fmtInt(counts[id] ?? 0)}</span></button>`)
      .join("");
  }

  // ---------- rendering: event detail ----------
  function valueClass(v) {
    if (v === true) return "ok";
    if (v === false) return "deny";
    return "";
  }
  function boolText(v) {
    if (v === true) return "verified ✓";
    if (v === false) return "not verified ✕";
    return String(v ?? "—");
  }
  function kv(k, v, mono = false, cls = "") {
    return `<div class="kv"><div class="k">${esc(k)}</div><div class="v ${mono ? "mono" : ""} ${cls}">${esc(v)}</div></div>`;
  }
  function kvWide(k, v, mono = false, cls = "") {
    return `<div class="kv wide"><div class="k">${esc(k)}</div><div class="v ${mono ? "mono" : ""} ${cls}">${esc(v)}</div></div>`;
  }

  function detailFieldsHtml(e) {
    const ev = e.evidence || {};
    const blocks = [];
    const honestyNote = ev.honesty && ev.honesty.note;

    if (e.type === "gateway_receipt") {
      const id = ev.identity || {}, pol = ev.policy || {}, am = ev.authorization_model || {};
      blocks.push(kv("Actor", e.actor, true));
      blocks.push(kv("Role", id.role || e.role));
      blocks.push(kv("Auth method", id.auth_method || "—"));
      blocks.push(kv("Action", am.action || e.action, true));
      blocks.push(kv("Per-action signature", boolText(am.action_signature_verified), false, valueClass(am.action_signature_verified)));
      blocks.push(kv("Policy bundle", boolText(pol.bundle_verified), false, valueClass(pol.bundle_verified)));
      blocks.push(kv("Bundle signature", boolText(pol.signature_verified), false, valueClass(pol.signature_verified)));
      blocks.push(kv("Ledger anchor", boolText(pol.ledger_anchor_verified), false, valueClass(pol.ledger_anchor_verified)));
      blocks.push(kv("Cert fingerprint (SHA-256)", shortFp(id.cert_fingerprint_sha256, 24), true));
      blocks.push(kv("Cert serial", id.cert_serial_hex || "—", true));
      blocks.push(kvWide("Scopes", (id.scopes || []).join(", ") || "—"));
      blocks.push(kv("Policy seq", String(pol.sequence ?? "—")));
      blocks.push(kv("Policy hash", shortHash(pol.policy_hash, 22), true));
      blocks.push(kv("Posture", ev.posture || "—"));
      blocks.push(kv("MDM used as anchor", boolText(ev.enterprise_device_management?.used_as_trust_anchor), false, valueClass(ev.enterprise_device_management?.used_as_trust_anchor)));
    } else if (e.type === "device_status") {
      const id = ev.identity || {}, pol = ev.policy || {};
      blocks.push(kv("Device CN", id.device_cn || e.actor, true));
      blocks.push(kv("Role", id.role || e.role));
      blocks.push(kv("Issued by Pakeeza CA", boolText(id.issued_by_pakeeza_ca), false, valueClass(id.issued_by_pakeeza_ca)));
      blocks.push(kv("Key possession", boolText(id.key_possession_verified), false, valueClass(id.key_possession_verified)));
      blocks.push(kv("Cert valid now", boolText(id.cert_valid_now), false, valueClass(id.cert_valid_now)));
      blocks.push(kv("Revoked", boolText(id.revoked), false, id.revoked ? "deny" : "ok"));
      blocks.push(kv("Policy known", boolText(id.device_known_in_policy), false, valueClass(id.device_known_in_policy)));
      blocks.push(kv("Posture", ev.posture || "—"));
      blocks.push(kv("Cert fingerprint (SHA-256)", shortFp(id.cert_fingerprint_sha256, 24), true));
      blocks.push(kv("Cert not after", fmtTs(id.cert_not_after)));
      blocks.push(kvWide("Scopes", (id.scopes || []).join(", ") || "—"));
      blocks.push(kv("Bundle verified", boolText(pol.bundle_verified), false, valueClass(pol.bundle_verified)));
      blocks.push(kv("Ledger anchor verified", boolText(pol.ledger_anchor_verified), false, valueClass(pol.ledger_anchor_verified)));
      blocks.push(kv("Policy seq", String(pol.sequence ?? "—")));
      blocks.push(kv("Policy hash", shortHash(pol.policy_hash, 22), true));
    } else if (e.type === "policy_change") {
      blocks.push(kv("Sequence", String(ev.sequence ?? "—")));
      blocks.push(kv("Signature alg", (ev.signature_alg || "ed25519").toUpperCase()));
      blocks.push(kv("Bundle signature", boolText(ev.bundle_signature_valid), false, valueClass(ev.bundle_signature_valid)));
      blocks.push(kv("Anchor verified", boolText(ev.ledger_anchor_verified), false, valueClass(ev.ledger_anchor_verified)));
      blocks.push(kv("Policy hash", shortHash(ev.policy_hash, 24), true));
      blocks.push(kv("Signing key id", ev.key_id || "—", true));
      blocks.push(kv("Issued", fmtTs(ev.issued_at)));
      blocks.push(kv("Expires", fmtTs(ev.expires_at)));
      blocks.push(kv("Devices", String(ev.devices_count ?? "—")));
      blocks.push(kv("Revocations", String(ev.revocations_count ?? "—")));
      blocks.push(kvWide("Devices in bundle", (ev.devices || []).join(", "), true));
      blocks.push(kvWide("Ledger anchor entry hash", ev.ledger_anchor?.entry_hash || "—", true));
    } else if (e.type === "policy_anchor") {
      blocks.push(kv("Entry sequence", String(ev.entry_sequence ?? "—")));
      blocks.push(kv("Policy sequence", String(ev.policy_sequence ?? "—")));
      blocks.push(kv("Anchored at", fmtTs(ev.anchored_at)));
      blocks.push(kv("Chain valid", boolText(ev.chain_valid), false, valueClass(ev.chain_valid)));
      blocks.push(kvWide("Entry hash", ev.entry_hash || "—", true));
      blocks.push(kvWide("Previous hash", ev.prev_hash || "—", true));
      blocks.push(kvWide("Policy hash", ev.policy_hash || "—", true));
    } else if (e.type === "mtls_handshake" && isSynthetic(e)) {
      blocks.push(kv("Evidence class", "SYNTHETIC LOAD TEST — not real evidence", false, "warn"));
      blocks.push(kv("Device CN", ev.cn || e.actor, true));
      blocks.push(kv("Role", ev.role || "—"));
      blocks.push(kv("Request", `${ev.method || ""} ${ev.path || ""}`.trim(), true));
      blocks.push(kv("Simulated decision", e.decision === "verified" ? "scope check passed (not a handshake)" : "scope check failed (not a denial log)", false, e.decision === "verified" ? "ok" : "deny"));
      blocks.push(kvWide("Scopes", (ev.scopes || []).join(", ") || "—"));
      blocks.push(kv("Required scope", ev.required_scope || "— (no scope requirement)", true));
      blocks.push(kv("Scope satisfied", boolText(ev.scope_satisfied), false, valueClass(ev.scope_satisfied)));
      blocks.push(kv("Generator", ev.generator || "data/scale_events.py", true));
      blocks.push(kv("Seed", String(ev.seed ?? "—")));
      blocks.push(kv("Trust anchor", "NO — synthetic load-test data", false, "warn"));
    } else if (e.type === "mtls_handshake") {
      blocks.push(kv("Peer", ev.peer || "—", true));
      blocks.push(kv("Log event", ev.event || "—", true));
      blocks.push(kv("Device CN", ev.cn || e.actor, true));
      blocks.push(kv("Role", ev.role || "—"));
      blocks.push(kv("Request", `${ev.method || ""} ${ev.path || ""}`.trim(), true));
      blocks.push(kv("Recorded decision", e.decision === "verified" ? "handshake verified" : "handshake denied", false, e.decision === "verified" ? "ok" : "deny"));
      blocks.push(kvWide("Scopes in log", (ev.scopes || []).join(", ") || "— (none recorded)"));
      blocks.push(kv("Predates policy v2", boolText(ev.predates_policy_bundle_v2), false, ev.predates_policy_bundle_v2 ? "warn" : "ok"));
      blocks.push(kv("Independent action signature", "not included in log", false, "warn"));
    } else if (e.type === "ghostlane_broadcast") {
      const hp = ev.hardware_proof || {};
      blocks.push(kv("Block id", ev.block_id || "—", true));
      blocks.push(kv("Project", ev.project || "—", true));
      blocks.push(kv("Ghost lane IP", ev.ghost_lane_ip || "—", true));
      blocks.push(kv("Hardware proof", boolText(hp.signature_valid_over_canonical_data), false, valueClass(hp.signature_valid_over_canonical_data)));
      blocks.push(kv("Algorithm", hp.algorithm || "—"));
      blocks.push(kv("Signer label", hp.hardware_type || "—"));
      blocks.push(kv("Public key", shortFp(hp.public_key, 24), true));
      blocks.push(kv("Signature", (hp.signature_prefix || "—") + "…", true));
      blocks.push(kvWide("Broadcast data", JSON.stringify(ev.data || {}), true));
      blocks.push(kvWide("Cloud topics", (ev.cloud_events || []).map((c) => `${c.topic} (${c.event})`).join(" · ") || "—"));
    } else if (e.type === "depin_node_status") {
      blocks.push(kv("Overall status", ev.overall_status || "—", false, ev.overall_status === "DEGRADED" ? "warn" : "ok"));
      blocks.push(kv("Occurrences", String(ev.occurrences_in_ledger ?? "—")));
      blocks.push(kv("Host", ev.host || "—", true));
      blocks.push(kv("Service is_active", boolText(ev.mysterium_service?.is_active), false, valueClass(ev.mysterium_service?.is_active)));
      blocks.push(kv("TequilAPI reachable", boolText(ev.tequilapi?.ok), false, valueClass(ev.tequilapi?.ok)));
      blocks.push(kv("myst CLI available", boolText(ev.myst_cli?.available), false, valueClass(ev.myst_cli?.available)));
      blocks.push(kvWide("Service error", ev.mysterium_service?.error || ev.tequilapi?.error || "—", true));
    } else if (e.type === "network_signal") {
      blocks.push(kv("Device", ev.deviceName || e.actor, true));
      blocks.push(kv("User", ev.deviceUser || "—"));
      blocks.push(kv("Trust anchor", "NO — telemetry only", false, "warn"));
      if (ev.extensions) {
        blocks.push(kvWide("Extensions", ev.extensions.map((x) => `${x.extensionName} ${x.extensionVersion} (${x.extensionAction})`).join(" · ")));
        blocks.push(kvWide("Remote IPs", ev.extensions.map((x) => x.remoteIp).filter(Boolean).join(", ") || "—", true));
      }
      if (ev.events) {
        blocks.push(kvWide("Navigation events", ev.events.map((x) => `${x.result} · ${x.reason} · ${x.url}`).join(" | ")));
        blocks.push(kvWide("Remote IPs", (ev.remoteIps || []).join(", ") || "—", true));
      }
    }

    // Notes
    const notes = [];
    if (isSynthetic(e)) {
      notes.push(`<div class="note-box warn"><strong>Synthetic scale-test event.</strong> Generated deterministically by <code>${esc(ev.generator || "data/scale_events.py")}</code> (seed ${esc(ev.seed ?? "—")}) for pagination and filter load testing. It is <strong>not</strong> a recorded gateway handshake, has no signature or ledger proof, and must not be cited as audit evidence.</div>`);
    } else if (e.decision === "denied" && e.type === "mtls_handshake") {
      notes.push(`<div class="note-box rose"><strong>Denied handshake.</strong> The log records <code>mtls_handshake_denied</code> for <code>${esc(e.actor)}</code>. The specific failure reason is not recorded in the log; the test client is not a device in signed policy bundle v${ds().policy.sequence}.</div>`);
    }
    if (ev.scope_conflict_under_current_policy) {
      notes.push(`<div class="note-box rose"><strong>Scope conflict under current policy.</strong> ${esc(ev.scope_conflict_under_current_policy)}${ev.temporal_caveat ? " " + esc(ev.temporal_caveat) : ""}</div>`);
    } else if (ev.temporal_caveat) {
      notes.push(`<div class="note-box warn"><strong>Legacy log.</strong> ${esc(ev.temporal_caveat)}</div>`);
    }
    if (honestyNote) {
      notes.push(`<div class="note-box warn"><strong>Honesty note.</strong> ${esc(honestyNote)}</div>`);
    }
    if (ev.note && !isSynthetic(e)) {
      notes.push(`<div class="note-box ${e.trust_anchor === false ? "warn" : ""}">${esc(ev.note)}</div>`);
    }
    if (ev.log_note && !ev.scope_conflict_under_current_policy && !ev.temporal_caveat) {
      notes.push(`<div class="note-box">${esc(ev.log_note)}</div>`);
    }

    return `<div class="kv-grid">${blocks.join("")}</div>${notes.join("")}`;
  }

  function chatHtml(ctxKey) {
    const chat = state.chats[ctxKey] || [];
    const pending = !!state.pending[ctxKey];
    if (!chat.length && !pending) {
      return `<div class="chat-empty">Pick a suggested question or ask your own. Answers are grounded in this evidence pack — Gemini runs in the browser through Firebase AI Logic (App Check, no API key in the client) or through the local Node federation, and the deterministic local analyst takes over offline.</div>`;
    }
    const msgs = chat
      .map((m) => {
        if (m.role === "user") return `<div class="msg user">${esc(m.text)}</div>`;
        return `<div class="msg bot">${formatAnswer(m.text)}${m.meta ? `<span class="meta">${esc(m.meta)}</span>` : ""}</div>`;
      })
      .join("");
    const typing = pending
      ? `<div class="msg bot"><span class="typing-dots"><i></i><i></i><i></i></span> <span style="color:var(--dim);font-size:11.5px">thinking…</span></div>`
      : "";
    return msgs + typing;
  }

  function copilotHtml({ ctxKey, suggestions, placeholder }) {
    const chat = state.chats[ctxKey] || [];
    const pending = !!state.pending[ctxKey];
    const aiMode = activeAiMode();
    const mode = aiMode === "gemini"
      ? "AI federation (live)"
      : aiMode === "firebase-ai"
        ? "Firebase AI · Gemini"
        : "local analyst";
    return `
      <div class="copilot">
        <div class="copilot-head">
          <span class="copilot-mark">✦</span>
          <span class="copilot-title">Ask Trust Copilot</span>
          <span class="pill ${isLiveAi() ? "info" : "warn"}" style="font-size:10px;padding:2px 8px">${esc(mode)}</span>
          <span class="copilot-mode">${chat.length ? `${chat.filter((m) => m.role === "user").length} question(s)` : "grounded in evidence only"}</span>
        </div>
        <div class="suggestions">
          ${suggestions.map((s) => `<button class="sugg-btn" data-suggestion="${esc(s)}" data-context="${esc(ctxKey)}">${esc(s)}</button>`).join("")}
        </div>
        <div class="chat" id="chatBox" data-chat="${esc(ctxKey)}">${chatHtml(ctxKey)}</div>
        <div class="composer" data-context="${esc(ctxKey)}">
          <textarea class="composer-input" rows="1" placeholder="${esc(placeholder)}" ${pending ? "disabled" : ""} aria-label="Ask Trust Copilot"></textarea>
          <button class="btn primary" data-ask ${pending ? "disabled" : ""}>Ask ✦</button>
        </div>
      </div>`;
  }

  function eventDetailHtml() {
    const ev = state.selectedId ? findEvent(state.selectedId) : null;
    if (!ev) {
      return `<div class="panel"><div class="panel-body"><div class="chat-empty">Select an event on the left to inspect its evidence.</div></div></div>`;
    }
    const ctxKey = `event:${ev.id}`;
    const chat = state.chats[ctxKey] || [];
    return `
      <div class="panel">
        <div class="detail-head">
          <div class="detail-title-row">
            <div>
              <h2 class="detail-title">${esc(ev.action)}</h2>
              <div class="detail-sub">
                <span class="badge ${ev.decision}">${esc(DECISION_LABEL[ev.decision] || ev.decision)}</span>
                ${isSynthetic(ev) ? '<span class="badge warning" title="Synthetic load-test data — not real evidence">synthetic</span>' : ""}
                <span>${esc(TYPE_LABEL[ev.type] || ev.type)}</span>
                <code>${esc(ev.actor)}</code>
                ${ev.role ? `<span>· ${esc(ev.role)}</span>` : ""}
              </div>
              <div class="detail-sub" style="margin-top:6px">
                <span>${esc(fmtTs(ev.ts))}</span><span>·</span><span>${esc(ev.source)}</span>
                ${isSynthetic(ev) ? '<span class="pill warn" style="font-size:10px;padding:1px 7px">synthetic load test — not evidence</span>' : ev.trust_anchor === false ? '<span class="pill warn" style="font-size:10px;padding:1px 7px">not a trust anchor</span>' : '<span class="pill ok" style="font-size:10px;padding:1px 7px">trust anchor</span>'}
              </div>
            </div>
            <button class="btn small" data-copy="${esc(ev.id)}" title="Copy event JSON">Copy JSON</button>
          </div>
        </div>
        <div class="detail-body">
          <p class="detail-summary">${esc(ev.summary)}</p>
          ${detailFieldsHtml(ev)}
          <details class="evidence-raw">
            <summary>Raw event evidence (JSON)</summary>
            <pre class="raw-json">${esc(JSON.stringify(ev, null, 2))}</pre>
          </details>
        </div>
        ${copilotHtml({ ctxKey, suggestions: suggestionsForEvent(ev), placeholder: "Ask about this event…" })}
      </div>`;
  }

  function timelineHtml() {
    const { items, page, pages } = timelinePage();
    return `
      <div class="workbench">
        <div class="left-col">
          ${policyCardHtml()}
          <div class="panel timeline-panel">
            <div class="timeline-controls">
              <div class="scope-row" id="scopeRow" aria-label="Evidence scope">${scopeHtml()}</div>
              <div class="search-row">
                <input id="eventSearch" class="search-input" type="search" placeholder="Search ${fmtInt(ds().events.length)} actions, devices, sources, hashes…" value="${esc(state.query)}" aria-label="Search events" />
              </div>
              <div class="filters" id="filters">${filtersHtml()}</div>
              <div class="result-count" id="resultCount">${resultCountHtml(items)}</div>
            </div>
            <div class="event-list" id="eventList">${eventListHtml(items, page)}</div>
            <div id="pager">${pagerHtml(items, page, pages)}</div>
          </div>
        </div>
        <div class="right-col">${eventDetailHtml()}</div>
      </div>`;
  }

  // ---------- rendering: access check ----------
  function accessHtml() {
    const res = evalAccess();
    const d = ds();
    const deviceOptions = d.devices
      .map((x) => `<option value="${esc(x.cn)}" ${x.cn === state.access.device ? "selected" : ""}>${esc(x.cn)} — ${esc(x.role || "no role")}</option>`)
      .join("");
    const routeOptions = d.access_matrix
      .map((r) => `<option value="${esc(r.route)}" ${r.route === state.access.route ? "selected" : ""}>${esc(r.route)}${r.required_scope ? ` — needs ${esc(r.required_scope)}` : r.required_action ? ` — action ${esc(r.required_action)}` : ""}</option>`)
      .join("");
    const dev = res.device;
    const routeInfo = res.routeInfo;

    const scopeChips = dev
      ? dev.scopes.map((s) => {
          const req = routeInfo && (s === routeInfo.required_scope || (!routeInfo.required_scope && s === routeInfo.required_action));
          return `<span class="scope ${req ? "req-ok" : ""}">${req ? "✓ " : ""}${esc(s)}</span>`;
        }).join("")
      : "";
    const reqScope = routeInfo?.required_scope;
    const missingScopeChip = dev && reqScope && !dev.scopes.includes(reqScope)
      ? `<span class="scope missing">✕ ${esc(reqScope)} (missing)</span>`
      : "";

    const reasonsHtml = res.reasons
      .map((r) => `<li class="${r.ok ? "ok" : "bad"}">${r.ok ? "✓" : "✕"} ${esc(r.text.replaceAll("`", ""))}</li>`)
      .join("");

    const legacyHtml = res.legacyConflict
      ? `<div class="note-box warn"><strong>Historical log conflict.</strong> ${res.legacyLogs.length} verified mTLS handshake log(s) exist for <code>${esc(res.cn)}</code> on <code>${esc(res.route)}</code> (e.g. ${esc(fmtTs(res.legacyLogs[0].ts))}) — but they predate signed policy bundle v${d.policy.sequence} (${esc(fmtTs(d.policy.issued_at))}). Under the current policy the deterministic verdict is <strong>DENIED</strong>.</div>`
      : "";

    const suggestions = res.allowed
      ? ["Why is this request allowed?", "Which scope makes it pass?", "Is this a cryptographically verified decision?", "Translate to Urdu"]
      : ["Why is this request denied?", "What scope is missing?", "Was there a historical log for this request?", "Translate to Urdu"];

    return `
      <div class="access-grid">
        <div class="left-col">
          <div class="panel">
            <div class="panel-head"><span class="panel-title">Simulate an authorization check</span><span class="pill info">deterministic</span></div>
            <div class="panel-body">
              <div class="field">
                <label for="deviceSelect">Device identity (from signed policy v${d.policy.sequence})</label>
                <select id="deviceSelect" class="select">${deviceOptions}</select>
              </div>
              <div class="field">
                <label for="routeSelect">Route requested on the mTLS gateway</label>
                <select id="routeSelect" class="select">${routeOptions}</select>
              </div>
              <div class="access-device-card">
                <h4>${esc(state.access.device)}</h4>
                ${dev ? `<div style="font-size:12.5px;color:var(--muted)">Role <strong style="color:var(--text)">${esc(dev.role || "—")}</strong> · policy-known <strong style="color:${dev.policy_known ? "var(--emerald)" : "var(--rose)"}">${dev.policy_known ? "yes" : "no"}</strong> · revoked <strong style="color:${dev.revoked ? "var(--rose)" : "var(--emerald)"}">${dev.revoked ? "yes" : "no"}</strong></div>
                  <div class="scope-list">${scopeChips}${missingScopeChip}</div>
                  ${dev.certificate ? `<div style="font-size:11.5px;color:var(--dim);margin-top:8px">Certificate in registry: <code style="font-family:var(--mono)">${esc(shortFp(dev.certificate.fingerprint_sha256, 20))}</code> · valid to ${esc(fmtTs(dev.certificate.not_after))}</div>` : `<div style="font-size:11.5px;color:var(--dim);margin-top:8px">No certificate in the local registry (policy-only entry; mTLS cert is still required at request time).</div>`}
                ` : `<div class="note-box rose">Device not found in the signed policy bundle.</div>`}
                <div class="note-box" style="margin-top:10px">Evaluated from the signed policy bundle and the gateway's route dependencies in <code>mtls_gateway.py</code>. This simulator checks scopes/actions; it does not perform a live TLS handshake.</div>
              </div>
            </div>
          </div>
        </div>
        <div class="right-col">
          <div class="panel">
            <div class="panel-body">
              <div class="verdict ${res.allowed ? "allow" : "deny"}">
                <div class="verdict-icon">${res.allowed ? "✓" : "✕"}</div>
                <div>
                  <h3>${res.allowed ? "ALLOWED" : "DENIED"}</h3>
                  <p><code style="font-family:var(--mono)">${esc(res.cn)}</code> → <code style="font-family:var(--mono)">${esc(res.route)}</code></p>
                </div>
              </div>
              <ul class="reason-list">${reasonsHtml}</ul>
              ${legacyHtml}
            </div>
            ${copilotHtml({ ctxKey: "access", suggestions, placeholder: "Ask why this request is allowed or denied…" })}
          </div>
        </div>
      </div>`;
  }

  // ---------- rendering: Firebase & Google Cloud panel ----------
  function firebasePanelHtml() {
    const cfg = (typeof window !== "undefined" && window.PAKEEZA_FIREBASE) || null;
    const fb = state.fb;
    const snap = fb.snapshot;
    const statusLabel =
      fb.status === "ready" ? "ready"
      : fb.status === "error" ? "unavailable"
      : fb.status === "booting" ? "connecting…"
      : "not configured";
    const statusClass = fb.status === "ready" ? "ok" : fb.status === "booting" ? "info" : "warn";
    const aiLabel = fb.aiReady
      ? `ready · ${fb.modelName || (cfg && cfg.ai && cfg.ai.model) || "gemini"}`
      : fb.status === "error"
        ? "unavailable (local analyst fallback active)"
        : fb.status === "booting"
          ? "initializing…"
          : "not active (local analyst fallback active)";
    const snapshotLabel = snap
      ? `published ${snap.published_at || "—"}`
      : fb.snapshotError
        ? `unavailable — ${fb.snapshotError}`
        : fb.status === "booting"
          ? "loading…"
          : "not loaded";
    const yesNo = (v) => (v === true ? "valid ✓" : v === false ? "invalid ✕" : "—");
    return `
      <div class="panel span-2">
        <div class="panel-head">
          <span class="panel-title">Firebase &amp; Google Cloud integration</span>
          <span class="pill ${statusClass}">${esc(statusLabel)}</span>
        </div>
        <div class="panel-body">
          <div class="kv-grid" style="grid-template-columns:repeat(3,minmax(0,1fr))">
            ${kv("Firebase project", (cfg && cfg.config && cfg.config.projectId) || "the-lord-sea", true)}
            ${kv("Firebase AI Logic", aiLabel, true)}
            ${kv("App Check", fb.appCheckReady ? `reCAPTCHA Enterprise · one-time tokens` : "not initialized", false)}
            ${kv("Web SDK", cfg ? `v${cfg.sdkVersion}` : "—")}
            ${kv("Hosting", (cfg && cfg.hostingUrl) || "https://the-lord-sea.web.app/", true)}
            ${kv("Firestore snapshot", snapshotLabel, false)}
            ${snap ? kv("Published by", snap.publisher || "—") : kv("Public status doc", "pakeeza_copilot/public_status", true)}
            ${snap ? kv("AI backend in snapshot", snap.ai_backend || "—") : kv("GCP services enabled", "—")}
            ${snap ? kv("AI model in snapshot", snap.ai_model || "—", true) : kv("Service accounts", "—")}
            ${snap ? kv("GCP services enabled", String(snap.enabled_service_count ?? "—")) : kv("IAM bindings", "—")}
            ${snap ? kv("Service accounts", String(snap.service_account_count ?? "—")) : kv("Ledger entries", "—")}
            ${snap ? kv("IAM bindings", String(snap.iam_binding_count ?? "—")) : kv("Policy sequence", "—")}
            ${kv("Policy bundle signature", snap ? yesNo(snap.bundle_signature_valid) : "—")}
            ${kv("Policy ledger chain", snap ? yesNo(snap.ledger_chain_valid) : "—")}
            ${kv("Policy sequence", snap ? String(snap.policy_sequence ?? "—") : "—")}
            ${kvWide("Dataset SHA-256 (from snapshot)", snap ? (snap.dataset_sha256 || "—") : "—", true)}
            ${kvWide("Evidence chain tip (from snapshot)", snap ? (snap.chain_tip || "—") : "—", true)}
          </div>
          ${fb.lastError ? `<div class="note-box warn" style="margin-top:10px"><strong>Firebase AI note:</strong> ${esc(fb.lastError)}</div>` : ""}
          <div class="note-box" style="margin-top:10px">
            <strong>What is wired:</strong> the browser loads the public Firebase web config (<code>app/firebase-config.js</code>) and initializes App Check (reCAPTCHA Enterprise), Firebase AI Logic (<code>firebase-vertexai</code> / Gemini Developer API with one-time App Check tokens) and a <strong>read-only</strong> Firestore snapshot at <code>pakeeza_copilot/public_status</code>. The snapshot is published by <code>tools/firebase_sync.py</code> using local <code>gcloud</code> admin OAuth; Firestore rules deny all client writes to that namespace and confine other collections to authenticated project clients.
            <br/><strong>What is NOT exposed:</strong> no Gemini API key, service-account key or OAuth token ships in the client. The Firebase web API key is a public project identifier protected by API-target and HTTP-referrer restrictions.
            <br/><strong>Billing-free scope:</strong> <code>the-lord-sea</code> has billing disabled, so Cloud Functions/Cloud Run/Vertex AI server endpoints are not used; browser Gemini goes through Firebase AI Logic, and the local Node server keeps <code>/api/explain</code> (AI federation) and <code>/api/verify</code> for local/self-hosted use. When Firebase AI is unavailable, the deterministic local analyst answers.
          </div>
        </div>
      </div>`;
  }

  // ---------- rendering: evidence & limits ----------
  function evidenceHtml() {
    const d = ds();
    const p = d.policy;
    const h = d.honesty;
    const devicesHtml = d.devices
      .map((dev) => {
        const cert = dev.certificate
          ? `fingerprint <code style="font-family:var(--mono)">${esc(shortFp(dev.certificate.fingerprint_sha256, 20))}</code><br/>valid ${esc(fmtTs(dev.certificate.not_before))} → ${esc(fmtTs(dev.certificate.not_after))}`
          : "no certificate record in local registry (policy-only entry)";
        return `
          <div style="padding:10px 0;border-bottom:1px solid var(--line)">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
              <strong style="font-family:var(--mono);font-size:13px">${esc(dev.cn)}</strong>
              <span class="pill info" style="font-size:10px;padding:1px 7px">${esc(dev.role || "—")}</span>
              ${dev.in_device_registry ? '<span class="pill ok" style="font-size:10px;padding:1px 7px">registry</span>' : '<span class="pill" style="font-size:10px;padding:1px 7px">policy only</span>'}
            </div>
            <div class="scope-list">${dev.scopes.map((s) => `<span class="scope">${esc(s)}</span>`).join("")}</div>
            <div style="font-size:11.5px;color:var(--dim);margin-top:6px">${cert}</div>
          </div>`;
      })
      .join("");

    const anchorsHtml = d.ledger
      .map((e) => `
        <div class="anchor-row">
          <div class="anchor-seq">${e.entry_sequence}</div>
          <div class="anchor-body">
            <div><strong style="color:var(--text)">${esc(e.type || "POLICY_BUNDLE_ANCHOR")}</strong> · policy seq ${e.policy_sequence} · ${esc(fmtTs(e.anchored_at))}</div>
            <div style="margin-top:3px">entry hash <code>${esc(e.entry_hash)}</code></div>
            <div style="margin-top:2px">prev hash <code>${esc(e.prev_hash)}</code></div>
            <div style="margin-top:2px">policy hash <code>${esc(e.policy_hash)}</code></div>
          </div>
        </div>`)
      .join("");

    const realTotal = d.metrics.real_events ?? d.metrics.events_total;
    const realVerified = d.metrics.real_verified ?? d.metrics.verified;
    const completion = realTotal ? Math.round((realVerified / realTotal) * 100) : 0;
    const chain = state.chain;
    const chainPanel = chain
      ? `
        <div class="panel span-2">
          <div class="panel-head"><span class="panel-title">Mathematical evidence chain &amp; offline verifier</span><span class="pill ok">${fmtInt(chain.event_count)} real links · v1</span></div>
          <div class="panel-body">
            <div class="kv-grid" style="grid-template-columns:repeat(3,minmax(0,1fr))">
              ${kv("Root anchor", shortHash(chain.root, 24), false)}
              ${kv("Chain tip", shortHash(chain.tip, 24), false)}
              ${kv("Policy sequence", String(chain.anchors?.policy_sequence ?? "—"))}
              ${kv("Ledger tip anchor", shortHash(chain.anchors?.ledger_tip_entry_hash, 24), false)}
              ${kv("Synthetic excluded", fmtInt(chain.synthetic_excluded), false)}
              ${kv("Dataset SHA-256", shortHash(chain.dataset_sha256, 24), false)}
            </div>
            <div class="note-box" style="margin-top:10px"><strong>How it connects:</strong> verified policy v${p.sequence} → ledger tip anchor → root → ${fmtInt(chain.event_count)} real evidence links (oldest first) → tip. Recompute locally with <code>npm run verify</code>, <code>GET /api/verify</code> on the Node server, or MCP tool <code>pakeeza_verify_evidence</code>. This is a SHA-256 local tamper-evidence chain over the 20 real events; synthetic events are excluded. It is <strong>not</strong> a blockchain, consensus system or mainnet anchor, and it complements (does not replace) the original Ed25519 receipts.</div>
          </div>
        </div>` : "";

    return `
      <div class="evidence-grid">
        <div class="panel">
          <div class="panel-head"><span class="panel-title">What is real ✓</span><span class="pill ok">verified locally</span></div>
          <div class="panel-body"><ul class="list-plain">${h.what_is_real.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>
        </div>
        <div class="panel">
          <div class="panel-head"><span class="panel-title">What is NOT claimed</span><span class="pill deny">honesty</span></div>
          <div class="panel-body"><ul class="list-plain deny">${h.what_is_not_claimed.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>
        </div>

        <div class="panel span-2">
          <div class="panel-head"><span class="panel-title">Devices in signed policy bundle v${p.sequence}</span><span class="pill violet">${d.devices.length} devices · ${p.revocations.length} revocations</span></div>
          <div class="panel-body">${devicesHtml}</div>
        </div>

        <div class="panel">
          <div class="panel-head"><span class="panel-title">Policy verification</span><span class="pill ok">Ed25519 valid</span></div>
          <div class="panel-body">
            <div class="meter-row"><span style="min-width:112px">Real verified events</span><div class="meter"><span style="width:${completion}%"></span></div><span>${realVerified}/${realTotal} real</span></div>
            <div class="kv-grid">
              ${kv("Bundle signature", boolText(p.verification.bundle_signature_valid), false, valueClass(p.verification.bundle_signature_valid))}
              ${kv("Ledger chain", `${boolText(p.verification.ledger_chain_valid)} · ${p.verification.ledger_entries}/${p.verification.ledger_entries} entries`, false, valueClass(p.verification.ledger_chain_valid))}
              ${kv("Anchor in ledger", boolText(p.verification.anchor_present_in_ledger), false, valueClass(p.verification.anchor_present_in_ledger))}
              ${kv("Signature alg", (p.signature_alg || "ed25519").toUpperCase())}
              ${kv("Key id", p.key_id, true)}
              ${kv("Sequence", String(p.sequence))}
              ${kv("Issued", fmtTs(p.issued_at))}
              ${kv("Expires", fmtTs(p.expires_at))}
              ${kvWide("Policy hash", p.policy_hash, true)}
              ${kvWide("Anchor entry hash", p.ledger_anchor?.entry_hash || "—", true)}
            </div>
          </div>
        </div>

        <div class="panel">
          <div class="panel-head"><span class="panel-title">Hash-chained policy ledger</span><span class="pill ok">chain intact</span></div>
          <div class="panel-body">${anchorsHtml}</div>
        </div>

        ${chainPanel}

        ${firebasePanelHtml()}

        <div class="panel">
          <div class="panel-head"><span class="panel-title">Provenance — source artifacts</span><span class="pill info">no private keys copied</span></div>
          <div class="panel-body">
            <p class="section-note">${esc(d.provenance.note)}</p>
            <div class="source-list">${d.provenance.sources.map((s) => `<div class="source-item">${esc(s)}</div>`).join("")}</div>
            <div class="note-box" style="margin-top:10px">${esc(h.note)}</div>
          </div>
        </div>

        <div class="panel">
          <div class="panel-head"><span class="panel-title">Context signals (not trust anchors)</span><span class="pill warn">telemetry</span></div>
          <div class="panel-body">
            <div class="kv-grid">
              ${kv("ChromeOS device", d.context.chrome_reporting_snapshot.deviceName, true)}
              ${kv("Device user", d.context.chrome_reporting_snapshot.deviceUser)}
              ${kv("Directory device ID", d.context.chrome_reporting_snapshot.directoryDeviceId || "(empty) — unmanaged", true)}
              ${kv("OS / Browser", `ChromeOS ${d.context.chrome_reporting_snapshot.osVersion} · Chrome ${d.context.chrome_reporting_snapshot.browserVersion}`)}
              ${kv("Remote IPs", d.context.chrome_reporting_snapshot.remoteIps.join(", "), true)}
              ${kv("Host LAN IP", d.context.chrome_reporting_snapshot.hostLanIp, true)}
              ${kv("Crostini container IP", d.context.chrome_reporting_snapshot.crostiniContainerIp, true)}
              ${kv("GhostLane IP", `${d.context.ghostlane.ghost_lane_ip} on ${d.context.ghostlane.interface}`, true)}
              ${kv("Reporting connector", `${d.context.chrome_reporting_connector?.provider || "Google Cloud Pub/Sub"} · ${d.context.chrome_reporting_connector?.organization || "—"}`, true)}
              ${kvWide("Topic / ingest subscription", `${d.context.chrome_reporting_connector?.topic_full_path || "—"} → ${d.context.chrome_reporting_connector?.subscription_used_for_ingest || "—"}`, true)}
              ${kv("Connector config ID", d.context.chrome_reporting_connector?.configuration_id || "—", true)}
              ${kv("Connected org units", String(d.context.chrome_reporting_connector?.connected_org_units ?? "—"))}
              ${kvWide("Org unit path", (d.context.chrome_reporting_connector?.organizational_units || []).join(" → ") || "—", true)}
              ${kv("Chrome CA connector", `${d.context.chrome_certificate_authority_connector?.provider || "—"} · ${d.context.chrome_certificate_authority_connector?.configuration_id || "—"}`, true)}
              ${kvWide("Chrome CA serial", d.context.chrome_certificate_authority_connector?.certificate_authority_properties?.serial_number || "—", true)}
              ${kvWide("Chrome CA created / expires", `${d.context.chrome_certificate_authority_connector?.certificate_authority_properties?.creation_date_console || "—"} → ${d.context.chrome_certificate_authority_connector?.certificate_authority_properties?.expiration_date_console || "—"}`, true)}
              ${kvWide("Chrome CA trust anchors", d.context.chrome_certificate_authority_connector?.trust_anchors || "—")}
              ${kv("Browser Mgmt OU", d.context.chrome_browser_management_policy?.organizational_unit || "—", true)}
              ${kvWide("Wi-Fi networks", `${d.context.chrome_browser_management_policy?.wifi?.network_count ?? "—"} — ${(d.context.chrome_browser_management_policy?.wifi?.network_names || []).join(", ") || "none"}`, true)}
              ${kv("Ethernet / VPN / Cellular", `${d.context.chrome_browser_management_policy?.ethernet?.network_count ?? 0} / ${d.context.chrome_browser_management_policy?.vpn?.network_count ?? 0} / ${d.context.chrome_browser_management_policy?.cellular?.network_count ?? 0} networks`)}
              ${kv("Server CA certificates", `${d.context.chrome_browser_management_policy?.certificates?.server_certificate_authority_certificates?.count ?? "—"} (${d.context.chrome_browser_management_policy?.certificates?.server_certificate_authority_certificates?.applied || "—"})`)}
              ${kv("CA connections", `${d.context.chrome_browser_management_policy?.certificates?.certificate_authority_connections?.count ?? "—"} (${d.context.chrome_browser_management_policy?.certificates?.certificate_authority_connections?.applied || "—"})`)}
              ${kv("Certificate provisioning profiles", `${d.context.chrome_browser_management_policy?.certificates?.certificate_provisioning_profiles?.count ?? "—"} (${d.context.chrome_browser_management_policy?.certificates?.certificate_provisioning_profiles?.applied || "—"})`)}
            </div>
            <div class="note-box warn" style="margin-top:10px"><strong>Not a trust anchor.</strong> Chrome Reporting events (extensions, bad navigations), Admin console connector/policy metadata and DePIN node status are context only. Pakeeza authorization uses mTLS identity, signed policy, and per-action signatures — not MDM enrollment and not these browser policies. The Google CA connector is not the issuer of Pakeeza device certificates (those come from the local Pakeeza CA).</div>
          </div>
        </div>

        <div class="panel span-2">
          <div class="panel-head"><span class="panel-title">How Trust Copilot works</span><span class="pill info">Google AI Studio + Gemini</span></div>
          <div class="panel-body">
            <div class="kv-grid" style="grid-template-columns:repeat(3,minmax(0,1fr))">
              <div class="kv"><div class="k">1 · Real evidence pack + scale test</div><div class="v">Built by <code style="font-family:var(--mono)">data/build_dataset.py</code> from signed receipts, policy ledger, mTLS &amp; GhostLane logs. <code style="font-family:var(--mono)">data/scale_events.py</code> adds clearly-labelled synthetic load-test events (currently ${fmtInt(d.metrics.synthetic_events || 0)}) so the UI is exercised at ${fmtInt(d.metrics.events_total)} events; they are never counted as real proof.</div></div>
              <div class="kv"><div class="k">2 · Deterministic access logic</div><div class="v">Access Check compares device scopes against gateway route dependencies, and flags legacy logs that predate policy v2 — no model guessing involved. Synthetic events are excluded from historical-log conflicts.</div></div>
              <div class="kv"><div class="k">3 · Gemini explanation layer</div><div class="v">On the hosted site, Gemini runs in the browser via <strong>Firebase AI Logic</strong> with <strong>App Check</strong> (reCAPTCHA Enterprise, one-time tokens) — no Gemini API key ships in the client. The local Node server adds a provider-agnostic AI federation when self-hosted. Both receive the structured evidence + strict system prompt (evidence only, label inferences and synthetic data, never claim MDM/TPM/mainnet); the deterministic local analyst takes over offline or when live AI is unavailable.</div></div>
            </div>
          </div>
        </div>
      </div>`;
  }

  // ---------- main render ----------
  function render() {
    if (!ds()) return;
    renderTop();
    const content =
      state.tab === "timeline" ? timelineHtml() :
      state.tab === "access" ? accessHtml() : evidenceHtml();
    $("#view").innerHTML = heroHtml() + statsHtml() + content;
    scrollChatToBottom();
  }

  function scrollChatToBottom() {
    requestAnimationFrame(() => {
      const boxes = document.querySelectorAll(".chat");
      boxes.forEach((b) => { b.scrollTop = b.scrollHeight; });
    });
  }

  // ---------- events (delegated) ----------
  document.addEventListener("click", (evt) => {
    const t = evt.target.closest("[data-tab],[data-scope],[data-filter],[data-page],[data-select-event],[data-suggestion],[data-ask],[data-device],[data-copy]");
    if (!t) return;

    if (t.dataset.tab) {
      state.tab = t.dataset.tab;
      render();
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    if (t.dataset.scope) {
      state.scope = t.dataset.scope;
      state.filter = "all";
      state.page = 1;
      render();
      return;
    }
    if (t.dataset.filter) {
      state.filter = t.dataset.filter;
      state.page = 1;
      render();
      return;
    }
    if (t.dataset.page) {
      if (t.dataset.page === "prev") state.page = Math.max(1, state.page - 1);
      if (t.dataset.page === "next") state.page += 1;
      render();
      return;
    }
    if (t.dataset.selectEvent) {
      state.selectedId = t.dataset.selectEvent;
      render();
      return;
    }
    if (t.dataset.device) {
      state.access.device = t.dataset.device;
      state.tab = "access";
      render();
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    if (t.dataset.suggestion) {
      ask(t.dataset.suggestion, t.dataset.context);
      return;
    }
    if (t.hasAttribute("data-ask")) {
      const composer = t.closest(".composer");
      if (!composer) return;
      const input = composer.querySelector("textarea");
      if (!input) return;
      const q = input.value;
      input.value = "";
      ask(q, composer.dataset.context);
      return;
    }
    if (t.dataset.copy) {
      const ev = findEvent(t.dataset.copy);
      if (!ev) return;
      const text = JSON.stringify(ev, null, 2);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(() => toast("Event JSON copied to clipboard")).catch(() => toast("Copy failed"));
      } else {
        toast("Clipboard API unavailable");
      }
    }
  });

  document.addEventListener("input", (evt) => {
    if (evt.target && evt.target.id === "eventSearch") {
      state.query = evt.target.value;
      state.page = 1;
      refreshEventList();
    }
  });

  document.addEventListener("change", (evt) => {
    if (!evt.target) return;
    if (evt.target.id === "deviceSelect") {
      state.access.device = evt.target.value;
      render();
    } else if (evt.target.id === "routeSelect") {
      state.access.route = evt.target.value;
      render();
    }
  });

  document.addEventListener("keydown", (evt) => {
    const el = evt.target;
    if (el && el.classList && el.classList.contains("composer-input") && evt.key === "Enter" && !evt.shiftKey) {
      evt.preventDefault();
      const composer = el.closest(".composer");
      if (!composer) return;
      const q = el.value;
      el.value = "";
      ask(q, composer.dataset.context);
    }
  });

  // ---------- boot ----------
  async function boot() {
    try {
      const res = await fetch("/data/trust-events.json", { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      state.dataset = await res.json();
      buildIndex();
      state.selectedId = state.dataset.events[0]?.id || null;
    } catch (err) {
      $("#view").innerHTML = `<div class="panel"><div class="panel-body"><div class="note-box rose"><strong>Could not load evidence pack.</strong> Serve the app over HTTP (for example <code>node server.mjs</code>) and open <code>http://localhost:8080/</code>. Details: ${esc(err.message)}</div></div></div>`;
      return;
    }
    try {
      const r = await fetch("/data/evidence-chain.json", { cache: "no-store" });
      if (r.ok) state.chain = await r.json();
    } catch (_) { /* chain manifest is optional in the UI */ }
    try {
      const r = await fetch("/api/health");
      if (r.ok) {
        const j = await r.json();
        state.serverMode = j.mode === "gemini" || j.mode === "federation" ? "gemini" : "local-fallback";
      }
    } catch (_) { /* static hosting: local fallback */ }
    // Firebase browser integration runs in parallel; any failure keeps the
    // deterministic local analyst active.
    initFirebase();
    render();
  }

  boot();
})();
