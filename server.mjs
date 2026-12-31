#!/usr/bin/env node
/**
 * Pakeeza Trust Copilot — app server (static + AI federation + verifier).
 *
 * Serves:
 *   /                       the app (app/index.html, app.js, styles.css, sw.js, manifest, icons)
 *   /data/trust-events.json the real-only 36-event evidence pack
 *   /api/explain            POST {question, context} -> federated AI answer (Gemini -> OpenAI-compatible -> offline analyst)
 *   /api/verify             GET -> offline evidence-chain + policy-ledger verification report
 *   /api/web3/verify        GET -> Web3/ZK artifact verification (offline; ?live=1 adds read-only Sepolia RPC)
 *   /data/monetization/*    Adagio org 1959 / bidding-partner sync status (read-only metadata, no secrets)
 *   /data/governance/*      Google Cloud organization info-org administrator-authority snapshot (read-only)
 *   /data/supabase/*        Supabase/Postgres mirror schema + platform records analysis status (no secrets)
 *   /api/health             GET -> live federation/fallback + Web3/ZK + Adagio + info-org + Supabase + endpoint/ops status (no secrets)
 *
 * Run:
 *   GEMINI_API_KEY=... node server.mjs
 *   PORT=8080 node server.mjs
 *
 * No API key ever reaches the browser. Live providers are tried server-side in
 * order with timeout/retry/circuit-breaker; otherwise the deterministic offline
 * analyst grounded in data/trust-events.json answers.
 */
import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createFederation } from "./tools/ai/federation.mjs";
import { loadDataset } from "./tools/ai/evidence.mjs";
import { verifyPack } from "./tools/evidence_chain.mjs";
import { verifyWeb3, loadWeb3Files, SEPOLIA_RPC_URL } from "./tools/web3_zk.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_DIR = path.join(__dirname, "app");
const PORT = Number(process.env.PORT || 8080);
const federation = createFederation({ env: process.env });

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Frame-Options": "DENY",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
};

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".md": "text/markdown; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
};

// Root URL -> source file on disk. Old /prototype paths redirect to root.
const ROUTES = new Map([
  ["/", path.join(APP_DIR, "index.html")],
  ["/index.html", path.join(APP_DIR, "index.html")],
  ["/app.js", path.join(APP_DIR, "app.js")],
  ["/firebase-config.js", path.join(APP_DIR, "firebase-config.js")],
  ["/web3-zk.js", path.join(APP_DIR, "web3-zk.js")],
  ["/styles.css", path.join(APP_DIR, "styles.css")],
  ["/sw.js", path.join(APP_DIR, "sw.js")],
  ["/manifest.webmanifest", path.join(APP_DIR, "manifest.webmanifest")],
  ["/data/trust-events.json", path.join(__dirname, "data", "trust-events.json")],
  ["/data/evidence-chain.json", path.join(__dirname, "data", "evidence-chain.json")],
  ["/data/web3/zk-status.json", path.join(__dirname, "data", "web3", "zk-status.json")],
  ["/data/web3/proof.json", path.join(__dirname, "data", "web3", "proof.json")],
  ["/data/web3/pakeeza-ledger-proof-bundle.json", path.join(__dirname, "data", "web3", "pakeeza-ledger-proof-bundle.json")],
  ["/data/web3/zk-verification.json", path.join(__dirname, "data", "web3", "zk-verification.json")],
  ["/data/web3/anchor-receipt.json", path.join(__dirname, "data", "web3", "anchor-receipt.json")],
  ["/data/web3/deployment-manifest.json", path.join(__dirname, "data", "web3", "deployment-manifest.json")],
  ["/data/web3/mainnet-status.json", path.join(__dirname, "data", "web3", "mainnet-status.json")],
  ["/data/web3/quality_check.zok", path.join(__dirname, "data", "web3", "quality_check.zok")],
  ["/data/monetization/adagio-status.json", path.join(__dirname, "data", "monetization", "adagio-status.json")],
  ["/data/monetization/adagio-partners.json", path.join(__dirname, "data", "monetization", "adagio-partners.json")],
  ["/data/governance/info-org-status.json", path.join(__dirname, "data", "governance", "info-org-status.json")],
  ["/data/governance/info-org.json", path.join(__dirname, "data", "governance", "info-org.json")],
  ["/data/governance/endpoint-telemetry-5CD227324Z.json", path.join(__dirname, "data", "governance", "endpoint-telemetry-5CD227324Z.json")],
  ["/data/governance/cryptohome-tpm-5CD227324Z.txt", path.join(__dirname, "data", "governance", "cryptohome-tpm-5CD227324Z.txt")],
  ["/data/infra-supervisor-report.json", path.join(__dirname, "data", "infra-supervisor-report.json")],
  ["/data/supabase/supabase-status.json", path.join(__dirname, "data", "supabase", "supabase-status.json")],
  ["/.well-known/assetlinks.json", path.join(__dirname, "private-app", "assetlinks.json")],
  ["/ads.txt", path.join(__dirname, "private-app", "ads.txt")],
]);
const APP_ICON_PREFIX = "/icons/";

let datasetPromise = null;
function getDataset() {
  if (!datasetPromise) datasetPromise = loadDataset();
  return datasetPromise;
}

let web3HealthPromise = null;
function getWeb3Health() {
  if (!web3HealthPromise) {
    web3HealthPromise = loadWeb3Files()
      .then((files) => {
        const summary = files.mainnetStatus || {};
        const verified = files.zkVerification?.onchain_verification?.proof_valid_on_deployed_verifier === true;
        return {
          network: "ethereum-sepolia",
          chain_id: summary.testnet?.chain_id || 11155111,
          mainnet_deployed: summary.mainnet_deployed === true,
          mainnet_claimed: summary.mainnet_claimed === true,
          recorded_verifier_verified: verified,
          verifier_address: files.zkVerification?.verifier_contract?.address || null,
          ledger_anchor_token_id: files.anchorReceipt?.token_id ?? null,
          zk_anchor_token_id: files.zkVerification?.anchor?.token_id ?? null,
        };
      })
      .catch((err) => ({ error: String(err?.message || err) }));
  }
  return web3HealthPromise;
}

let monetizationHealthPromise = null;
function getMonetizationHealth() {
  if (!monetizationHealthPromise) {
    monetizationHealthPromise = readFile(path.join(__dirname, "data", "monetization", "adagio-status.json"), "utf8")
      .then((raw) => {
        const doc = JSON.parse(raw);
        const org = doc.organization || {};
        const s = doc.partner_summary || {};
        const integ = doc.integration || {};
        return {
          organization_id: org.organization_id || null,
          publisher_id: org.publisher_id || null,
          seller_type: org.seller_type || null,
          partners_total: s.total ?? null,
          partners_active_ads_txt: s.active_ads_txt_lines ?? null,
          partners_pending_whitelisting_recorded: s.pending_whitelisting_recorded_in_ads_txt ?? null,
          partners_not_listed: s.not_listed_in_ads_txt ?? null,
          ads_txt_live_verified: integ.ads_txt_live_verified === true,
          ad_tag_installed_in_pwa: integ.adagio_ad_tag_installed_in_pwa === true,
          revenue_claimed: integ.revenue_claimed === true,
          checked_at: doc.checked_at || null,
        };
      })
      .catch((err) => ({ error: String(err?.message || err) }));
  }
  return monetizationHealthPromise;
}

let orgHealthPromise = null;
function getOrganizationHealth() {
  if (!orgHealthPromise) {
    orgHealthPromise = readFile(path.join(__dirname, "data", "governance", "info-org-status.json"), "utf8")
      .then((raw) => {
        const doc = JSON.parse(raw);
        const s = doc.summary || {};
        return {
          organization_id: s.organization_id || null,
          display_name: s.display_name || null,
          organization_admin_role: s.org_admin_role || null,
          organization_admin_principals: s.org_admin_principals ?? null,
          permission_probes_passed: s.permission_probes_passed ?? null,
          permissions_per_probe: s.permissions_per_probe ?? null,
          organization_admin_verified: s.organization_admin_verified === true,
          folders: s.folders ?? null,
          projects: s.projects ?? null,
          org_policies: s.org_policies ?? null,
          org_policies_enforced: s.org_policies_enforced ?? null,
          org_policy_api_enabled: s.org_policy_api_enabled === true,
          governance_service_account_org_policy_admin: s.governance_service_account_org_policy_admin === true,
          governance_service_account_user_managed_keys: s.governance_service_account_user_managed_keys ?? null,
          billing_accounts_visible: s.billing_accounts_visible ?? null,
          read_only_snapshot: s.read_only_snapshot === true,
          iam_modified_by_sync: s.iam_modified_by_sync === true,
          org_policies_modified_by_sync: s.org_policies_modified_by_sync === true,
          checked_at: doc.checked_at || null,
        };
      })
      .catch((err) => ({ error: String(err?.message || err) }));
  }
  return orgHealthPromise;
}

let supabaseHealthPromise = null;
function getSupabaseHealth() {
  if (!supabaseHealthPromise) {
    supabaseHealthPromise = readFile(path.join(__dirname, "data", "supabase", "supabase-status.json"), "utf8")
      .then((raw) => {
        const doc = JSON.parse(raw);
        const si = doc.schema_info || {};
        const rec = doc.records || {};
        const integ = doc.integration || {};
        const proj = doc.project || {};
        const ds = doc.platform_analysis?.dataset || {};
        const lv = doc.local_validation || {};
        return {
          schema: doc.schema || null,
          schema_ready: si.public_read_only === true && si.table_count === 10 && si.view_count === 3,
          tables: si.table_count ?? null,
          views: si.view_count ?? null,
          total_rows: rec.total_rows ?? null,
          events_total: ds.events_total ?? null,
          real_events: ds.real_events ?? null,
          synthetic_events: ds.synthetic_events ?? null,
          rls_public_read_only: si.public_read_only === true,
          public_select_policies: si.public_select_policies ?? null,
          public_write_policies: si.write_policies_for_anon_authenticated ?? null,
          local_validation_ok: lv.ok === true,
          local_validation_engine: lv.engine || null,
          migration_sha256: si.migration_sha256 || null,
          hosted_project_provisioned: proj.hosted_project_provisioned === true,
          hosted_push_performed: proj.hosted_push_performed === true,
          pwa_reads_supabase_directly: integ.pwa_reads_supabase_directly === true,
          client_write_access: integ.client_write_access === true,
          write_requires_service_role_key: integ.write_requires_service_role_key === true,
          secrets_stored: integ.secrets_stored === true,
          checked_at: doc.checked_at || null,
        };
      })
      .catch((err) => ({ error: String(err?.message || err) }));
  }
  return supabaseHealthPromise;
}

let endpointHealthPromise = null;
function getEndpointHealth() {
  if (!endpointHealthPromise) {
    endpointHealthPromise = Promise.all([
      readFile(path.join(__dirname, "data", "governance", "endpoint-telemetry-5CD227324Z.json"), "utf8")
        .then((raw) => JSON.parse(raw)).catch(() => ({})),
      readFile(path.join(__dirname, "data", "governance", "cryptohome-tpm-5CD227324Z.txt"), "utf8").catch(() => ""),
      readFile(path.join(__dirname, "data", "infra-supervisor-report.json"), "utf8")
        .then((raw) => JSON.parse(raw)).catch(() => ({})),
    ]).then(([ep, tpm, sup]) => ({
      enrollment_domain: ep.deviceEnrollmentDomain || null,
      host_managed: ep.deviceEnrollmentDomain === "info@fancythreadshouse.com",
      serial: ep.serialNumber || null,
      os: ep.os || null,
      os_version: ep.osVersion || null,
      browser_version: ep.browserVersion || null,
      tpm_ready: /^\s*TpmIsReady:\s*true\s*$/m.test(tpm),
      context_only: true,
      used_as_trust_anchor: false,
      supervisor_ok: sup.ok === true,
      supervisor_checked_at: sup.checked_at || null,
      note: "ChromeOS host telemetry is context only; the Linux Chrome inside Crostini is the unmanaged layer. Neither is a Pakeeza authorization trust anchor.",
    })).catch((err) => ({ error: String(err?.message || err) }));
  }
  return endpointHealthPromise;
}

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    ...SECURITY_HEADERS,
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
  });
  res.end(body);
}

async function readBody(req, limit = 1_000_000) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new Error("request body too large");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function resolveStatic(pathname) {
  if (ROUTES.has(pathname)) return ROUTES.get(pathname);
  if (pathname.startsWith(APP_ICON_PREFIX)) {
    const icon = path.basename(pathname);
    if (!/^[a-z0-9._-]+\.png$/i.test(icon)) return null;
    return path.join(APP_DIR, "icons", icon);
  }
  return null;
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);

    if (req.method === "GET" && (url.pathname === "/healthz" || url.pathname === "/api/health")) {
      const status = federation.status();
      const web3 = await getWeb3Health();
      const monetization = await getMonetizationHealth();
      const organization = await getOrganizationHealth();
      const supabase = await getSupabaseHealth();
      const endpoint = await getEndpointHealth();
      return sendJson(res, 200, {
        ok: true,
        mode: status.live ? "federation" : "local-fallback",
        model: "pakeeza-ai-federation",
        federation: status,
        web3,
        monetization,
        organization,
        supabase,
        endpoint,
      });
    }

    if (req.method === "GET" && url.pathname === "/api/web3/verify") {
      const live = ["1", "true", "yes"].includes(String(url.searchParams.get("live") || "").toLowerCase());
      const result = await verifyWeb3({
        live,
        rpcUrl: process.env.SEPOLIA_RPC_URL || SEPOLIA_RPC_URL,
        timeoutMs: 12000,
      });
      const ok = result.offline?.ok === true && (!live || result.live?.ok === true);
      return sendJson(res, ok ? 200 : live && result.offline?.ok ? 503 : 500, { ...result, ok });
    }

    if (req.method === "GET" && url.pathname === "/api/verify") {
      const report = await verifyPack();
      return sendJson(res, report.ok ? 200 : 500, report);
    }

    if (req.method === "POST" && url.pathname === "/api/explain") {
      const raw = await readBody(req);
      let parsed;
      try {
        parsed = JSON.parse(raw);
      } catch {
        return sendJson(res, 400, { error: "invalid JSON" });
      }
      const question = String(parsed.question || "").slice(0, 4000);
      if (!question.trim()) return sendJson(res, 400, { error: "question is required" });
      try {
        const dataset = await getDataset();
        const result = await federation.answer({
          question,
          context: parsed.context ?? {},
          dataset,
          allowOffline: true,
        });
        return sendJson(res, 200, {
          answer: result.answer,
          model: result.model,
          mode: result.mode,
          route: result.route,
        });
      } catch (err) {
        return sendJson(res, 502, { error: err?.message || "AI federation call failed" });
      }
    }

    if (req.method !== "GET" && req.method !== "HEAD") {
      return sendJson(res, 405, { error: "method not allowed" });
    }

    if (url.pathname === "/prototype" || url.pathname.startsWith("/prototype/")) {
      res.writeHead(301, { ...SECURITY_HEADERS, Location: "/", "Cache-Control": "no-cache" });
      return res.end();
    }

    const filePath = resolveStatic(url.pathname);
    if (!filePath) return sendJson(res, 404, { error: "not found" });

    let data;
    try {
      data = await readFile(filePath);
    } catch {
      return sendJson(res, 404, { error: "not found" });
    }
    const ext = path.extname(filePath);
    const isNoCache = ["/sw.js", "/manifest.webmanifest", "/", "/index.html"].includes(url.pathname);
    res.writeHead(200, {
      ...SECURITY_HEADERS,
      "Content-Type": MIME[ext] || (ext === ".webmanifest" ? "application/manifest+json" : "application/octet-stream"),
      "Content-Length": data.length,
      "Cache-Control": isNoCache ? "no-cache" : "public, max-age=60",
    });
    res.end(req.method === "HEAD" ? undefined : data);
  } catch (err) {
    sendJson(res, 500, { error: err?.message || "internal error" });
  }
});

server.listen(PORT, "0.0.0.0", () => {
  const status = federation.status();
  const providers = status.providers.map((p) => `${p.id}:${p.model}`).join(" -> ") || "none";
  console.log(
    `Pakeeza Trust Copilot on http://localhost:${PORT}/ (AI federation: ${providers}; offline analyst fallback ready)`
  );
});
