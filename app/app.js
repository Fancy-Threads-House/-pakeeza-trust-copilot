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
    localServer: false,
    // Web3/ZK layer (Ethereum Sepolia testnet only; mainnet NOT deployed/claimed).
    web3: {
      status: "loading",
      error: null,
      statusDoc: null,
      proof: null,
      bundle: null,
      zkVerification: null,
      anchorReceipt: null,
      offline: null,
      live: null,
    },
    // Adagio monetization sync (org 1959): read-only org/partner/ads.txt
    // metadata. No ad tags are installed in this PWA and no revenue is claimed.
    monetization: {
      status: "idle",
      data: null,
      error: null,
    },
    // Google Cloud organization info-org authority snapshot (read-only
    // governance metadata; no IAM or org policy changes are made by the app).
    governance: {
      status: "idle",
      data: null,
      error: null,
    },
    // Supabase/Postgres mirror + platform records analysis status (schema-ready,
    // locally validated; no Supabase key ships to the client and the app reads
    // the static status JSON rather than querying Supabase directly).
    supabase: {
      status: "idle",
      data: null,
      error: null,
    },
    // ChromeOS host endpoint telemetry + infrastructure supervisor report.
    // Host enrollment/TPM readiness is context only — never a Pakeeza trust anchor.
    endpoint: {
      status: "idle",
      report: null,
      error: null,
    },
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
    crypto_proof: "TLS crypto proof",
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
    "SSH-signed TLS crypto proof (the-lord-sea-ops)": "TLS crypto proof",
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
    // Any defensively-detected synthetic event must never create a historical-log conflict.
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
    // Never send the full event index to Gemini. Include a capped, relevant slice:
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
      event_index_note: "Capped context: at most 40 related/recent events shown; full pack has event_index_total events, all real evidence (synthetic=false).",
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
    if (ctxKey === "web3") return buildWeb3Context();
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
          "- اصل ثبوت کے لیے 'All events' فلٹر استعمال کریں (اس پیک میں تمام واقعات حقیقی ہیں)۔",
          `نوٹ: آف لائن تجزیہ کار۔ Event id: ${ev.id}۔`,
        ].join("\n");
      }
      lines.push(`**SYNTHETIC LOAD-TEST EVENT — not real evidence.** Simulated \`${ev.actor}\` → \`${ev.action}\` is \`${ev.decision}\`.`);
      lines.push(`- The verdict is a deterministic scope-rule replay from signed policy bundle v${data.policy.sequence}: device scopes ${(evd.scopes || []).map((s) => `\`${s}\``).join(", ") || "none"}; ${evd.required_scope ? `required scope \`${evd.required_scope}\` is ${evd.scope_satisfied ? "present" : "missing"}.` : "the route has no scope requirement."}`);
      lines.push(`- Generator \`${evd.generator || "synthetic generator"}\`, seed \`${evd.seed ?? "—"}\`. It carries \`synthetic: true\`, \`evidence_class: synthetic_scale_test\`, \`trust_anchor: false\` — it is not a recorded gateway log, not a handshake, and not cryptographic proof.`);
      if (has("real", "recorded", "proof", "prove", "trust", "meaning")) {
        lines.push(`- This pack is real-only (${data.metrics.real_events ?? data.metrics.events_total} recorded/cryptographically checked events, 0 synthetic). Any event flagged synthetic=true would be load-test data only and must be excluded from audit conclusions.`);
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
        lines.push("- `unmanaged_by_design` is the Pakeeza posture: Pakeeza authorization does not depend on ChromeOS/Chrome enterprise enrollment or an MDM device record; it relies on the mTLS device identity, signed policy and (per action) signatures. This does not mean the host is unmanaged: the ChromeOS host is enrolled to `info@fancythreadshouse.com`, while the separate Linux Chrome inside Crostini is the unmanaged layer. Pakeeza makes no TPM/HSM-backed custody claim.");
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
      lines.push(`- Chrome Reporting telemetry from managed ChromeOS host \`${evd.deviceName || "5CD227324Z"}\` (enrolled to \`${data.context?.chromeos_endpoint?.enrollmentDomain || "info@fancythreadshouse.com"}\`, user \`${evd.deviceUser}\`): ${detail}.`);
      lines.push("- This is **context only, not a trust anchor**. The empty `directoryDeviceId` in the reporting payload does not mean the host is unmanaged: current endpoint telemetry records the ChromeOS host as enrolled, while the separate Linux Google Chrome inside Crostini is the unmanaged layer. Pakeeza does not use ChromeOS/MDM enrollment for authorization; allow/deny decisions rest on mTLS identity, signed policy and per-action signatures.");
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
      lines.push(`- Synthetic events: ${fmtInt(m.synthetic_events || 0)} — this is a real-only evidence pack; every event comes from a recorded local artifact or gateway log.`);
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

  // ---------- Web3 / ZK layer (Ethereum Sepolia TESTNET only) ----------
  // Read-only: offline SHA-256/Keccak-256/Merkle recomputation in the browser
  // plus optional read-only JSON-RPC checks against the deployed Sepolia
  // verifier. No wallet, no keys, no signing, no transactions. Mainnet is NOT
  // deployed and NOT claimed.
  const WEB3_RPC_URL = "https://sepolia.gateway.tenderly.co";
  const WEB3_CHAIN_ID = 11155111;
  const NFT_TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
  const W3 = () => (typeof window !== "undefined" && window.PakeezaWeb3) || null;
  const strip0x = (h) => String(h || "").toLowerCase().replace(/^0x/, "");
  const sameHex = (a, b) => !!a && !!b && strip0x(a) === strip0x(b);
  const hexToNum = (h) => (h ? Number(BigInt(h)) : null);

  async function sha256HexBytes(bytes) {
    const subtle = typeof crypto !== "undefined" && crypto.subtle && crypto.subtle.digest;
    if (!subtle) throw new Error("WebCrypto SHA-256 is unavailable in this browser context (requires HTTPS or localhost)");
    const buf = await crypto.subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
  }

  function web3Suggestions() {
    return [
      "What does the ZK proof verify?",
      "Is this on mainnet?",
      "What is anchored on Sepolia?",
      "How is the 85-record Merkle root computed?",
      "Which contracts use the ZK verifier?",
    ];
  }

  function buildWeb3Context() {
    const w = state.web3;
    const doc = w.statusDoc || {};
    const s = doc.summary || {};
    const recOffline = doc.offline || {};
    const recLive = doc.live || null;
    const curLive = w.live && w.live.status !== "checking" ? w.live : null;
    return {
      kind: "web3_zk",
      generated_at: doc.generated_at || null,
      network: s.network || "ethereum-sepolia",
      chain_id: s.chain_id || WEB3_CHAIN_ID,
      scheme: s.scheme || "g16",
      curve: s.curve || "bn128",
      circuit: s.circuit || null,
      proof: s.proof
        ? { sha256: s.proof.sha256, keccak256: s.proof.keccak256, public_inputs: s.proof.public_inputs, public_inputs_decimal: s.proof.public_inputs_decimal }
        : null,
      verifier: s.verifier || null,
      zk_anchor: s.zk_anchor || null,
      ledger_anchor: s.ledger_anchor || null,
      ledger_bundle: s.ledger_bundle || null,
      attestation: s.attestation || null,
      deployed_contracts: s.deployed_contracts || [],
      contracts: s.contracts || null,
      mainnet: s.mainnet || null,
      recorded_onchain_verification: s.recorded_onchain_verification || null,
      offline_verification: {
        browser_ok: w.offline ? w.offline.ok : null,
        browser_ran_at: w.offline ? w.offline.ran_at : null,
        browser_checks: (w.offline && w.offline.checks) || [],
        recorded_ok: recOffline.ok === true,
        recorded_checks_passed: (recOffline.checks || []).filter((c) => c.ok).length,
        recorded_checks_total: (recOffline.checks || []).length,
        recorded_checks: recOffline.checks || [],
      },
      live_verification: curLive
        ? { source: curLive.source || null, ok: curLive.status === "ok", checked_at: curLive.checked_at || null, checks: curLive.checks || [], values: curLive.values || null, error: curLive.error || null }
        : recLive
          ? { recorded_at: doc.generated_at || null, ok: recLive.ok === true, rpc_url: recLive.rpc_url || null, checks: recLive.checks || [], values: recLive.values || null, error: recLive.error || null }
          : null,
      external_checks: doc.external_checks || [],
      artifacts: s.artifacts || null,
      honesty: [
        "Ethereum Sepolia testnet only (chainId 11155111); mainnet is NOT deployed and NOT claimed.",
        "No TPM/HSM/KMS or hardware custody of the deployer key is claimed.",
        "No independent security audit of the circuit or contracts is claimed; local forge build only.",
        "The Groth16 pairing check executes on the deployed verifier via read-only eth_call; the browser only encodes calldata and checks RPC results.",
      ],
    };
  }

  function localAnswerForWeb3(question, ctx) {
    const q = String(question || "").toLowerCase();
    const s = ctx;
    const v = s.verifier || {};
    const p = s.proof || {};
    const lb = s.ledger_bundle || {};
    const la = s.ledger_anchor || {};
    const za = s.zk_anchor || {};
    const att = s.attestation || {};
    const mn = s.mainnet || {};
    const off = s.offline_verification || {};
    const live = s.live_verification;
    const liveLine = live
      ? `${live.ok ? "passed" : "failed/unavailable"} (${(live.checks || []).filter((c) => c.ok).length}/${(live.checks || []).length})${live.recorded_at ? ` recorded ${live.recorded_at}` : ""}${live.checked_at ? ` checked ${live.checked_at}` : ""}`
      : "no live RPC result loaded";
    const offLine = `${off.recorded_ok ? "passed" : "failed"} (${off.recorded_checks_passed}/${off.recorded_checks_total} recorded; browser recomputation ${off.browser_ok ? "passed" : "failed"})`;
    if (wantsUrdu(question)) {
      return [
        "**نتیجہ: یہ Ethereum Sepolia ٹیسٹ نیٹ ورک (chainId 11155111) پر ہے — مین نیٹ پر تعینات نہیں اور مین نیٹ کا دعویٰ نہیں۔**",
        `- ZK: Groth16 BN128 سرکٹ \`${s.circuit?.source || "quality_check.zok"}\`؛ پروف SHA-256 \`${shortHash(p.sha256, 22)}\`؛ وریریفائر \`${v.address}\`۔ eth_call ٹیسٹ: [10,1]=true، [10,0]=false، [1,1]=false۔`,
        `- اینکرز: ZK پروف ٹوکن #${za.token_id} (tx \`${shortHash(za.transaction_hash, 18)}\`) اور 85 ریکارڈ لیجر بنڈل ٹوکن #${la.token_id} (Merkle root \`${shortHash(lb.computed_merkle_root, 22)}\`) PGL \`${za.contract_address}\` پر۔`,
        "- کوئی مین نیٹ لین دین، TPM/HSM/KMS custody یا آزاد سیکیورٹی آڈٹ کا دعویٰ نہیں۔",
      ].join("\n");
    }
    const lines = [
      `**Ethereum Sepolia testnet only (chainId ${s.chain_id || WEB3_CHAIN_ID}) — mainnet NOT deployed and NOT claimed.**`,
    ];
    if (/(mainnet|not claimed|limit|honest|tpm|hsm|audit)/.test(q)) {
      lines.push(`- Mainnet: deployed=${mn.deployed === true}, claimed=${mn.claimed === true}, mainnet transactions=${(mn.transactions || []).length}. No mainnet transaction exists; the controlled signer had 0 native gas on checked mainnet chains.`);
      lines.push("- Not claimed: no mainnet deployment/anchor, no TPM/HSM/KMS or hardware custody, no independent security audit, no production/value-bearing use (Sepolia is a testnet).");
    } else if (/(merkle|bundle|85|ledger|anchor)/.test(q)) {
      lines.push(`- The ledger proof bundle has ${lb.records} selected records (${Object.entries(lb.record_roles || {}).map(([k, n]) => `${k} ${n}`).join(", ")}; ${lb.ui_six_records} ui_six). File SHA-256 \`${la.bundle_sha256}\`.`);
      lines.push(`- Each record leaf is keccak256(leaf_preimage); the sorted-pair, duplicate-last Merkle tree over all leaves recomputes to root \`${lb.computed_merkle_root}\`, matching the recorded root.`);
      lines.push(`- Anchored on Sepolia as PGL token #${la.token_id} at \`${la.contract_address}\` via \`mintDataShard(bytes32,string)\` (selector 0x7cfd5cd5), tx \`${la.transaction_hash}\` (block ${la.block_number}). The ZK proof digest is anchored separately in token #${za.token_id}, tx \`${za.transaction_hash}\`.`);
      lines.push(`- EIP-191 attestation signer \`${att.signer}\`; message SHA-256 \`${att.message_sha256}\`; signature recovery was recorded and independently re-checked with \`cast wallet verify\`.`);
    } else if (/(contract|solidity|hardened|replay|mint)/.test(q)) {
      lines.push("- Contract sources: 18 Solidity files in `fancy-threads/contracts` (solc 0.8.24) compiled locally with `forge build`; this is a local compile, not an independent audit.");
      lines.push("- `PakeezaCertificateHardened.sol` gates `mintCertificate(to, proof, input)` with `IZKVerifier.verifyTx(proof, input)` and reverts on failure; `usedProofs[keccak256(abi.encode(to, proof, input))]` blocks replay. `verifier.sol` is the Groth16 BN128 pairing verifier (verifyTx selector 0x43cd76fc).");
      lines.push(`- Deployed Sepolia verifier: \`${v.address}\` (deploy tx \`${v.deployment_tx}\`, block ${v.deployment_block}). Mainnet: NOT deployed/claimed.`);
    } else {
      lines.push(`- ZK circuit: \`${s.circuit?.source || "quality_check.zok"}\` (${s.scheme || "g16"} over ${s.curve || "bn128"}): \`${(s.circuit?.source_text || "").replace(/\s+/g, " ").trim()}\``);
      lines.push(`- Proof: proof.json SHA-256 \`${p.sha256}\`, Keccak-256 \`${p.keccak256}\`; public inputs [threshold, result] = [${(p.public_inputs_decimal || []).join(", ")}].`);
      lines.push(`- Verifier: \`${v.address}\` (deploy tx \`${v.deployment_tx}\`, block ${v.deployment_block}). Read-only \`eth_call\` verifyTx tests (selector ${v.verification_selector}): [10,1] → true, [10,0] → false, [1,1] → false. The pairing check runs on the deployed verifier via eth_call, not locally.`);
      lines.push(`- Anchors: ZK proof in PGL token #${za.token_id} (tx \`${za.transaction_hash}\`); 85-record ledger bundle in token #${la.token_id} (Merkle root \`${lb.computed_merkle_root}\`, tx \`${la.transaction_hash}\`).`);
      lines.push(`- Verification status: offline checks ${offLine}; live read-only RPC checks ${liveLine}.`);
    }
    lines.push("Note: deterministic local analyst fallback grounded in data/web3/zk-status.json.");
    return lines.join("\n");
  }

  // ---------- Adagio monetization sync (read-only metadata; no ad tags here) ----------
  async function initMonetization() {
    state.monetization.status = "loading";
    try {
      const res = await fetch("/data/monetization/adagio-status.json", { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const doc = await res.json();
      if (!doc || doc.schema !== "pakeeza.adagio-status/v1") throw new Error("unexpected monetization status schema");
      state.monetization.data = doc;
      state.monetization.status = "ready";
      state.monetization.error = null;
    } catch (err) {
      state.monetization.status = "error";
      state.monetization.error = String(err?.message || err);
    }
    render();
  }

  // ---------- Google Cloud organization authority (read-only metadata) ----------
  async function initGovernance() {
    state.governance.status = "loading";
    try {
      const res = await fetch("/data/governance/info-org-status.json", { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const doc = await res.json();
      if (!doc || doc.schema !== "pakeeza.info-org-status/v1") throw new Error("unexpected organization status schema");
      state.governance.data = doc;
      state.governance.status = "ready";
      state.governance.error = null;
    } catch (err) {
      state.governance.status = "error";
      state.governance.error = String(err?.message || err);
    }
    render();
  }

  // ---------- Supabase/Postgres mirror + platform records analysis (no secrets) ----------
  async function initSupabase() {
    state.supabase.status = "loading";
    try {
      const res = await fetch("/data/supabase/supabase-status.json", { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const doc = await res.json();
      if (!doc || doc.schema !== "pakeeza.supabase-status/v1") throw new Error("unexpected Supabase status schema");
      state.supabase.data = doc;
      state.supabase.status = "ready";
      state.supabase.error = null;
    } catch (err) {
      state.supabase.status = "error";
      state.supabase.error = String(err?.message || err);
    }
    render();
  }

  // ---------- ChromeOS host endpoint + infrastructure supervisor (context only) ----------
  async function initEndpoint() {
    state.endpoint.status = "loading";
    try {
      const res = await fetch("/data/infra-supervisor-report.json", { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const doc = await res.json();
      if (!doc || doc.agent !== "pakeeza-infra-supervisor/v1") throw new Error("unexpected supervisor report schema");
      state.endpoint.report = doc;
      state.endpoint.status = "ready";
      state.endpoint.error = null;
    } catch (err) {
      state.endpoint.status = "error";
      state.endpoint.error = String(err?.message || err);
    }
    render();
  }

  async function runWeb3Offline() {
    const w = state.web3;
    const w3 = W3();
    if (!w3) throw new Error("web3-zk.js did not load");
    const doc = w.statusDoc || {};
    const summary = doc.summary;
    if (!summary || !w.proof || !w.bundle) throw new Error("Web3/ZK artifacts are not loaded");
    const checks = [];
    const add = (id, ok, detail) => checks.push({ id, ok: !!ok, detail });
    const enc = new TextEncoder();
    const proofSha = await sha256HexBytes(w._proofBytes);
    const circuitSha = await sha256HexBytes(enc.encode(w._circuitText));
    const bundleSha = await sha256HexBytes(w._bundleBytes);
    const proofKeccak = w3.keccak256Hex(new Uint8Array(w._proofBytes));
    const merkle = w3.verifyMerkleBundle(w.bundle);
    const attMsg = summary.attestation?.message || "";
    const attMsgSha = await sha256HexBytes(enc.encode(attMsg));

    add("circuit.source_sha256", circuitSha === summary.circuit?.source_sha256, `quality_check.zok sha256 ${circuitSha.slice(0, 16)}…`);
    add("proof.sha256", proofSha === summary.proof?.sha256, `proof.json sha256 ${proofSha.slice(0, 16)}…`);
    add("proof.keccak256", sameHex(proofKeccak, summary.proof?.keccak256), `proof.json keccak256 ${proofKeccak.slice(0, 18)}…`);
    add("proof.zk_anchor_hash_binding", sameHex(proofKeccak, summary.zk_anchor?.merkle_root), "proof keccak256 equals ZK anchor merkle_root");
    const inputs = Array.isArray(w.proof.inputs) ? w.proof.inputs : [];
    const inputsBind =
      inputs.length === 2 &&
      Array.isArray(summary.proof?.public_inputs) &&
      inputs.every((v, i) => sameHex(v, summary.proof.public_inputs[i]));
    add("proof.public_inputs", inputsBind, `public inputs [threshold, result] = [${inputs.map((h) => hexToNum(h)).join(", ")}]`);
    add("proof.scheme_curve", w.proof.scheme === "g16" && w.proof.curve === "bn128", "Groth16 over BN128");
    add("bundle.sha256", bundleSha === summary.ledger_anchor?.bundle_sha256, `bundle sha256 ${bundleSha.slice(0, 16)}…`);
    const records = w.bundle.records || [];
    const roles = records.reduce((acc, r) => { acc[r.role] = (acc[r.role] || 0) + 1; return acc; }, {});
    const breakdown = w.bundle.source?.selected_breakdown || {};
    const countOk = records.length === 85 && Object.keys(breakdown).every((k) => roles[k] === breakdown[k]);
    const uiSix = records.filter((r) => r.ui_six === true).length;
    add("bundle.record_count_breakdown", countOk && uiSix === 18, `${records.length} records — lease ${roles.lease || 0}, settlement ${roles.settlement || 0}, vault_withdraw ${roles.vault_withdraw || 0}; ui_six ${uiSix}`);
    add(
      "bundle.merkle_root_recomputed",
      merkle.ok && sameHex(merkle.computed_root, w.bundle.merkle?.root) && sameHex(merkle.computed_root, summary.ledger_bundle?.computed_merkle_root) && sameHex(merkle.computed_root, summary.ledger_anchor?.merkle_root),
      `${merkle.leaf_count} leaves recomputed → root ${merkle.computed_root || "—"}`
    );
    add(
      "bundle.attestation_message_sha256",
      attMsgSha === summary.attestation?.message_sha256 && attMsg.includes(`root=${merkle.computed_root}`) && /leaves=85/.test(attMsg),
      `message sha256 ${attMsgSha.slice(0, 16)}… binds computed root + leaves=85`
    );
    add(
      "bundle.attestation_signer_binding",
      summary.attestation?.verified_recorded === true && sameHex(summary.attestation?.signer, summary.deployer) && sameHex(summary.attestation?.recovered_address, summary.deployer),
      `signer ${summary.deployer || "—"} matches recorded recovered_address`
    );
    add("chain.sepolia_only", summary.chain_id === WEB3_CHAIN_ID && doc.network === "ethereum-sepolia", `chainId ${summary.chain_id} (Ethereum Sepolia)`);
    add(
      "mainnet.not_deployed_not_claimed",
      summary.mainnet?.deployed === false && summary.mainnet?.claimed === false && Array.isArray(summary.mainnet?.transactions) && summary.mainnet.transactions.length === 0 && summary.mainnet?.testnet_only === true,
      "mainnet_deployed=false, mainnet_claimed=false, 0 mainnet transactions"
    );
    add("recorded.offline_checks", doc.offline?.ok === true, `server offline checks ${(doc.offline?.checks || []).filter((c) => c.ok).length}/${(doc.offline?.checks || []).length} passed`);
    w.offline = { ok: checks.every((c) => c.ok), checks, ran_at: new Date().toISOString().replace(/\.\d{3}Z$/, "Z") };
    return w.offline;
  }

  async function initWeb3() {
    state.web3.status = "loading";
    try {
      const [statusRes, proofRes, bundleRes, circuitRes] = await Promise.all([
        fetch("/data/web3/zk-status.json", { cache: "no-store" }),
        fetch("/data/web3/proof.json", { cache: "no-store" }),
        fetch("/data/web3/pakeeza-ledger-proof-bundle.json", { cache: "no-store" }),
        fetch("/data/web3/quality_check.zok", { cache: "no-store" }),
      ]);
      if (!statusRes.ok) throw new Error(`zk-status.json HTTP ${statusRes.status}`);
      if (!proofRes.ok) throw new Error(`proof.json HTTP ${proofRes.status}`);
      if (!bundleRes.ok) throw new Error(`ledger proof bundle HTTP ${bundleRes.status}`);
      if (!circuitRes.ok) throw new Error(`circuit source HTTP ${circuitRes.status}`);
      const [statusDoc, proofBuf, bundleBuf, circuitText] = await Promise.all([
        statusRes.json(),
        proofRes.arrayBuffer(),
        bundleRes.arrayBuffer(),
        circuitRes.text(),
      ]);
      const dec = new TextDecoder();
      state.web3.statusDoc = statusDoc;
      state.web3._proofBytes = new Uint8Array(proofBuf);
      state.web3._bundleBytes = new Uint8Array(bundleBuf);
      state.web3._circuitText = circuitText;
      state.web3.proof = JSON.parse(dec.decode(state.web3._proofBytes));
      state.web3.bundle = JSON.parse(dec.decode(state.web3._bundleBytes));
      state.web3.status = "ready";
      state.web3.error = null;
      await runWeb3Offline();
      render();
    } catch (err) {
      state.web3.status = "error";
      state.web3.error = String(err?.message || err);
      render();
    }
  }

  function hasNftTransferTo(receipt, contract, to, tokenId) {
    if (!receipt || !Array.isArray(receipt.logs)) return false;
    const toTopic = "0x" + strip0x(to).padStart(64, "0");
    const want = BigInt(tokenId);
    return receipt.logs.some((log) => {
      if (!sameHex(log.address, contract)) return false;
      if (!log.topics || log.topics.length < 4) return false;
      if (strip0x(log.topics[0]) !== strip0x(NFT_TRANSFER_TOPIC)) return false;
      if (strip0x(log.topics[2]) !== strip0x(toTopic)) return false;
      try { return BigInt(log.topics[3]) === want; } catch (_) { return false; }
    });
  }

  function rpcInputHasText(input, text) {
    if (typeof input !== "string" || !text) return false;
    try {
      const bytes = W3().hexToBytes(input);
      return new TextDecoder().decode(bytes).includes(text);
    } catch (_) { return false; }
  }

  async function rpcChunk(chunk, timeoutMs = 15000) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const payload = chunk.map((c, i) => ({ jsonrpc: "2.0", id: i + 1, method: c.method, params: c.params }));
      const res = await fetch(WEB3_RPC_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: ctrl.signal,
      });
      if (!res.ok) throw new Error(`RPC HTTP ${res.status}`);
      const data = await res.json();
      if (!Array.isArray(data)) throw new Error("RPC response was not an array");
      const byId = new Map(data.map((d) => [d.id, d]));
      return chunk.map((c, i) => {
        const d = byId.get(i + 1);
        if (!d) throw new Error(`RPC missing response for ${c.key}`);
        if (d.error) throw new Error(`${c.key}: ${d.error.message || "RPC error"}`);
        return d.result;
      });
    } catch (err) {
      if (err && err.name === "AbortError") throw new Error(`RPC timeout after ${timeoutMs}ms`);
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  async function rpcChunked(calls) {
    const chunkSize = 4;
    const out = [];
    for (let i = 0; i < calls.length; i += chunkSize) {
      const chunk = calls.slice(i, i + chunkSize);
      let lastErr = null;
      let done = false;
      for (let attempt = 0; attempt < 3 && !done; attempt++) {
        try {
          out.push(...(await rpcChunk(chunk)));
          done = true;
        } catch (err) {
          lastErr = err;
          if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 800 * (attempt + 1)));
        }
      }
      if (!done) throw lastErr || new Error("RPC request failed");
      if (i + chunkSize < calls.length) await new Promise((resolve) => setTimeout(resolve, 300));
    }
    return out;
  }

  async function browserLiveSepolia() {
    const w3 = W3();
    const summary = state.web3.statusDoc?.summary;
    if (!w3 || !summary || !state.web3.proof) throw new Error("Web3/ZK offline data is not loaded yet");
    const proofObj = state.web3.proof.proof;
    const verifier = summary.verifier.address;
    const deployTx = summary.verifier.deployment_tx;
    const zkAnchorTx = summary.zk_anchor.transaction_hash;
    const ledgerAnchorTx = summary.ledger_anchor.transaction_hash;
    const pgl = summary.zk_anchor.contract_address;
    const signer = summary.deployer;
    const calls = [
      { key: "chainId", method: "eth_chainId", params: [] },
      { key: "latestBlock", method: "eth_blockNumber", params: [] },
      { key: "code", method: "eth_getCode", params: [verifier, "latest"] },
      { key: "verify_10_1", method: "eth_call", params: [{ to: verifier, data: w3.encodeVerifyTx(proofObj, [10, 1]) }, "latest"] },
      { key: "verify_10_0", method: "eth_call", params: [{ to: verifier, data: w3.encodeVerifyTx(proofObj, [10, 0]) }, "latest"] },
      { key: "verify_1_1", method: "eth_call", params: [{ to: verifier, data: w3.encodeVerifyTx(proofObj, [1, 1]) }, "latest"] },
      { key: "deployReceipt", method: "eth_getTransactionReceipt", params: [deployTx] },
      { key: "zkAnchorReceipt", method: "eth_getTransactionReceipt", params: [zkAnchorTx] },
      { key: "ledgerAnchorReceipt", method: "eth_getTransactionReceipt", params: [ledgerAnchorTx] },
      { key: "zkAnchorTx", method: "eth_getTransactionByHash", params: [zkAnchorTx] },
      { key: "ledgerAnchorTx", method: "eth_getTransactionByHash", params: [ledgerAnchorTx] },
      { key: "balance", method: "eth_getBalance", params: [signer, "latest"] },
    ];
    const results = await rpcChunked(calls);
    const [chainIdHex, latestBlockHex, code, v101, v100, v11, deployReceipt, zkReceipt, ledgerReceipt, zkTxObj, ledgerTxObj, balanceHex] = results;
    const checks = [];
    const add = (id, ok, detail) => checks.push({ id, ok: !!ok, detail });
    const chainId = hexToNum(chainIdHex);
    add("live.chain_id", chainId === WEB3_CHAIN_ID, `eth_chainId → ${chainId}`);
    const selector = strip0x(summary.verifier.verification_selector || "0x43cd76fc");
    const codeOk = typeof code === "string" && code.length > 2 && code.toLowerCase().includes(selector);
    const runtimeBytes = typeof code === "string" ? Math.max(0, (code.length - 2) / 2) : 0;
    const runtimeKeccak = typeof code === "string" && code.length > 2 ? w3.keccak256Hex(w3.hexToBytes(code)) : null;
    add("live.verifier_runtime_code", codeOk, `${runtimeBytes} bytes, selector 0x${selector} present, keccak ${runtimeKeccak ? runtimeKeccak.slice(0, 18) + "…" : "—"}`);
    const r1 = w3.decodeBoolResult(v101);
    const r2 = w3.decodeBoolResult(v100);
    const r3 = w3.decodeBoolResult(v11);
    add("live.verifyTx_10_1_true", r1 === true, `eth_call verifyTx([10,1]) → ${r1}`);
    add("live.verifyTx_10_0_false", r2 === false, `eth_call verifyTx([10,0]) → ${r2}`);
    add("live.verifyTx_1_1_false", r3 === false, `eth_call verifyTx([1,1]) → ${r3}`);
    add(
      "live.deploy_receipt",
      deployReceipt && deployReceipt.status === "0x1" && sameHex(deployReceipt.from, signer) && sameHex(deployReceipt.contractAddress, verifier) && sameHex(deployReceipt.transactionHash, deployTx) && hexToNum(deployReceipt.blockNumber) === summary.verifier.deployment_block,
      `deploy tx status=${deployReceipt?.status} contract=${deployReceipt?.contractAddress} block=${hexToNum(deployReceipt?.blockNumber)}`
    );
    add(
      "live.zk_anchor_receipt",
      zkReceipt && zkReceipt.status === "0x1" && sameHex(zkReceipt.from, signer) && sameHex(zkReceipt.to, pgl) && hexToNum(zkReceipt.blockNumber) === summary.zk_anchor.block_number && hasNftTransferTo(zkReceipt, pgl, signer, summary.zk_anchor.token_id),
      `zk anchor receipt status=${zkReceipt?.status} tokenId #${summary.zk_anchor.token_id} → ${signer} block=${hexToNum(zkReceipt?.blockNumber)}`
    );
    add(
      "live.ledger_anchor_receipt",
      ledgerReceipt && ledgerReceipt.status === "0x1" && sameHex(ledgerReceipt.from, signer) && sameHex(ledgerReceipt.to, pgl) && hexToNum(ledgerReceipt.blockNumber) === summary.ledger_anchor.block_number && hasNftTransferTo(ledgerReceipt, pgl, signer, summary.ledger_anchor.token_id),
      `ledger anchor receipt status=${ledgerReceipt?.status} tokenId #${summary.ledger_anchor.token_id} → ${signer} block=${hexToNum(ledgerReceipt?.blockNumber)}`
    );
    const zkTxInput = zkTxObj?.input || "";
    add(
      "live.zk_anchor_tx_input",
      zkTxObj && sameHex(zkTxObj.from, signer) && sameHex(zkTxObj.to, pgl) && zkTxInput.toLowerCase().startsWith("0x7cfd5cd5") && zkTxInput.toLowerCase().includes(strip0x(summary.zk_anchor.merkle_root)) && rpcInputHasText(zkTxInput, summary.zk_anchor.token_cid),
      "mintDataShard selector 0x7cfd5cd5; input contains proof keccak root + token CID"
    );
    const ledgerTxInput = ledgerTxObj?.input || "";
    add(
      "live.ledger_anchor_tx_input",
      ledgerTxObj && sameHex(ledgerTxObj.from, signer) && sameHex(ledgerTxObj.to, pgl) && ledgerTxInput.toLowerCase().startsWith("0x7cfd5cd5") && ledgerTxInput.toLowerCase().includes(strip0x(summary.ledger_anchor.merkle_root)) && rpcInputHasText(ledgerTxInput, summary.ledger_anchor.token_cid),
      "mintDataShard selector 0x7cfd5cd5; input contains ledger Merkle root + token CID"
    );
    const balanceWei = typeof balanceHex === "string" ? BigInt(balanceHex).toString() : null;
    const balanceEth = balanceWei === null ? null : (Number(BigInt(balanceWei)) / 1e18).toFixed(6);
    add("live.deployer_balance_read", balanceWei !== null, `deployer ${signer} Sepolia balance ${balanceEth === null ? "—" : balanceEth} ETH (recorded, not a condition)`);
    const ok = checks.every((c) => c.ok);
    return {
      status: ok ? "ok" : "error",
      source: "Browser direct read-only Sepolia RPC (sepolia.gateway.tenderly.co)",
      checked_at: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
      checks,
      values: {
        chain_id: chainId,
        latest_block: hexToNum(latestBlockHex),
        verifier_runtime_code_bytes: runtimeBytes,
        verifier_runtime_code_keccak256: runtimeKeccak,
        verify_10_1: r1,
        verify_10_0: r2,
        verify_1_1: r3,
        deployer_balance_wei: balanceWei,
        deployer_balance_eth: balanceEth,
      },
      error: ok ? null : "one or more live checks failed",
    };
  }

  async function runWeb3Live() {
    if (state.web3.live && state.web3.live.status === "checking") return;
    state.web3.live = { status: "checking" };
    render();
    const startedAt = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
    try {
      if (state.localServer) {
        const res = await fetch("/api/web3/verify?live=1", { cache: "no-store" });
        const j = await res.json();
        const live = j.live || {};
        const ok = j.ok === true && live.ok === true;
        state.web3.live = {
          status: ok ? "ok" : "error",
          source: "Local Node server /api/web3/verify?live=1",
          checked_at: j.checked_at || startedAt,
          checks: live.checks || [],
          values: live.values || null,
          error: ok ? null : live.error || (j.error || "live verification failed"),
        };
      } else {
        state.web3.live = await browserLiveSepolia();
      }
    } catch (err) {
      state.web3.live = {
        status: "error",
        source: "Browser direct read-only Sepolia RPC (sepolia.gateway.tenderly.co)",
        checked_at: startedAt,
        checks: [],
        values: null,
        error: String(err?.message || err),
      };
    }
    render();
  }

  function web3CheckListHtml(checks, emptyText) {
    if (!checks || !checks.length) return `<div class="section-note">${esc(emptyText || "No checks recorded.")}</div>`;
    return `<div class="web3-checks">${checks.map((c) => `<div class="web3-check ${c.ok ? "ok" : "bad"}"><span class="mark">${c.ok ? "✓" : "✕"}</span><div><div class="id">${esc(c.id)}</div><div class="detail">${esc(c.detail || "")}</div></div></div>`).join("")}</div>`;
  }

  function web3Html() {
    const w = state.web3;
    if (w.status === "loading") {
      return `<div class="panel"><div class="panel-body"><div class="chat-empty">Loading Sepolia testnet Web3/ZK artifacts (circuit source, Groth16 proof, 85-record Merkle bundle)…</div></div></div>`;
    }
    if (w.status === "error") {
      return `<div class="panel"><div class="panel-body"><div class="note-box rose"><strong>Could not load Web3/ZK artifacts.</strong> ${esc(w.error || "unknown error")}. Run <code>npm run web3:status</code> and rebuild hosting.</div></div></div>`;
    }
    const doc = w.statusDoc || {};
    const s = doc.summary || {};
    const recOffline = doc.offline || { checks: [] };
    const recLive = doc.live || null;
    const off = w.offline || { ok: false, checks: [], ran_at: null };
    const offPassed = off.checks.filter((c) => c.ok).length;
    const recOffPassed = (recOffline.checks || []).filter((c) => c.ok).length;
    const live = w.live;
    const liveChecking = live && live.status === "checking";
    const livePassed = live && live.checks ? live.checks.filter((c) => c.ok).length : 0;
    const v = s.verifier || {};
    const p = s.proof || {};
    const lb = s.ledger_bundle || {};
    const la = s.ledger_anchor || {};
    const za = s.zk_anchor || {};
    const att = s.attestation || {};
    const mn = s.mainnet || {};
    const liveRecPassed = recLive && recLive.checks ? recLive.checks.filter((c) => c.ok).length : 0;

    const livePanelBody = live
      ? liveChecking
        ? `<div class="note-box"><span class="typing-dots"><i></i><i></i><i></i></span> Running read-only JSON-RPC calls (chainId, verifier code, 3× eth_call verifyTx, deployment + anchor receipts, anchor calldata, signer balance)…</div>`
        : `<div class="note-box ${live.status === "ok" ? "ok" : "warn"}"><strong>${live.status === "ok" ? "Live read-only Sepolia checks passed" : "Live read-only Sepolia checks failed/unavailable"} (${livePassed}/${(live.checks || []).length}).</strong> Source: ${esc(live.source || "—")} · checked ${esc(live.checked_at || "—")}${live.error ? ` · ${esc(live.error)}` : ""}</div>
           ${web3CheckListHtml(live.checks || [], "No live checks returned.")}
           ${live.values ? `<div class="kv-grid" style="margin-top:10px">
             ${kv("Live chainId", String(live.values.chain_id ?? "—"))}
             ${kv("Latest Sepolia block", String(live.values.latest_block ?? "—"))}
             ${kv("verifyTx([10,1])", String(live.values.verify_10_1))}
             ${kv("verifyTx([10,0])", String(live.values.verify_10_0))}
             ${kv("verifyTx([1,1])", String(live.values.verify_1_1))}
             ${kv("Deployer Sepolia balance", live.values.deployer_balance_eth ? `${live.values.deployer_balance_eth} ETH` : "—")}
             ${kvWide("Runtime code keccak256", live.values.verifier_runtime_code_keccak256 || "—", true)}
           </div>` : ""}`
      : recLive
        ? `<div class="note-box ${recLive.ok ? "ok" : "warn"}"><strong>Build-time live check recorded in <code>zk-status.json</code>: ${recLive.ok ? "passed" : "failed/unavailable"} (${liveRecPassed}/${(recLive.checks || []).length}).</strong> RPC <code>${esc(recLive.rpc_url || "—")}</code> · checked ${esc(doc.generated_at || "—")}. Click below to re-check live from this browser (read-only; no wallet or signing).</div>
           ${recLive.values ? `<div class="kv-grid" style="margin-top:10px">
             ${kv("Recorded chainId", String(recLive.values.chain_id ?? "—"))}
             ${kv("Recorded latest block", String(recLive.values.latest_block ?? "—"))}
             ${kv("verifyTx([10,1])", String(recLive.values.verify_10_1))}
             ${kv("verifyTx([10,0])", String(recLive.values.verify_10_0))}
             ${kv("verifyTx([1,1])", String(recLive.values.verify_1_1))}
             ${kv("Deployer balance (then)", recLive.values.deployer_balance_eth ? `${recLive.values.deployer_balance_eth} ETH` : "—")}
           </div>` : ""}
           <details class="evidence-raw"><summary>Recorded live check details (${(recLive.checks || []).length})</summary>${web3CheckListHtml(recLive.checks || [])}</details>`
        : `<div class="note-box warn">No live RPC result recorded. Click below to run read-only Sepolia checks.</div>`;

    const contractsList = (s.deployed_contracts || []).map((c) => `<div class="source-item">${esc(c.name || "contract")} · ${esc(c.address || "")} — ${esc(c.role || c.network || "")}</div>`).join("");

    return `
      <div class="evidence-grid web3-grid">
        <div class="panel span-2">
          <div class="panel-head">
            <span class="panel-title">Web3 &amp; ZK proof layer — Ethereum Sepolia testnet</span>
            <span class="pill warn">testnet only · mainnet NOT deployed/claimed</span>
          </div>
          <div class="panel-body">
            <div class="note-box warn"><strong>Honest mainnet status:</strong> ${esc(mn.note || "No mainnet deployment transaction exists and no mainnet contract or transaction is claimed.")}</div>
            <div class="kv-grid" style="grid-template-columns:repeat(3,minmax(0,1fr));margin-top:10px">
              ${kv("Network", "Ethereum Sepolia · chainId 11155111")}
              ${kv("Mainnet deployed / claimed", "false / false — not claimed", false, "warn")}
              ${kv("ZK scheme", "Groth16 · BN128 (ZoKrates)")}
              ${kv("Offline checks (recorded)", `${recOffline.ok ? "passed" : "failed"} · ${recOffPassed}/${(recOffline.checks || []).length}`)}
              ${kv("Offline recomputation (this browser)", `${off.ok ? "passed" : "failed"} · ${offPassed}/${off.checks.length}`)}
              ${kv("Live read-only RPC (recorded)", recLive ? `${recLive.ok ? "passed" : "failed"} · ${liveRecPassed}/${(recLive.checks || []).length}` : "not recorded")}
              ${kvWide("Verifier contract", v.address || "—", true)}
              ${kvWide("Pakeeza Golden Layer (PGL) anchor contract", za.contract_address || "—", true)}
            </div>
          </div>
        </div>

        <div class="panel">
          <div class="panel-head">
            <span class="panel-title">Offline proof verification</span>
            <span class="pill ${off.ok ? "ok" : "deny"}">${off.ok ? "recomputed ✓" : "failed ✕"} ${offPassed}/${off.checks.length}</span>
          </div>
          <div class="panel-body">
            <div class="web3-actions">
              <button class="btn small" data-web3-recheck title="Recompute SHA-256, Keccak-256 and the 85-leaf Merkle root in this browser">Recompute offline</button>
              <span class="section-note">Ran ${esc(fmtTs(off.ran_at))} in this browser — no network needed.</span>
            </div>
            <p class="section-note">Uses WebCrypto SHA-256 plus the bundled zero-dependency Keccak-256 / sorted-pair Merkle implementation (<code>app/web3-zk.js</code>). The Groth16 pairing check itself is not run locally; it is executed by the deployed verifier via <code>eth_call</code>.</p>
            ${web3CheckListHtml(off.checks)}
            <details class="evidence-raw" style="margin-top:10px"><summary>Recorded server offline checks (${(recOffline.checks || []).length})</summary>${web3CheckListHtml(recOffline.checks || [])}</details>
            ${(doc.external_checks || []).length ? `<div class="note-box" style="margin-top:10px"><strong>Independent checks recorded in zk-status.json:</strong><ul class="list-plain" style="margin-top:6px">${doc.external_checks.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>` : ""}
          </div>
        </div>

        <div class="panel">
          <div class="panel-head">
            <span class="panel-title">Live Sepolia verification</span>
            <span class="pill ${liveChecking ? "info" : live ? (live.status === "ok" ? "ok" : "warn") : "info"}">${liveChecking ? "checking…" : live ? `${live.status === "ok" ? "verified ✓" : "unavailable"} ${livePassed}/${(live.checks || []).length}` : "read-only RPC"}</span>
          </div>
          <div class="panel-body">
            <div class="web3-actions">
              <button class="btn small primary" data-web3-live ${liveChecking ? "disabled" : ""}>${liveChecking ? "Checking Sepolia…" : "Verify live on Sepolia (read-only)"}</button>
              <span class="section-note">${state.localServer ? "Via local Node /api/web3/verify?live=1" : "Direct browser JSON-RPC to sepolia.gateway.tenderly.co"}</span>
            </div>
            <p class="section-note">Read-only <code>eth_chainId</code>, <code>eth_getCode</code>, <code>eth_call verifyTx</code> (selector <code>0x43cd76fc</code>), <code>eth_getTransactionReceipt</code>, <code>eth_getTransactionByHash</code> and <code>eth_getBalance</code>. No wallet, no private key, no signing, no transaction is ever sent.</p>
            ${livePanelBody}
          </div>
        </div>

        <div class="panel">
          <div class="panel-head"><span class="panel-title">ZoKrates Groth16 proof &amp; verifier</span><span class="pill violet">BN128 · g16</span></div>
          <div class="panel-body">
            <div class="section-note">Circuit source — <code>data/web3/quality_check.zok</code></div>
            <pre class="code-block">${esc(s.circuit?.source_text || "")}</pre>
            <div class="kv-grid" style="margin-top:10px">
              ${kv("Public inputs [threshold, result]", "[10, 1] → actual 10 ≤ threshold 10 = true", true)}
              ${kv("Circuit SHA-256", s.circuit?.source_sha256 || "—", true)}
              ${kvWide("proof.json SHA-256", p.sha256 || "—", true)}
              ${kvWide("proof.json Keccak-256", p.keccak256 || "—", true)}
              ${kvWide("Verifier address", v.address || "—", true)}
              ${kvWide("Verifier deployment tx", v.deployment_tx || "—", true)}
              ${kv("Deploy block", String(v.deployment_block ?? "—"))}
              ${kv("verifyTx selector", v.verification_selector || "0x43cd76fc", true)}
            </div>
            <div class="note-box"><strong>Recorded read-only eth_call tests:</strong> [10,1] → true · [10,0] → false · [1,1] → false. Selector <code>0x43cd76fc</code> = <code>verifyTx(((uint256,uint256),(uint256[2],uint256[2]),(uint256,uint256)),uint256[2])</code>. The pairing check is executed on-chain by the deployed verifier; the browser and CLI encode the calldata and read the returned boolean.</div>
          </div>
        </div>

        <div class="panel">
          <div class="panel-head"><span class="panel-title">Ledger proof bundle &amp; on-chain anchors</span><span class="pill info">85 records · PGL ERC-721-style</span></div>
          <div class="panel-body">
            <div class="kv-grid">
              ${kv("Selected records", `${lb.records} — lease 30 / settlement 30 / vault_withdraw 25`)}
              ${kv("ui_six records", String(lb.ui_six_records ?? "—"))}
              ${kvWide("Recomputed Merkle root", lb.computed_merkle_root || "—", true)}
              ${kvWide("Bundle file SHA-256", la.bundle_sha256 || "—", true)}
              ${kv("Ledger anchor token", `#${la.token_id} · PGL`, true)}
              ${kv("ZK proof anchor token", `#${za.token_id} · PGL`, true)}
              ${kvWide("Ledger anchor tx", la.transaction_hash || "—", true)}
              ${kvWide("ZK proof anchor tx", za.transaction_hash || "—", true)}
              ${kv("Merkle algorithm", lb.merkle_algorithm || "—")}
              ${kv("Leaf hash", lb.merkle_leaf || "—")}
              ${kvWide("EIP-191 attestation signer", att.signer || "—", true)}
              ${kvWide("Attestation message SHA-256", att.message_sha256 || "—", true)}
            </div>
            <details class="evidence-raw"><summary>Attestation message (EIP-191 personal_sign)</summary><pre class="code-block">${esc(att.message || "")}</pre></details>
            <div class="note-box"><strong>Selection honesty:</strong> the anchored bundle contains ${lb.records} selected records drawn from a 5,000-record Algolia ledger snapshot (selection rule recorded in the bundle), not all 5,000 records. Both anchors use <code>mintDataShard(bytes32,string)</code> selector <code>0x7cfd5cd5</code> on the PGL contract. Anchor transactions were confirmed live via receipts with ERC-721 <code>Transfer</code> logs to the deployer.</div>
          </div>
        </div>

        <div class="panel span-2">
          <div class="panel-head"><span class="panel-title">ZK-gated certificate contract &amp; deployed Sepolia contracts</span><span class="pill info">18 Solidity sources · local forge build</span></div>
          <div class="panel-body">
            <div class="kv-grid" style="grid-template-columns:repeat(2,minmax(0,1fr))">
              ${kv("ZK-gated contract", "PakeezaCertificateHardened.sol", true)}
              ${kv("Verifier source", "verifier.sol — Groth16 BN128 pairing verifier", true)}
              ${kvWide("Gate", s.contracts?.zk_gate || "—")}
              ${kvWide("Anchor contract interface", s.contracts?.anchor_contract || "—")}
            </div>
            <div class="section-note" style="margin-bottom:6px">Deployed contracts recorded in <code>deployment-manifest.json</code> (Ethereum Sepolia):</div>
            <div class="source-list">${contractsList || `<div class="source-item">No deployed contract list recorded.</div>`}</div>
            <div class="note-box warn" style="margin-top:10px"><strong>Build scope:</strong> ${esc(s.contracts?.source_repo || "fancy-threads/contracts")} compiled locally with Foundry (<code>forge build</code>, solc 0.8.24) on 2026-12-28. This is a local compile check, <strong>not</strong> an independent audit or a mainnet deployment.</div>
          </div>
        </div>

        <div class="panel span-2">
          <div class="panel-head"><span class="panel-title">What this layer verifies — and what it does NOT claim</span><span class="pill deny">honesty</span></div>
          <div class="panel-body">
            <div class="evidence-grid" style="gap:12px">
              <div>
                <div class="section-note" style="color:var(--emerald);font-weight:700;margin-bottom:6px">Verified / recomputed</div>
                <ul class="list-plain">
                  <li>Circuit source SHA-256, proof SHA-256 + Keccak-256, bundle SHA-256 and attestation message SHA-256 recomputed offline (CLI) and in the browser.</li>
                  <li>All ${lb.records || 85} bundle leaves recomputed with Keccak-256; sorted-pair Merkle root matches the recorded root <code>${esc(shortHash(lb.computed_merkle_root, 22))}</code>.</li>
                  <li>Recorded Sepolia deployment + anchor receipts, anchor calldata roots/CIDs and read-only <code>eth_call verifyTx</code> tests ([10,1]=true, [10,0]=false, [1,1]=false); optional live re-check against public Sepolia RPC.</li>
                  <li>EIP-191 attestation signature recovery independently re-checked with Foundry <code>cast wallet verify</code> (recorded in <code>zk-status.json</code>).</li>
                  <li>18 Solidity sources compiled locally with <code>forge build</code> (solc 0.8.24).</li>
                </ul>
              </div>
              <div>
                <div class="section-note" style="color:var(--rose);font-weight:700;margin-bottom:6px">NOT claimed</div>
                <ul class="list-plain deny">
                  <li><strong>No mainnet deployment, mainnet transaction or mainnet anchor.</strong> Mainnet balances of the controlled signer were 0 native gas when checked; funded third-party wallets/Safe/treasury are not controlled and were not used.</li>
                  <li><strong>No TPM/HSM/KMS or hardware custody</strong> of the deployer key; no claim that the key cannot be extracted.</li>
                  <li><strong>No independent security audit</strong> of the circuit, verifier, PGL contract or certificate contract; testnet proof-of-concept only, not production/value-bearing use.</li>
                  <li><strong>No local Groth16 pairing proof.</strong> The browser/CLI encodes calldata and trusts the deployed verifier + public RPC response for the boolean result.</li>
                  <li><strong>Not the full ledger:</strong> the Merkle bundle anchors 85 selected records from a 5,000-record snapshot, not every record.</li>
                  <li>No MDM enrollment as a trust anchor; Chrome Reporting and DePIN node-status rows are context signals, not cryptographic authorization proofs.</li>
                </ul>
              </div>
            </div>
          </div>
        </div>

        <div class="panel span-2">
          ${copilotHtml({ ctxKey: "web3", suggestions: web3Suggestions(), placeholder: "Ask about the Groth16 proof, the Sepolia anchors or mainnet status…" })}
        </div>
      </div>`;
  }

  function localAnswer(question, ctx) {
    if (!ctx) return "No evidence context available.";
    if (ctx.kind === "access_check") return localAnswerForAccess(question, ctx);
    if (ctx.kind === "event_explanation") return localAnswerForEvent(question, ctx.focus_event);
    if (ctx.kind === "web3_zk") return localAnswerForWeb3(question, ctx);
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
    "Honesty labels: VERIFIED = cryptographic check performed; RECORDED LOG = gateway log only (mTLS handshake log lines do not contain a per-request action signature); CONTEXT SIGNAL = telemetry (Chrome Reporting, DePIN node status), not a trust anchor; INFERRED = your own reasoning. This evidence pack is real-only (36 recorded/cryptographically checked events, 0 synthetic); if an event is ever flagged synthetic:true / evidence_class synthetic_scale_test, treat it as load-test data only and NOT evidence.",
    "Never claim ChromeOS/Chrome enterprise enrollment or MDM as a trust anchor, TPM/HSM/KMS/hardware-backed key custody, or a mainnet/on-chain anchor. Do not call the ChromeOS host unmanaged: endpoint telemetry shows host 5CD227324Z enrolled to info@fancythreadshouse.com; the unmanaged layer is the separate Linux Google Chrome inside Crostini. Host enrollment, Chrome Reporting, connector metadata and TPM readiness are context only, never Pakeeza trust anchors.",
    "Web3/ZK layer: Ethereum Sepolia TESTNET ONLY (chainId 11155111), stored in data/web3 and the Web3 & ZK tab; mainnet is NOT deployed and NOT claimed. Cite exact verifier/anchor token IDs/tx hashes/Merkle root from the web3_zk context or say not in evidence. No TPM/HSM/KMS custody and no independent audit; the Groth16 pairing check runs on the deployed verifier via read-only eth_call, not in the browser.",
    "Monetization/Adagio sync: org 1959 / publisher pub-1841947605974196, 14 connected bidding partners from the Darogha UI export. ads.txt is live at /ads.txt and matches the local SHA-256, but NO Adagio/Prebid ad tag or slot is installed in this PWA and NO revenue, fill rate or impressions are claimed. Partner seat API returns 403; whitelisting status is read only from ads.txt comments. pakeeza.io and js.adagio.io do not resolve; Adkernel and Admatic have no ads.txt lines yet.",
    "Google Cloud organization authority: info-org (organizations/125155450397) is read-only metadata from data/governance/info-org-status.json. Both user:info@fancythreadshouse.com and user:faysaljahangir666@gmail.com hold roles/resourcemanager.organizationAdmin at the org; 14 org-level permissions each were confirmed via read-only testIamPermissions (no IAM changed). The org has 1 folder (deploy-666, 0 projects), 8 projects (including the-lord-sea #274550704572), 8 org policies (7 enforced, 1 reset to default), org-governance-manager@the-lord-sea.iam.gserviceaccount.com as orgpolicy.policyAdmin with 0 user-managed keys, and 0 visible billing accounts. orgpolicy.googleapis.com was enabled once on the-lord-sea during setup; the sync and snapshot are read-only. Organization Administrator does NOT grant Workspace/Chrome Admin, Tag Manager, Adagio, billing or mainnet access.",
    "Supabase/Postgres mirror and platform records analysis: data/supabase/supabase-status.json records a 10-table / 3-view schema (110 rows: 36 real evidence events + 0 synthetic, 2 policy ledger entries, 4 devices, 5 routes, 20 deterministic access simulations, 8 Sepolia testnet artifacts, 14 Adagio partners, 8 info-org projects, 8 org policies, 5 snapshots) with RLS public read-only (anon/authenticated SELECT only, 0 write policies; writes require the server-side service_role key). The migration + seed were validated locally against PGlite (PostgreSQL 19 WASM); no hosted Supabase project is linked in this environment (hosted_project_provisioned=false), no Supabase key is stored or shipped to the PWA, and the PWA reads the static status JSON rather than querying Supabase directly. Local Postgres validation is not a hosted Supabase test. The pack is real-only (synthetic=false, 0 synthetic rows); the legacy synthetic_scale_events view returns 0 rows and synthetic events remain excluded from the evidence chain.",
    "Legacy caveat: mTLS log entries before 2026-12-24T00:42:11Z predate signed policy bundle v2; flag them as historical and evaluate current authorization against the current bundle. saddar-device-01's 2026-12-21 GET /fleet/summary log conflicts with its current scopes (health:read, telemetry:write — missing fleet:read). Only real recorded events are evaluated for historical-log conflicts.",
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
      "Answer ONLY from the evidence; cite ids/hashes/scopes; distinguish VERIFIED real cryptographic checks from RECORDED logs, CONTEXT telemetry and (defensive-only) SYNTHETIC flags. Never invent facts. Never claim MDM, host TPM/hardware custody or mainnet anchoring as Pakeeza evidence; the ChromeOS host is managed, the Linux Chrome inside Crostini is the unmanaged layer.",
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
      return ["Is this a real recorded event?", "What flagged this event as synthetic?", "What would synthetic load-test data mean?"];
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
      { id: "web3", label: "Web3 & ZK" },
      { id: "endpoint", label: "Endpoint & Ops" },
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
    $("#footerMeta").textContent = `evidence pack built ${d.generated_at} · ${fmtInt(d.metrics.events_total)} real evidence events (0 synthetic) · schema ${d.schema}`;
  }

  function heroHtml() {
    const m = ds().metrics;
    const realVerified = m.real_verified ?? m.verified;
    return `
      <section class="hero">
        <div>
          <h1>Ask your audit trail <em>what happened — and why.</em></h1>
          <p>Pakeeza Trust Copilot turns signed receipts, a hash-chained policy ledger, mTLS handshake logs, GhostLane broadcasts, SSH-signed TLS proofs and Chrome Reporting signals into plain-language answers — grounded in a real-only evidence pack, with an honest line between cryptographic verification and telemetry.</p>
        </div>
        <div class="hero-chips">
          <span class="pill ok">● ${fmtInt(realVerified)} verified real events</span>
          <span class="pill info">${fmtInt(m.events_total)} real events · 0 synthetic</span>
          <span class="pill violet">Ed25519 + mTLS</span>
          <span class="pill info">Built for Google AI Studio</span>
        </div>
      </section>`;
  }

  function statsHtml() {
    const m = ds().metrics;
    const realVerified = m.real_verified ?? m.verified;
    const realDenied = m.real_denied ?? m.denied;
    const realWarnings = m.real_warnings ?? m.warnings;
    const realAnchors = m.real_trust_anchors ?? 0;
    return `
      <section class="stats" aria-label="Evidence pack metrics">
        <div class="stat"><div class="num">${fmtInt(m.events_total)}</div><div class="lbl">Real events · 0 synthetic</div></div>
        <div class="stat ok"><div class="num">${fmtInt(realVerified)}</div><div class="lbl">Verified</div></div>
        <div class="stat deny"><div class="num">${realDenied}</div><div class="lbl">Denied</div></div>
        <div class="stat warn"><div class="num">${realWarnings}</div><div class="lbl">Warnings</div></div>
        <div class="stat ok"><div class="num">${fmtInt(realAnchors)}</div><div class="lbl">Trust anchors</div></div>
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
          badge = '<span class="badge warning" title="Defensive check: event flagged synthetic — should not exist in this real-only pack">synthetic</span>';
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
      ["all", "All events (real-only)", m.events_total],
      ["real", "Real evidence", m.real_events ?? m.events_total],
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
      blocks.push(kv("Generator", ev.generator || "synthetic generator", true));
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
      if (ev.ledger_records_total != null) blocks.push(kv("Ledger status record", `${ev.ledger_record_index ?? "—"} of ${ev.ledger_records_total}`));
      if (ev.occurrences_in_ledger != null) blocks.push(kv("Occurrences", String(ev.occurrences_in_ledger)));
      blocks.push(kv("Host", ev.host || "—", true));
      blocks.push(kv("Service is_active", boolText(ev.mysterium_service?.is_active), false, valueClass(ev.mysterium_service?.is_active)));
      blocks.push(kv("TequilAPI reachable", boolText(ev.tequilapi?.ok), false, valueClass(ev.tequilapi?.ok)));
      blocks.push(kv("myst CLI available", boolText(ev.myst_cli?.available), false, valueClass(ev.myst_cli?.available)));
      blocks.push(kvWide("Service error", ev.mysterium_service?.error || ev.tequilapi?.error || "—", true));
    } else if (e.type === "network_signal") {
      blocks.push(kv("Device", ev.deviceName || e.actor, true));
      blocks.push(kv("User", ev.deviceUser || "—"));
      blocks.push(kv("Trust anchor", "NO — telemetry only", false, "warn"));
      if (ev.event === "badNavigationEvent") {
        blocks.push(kvWide("Blocked URL", ev.url || "—", true));
        blocks.push(kv("Bad navigation reason", ev.reason || "—"));
        blocks.push(kv("Navigation result", ev.result || "—", false, ev.result === "BYPASSED" ? "warn" : "ok"));
        blocks.push(kv("Remote IP", ev.remoteIp || "—", true));
      } else {
        blocks.push(kv("Event", ev.event || "—", true));
        if (ev.extensionName) blocks.push(kv("Extension", `${ev.extensionName} ${ev.extensionVersion || ""}`.trim()));
        if (ev.extensionAction) blocks.push(kv("Extension action", ev.extensionAction));
        if (ev.extensionSource) blocks.push(kv("Extension source", ev.extensionSource));
        if (ev.extensionId) blocks.push(kv("Extension ID", ev.extensionId, true));
        blocks.push(kv("Browser", ev.browserVersion || "—"));
        blocks.push(kv("Remote IP", ev.remoteIp || "—", true));
      }
      if (ev.extensions) {
        blocks.push(kvWide("Extensions", ev.extensions.map((x) => `${x.extensionName} ${x.extensionVersion} (${x.extensionAction})`).join(" · ")));
        blocks.push(kvWide("Remote IPs", ev.extensions.map((x) => x.remoteIp).filter(Boolean).join(", ") || "—", true));
      }
      if (ev.events) {
        blocks.push(kvWide("Navigation events", ev.events.map((x) => `${x.result} · ${x.reason} · ${x.url}`).join(" | ")));
        blocks.push(kvWide("Remote IPs", (ev.remoteIps || []).join(", ") || "—", true));
      }
    } else if (e.type === "crypto_proof") {
      blocks.push(kv("Proof host", ev.host || e.actor || "—", true));
      blocks.push(kv("Proof user", ev.user || "—"));
      blocks.push(kv("Project", ev.project || "—"));
      blocks.push(kv("Key fingerprint", ev.key_fingerprint || "—", true));
      blocks.push(kv("Canonical SHA-256 matches", boolText(ev.canonical_sha256_matches), false, valueClass(ev.canonical_sha256_matches)));
      blocks.push(kvWide("Recorded SHA-256", ev.sha256 || "—", true));
      blocks.push(kvWide("Recomputed SHA-256", ev.canonical_sha256_recomputed || "—", true));
      blocks.push(kv("SSH signature verified", boolText(ev.signature_verified), false, valueClass(ev.signature_verified)));
      blocks.push(kv("Signature file", ev.signature_file || "—", true));
      blocks.push(kv("Verify namespace", "tls-proof", true));
    }

    // Notes
    const notes = [];
    if (isSynthetic(e)) {
      notes.push(`<div class="note-box warn"><strong>Synthetic event (defensive check).</strong> Flagged <code>synthetic: true</code> / <code>${esc(ev.generator || "synthetic generator")}</code> (seed ${esc(ev.seed ?? "—")}). This real-only evidence pack should contain 0 synthetic events; do not cite this row as audit evidence.</div>`);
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
    if (ev.note) {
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
                ${isSynthetic(ev) ? '<span class="badge warning" title="Defensive check: event flagged synthetic — should not exist in this real-only pack">synthetic</span>' : ""}
                <span>${esc(TYPE_LABEL[ev.type] || ev.type)}</span>
                <code>${esc(ev.actor)}</code>
                ${ev.role ? `<span>· ${esc(ev.role)}</span>` : ""}
              </div>
              <div class="detail-sub" style="margin-top:6px">
                <span>${esc(fmtTs(ev.ts))}</span><span>·</span><span>${esc(ev.source)}</span>
                ${isSynthetic(ev) ? '<span class="pill warn" style="font-size:10px;padding:1px 7px">synthetic — unexpected</span>' : ev.trust_anchor === false ? '<span class="pill warn" style="font-size:10px;padding:1px 7px">not a trust anchor</span>' : '<span class="pill ok" style="font-size:10px;padding:1px 7px">trust anchor</span>'}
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
            ${snap ? kv("Web3/ZK network", `${snap.web3_network || "—"} · chain ${snap.web3_chain_id ?? "—"}`, true) : kv("Web3/ZK network", "—")}
            ${snap ? kv("Web3/ZK mainnet", snap.web3_mainnet_deployed ? "deployed" : "NOT deployed · NOT claimed", false, snap.web3_mainnet_deployed ? "" : "ok") : kv("Web3/ZK mainnet", "—")}
            ${snap ? kv("Web3/ZK checks", `offline ${snap.web3_offline_checks_passed ?? "—"}/${snap.web3_offline_checks_total ?? "—"} · live ${snap.web3_live_checks_passed ?? "—"}/${snap.web3_live_checks_total ?? "—"}`) : kv("Web3/ZK checks", "—")}
            ${kvWide("Web3 verifier (Sepolia testnet, from snapshot)", snap ? (snap.web3_zk_verifier_address || "—") : "—", true)}
            ${snap && snap.adagio_organization_id ? kv("Adagio org (snapshot)", `${snap.adagio_organization_id} · ${snap.adagio_publisher_id || "—"} · ${snap.adagio_seller_type || "—"}`, true) : ""}
            ${snap && snap.adagio_partners_total !== undefined ? kv("Adagio partners (snapshot)", `${snap.adagio_partners_total} connected · ${snap.adagio_partners_active_ads_txt ?? "—"} active ads.txt · ${snap.adagio_partners_pending_whitelisting ?? "—"} pending comment · ${snap.adagio_partners_not_listed ?? "—"} not listed`) : ""}
            ${snap && snap.adagio_ads_txt_sha256 ? kv("Adagio ads.txt (snapshot)", `${snap.adagio_ads_txt_live_verified ? "live ✓" : "not live-verified"} · sha256 ${String(snap.adagio_ads_txt_sha256).slice(0, 16)}…`, true) : ""}
            ${snap && snap.org_organization_id ? kv("Google Cloud org (snapshot)", `${snap.org_display_name || "info-org"} · organizations/${snap.org_organization_id} · ${snap.org_lifecycle_state || "—"}`, true) : ""}
            ${snap && snap.org_admin_principals !== undefined ? kv("Org admins (snapshot)", `${snap.org_admin_principals} Organization Administrator principals · probes ${snap.org_admin_permission_probes_passed ?? "—"}/${snap.org_admin_principals} × ${snap.org_admin_permissions_per_probe ?? "—"} permissions · ${snap.org_admin_verified ? "verified ✓" : "not verified"}`, true) : ""}
            ${snap && snap.org_projects !== undefined ? kv("Org inventory (snapshot)", `${snap.org_folders ?? "—"} folder (${snap.org_folder_name || "—"}) · ${snap.org_projects} projects · ${snap.org_policies} org policies (${snap.org_policies_enforced ?? "—"} enforced, ${snap.org_policies_reset_to_default ?? "—"} reset)`, true) : ""}
            ${snap && snap.org_governance_service_account ? kv("Org governance SA (snapshot)", `${snap.org_governance_service_account} · orgpolicy.policyAdmin=${snap.org_governance_service_account_org_policy_admin === true} · user-managed keys=${snap.org_governance_service_account_user_managed_keys ?? "—"} · billing accounts=${snap.org_billing_accounts_visible ?? "—"}`, true) : ""}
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

  // ---------- rendering: Adagio monetization sync panel ----------
  function monetizationPanelHtml() {
    const m = state.monetization;
    const doc = m.data;
    const loading = m.status === "loading" || m.status === "idle";
    const pill = doc
      ? `<span class="pill warn">read-only · no ad tags in PWA</span>`
      : `<span class="pill ${m.status === "error" ? "warn" : "info"}">${loading ? "loading…" : "unavailable"}</span>`;
    if (!doc) {
      return `
        <div class="panel span-2">
          <div class="panel-head"><span class="panel-title">Adagio monetization sync — org 1959</span>${pill}</div>
          <div class="panel-body"><div class="note-box">${m.status === "error" ? `Monetization status not loaded: ${esc(m.error || "unknown error")}.` : "Loading read-only Adagio organization, bidding-partner and ads.txt status…"}</div></div>
        </div>`;
    }
    const org = doc.organization || {};
    const s = doc.partner_summary || {};
    const ads = doc.ads_txt || {};
    const live = ads.live || {};
    const api = doc.api || {};
    const quota = api.quota || {};
    const integ = doc.integration || {};
    const domains = doc.domains || {};
    const dnsText = (host) => {
      const d = domains[host];
      if (!d) return "not checked";
      return d.resolves ? `resolves · ${(d.a || []).join(", ")}` : `does NOT resolve (${d.error || "no A record"})`;
    };
    const badge = (st) => st === "active_ads_txt_line"
      ? `<span class="pill ok" style="font-size:10px;padding:1px 7px">active ads.txt line</span>`
      : st === "pending_bidder_whitelisting"
        ? `<span class="pill warn" style="font-size:10px;padding:1px 7px">pending whitelisting · ads.txt comment</span>`
        : `<span class="pill deny" style="font-size:10px;padding:1px 7px">not listed in ads.txt</span>`;
    const partnerRows = (doc.bidding_partners || []).map((p) => {
      const lines = (p.ads_txt_lines || []).map((l) => `<code>${esc(l.domain)}, ${esc(l.seller_id)}, ${esc(l.relationship)}${l.cert_authority_id ? `, ${esc(l.cert_authority_id)}` : ""}</code>`).join(" · ");
      return `
        <div class="anchor-row">
          <div class="anchor-seq">${esc(String(p.seat_id))}</div>
          <div class="anchor-body">
            <div><strong style="color:var(--text)">${esc(p.partner || p.bidder_key)}</strong> · bidder <code>${esc(p.bidder_key)}</code> ${badge(p.ads_txt_status)}</div>
            <div style="margin-top:3px;font-size:11.5px">${lines || "no ads.txt line in the local file — copy the exact seller line from the Adagio dashboard (not guessed)"}</div>
          </div>
        </div>`;
    }).join("");
    return `
      <div class="panel span-2">
        <div class="panel-head"><span class="panel-title">Adagio monetization sync — org ${esc(org.organization_id || "1959")}</span>${pill}</div>
        <div class="panel-body">
          <div class="kv-grid" style="grid-template-columns:repeat(3,minmax(0,1fr))">
            ${kv("Organization", `${org.organization_id || "—"} · publisher ${org.publisher_id || "—"}`, true)}
            ${kv("Seller type / Prebid bidder", `${org.seller_type || "—"} · ${org.prebid_bidder || "adagio"}`)}
            ${kv("Status (recorded locally)", org.status_recorded_locally || "—")}
            ${kv("Connected bidding partners", `${s.total ?? "—"} seats · ${s.with_ads_txt_lines ?? "—"} with ads.txt lines`, true)}
            ${kv("ads.txt status", `${s.active_ads_txt_lines ?? "—"} active · ${s.pending_whitelisting_recorded_in_ads_txt ?? "—"} pending comment · ${s.not_listed_in_ads_txt ?? "—"} not listed`)}
            ${kv("ads.txt records", `${ads.records_total ?? "—"} total · ${ads.publisher_records ?? "—"} publisher · ${ads.partner_records ?? "—"} partner`)}
            ${kv("ads.txt SHA-256 (local)", `${String(ads.sha256 || "—").slice(0, 32)}…`, true)}
            ${kv("ads.txt live", `${live.http_status === 200 && live.matches_local ? "HTTP 200 · matches local SHA-256 ✓" : live.http_status ? `HTTP ${live.http_status} · matches=${live.matches_local}` : "not verified"}`)}
            ${kv("Adagio API quota (exports)", `${quota.http_status === 200 ? `HTTP 200 · ${quota.current_count}/${quota.monthly_quota}` : quota.http_status ? `HTTP ${quota.http_status}` : "not checked"}`)}
            ${kv("Partner seat API", `${api.seats?.http_status === 403 ? "HTTP 403 — partners from Darogha UI export" : api.seats?.http_status ? `HTTP ${api.seats.http_status}` : "not checked"}`)}
            ${kv("pakeeza.io DNS", dnsText("pakeeza.io"))}
            ${kv("js.adagio.io DNS", dnsText("js.adagio.io"))}
            ${kvWide("Integration status", integ.status || "—")}
            ${kv("Checked at", doc.checked_at || "—")}
          </div>
          <div class="note-box warn" style="margin-top:10px">
            <strong>Read-only and honest:</strong> no Adagio ad tag, Prebid bundle or ad slot is installed in this PWA, and <strong>no revenue, fill rate or impressions are claimed</strong>. The org/partner list comes from the local Darogha UI export (<code>data/monetization/adagio-partners.json</code>) because the Adagio API returns <code>403 Forbidden</code> for partner seats with the available key; whitelisting status is read only from the "Pending Bidder Whitelisting" comments in <code>ads.txt</code>. <code>pakeeza.io</code> and <code>js.adagio.io</code> do not resolve, and Adkernel / Admatic have no ads.txt lines yet — copy exact seller lines from the Adagio dashboard (never guess).
          </div>
          <div style="margin-top:10px"><strong style="font-size:12.5px">Bidding partners (${(doc.bidding_partners || []).length})</strong>${partnerRows}</div>
          <div class="note-box" style="margin-top:10px"><strong>Limits:</strong> ${(doc.limits || []).map((x) => esc(x)).join(" ")}</div>
        </div>
      </div>`;
  }

  // ---------- rendering: Google Cloud organization authority panel ----------
  function governancePanelHtml() {
    const g = state.governance;
    const doc = g.data;
    const loading = g.status === "loading" || g.status === "idle";
    const pill = doc
      ? `<span class="pill ok">read-only · Organization Administrator verified</span>`
      : `<span class="pill ${g.status === "error" ? "warn" : "info"}">${loading ? "loading…" : "unavailable"}</span>`;
    if (!doc) {
      return `
        <div class="panel span-2">
          <div class="panel-head"><span class="panel-title">Google Cloud organization authority — info-org</span>${pill}</div>
          <div class="panel-body"><div class="note-box">${g.status === "error" ? `Organization status not loaded: ${esc(g.error || "unknown error")}.` : "Loading the read-only Google Cloud organization / administrator-authority snapshot…"}</div></div>
        </div>`;
    }
    const org = doc.organization || {};
    const admin = doc.administrator_authority || {};
    const summary = doc.summary || {};
    const impl = doc.implementation || {};
    const policies = doc.org_policies || {};
    const gsa = doc.governance_service_account || {};
    const billing = doc.billing || {};
    const principals = admin.principals || [];
    const tests = admin.permissions_tested || [];
    const principalRows = principals.map((p) => {
      const t = p.permission_test || {};
      const folderRoles = Object.entries(p.folder_roles || {})
        .map(([folder, roles]) => `${folder}: ${roles.join(", ")}`)
        .join(" · ");
      return `
        <div class="anchor-row">
          <div class="anchor-seq">${t.ok ? "✓" : "!"}</div>
          <div class="anchor-body">
            <div><strong style="color:var(--text)">${esc(p.email || p.principal)}</strong> <span class="pill ${p.is_org_admin ? "ok" : "deny"}" style="font-size:10px;padding:1px 7px">Organization Administrator</span> <span class="pill info" style="font-size:10px;padding:1px 7px">${esc(String(p.role_count_at_org ?? "—"))} org roles</span></div>
            <div style="margin-top:3px;font-size:11.5px">testIamPermissions (read-only) HTTP ${esc(String(t.http_status ?? "—"))} · ${esc(String(t.granted_count ?? 0))}/${esc(String(t.requested_count ?? tests.length))} permissions granted · missing: ${esc((t.missing || []).join(", ") || "none")}</div>
            ${folderRoles ? `<div style="margin-top:2px;font-size:11.5px">Folder roles — ${esc(folderRoles)}</div>` : ""}
          </div>
        </div>`;
    }).join("");
    const policyRows = (policies.policies || []).map((p) => {
      let ruleText = "unspecified";
      if (p.mode === "reset") ruleText = "reset to default (no rules)";
      else if (p.mode === "boolean") {
        const v = (p.rules || []).map((r) => r.enforce).find((x) => typeof x === "boolean");
        ruleText = `enforce=${v === true ? "true" : v === false ? "false" : "—"}`;
      } else if (p.mode === "list") ruleText = JSON.stringify((p.rules || [])[0]?.values || {});
      const badgeClass = p.state === "enforced" ? "ok" : p.state === "reset_to_default" ? "warn" : "info";
      return `
        <div class="anchor-row">
          <div class="anchor-seq">${p.state === "enforced" ? "✓" : "–"}</div>
          <div class="anchor-body">
            <div><strong style="color:var(--text)">${esc(p.constraint)}</strong> <span class="pill ${badgeClass}" style="font-size:10px;padding:1px 7px">${esc(p.state)}</span></div>
            <div style="margin-top:2px;font-size:11.5px"><code>${esc(ruleText)}</code></div>
          </div>
        </div>`;
    }).join("");
    return `
      <div class="panel span-2">
        <div class="panel-head"><span class="panel-title">Google Cloud organization authority — ${esc(org.display_name || "info-org")} (${esc(org.id || "125155450397")})</span>${pill}</div>
        <div class="panel-body">
          <div class="kv-grid" style="grid-template-columns:repeat(3,minmax(0,1fr))">
            ${kv("Organization", `${org.display_name || "info-org"} · organizations/${org.id || "—"}`, true)}
            ${kv("Lifecycle / created", `${org.lifecycle_state || "—"} · ${fmtTs(org.created_at)}`)}
            ${kv("Snapshot collected as", doc.collected_as || "—", true)}
            ${kv("Organization Administrator role", `${admin.role_title || "Organization Administrator"} · ${admin.role || "—"}`, true)}
            ${kv("Org admin principals", `${summary.org_admin_principals ?? principals.length} · expected ${summary.org_admin_expected_principals ?? "—"} · bindings match=${summary.org_admin_bindings_match_expected === true}`)}
            ${kv("Read-only permission probes", `${summary.permission_probes_passed ?? "—"}/${summary.org_admin_expected_principals ?? "—"} passed · ${tests.length} permissions each`, true)}
            ${kv("Org Policy admins", `${(admin.org_policy_admins || []).length} principals (2 users + org-governance-manager SA)`)}
            ${kv("Folder", (doc.folders || []).map((f) => `${f.display_name} (${f.projects_count} projects)`).join(", ") || "none")}
            ${kv("Projects under org", `${(doc.projects || []).length} · the-lord-sea #${doc.project_summary?.the_lord_sea_present ? "274550704572" : "—"}`, true)}
            ${kv("Governance service account", gsa.email || "—", true)}
            ${kv("SA org / project roles", `${(gsa.org_roles || []).join(", ") || "—"} · ${(gsa.project_roles || []).join(", ") || "—"}`)}
            ${kv("SA keys", `user-managed ${gsa.keys?.user_managed ?? "—"} · system-managed ${gsa.keys?.system_managed ?? "—"}`)}
            ${kv("Org policies", `${policies.total ?? "—"} total · ${policies.enforced_count ?? "—"} enforced · ${policies.reset_to_default_count ?? "—"} reset to default`)}
            ${kv("Org Policy API", `${policies.api || "orgpolicy.googleapis.com"} enabled on the-lord-sea=${policies.api_enabled_on_the_lord_sea === true}`, true)}
            ${kv("Billing accounts visible", `${billing.visible_accounts ?? "—"} visible · ${billing.open_accounts ?? "—"} open`)}
            ${kvWide("Projects", (doc.projects || []).map((p) => `${p.project_id} (#${p.project_number})`).join(" · ") || "—")}
            ${kv("Checked at", doc.checked_at || "—")}
          </div>
          <div class="note-box warn" style="margin-top:10px">
            <strong>Read-only and honest:</strong> the sync collects organization metadata with the user's <code>gcloud</code> OAuth session and <strong>does not modify IAM, org policies, folders or projects</strong>. The 14-permission check uses <code>organizations.testIamPermissions</code>, a read-only probe; it confirmed write-capable permissions such as <code>organizations.setIamPolicy</code>, <code>folders.create</code>, <code>projects.create</code>/<code>move</code> and <code>projects.setIamPolicy</code> without executing them. The only setup write was enabling <code>orgpolicy.googleapis.com</code> on <code>the-lord-sea</code> so <code>gcloud org-policies list --organization=...</code> works. No OAuth token, service-account key or secret is stored.
            <br/><strong>What org admin does NOT grant:</strong> Google Workspace / Chrome Admin console, Google Tag Manager container rights, Adagio dashboard access, a billing account (0 visible; billing disabled), KMS/HSM custody, or a funded mainnet signer. The snapshot is governance metadata, not a security audit.
          </div>
          <div style="margin-top:10px"><strong style="font-size:12.5px">Organization Administrator principals (${principals.length})</strong>${principalRows}</div>
          <div style="margin-top:10px"><strong style="font-size:12.5px">Organization policies (${(policies.policies || []).length})</strong>${policyRows}</div>
          <div class="note-box" style="margin-top:10px"><strong>Limits:</strong> ${(doc.limits || []).map((x) => esc(x)).join(" ")}</div>
        </div>
      </div>`;
  }

  // ---------- rendering: Supabase/Postgres mirror + platform records analysis ----------
  function supabasePanelHtml() {
    const s = state.supabase;
    const doc = s.data;
    const loading = s.status === "loading" || s.status === "idle";
    const pill = doc
      ? `<span class="pill ${doc.schema_info?.public_read_only === true && doc.local_validation?.ok === true ? "ok" : "warn"}">schema-ready · hosted ${doc.project?.hosted_project_provisioned === true ? "linked" : "not provisioned"}</span>`
      : `<span class="pill ${s.status === "error" ? "warn" : "info"}">${loading ? "loading…" : "unavailable"}</span>`;
    if (!doc) {
      return `
        <div class="panel span-2">
          <div class="panel-head"><span class="panel-title">Supabase / Postgres mirror &amp; platform records analysis</span>${pill}</div>
          <div class="panel-body"><div class="note-box">${s.status === "error" ? `Supabase status not loaded: ${esc(s.error || "unknown error")}.` : "Loading Supabase schema status and the platform records analysis…"}</div></div>
        </div>`;
    }
    const si = doc.schema_info || {};
    const rec = doc.records || {};
    const proj = doc.project || {};
    const integ = doc.integration || {};
    const lv = doc.local_validation || {};
    const live = doc.live || {};
    const a = doc.platform_analysis || {};
    const ds = a.dataset || {};
    const chain = a.integrity || {};
    const acc = a.access || {};
    const w3 = a.web3_zk || {};
    const ad = a.monetization_adagio || {};
    const org = a.governance_info_org || {};
    const tablesText = (rec.tables || []).map((t) => `${t.name} ${fmtInt(t.rows)}`).join(" · ");
    const blockers = (doc.blockers || []).map((b) => `<li>${esc(b)}</li>`).join("");
    return `
      <div class="panel span-2">
        <div class="panel-head"><span class="panel-title">Supabase / Postgres mirror &amp; platform records analysis</span>${pill}</div>
        <div class="panel-body">
          <div class="kv-grid" style="grid-template-columns:repeat(3,minmax(0,1fr))">
            ${kv("Mirror shape", `${si.table_count ?? "—"} tables · ${si.view_count ?? "—"} views · ${fmtInt(rec.total_rows || 0)} rows`)}
            ${kv("Row-level security", `${si.public_read_only === true ? "public read-only" : "review"} · ${si.public_select_policies ?? "—"} SELECT policies · ${si.write_policies_for_anon_authenticated ?? "—"} public write policies`, true)}
            ${kv("Local Postgres validation", lv.ok === true ? `PASS ${lv.checks_passed ?? "—"}/${lv.checks_total ?? "—"} · PGlite (PostgreSQL 19 WASM)` : "not validated")}
            ${kv("Hosted Supabase project", `${proj.hosted_project_provisioned === true ? "linked" : "NOT provisioned"} · push ${proj.hosted_push_performed === true ? "performed" : "not performed"}`)}
            ${kv("Write model", `service_role only · client write=${integ.client_write_access === true} · key in client=false`)}
            ${kv("Migration SHA-256", shortHash(si.migration_sha256, 24), true)}
            ${kv("Events (records)", `${fmtInt(ds.events_total || 0)} real evidence events (${ds.real_by_decision?.verified ?? "—"} verified, ${ds.real_by_decision?.denied ?? "—"} denied, ${ds.real_by_decision?.warning ?? "—"} warning) + ${fmtInt(ds.synthetic_events || 0)} synthetic (real-only pack)`, true)}
            ${kv("Data quality", `${ds.duplicate_ids ?? "—"} duplicate IDs · ${ds.missing_required_fields ?? "—"} missing fields · ${ds.invalid_timestamps ?? "—"} invalid timestamps · ${ds.synthetic_label_mismatches ?? "—"} label mismatches`)}
            ${kv("Integrity", `verifier ${chain.verifier_checks_passed ?? "—"}/${chain.verifier_checks_total ?? "—"} · ledger ${chain.ledger_entries ?? "—"} entries valid=${chain.ledger_chain_valid === true} · chain ${chain.chain_event_count ?? "—"} real links`)}
            ${kv("Access simulation", `${acc.devices ?? "—"} devices × ${acc.routes ?? "—"} routes = ${acc.simulations ?? "—"} (${acc.allowed ?? "—"} ALLOWED / ${acc.denied ?? "—"} DENIED) · legacy conflicts ${acc.legacy_conflict_count ?? "—"}`)}
            ${kv("Web3/ZK (testnet)", `${w3.network || "—"} chain ${w3.chain_id ?? "—"} · offline ${w3.offline_checks_passed ?? "—"}/${w3.offline_checks_total ?? "—"} · mainnet NOT deployed/claimed`)}
            ${kv("Adagio (read-only)", `org ${ad.organization_id ?? "—"} · ${ad.partners_total ?? "—"} partners (${ad.partners_active_ads_txt ?? "—"} active) · no ad tag in PWA · no revenue claimed`)}
            ${kv("Google Cloud org", `${org.display_name || "info-org"} (${org.organization_id ?? "—"}) · ${org.org_admin_principals ?? "—"} admins × ${org.permissions_per_probe ?? "—"} permissions · ${org.projects ?? "—"} projects · ${org.org_policies ?? "—"} policies · ${org.billing_accounts_visible ?? "—"} billing accounts`, true)}
            ${kv("Trust anchors & legacy logs", `trust anchors ${ds.real_trust_anchors ?? "—"} · synthetic trust anchors ${ds.synthetic_trust_anchors ?? "—"} · legacy mTLS predating policy v2 ${ds.legacy_mtls_predating_policy_v2 ?? "—"}/${ds.real_mtls_logs ?? "—"}`)}
            ${kv("Snapshot", `${doc.schema || "—"} · ${doc.checked_at || "—"}`, true)}
          </div>
          <div class="note-box" style="margin-top:10px"><strong>Rows per table:</strong> <span style="font-family:var(--mono);font-size:11px">${esc(tablesText)}</span></div>
          <div class="note-box warn" style="margin-top:10px">
            <strong>Read-only and honest:</strong> the Supabase/Postgres schema (<code>supabase/migrations/20261228000000_pakeeza_platform.sql</code>, ${si.table_count ?? "—"} tables + ${si.view_count ?? "—"} views) and generated seed SQL were executed locally against <strong>PGlite</strong> (PostgreSQL 19 WASM) with RLS verified: <code>anon</code>/<code>authenticated</code> can SELECT only, writes are denied, and <code>service_role</code> writes work; this is <strong>not</strong> a hosted Supabase test. <strong>No hosted Supabase project is linked here</strong> (no SUPABASE_URL / anon / service-role key in the environment), no Supabase key is stored in the repo, status JSON or Firestore, and this PWA reads the static <code>/data/supabase/supabase-status.json</code> rather than querying Supabase directly. Supabase Auth/Storage/Realtime are not configured. ${live.configured === true ? "" : "Live Supabase probe: not configured. "}The pack is real-only (36 events, <code>synthetic: false</code>, 0 synthetic rows; the legacy <code>synthetic_scale_events</code> view returns 0 rows); Web3 remains Sepolia testnet only; Adagio installs no ad tags and claims no revenue; info-org is a read-only snapshot.
          </div>
          ${blockers ? `<div class="note-box" style="margin-top:10px"><strong>Blockers (see docs/supabase.md):</strong><ul class="list-plain" style="margin-top:6px">${blockers}</ul></div>` : ""}
          <div class="note-box" style="margin-top:10px"><strong>Limits:</strong> ${(doc.limits || []).map((x) => esc(x)).join(" ")}</div>
        </div>
      </div>`;
  }

  // ---------- rendering: evidence & limits ----------
  // ---------- rendering: managed endpoint & ops (host context only) ----------
  function endpointHtml() {
    const d = ds();
    const ep = d.context?.chromeos_endpoint || {};
    const tpm = d.context?.chromeos_cryptohome_tpm || {};
    const sup = state.endpoint;
    const rpt = sup.report;
    const hostBool = (v) => (v === true ? "true ✓" : v === false ? "false ✕" : "—");
    const epAvailable = ep.available === true;
    const tpmAvailable = tpm.available === true;

    const tpmItems = [
      ["IsMounted", tpm.mounted],
      ["TpmIsReady", tpm.tpm_ready],
      ["TpmIsEnabled", tpm.tpm_enabled],
      ["TpmIsOwned", tpm.tpm_owned],
      ["Pkcs11IsTpmTokenReady", tpm.pkcs11_tpm_token_ready],
      ["HasResetLockPermissions", tpm.has_reset_lock_permissions],
      ["crypto.IsTPMTokenReady", tpm.crypto_tpm_token_ready],
    ].map(([label, val]) =>
      kv(label, hostBool(val), true, val === true ? "ok" : val === false ? "deny" : "warn")
    ).join("");
    const recovery = tpm.cryptohome_recovery
      ? kv("Cryptohome recovery", tpm.cryptohome_recovery, true, tpm.cryptohome_recovery === "active" ? "ok" : "warn")
      : "";

    const rptChecks = Object.entries(rpt?.checks || {});
    const skippedCount = rptChecks.filter(([, c]) => c?.skipped === true || c?.ok === null || typeof c?.ok === "undefined").length;
    const failedCount = rptChecks.filter(([, c]) => c?.skipped !== true && c?.ok !== null && typeof c?.ok !== "undefined" && c?.ok !== true).length;
    const supPill = rpt
      ? `<span class="pill ${rpt.ok === true ? "ok" : "warn"}">${rpt.ok === true ? `offline checks healthy${skippedCount ? ` · ${skippedCount} live skipped` : ""}` : `${failedCount} check${failedCount === 1 ? "" : "s"} failed`}</span>`
      : `<span class="pill ${sup.status === "error" ? "warn" : "info"}">${sup.status === "loading" || sup.status === "idle" ? "loading…" : "unavailable"}</span>`;
    let supBody;
    if (!rpt) {
      supBody = `<div class="note-box">${sup.status === "error" ? `Infrastructure supervisor report not loaded: ${esc(sup.error || "unknown error")}.` : "Loading the latest infrastructure supervisor report…"}</div>`;
    } else {
      const checks = rptChecks;
      const rows = checks.length
        ? checks.map(([key, c]) => {
            const skipped = c?.skipped === true || c?.ok === null || typeof c?.ok === "undefined";
            const ok = c?.ok === true;
            const label = skipped ? "SKIP" : ok ? "PASS" : "FAIL";
            const cls = skipped ? "info" : ok ? "ok" : "warn";
            const mark = skipped ? "–" : ok ? "✓" : "!";
            const suffix = c?.context_only === true ? " · context only · not a trust anchor" : "";
            return `
            <div class="anchor-row">
              <div class="anchor-seq" style="${skipped ? "background:var(--sky-soft);color:var(--sky)" : ""}">${mark}</div>
              <div class="anchor-body">
                <div><strong style="color:var(--text)">${esc(key)}</strong> <span class="pill ${cls}" style="font-size:10px;padding:1px 7px">${label}</span><span style="font-size:10px;color:var(--dim)">${esc(suffix)}</span></div>
                <div style="margin-top:2px;font-size:11.5px">${esc(c?.detail || "—")}</div>
              </div>
            </div>`;
          }).join("")
        : `<div class="note-box">No checks recorded in the supervisor report.</div>`;
      supBody = `
        <div class="kv-grid" style="margin-bottom:8px">
          ${kv("Agent", rpt.agent || "—", true)}
          ${kv("Mode", rpt.mode || "—", true)}
          ${kv("Checked at", fmtTs(rpt.checked_at))}
          ${kv("Project", rpt.project || "—", true)}
          ${kv("Workspace", rpt.jira_workspace || "—", true)}
          ${kv("Check summary", `${rpt.summary?.passed ?? "—"} passed · ${rpt.summary?.failed ?? "—"} failed · ${rpt.summary?.skipped ?? skippedCount} skipped (live)`)}
        </div>
        ${rows}
        ${skippedCount ? `<div class="note-box" style="margin-top:8px">Live Jira / Firebase-GCloud rows are marked <strong>SKIP</strong>: this offline supervisor run did not contact those services and makes no live health claim about them.</div>` : ""}`;
    }

    return `
      <div class="evidence-grid">
        <div class="panel span-2">
          <div class="panel-head"><span class="panel-title">ChromeOS host endpoint — ${esc(ep.displayName || "5CD227324Z")}</span><span class="pill warn">managed host · context only · NOT a Pakeeza trust anchor</span></div>
          <div class="panel-body">
            <div class="kv-grid" style="grid-template-columns:repeat(3,minmax(0,1fr))">
              ${kv("Display name / serial", `${ep.displayName || "—"} / ${ep.serialNumber || "—"}`, true)}
              ${kv("Manufacturer / model", `${ep.deviceManufacturer || "—"} / ${ep.deviceModel || "—"}`, true)}
              ${kv("OS / OS version", `${ep.os || "—"} ${ep.osVersion || "—"}`, true)}
              ${kv("Browser version", ep.browserVersion || "—", true)}
              ${kv("Enrollment domain", ep.enrollmentDomain || "—", true, ep.enrollmentDomain === "info@fancythreadshouse.com" ? "ok" : "")}
              ${kv("Used as Pakeeza trust anchor", ep.used_as_trust_anchor === true ? "YES — unexpected" : "NO", true, ep.used_as_trust_anchor === true ? "deny" : "ok")}
              ${kv("Device / profile affiliation", `${(ep.affiliationIds || []).join(", ") || "—"} / ${(ep.profileAffiliationIds || []).join(", ") || "—"}`, true)}
              ${kv("Disk encrypted flag", String(ep.diskEncrypted ?? "—"), true)}
              ${kv("Screen lock secured / allowed", `${ep.screenLockSecured ?? "—"} / ${String(ep.allowScreenLock ?? "—")}`, true)}
              ${kv("Safe Browsing level", String(ep.safeBrowsingProtectionLevel ?? "—"), true)}
              ${kv("Site isolation / built-in DNS", `${String(ep.siteIsolationEnabled ?? "—")} / ${String(ep.builtInDnsClientEnabled ?? "—")}`, true)}
              ${kv("Realtime URL check / warning trigger", `${ep.realtimeUrlCheckMode ?? "—"} / ${ep.passwordProtectionWarningTrigger ?? "—"}`, true)}
              ${kvWide("Source", ep.source || "data/governance/endpoint-telemetry-5CD227324Z.json", true)}
            </div>
            <div class="note-box warn" style="margin-top:10px"><strong>Management boundary — do not blur the two layers.</strong> The ChromeOS host device <code>5CD227324Z</code> is genuinely enrolled/managed by <code>info@fancythreadshouse.com</code> (${esc(epAvailable ? "endpoint telemetry recorded" : "endpoint telemetry not present in this build")}). The separate <strong>Linux Google Chrome inside Crostini is the unmanaged layer</strong> and does not inherit ChromeOS policy. Pakeeza runs in Crostini and authorizes with the local Pakeeza CA mTLS certificate, signed policy bundle, ledger anchor and per-action signatures — <strong>not</strong> with ChromeOS enrollment, Chrome Reporting, the Google CA connector or host TPM readiness. This endpoint panel is context only.</div>
          </div>
        </div>

        <div class="panel">
          <div class="panel-head"><span class="panel-title">Cryptohome / TPM readiness — host telemetry</span><span class="pill warn">context only · not Pakeeza key custody</span></div>
          <div class="panel-body">
            ${tpmAvailable ? `<div class="kv-grid">${tpmItems}${recovery}</div>` : `<div class="note-box">Cryptohome/TPM telemetry is not present in this evidence pack build.</div>`}
            <div class="note-box" style="margin-top:10px">Host readiness checks only (<code>${esc(tpm.source || "data/governance/cryptohome-tpm-5CD227324Z.txt")}</code>). Pakeeza receipts keep <code>hardware_backed_claim: false</code>; TPM readiness is <strong>not</strong> an authorization trust anchor and is not claimed as TPM/HSM-backed key custody.</div>
          </div>
        </div>

        <div class="panel">
          <div class="panel-head"><span class="panel-title">Infrastructure supervisor — health report</span>${supPill}</div>
          <div class="panel-body">
            ${supBody}
            <div class="note-box" style="margin-top:10px">Repository/infra health check recorded by <code>tools/ai/infra-supervisor.mjs</code>; not an independent audit and not part of Pakeeza cryptographic evidence.</div>
          </div>
        </div>
      </div>`;
  }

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
            <div class="note-box" style="margin-top:10px"><strong>How it connects:</strong> verified policy v${p.sequence} → ledger tip anchor → root → ${fmtInt(chain.event_count)} real evidence links (oldest first) → tip. Recompute locally with <code>npm run verify</code>, <code>GET /api/verify</code> on the Node server, or MCP tool <code>pakeeza_verify_evidence</code>. This is a SHA-256 local tamper-evidence chain over all ${fmtInt(chain.event_count)} real events (0 synthetic events in the pack). It is <strong>not</strong> a blockchain, consensus system or mainnet anchor, and it complements (does not replace) the original Ed25519 receipts.</div>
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
          <div class="panel-body">
            <ul class="list-plain deny">${h.what_is_not_claimed.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
            <div class="note-box" style="margin-top:10px"><strong>Separation note:</strong> the policy ledger and evidence chain described here are local (no mainnet anchor). The separate <strong>Web3 &amp; ZK</strong> layer contains real Ethereum Sepolia <strong>testnet</strong> artifacts (Groth16 verifier + PGL token anchors #2 and #3) and explicitly does <strong>not</strong> claim any mainnet deployment or mainnet transaction.</div>
          </div>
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

        ${governancePanelHtml()}

        ${monetizationPanelHtml()}

        ${supabasePanelHtml()}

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
              ${kv("Enrollment domain", d.context.chrome_reporting_snapshot.enrollmentDomain || d.context.chromeos_endpoint?.enrollmentDomain || "—", true)}
              ${kv("Directory device ID", d.context.chrome_reporting_snapshot.directoryDeviceId ? d.context.chrome_reporting_snapshot.directoryDeviceId : "(empty in reporting payload; host still managed)", true)}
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
            <div class="note-box" style="margin-top:10px"><strong>Host vs Crostini boundary:</strong> ${esc(d.context.chrome_reporting_snapshot.managementNote || "The ChromeOS host is managed; the separate Linux Google Chrome inside Crostini is the unmanaged layer.")}</div>
            <div class="note-box warn" style="margin-top:10px"><strong>Not a trust anchor.</strong> Chrome Reporting events (extensions, bad navigations), Admin console connector/policy metadata, host endpoint telemetry, TPM readiness and DePIN node status are context only. The ChromeOS host is enrolled to <code>info@fancythreadshouse.com</code>, while the separate Linux Google Chrome inside Crostini is the unmanaged layer. Pakeeza authorization uses mTLS identity, signed policy and per-action signatures — not ChromeOS/MDM enrollment and not these browser policies. The Google CA connector is not the issuer of Pakeeza device certificates (those come from the local Pakeeza CA).</div>
          </div>
        </div>

        <div class="panel span-2">
          <div class="panel-head"><span class="panel-title">How Trust Copilot works</span><span class="pill info">Google AI Studio + Gemini</span></div>
          <div class="panel-body">
            <div class="kv-grid" style="grid-template-columns:repeat(3,minmax(0,1fr))">
              <div class="kv"><div class="k">1 · Real-only evidence pack</div><div class="v">Built by <code style="font-family:var(--mono)">data/build_dataset.py</code> from signed receipts, policy ledger, mTLS &amp; GhostLane logs, per-row Chrome Reporting signals, every DePIN ledger status row and SSH-signed TLS crypto proofs. All ${fmtInt(d.metrics.events_total)} events are real (${fmtInt(d.metrics.synthetic_events || 0)} synthetic); there is no scale-test padding.</div></div>
              <div class="kv"><div class="k">2 · Deterministic access logic</div><div class="v">Access Check compares device scopes against gateway route dependencies, and flags legacy logs that predate policy v2 — no model guessing involved. Only real recorded logs are evaluated for historical-log conflicts.</div></div>
              <div class="kv"><div class="k">3 · Gemini explanation layer</div><div class="v">On the hosted site, Gemini runs in the browser via <strong>Firebase AI Logic</strong> with <strong>App Check</strong> (reCAPTCHA Enterprise, one-time tokens) — no Gemini API key ships in the client. The local Node server adds a provider-agnostic AI federation when self-hosted. Both receive the structured evidence + strict system prompt (evidence only, label inferences, never claim MDM/TPM/mainnet); the deterministic local analyst takes over offline or when live AI is unavailable.</div></div>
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
      state.tab === "access" ? accessHtml() :
      state.tab === "web3" ? web3Html() :
      state.tab === "endpoint" ? endpointHtml() : evidenceHtml();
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
    const t = evt.target.closest("[data-tab],[data-scope],[data-filter],[data-page],[data-select-event],[data-suggestion],[data-ask],[data-device],[data-copy],[data-web3-live],[data-web3-recheck]");
    if (!t) return;

    if (t.dataset.tab) {
      state.tab = t.dataset.tab;
      render();
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    if (t.hasAttribute("data-web3-live")) {
      runWeb3Live();
      return;
    }
    if (t.hasAttribute("data-web3-recheck")) {
      runWeb3Offline().then(render).catch((err) => {
        state.web3.offline = { ok: false, checks: [{ id: "browser.init", ok: false, detail: String(err?.message || err) }], ran_at: new Date().toISOString() };
        render();
      });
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
        state.localServer = true;
        state.serverMode = j.mode === "gemini" || j.mode === "federation" ? "gemini" : "local-fallback";
      }
    } catch (_) { /* static hosting: local fallback */ }
    // Firebase browser integration and the Web3/ZK Sepolia verifier run in
    // parallel; any failure keeps the deterministic local analyst active.
    initFirebase();
    initWeb3();
    initMonetization();
    initGovernance();
    initSupabase();
    initEndpoint();
    render();
  }

  boot();
})();
