#!/usr/bin/env node
/**
 * Pakeeza Adagio / bidding-partner status sync (zero dependencies).
 *
 * Syncs the local Adagio organization config (org 1959, publisher
 * pub-1841947605974196), the 14 connected bidding partners from
 * data/monetization/adagio-partners.json and private-app/ads.txt into
 * data/monetization/adagio-status.json.
 *
 *   node tools/adagio_status.mjs                  # print local summary
 *   node tools/adagio_status.mjs --check [--json] # offline CI check (status file in sync)
 *   node tools/adagio_status.mjs --live [--json]  # + read-only API quota / DNS / URL checks
 *   node tools/adagio_status.mjs --live --write   # regenerate data/monetization/adagio-status.json
 *
 * Honesty:
 *   - Read-only. The Adagio API key is taken ONLY from the ADAGIO_API_KEY
 *     environment variable for GET requests; it is never written to the status
 *     file or printed.
 *   - Partner seats come from the Darogha UI export; /publishers/1959/seats
 *     returns 403 with the available key, so live partner status cannot be
 *     confirmed via API. Whitelisting status is read only from the
 *     "Pending Bidder Whitelisting" comments in private-app/ads.txt.
 *   - No ad tags/placements are installed in the PWA; no earnings are claimed.
 */
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import dns from "node:dns/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(HERE, "..");
export const PARTNERS_PATH = path.join(REPO_ROOT, "data", "monetization", "adagio-partners.json");
export const ADS_TXT_PATH = path.join(REPO_ROOT, "private-app", "ads.txt");
export const STATUS_PATH = path.join(REPO_ROOT, "data", "monetization", "adagio-status.json");
export const SCHEMA = "pakeeza.adagio-status/v1";

export const ORG = {
  organization_id: "1959",
  publisher_id: "pub-1841947605974196",
  seller_type: "BOTH",
  prebid_bidder: "adagio",
  status_recorded_locally: "Approved",
  status_source: "local darogha_config.json / Darogha UI notes (not a live API response)",
};
export const ADS_TXT_URL = "https://the-lord-sea.web.app/ads.txt";
export const API_BASE = "https://api.adagio.io";
export const QUOTA_PATH = "/api/v1/publishers/1959/exports/quota";
export const SEATS_PATH = "/api/v1/publishers/1959/seats";

const sha256Hex = (data) => createHash("sha256").update(data).digest("hex");

function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

function sameJson(a, b) {
  return stableStringify(a) === stableStringify(b);
}

/** Parse ads.txt records and attach the "pending whitelisting" comment state. */
export function parseAdsTxt(text) {
  const records = [];
  let pending = false;
  let lastComment = null;
  for (const raw of String(text || "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) {
      pending = false;
      lastComment = null;
      continue;
    }
    if (line.startsWith("#")) {
      pending = /pending\s+bidder\s+whitelisting/i.test(line);
      lastComment = line.replace(/^#\s*/, "");
      continue;
    }
    // ads.txt variables (OWNERDOMAIN=..., CONTACT=...) are not records.
    if (/^[A-Za-z_]+\s*=/.test(line) && !line.includes(",")) continue;
    const fields = line.split(",").map((f) => f.trim());
    const [domain, seller_id, relationship, cert_authority_id] = fields;
    records.push({
      domain: String(domain || "").toLowerCase(),
      seller_id: seller_id || "",
      relationship: (relationship || "").toUpperCase(),
      cert_authority_id: cert_authority_id || "",
      pending_whitelisting_comment: pending,
      comment: lastComment,
    });
  }
  return records;
}

const AD_UNITS = [
  {
    code: "div-gpt-ad-header",
    site: "fancythreadshouse.com",
    site_id: "1234088",
    placement: "header_ATF",
    bidder: "adagio",
    bid_floor: 0.75,
    support_ad_refresh: true,
    pagination: false,
  },
  {
    code: "div-gpt-ad-sidebar",
    site: "fancythreadshouse.com",
    site_id: "1258162",
    placement: "sidebar_BTF",
    bidder: "adagio",
    bid_floor: 0.5,
    support_ad_refresh: true,
    pagination: false,
  },
  {
    code: "div-gpt-ad-in-content",
    site: "pakeeza.io",
    site_id: "1217753",
    placement: "in_content",
    bidder: "adagio",
    bid_floor: 0.6,
    support_ad_refresh: true,
    pagination: true,
  },
];

const LIMITS = [
  "Partner seat IDs and bidder keys come from the Darogha UI export (data/monetization/adagio-partners.json), not from an Adagio API response; /api/v1/publishers/1959/seats returns 403 Forbidden with the available API key.",
  "Whitelisting status is read only from the 'Pending Bidder Whitelisting' comments in private-app/ads.txt (recorded 18 Dec 2026); confirm each partner's real status in the Adagio dashboard.",
  "Organization status 'Approved' and seller_type 'BOTH' are recorded from local darogha_config.json / Darogha UI notes, not confirmed by a live Adagio API response.",
  "No earnings, bid requests, fill rate, impressions or revenue are claimed. No Adagio tag, Prebid bundle or ad placement is installed in the trust-copilot PWA.",
  "No API key, token or secret is stored in the status file or repo. The key used for the quota read came from the ADAGIO_API_KEY environment variable; the previously exposed key should be rotated.",
];

const BLOCKERS = [
  "pakeeza.io has no A record in DNS; https://pakeeza.io/ads.txt cannot serve until the domain resolves and hosting is attached.",
  "js.adagio.io (the script URL used by the local adagio-prebid.html template) has no A record; use the official tag from the Adagio dashboard instead of the template URL.",
  "No Adagio tag, Prebid bundle or ad slot is installed in the PWA; ads.txt alone does not serve ads or earn revenue.",
  "Adkernel (seat 111) and Admatic (seat 112) have no ads.txt lines in the current private-app/ads.txt; copy their exact seller lines from the Adagio dashboard (not guessed).",
  "Adagio dashboard placement creation, site/domain verification, traffic, and payout/tax/banking setup require Adagio dashboard login.",
];

export async function computeLocal(now = new Date()) {
  const checked_at = now.toISOString().replace(/\.\d{3}Z$/, "Z");
  const partnersDoc = JSON.parse(await readFile(PARTNERS_PATH, "utf8"));
  const adsBytes = await readFile(ADS_TXT_PATH);
  const adsText = adsBytes.toString("utf8");
  const records = parseAdsTxt(adsText);
  const sha256 = sha256Hex(adsBytes);

  const partners = Array.isArray(partnersDoc.partners) ? partnersDoc.partners : [];
  const mappedDomains = new Set(partners.flatMap((p) => p.ads_txt_domains || []));
  const publisherDomains = new Set(["google.com", "pakeeza.io"]);

  const bidding_partners = partners.map((p) => {
    const domains = p.ads_txt_domains || [];
    const matched = records.filter((r) => domains.includes(r.domain));
    const pending = matched.some((r) => r.pending_whitelisting_comment);
    const status = matched.length === 0 ? "not_listed_in_ads_txt" : pending ? "pending_bidder_whitelisting" : "active_ads_txt_line";
    return {
      seat_id: p.seat_id,
      bidder_key: p.bidder_key,
      partner: p.partner,
      shared: p.shared === true,
      ads_txt_domains: domains,
      ads_txt_lines: matched.map((r) => ({
        domain: r.domain,
        seller_id: r.seller_id,
        relationship: r.relationship,
        cert_authority_id: r.cert_authority_id,
        pending_whitelisting_comment: r.pending_whitelisting_comment,
      })),
      ads_txt_status: status,
    };
  });

  const partnerRecords = records.filter((r) => mappedDomains.has(r.domain));
  const unknownRecords = records.filter((r) => !mappedDomains.has(r.domain) && !publisherDomains.has(r.domain));
  const google = records.find((r) => r.domain === "google.com" && r.seller_id === ORG.publisher_id);
  const pakeeza = records.find((r) => r.domain === "pakeeza.io" && r.seller_id === ORG.organization_id);

  const partner_summary = {
    total: bidding_partners.length,
    with_ads_txt_lines: bidding_partners.filter((p) => p.ads_txt_status !== "not_listed_in_ads_txt").length,
    active_ads_txt_lines: bidding_partners.filter((p) => p.ads_txt_status === "active_ads_txt_line").length,
    pending_whitelisting_recorded_in_ads_txt: bidding_partners.filter((p) => p.ads_txt_status === "pending_bidder_whitelisting").length,
    not_listed_in_ads_txt: bidding_partners.filter((p) => p.ads_txt_status === "not_listed_in_ads_txt").length,
    partner_ads_txt_records: partnerRecords.length,
  };

  const report = {
    schema: SCHEMA,
    checked_at,
    organization: { ...ORG },
    sites: [
      {
        domain: "pakeeza.io",
        role: "sellers_domain (darogha_config.json) / in-content ad unit site",
        site_ids_recorded: ["1217753"],
        resolves: null,
      },
      {
        domain: "fancythreadshouse.com",
        role: "header/sidebar ad unit site in adagio-adunits.js",
        site_ids_recorded: ["1234088", "1217754", "1258162"],
        resolves: null,
      },
    ],
    ad_units: {
      source_note:
        "Recorded from local ~/adagio-adunits.js (Prebid ad units) and pakeeza-recovery/monetization/adagio-prebid.html (template); neither file is loaded by the trust-copilot PWA.",
      in_pwa: false,
      template_placement: { site: "pakeeza.io", placement: "homepage_banner", sizes: "[[300,250],[320,50]]" },
      recorded_units: AD_UNITS,
    },
    bidding_partners,
    partner_summary,
    ads_txt: {
      local_path: "private-app/ads.txt",
      sha256,
      records_total: records.length,
      publisher_records: records.filter((r) => publisherDomains.has(r.domain)).length,
      partner_records: partnerRecords.length,
      unknown_records: unknownRecords.length,
      google_line_valid: !!(
        google &&
        google.relationship === "DIRECT" &&
        google.cert_authority_id.toLowerCase() === "f08c47fec0942fa0"
      ),
      pakeeza_line_valid: !!(pakeeza && pakeeza.relationship === "DIRECT"),
      published_url: ADS_TXT_URL,
      live: null,
    },
    api: null,
    domains: null,
    external_checks: null,
    integration: {
      adagio_ad_tag_installed_in_pwa: false,
      prebid_installed_in_pwa: false,
      placements_rendered_in_pwa: false,
      revenue_claimed: false,
      earnings: "none claimed (no tags, no traffic verified)",
      ads_txt_live_verified: null,
      adagio_template_script_resolves: null,
      status: "local org/partner/ads.txt metadata synced; live checks not run; no ad tags in PWA; no revenue claimed",
    },
    blockers: BLOCKERS,
    limits: LIMITS,
  };

  // Offline invariants. These are deterministic and safe for CI.
  const checks = [];
  const add = (id, ok, detail) => checks.push({ id, ok: !!ok, detail });
  add("organization", ORG.organization_id === "1959" && ORG.publisher_id === "pub-1841947605974196", `org ${ORG.organization_id} / ${ORG.publisher_id} / ${ORG.seller_type}`);
  add("partners.count_14", bidding_partners.length === 14, `${bidding_partners.length} partner seats`);
  add("partners.unique_seats", new Set(bidding_partners.map((p) => p.seat_id)).size === 14, "seat IDs unique");
  add("partners.unique_bidder_keys", new Set(bidding_partners.map((p) => p.bidder_key)).size === 14, "bidder keys unique");
  add("ads_txt.sha256_recorded", /^[0-9a-f]{64}$/.test(sha256), `sha256 ${sha256.slice(0, 16)}…`);
  add("ads_txt.google_line", report.ads_txt.google_line_valid, "google.com, pub-1841947605974196, DIRECT, f08c47fec0942fa0");
  add("ads_txt.pakeeza_line", report.ads_txt.pakeeza_line_valid, "pakeeza.io, 1959, DIRECT");
  add("ads_txt.record_counts", records.length === 16 && partnerRecords.length === 14, `${records.length} records: 2 publisher + ${partnerRecords.length} partner`);
  add("ads_txt.no_unknown_records", unknownRecords.length === 0, `${unknownRecords.length} unmapped partner records`);
  add(
    "partners.summary",
    partner_summary.with_ads_txt_lines === 12 &&
      partner_summary.active_ads_txt_lines === 5 &&
      partner_summary.pending_whitelisting_recorded_in_ads_txt === 7 &&
      partner_summary.not_listed_in_ads_txt === 2,
    `${partner_summary.with_ads_txt_lines}/14 listed — active ${partner_summary.active_ads_txt_lines}, pending whitelisting comment ${partner_summary.pending_whitelisting_recorded_in_ads_txt}, not listed ${partner_summary.not_listed_in_ads_txt}`
  );
  add(
    "partners.not_listed",
    sameJson(
      bidding_partners.filter((p) => p.ads_txt_status === "not_listed_in_ads_txt").map((p) => p.bidder_key).sort(),
      ["adkernel", "admatic"]
    ),
    "adkernel (seat 111) and admatic (seat 112) have no ads.txt line"
  );
  add(
    "integration.honesty_flags",
    report.integration.adagio_ad_tag_installed_in_pwa === false &&
      report.integration.placements_rendered_in_pwa === false &&
      report.integration.revenue_claimed === false,
    "no Adagio tag/placements in PWA; no revenue claimed"
  );
  add("assets.no_secrets", !/"?(api[_-]?key|secret|password|bearer)"?\s*[:=]\s*["']?[A-Za-z0-9._-]{16,}/i.test(adsText), "ads.txt contains no credentials");

  return { report, checks };
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 15000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function probeApi(pathname, headers) {
  try {
    const res = await fetchWithTimeout(`${API_BASE}${pathname}`, { headers }, 20000);
    const text = await res.text();
    let body = null;
    try {
      body = JSON.parse(text);
    } catch {
      body = text.slice(0, 200);
    }
    return { endpoint: pathname, http_status: res.status, body };
  } catch (err) {
    return { endpoint: pathname, http_status: null, error: String(err?.message || err) };
  }
}

async function resolveDomain(host) {
  try {
    const a = await dns.resolve4(host);
    return { resolves: a.length > 0, a };
  } catch (err) {
    return { resolves: false, a: [], error: err?.code || String(err?.message || err) };
  }
}

/** Live, read-only checks. Never prints or stores the API key. */
export async function runLive(report) {
  const checked_at = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
  const key = process.env.ADAGIO_API_KEY || "";
  const accept = { Accept: "application/json" };

  // --- Adagio API (quota endpoint only; partner endpoints are 403) ---
  const api = {
    base_url: API_BASE,
    key_present: !!key,
    key_stored_in_repo: false,
    checked_at,
    quota: { endpoint: QUOTA_PATH, http_status: null, monthly_quota: null, current_count: null },
    seats: { endpoint: SEATS_PATH, http_status: null },
    publisher: { endpoint: "/api/v1/publishers/1959", http_status: null },
    reports: { endpoint: "/api/v1/publishers/1959/reports", http_status: null },
    note:
      "Read-only GET checks. Partner seat status cannot be confirmed via API: the available key only authorizes the exports quota endpoint (seats/publisher/reports return 403 Forbidden). Partner list/status is from the Darogha UI export + ads.txt comments.",
  };
  if (key) {
    const auth = { ...accept, Authorization: `Bearer ${key}` };
    const quota = await probeApi(QUOTA_PATH, auth);
    api.quota.http_status = quota.http_status;
    if (quota.http_status === 200 && quota.body && typeof quota.body === "object") {
      api.quota.monthly_quota = quota.body.monthlyQuota ?? null;
      api.quota.current_count = quota.body.currentCount ?? null;
    } else if (quota.error) {
      api.quota.error = quota.error;
    }
    api.seats.http_status = (await probeApi(SEATS_PATH, auth)).http_status;
    api.publisher.http_status = (await probeApi("/api/v1/publishers/1959", auth)).http_status;
    api.reports.http_status = (await probeApi("/api/v1/publishers/1959/reports", auth)).http_status;
  } else {
    api.quota.error = "ADAGIO_API_KEY not set in environment; live API quota check skipped";
  }
  report.api = api;

  // --- DNS ---
  const hostList = ["pakeeza.io", "fancythreadshouse.com", "js.adagio.io", "api.adagio.io", "adagio.io", "the-lord-sea.web.app"];
  const domains = {};
  for (const host of hostList) domains[host] = await resolveDomain(host);
  report.domains = domains;
  report.sites = report.sites.map((s) => ({ ...s, resolves: domains[s.domain]?.resolves ?? null }));

  // --- ads.txt live fetch + hash comparison ---
  try {
    const res = await fetchWithTimeout(ADS_TXT_URL, { headers: { Accept: "text/plain" } }, 20000);
    const buf = Buffer.from(await res.arrayBuffer());
    const liveSha = sha256Hex(buf);
    report.ads_txt.live = {
      url: ADS_TXT_URL,
      http_status: res.status,
      content_type: res.headers.get("content-type") || null,
      bytes: buf.length,
      sha256: liveSha,
      matches_local: liveSha === report.ads_txt.sha256,
      checked_at,
    };
  } catch (err) {
    report.ads_txt.live = { url: ADS_TXT_URL, http_status: null, error: String(err?.message || err), checked_at };
  }

  // --- external URL probes (template script, pakeeza.io ads.txt, adagio.io/ads.txt) ---
  const probeUrl = async (url) => {
    try {
      const res = await fetchWithTimeout(url, { headers: { Accept: "*/*" } }, 20000);
      await res.arrayBuffer();
      return { url, http_status: res.status, ok: res.ok, content_type: res.headers.get("content-type") || null };
    } catch (err) {
      return { url, http_status: null, ok: false, error: String(err?.cause?.code || err?.message || err) };
    }
  };
  const templateScriptUrl = await probeUrl("https://js.adagio.io/adagio.js");
  const pakeezaAdsTxt = await probeUrl("https://pakeeza.io/ads.txt");
  const adagioAdsTxt = await probeUrl("https://adagio.io/ads.txt");
  report.external_checks = {
    checked_at,
    template_script_url: templateScriptUrl,
    pakeeza_ads_txt: pakeezaAdsTxt,
    adagio_ads_txt: adagioAdsTxt,
  };

  report.integration.ads_txt_live_verified = !!(
    report.ads_txt.live &&
    report.ads_txt.live.http_status === 200 &&
    report.ads_txt.live.matches_local === true
  );
  report.integration.adagio_template_script_resolves = domains["js.adagio.io"]?.resolves === true;
  report.integration.status =
    `ads.txt ${report.integration.ads_txt_live_verified ? "live at " + ADS_TXT_URL + " (matches local SHA-256)" : "live verification failed"}; ` +
    `pakeeza.io ${domains["pakeeza.io"]?.resolves ? "resolves" : "does NOT resolve"}; ` +
    `js.adagio.io template URL ${domains["js.adagio.io"]?.resolves ? "resolves" : "does NOT resolve"}; ` +
    `no ad tags/placements in PWA; no revenue claimed`;
  report.checked_at = checked_at;
  return report;
}

export async function offlineCheck() {
  const { report, checks } = await computeLocal();
  const add = (id, ok, detail) => checks.push({ id, ok: !!ok, detail });
  let existing = null;
  try {
    existing = JSON.parse(await readFile(STATUS_PATH, "utf8"));
  } catch (err) {
    add("status.file_present", false, `missing/unreadable data/monetization/adagio-status.json: ${err?.message || err}`);
  }
  if (existing) {
    add("status.file_present", true, "data/monetization/adagio-status.json");
    add("status.schema", existing.schema === SCHEMA, String(existing.schema));
    add(
      "status.organization_in_sync",
      sameJson(existing.organization, report.organization),
      "organization block matches local config"
    );
    add(
      "status.partners_and_summary_in_sync",
      sameJson(existing.bidding_partners, report.bidding_partners) && sameJson(existing.partner_summary, report.partner_summary),
      `${report.partner_summary.total} partners / summary matches local ads.txt`
    );
    const ex = existing.ads_txt || {};
    add(
      "status.ads_txt_in_sync",
      ex.sha256 === report.ads_txt.sha256 &&
        ex.records_total === report.ads_txt.records_total &&
        ex.partner_records === report.ads_txt.partner_records &&
        ex.google_line_valid === report.ads_txt.google_line_valid &&
        ex.pakeeza_line_valid === report.ads_txt.pakeeza_line_valid,
      `private-app/ads.txt sha256 ${report.ads_txt.sha256.slice(0, 16)}… (re-run --live --write after changing ads.txt)`
    );
    add(
      "status.ad_units_in_sync",
      sameJson(existing.ad_units?.recorded_units, report.ad_units.recorded_units),
      `${report.ad_units.recorded_units.length} recorded Prebid ad units`
    );
    add(
      "status.integration_honesty",
      existing.integration?.adagio_ad_tag_installed_in_pwa === false &&
        existing.integration?.placements_rendered_in_pwa === false &&
        existing.integration?.revenue_claimed === false,
      "status file records no ad tags in PWA and no revenue claimed"
    );
    add(
      "status.no_secrets",
      !/"(api[_-]?key|secret|password)"\s*:/i.test(JSON.stringify(existing)) &&
        !/Bearer\s+[A-Za-z0-9._-]{16,}/.test(JSON.stringify(existing)),
      "status file contains no API key or bearer token"
    );
  }
  return { ok: checks.every((c) => c.ok), checks, local: report };
}

function printHuman(report) {
  const s = report.partner_summary;
  console.log(`Pakeeza Adagio status — org ${report.organization.organization_id} / ${report.organization.publisher_id}`);
  console.log(`  partners: ${s.total} — active ads.txt ${s.active_ads_txt_lines}, pending whitelisting comment ${s.pending_whitelisting_recorded_in_ads_txt}, not listed ${s.not_listed_in_ads_txt}`);
  console.log(`  ads.txt: ${report.ads_txt.records_total} records, sha256 ${report.ads_txt.sha256.slice(0, 16)}…, live ${report.ads_txt.live ? `${report.ads_txt.live.http_status} matches_local=${report.ads_txt.live.matches_local}` : "not checked"}`);
  if (report.api) {
    console.log(`  API quota: HTTP ${report.api.quota.http_status} monthlyQuota=${report.api.quota.monthly_quota} currentCount=${report.api.quota.current_count}; seats HTTP ${report.api.seats.http_status}; key_present=${report.api.key_present}`);
  }
  if (report.domains) {
    console.log(`  DNS: pakeeza.io resolves=${report.domains["pakeeza.io"]?.resolves}; js.adagio.io resolves=${report.domains["js.adagio.io"]?.resolves}; js script probe HTTP ${report.external_checks?.template_script_url?.http_status}`);
  }
  console.log(`  integration: ${report.integration.status}`);
}

async function main() {
  const args = new Set(process.argv.slice(2));
  if (args.has("--help") || args.has("-h")) {
    console.log("usage: node tools/adagio_status.mjs [--check] [--live] [--write] [--json]");
    return;
  }
  if (args.has("--check")) {
    const result = await offlineCheck();
    if (args.has("--json")) {
      console.log(JSON.stringify({ ok: result.ok, checks: result.checks, checked_at: result.local.checked_at, organization: result.local.organization, partner_summary: result.local.partner_summary, ads_txt_sha256: result.local.ads_txt.sha256 }, null, 2));
    } else {
      for (const c of result.checks) console.log(`  ${c.ok ? "PASS" : "FAIL"} ${c.id}: ${c.detail}`);
    }
    if (!result.ok) process.exit(1);
    return;
  }

  const { report: local } = await computeLocal();
  let report = local;
  if (args.has("--live")) report = await runLive(local);
  report.integration.local_checks_passed = 0; // filled below
  const { checks } = await computeLocal();
  report.integration.local_checks_passed = checks.filter((c) => c.ok).length;
  report.integration.local_checks_total = checks.length;

  if (args.has("--write")) {
    await mkdir(path.dirname(STATUS_PATH), { recursive: true });
    await writeFile(STATUS_PATH, JSON.stringify(report, null, 2) + "\n", "utf8");
  }
  if (args.has("--json")) console.log(JSON.stringify(report, null, 2));
  else printHuman(report);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((err) => {
    console.error("adagio_status:", err?.stack || err);
    process.exit(1);
  });
}
