#!/usr/bin/env python3
"""Assemble the static Firebase Hosting bundle for Pakeeza Trust Copilot.

Sources of truth stay in the repo:
  app/                       -> / (index.html, app.js, web3-zk.js, styles.css, sw.js, manifest, icons)
  data/trust-events.json     -> /data/trust-events.json
  data/evidence-chain.json   -> /data/evidence-chain.json
  data/web3/*                -> /data/web3/* (Sepolia testnet ZK proof + ledger anchors)
  data/monetization/*        -> /data/monetization/* (Adagio org 1959 + bidding-partner sync status)
  data/governance/*          -> /data/governance/* (Google Cloud info-org authority snapshot, read-only; ChromeOS host endpoint telemetry + TPM readiness, context only)
  data/infra-supervisor-report.json -> /data/infra-supervisor-report.json (offline supervisor health report; skipped live checks stay skipped)
  data/supabase/*            -> /data/supabase/* (Supabase/Postgres mirror status + platform records analysis, no secrets)
  private-app/assetlinks.json-> /.well-known/assetlinks.json
  private-app/ads.txt        -> /ads.txt

Output (git-ignored): private-app/hosting/
Deploy with: firebase deploy --only hosting --project the-lord-sea
"""
from __future__ import annotations

import json
import re
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
APP = ROOT / "app"
OUT = ROOT / "private-app" / "hosting"

APP_FILES = [
    "index.html",
    "app.js",
    "web3-zk.js",
    "firebase-config.js",
    "styles.css",
    "manifest.webmanifest",
    "sw.js",
]
WEB3_FILES = [
    "quality_check.zok",
    "proof.json",
    "zk-verification.json",
    "anchor-receipt.json",
    "deployment-manifest.json",
    "pakeeza-ledger-proof-bundle.json",
    "mainnet-status.json",
    "zk-status.json",
]
MONETIZATION_FILES = [
    "adagio-status.json",
    "adagio-partners.json",
]
GOVERNANCE_FILES = [
    "info-org-status.json",
    "info-org.json",
    "endpoint-telemetry-5CD227324Z.json",
    "cryptohome-tpm-5CD227324Z.txt",
]
INFRA_FILES = [
    "infra-supervisor-report.json",
]
SUPABASE_FILES = [
    "supabase-status.json",
]
ICON_FILES = [
    "icons/icon-192.png",
    "icons/icon-512.png",
    "icons/icon-maskable-512.png",
]


def fail(message: str) -> None:
    print(f"build_hosting: {message}", file=sys.stderr)
    raise SystemExit(1)


def main() -> None:
    for rel in APP_FILES + ICON_FILES:
        if not (APP / rel).is_file():
            fail(f"missing app/{rel}")
    for rel in ("data/trust-events.json", "data/evidence-chain.json", "private-app/assetlinks.json", "private-app/ads.txt"):
        if not (ROOT / rel).is_file():
            fail(f"missing {rel}")
    for name in WEB3_FILES:
        if not (ROOT / "data" / "web3" / name).is_file():
            fail(f"missing data/web3/{name}")
    for name in MONETIZATION_FILES:
        if not (ROOT / "data" / "monetization" / name).is_file():
            fail(f"missing data/monetization/{name}")
    for name in GOVERNANCE_FILES:
        if not (ROOT / "data" / "governance" / name).is_file():
            fail(f"missing data/governance/{name}")
    for name in INFRA_FILES:
        if not (ROOT / "data" / name).is_file():
            fail(f"missing data/{name}")
    for name in SUPABASE_FILES:
        if not (ROOT / "data" / "supabase" / name).is_file():
            fail(f"missing data/supabase/{name}")

    try:
        manifest = json.loads((APP / "manifest.webmanifest").read_text(encoding="utf-8"))
        dataset = json.loads((ROOT / "data" / "trust-events.json").read_text(encoding="utf-8"))
        assetlinks = json.loads((ROOT / "private-app" / "assetlinks.json").read_text(encoding="utf-8"))
        web3_status = json.loads((ROOT / "data" / "web3" / "zk-status.json").read_text(encoding="utf-8"))
        monetization_status = json.loads(
            (ROOT / "data" / "monetization" / "adagio-status.json").read_text(encoding="utf-8")
        )
        org_status = json.loads(
            (ROOT / "data" / "governance" / "info-org-status.json").read_text(encoding="utf-8")
        )
        supabase_status = json.loads(
            (ROOT / "data" / "supabase" / "supabase-status.json").read_text(encoding="utf-8")
        )
        endpoint_telemetry = json.loads(
            (ROOT / "data" / "governance" / "endpoint-telemetry-5CD227324Z.json").read_text(encoding="utf-8")
        )
        infra_report = json.loads(
            (ROOT / "data" / "infra-supervisor-report.json").read_text(encoding="utf-8")
        )
        for name in WEB3_FILES:
            if name.endswith(".json"):
                json.loads((ROOT / "data" / "web3" / name).read_text(encoding="utf-8"))
        for name in MONETIZATION_FILES:
            json.loads((ROOT / "data" / "monetization" / name).read_text(encoding="utf-8"))
        for name in GOVERNANCE_FILES:
            if name.endswith(".json"):
                json.loads((ROOT / "data" / "governance" / name).read_text(encoding="utf-8"))
        for name in SUPABASE_FILES:
            json.loads((ROOT / "data" / "supabase" / name).read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        fail(f"invalid JSON: {exc}")

    # Monetization metadata: Adagio org/partner sync only. No ad tags are
    # installed in the PWA and no revenue is claimed; never ship credentials.
    mon_schema = monetization_status.get("schema")
    if mon_schema != "pakeeza.adagio-status/v1":
        fail("data/monetization/adagio-status.json schema must be pakeeza.adagio-status/v1")
    mon_integration = monetization_status.get("integration", {})
    if (
        mon_integration.get("adagio_ad_tag_installed_in_pwa") is not False
        or mon_integration.get("placements_rendered_in_pwa") is not False
        or mon_integration.get("revenue_claimed") is not False
    ):
        fail("Adagio status must record ad_tag_installed=false, placements_rendered=false and revenue_claimed=false")
    if monetization_status.get("partner_summary", {}).get("total") != 14:
        fail("Adagio status must record the 14 connected bidding partners")
    for name in MONETIZATION_FILES:
        text = (ROOT / "data" / "monetization" / name).read_text(encoding="utf-8")
        if "PRIVATE KEY-----" in text or '"private_key"' in text:
            fail(f"data/monetization/{name} appears to contain private key material")
        if re.search(r"Bearer\s+[A-Za-z0-9._-]{16,}", text):
            fail(f"data/monetization/{name} appears to contain a bearer token")

    # Public Web3/ZK artifacts must never carry private keys. mainnet must remain
    # explicitly not deployed/claimed until a real mainnet deployment exists.
    # Organization authority metadata: read-only snapshot only; never ship
    # tokens, service-account keys or secrets, and never allow IAM mutations.
    org_schema = org_status.get("schema")
    if org_schema != "pakeeza.info-org-status/v1":
        fail("data/governance/info-org-status.json schema must be pakeeza.info-org-status/v1")
    org_impl = org_status.get("implementation", {})
    if (
        org_impl.get("read_only_snapshot") is not True
        or org_impl.get("iam_modified_by_sync") is not False
        or org_impl.get("org_policies_modified_by_sync") is not False
        or org_impl.get("folders_or_projects_modified_by_sync") is not False
    ):
        fail("info-org status must be read-only with no IAM / org policy / folder / project mutations")
    org_summary = org_status.get("summary", {})
    if org_summary.get("organization_id") != "125155450397" or org_summary.get("organization_admin_verified") is not True:
        fail("info-org status must record organization 125155450397 with verified Organization Administrator authority")
    for name in GOVERNANCE_FILES:
        text = (ROOT / "data" / "governance" / name).read_text(encoding="utf-8")
        if "PRIVATE KEY-----" in text or '"private_key"' in text or '"client_secret"' in text:
            fail(f"data/governance/{name} appears to contain private key or client secret material")
        if re.search(r"Bearer\s+[A-Za-z0-9._-]{16,}", text) or re.search(r"ya29\.[A-Za-z0-9._-]{10,}", text):
            fail(f"data/governance/{name} appears to contain an OAuth bearer token")

    # ChromeOS host endpoint + TPM telemetry are context only. The host is
    # genuinely managed by info@fancythreadshouse.com; the separate Linux Chrome
    # inside Crostini is the unmanaged layer. Never claim Pakeeza relies on the
    # host enrollment or TPM readiness as an authorization trust anchor.
    if endpoint_telemetry.get("deviceEnrollmentDomain") != "info@fancythreadshouse.com":
        fail("endpoint telemetry must record the host enrollment domain info@fancythreadshouse.com")
    if endpoint_telemetry.get("serialNumber") != "5CD227324Z" or endpoint_telemetry.get("os") != "ChromeOS":
        fail("endpoint telemetry must record ChromeOS host 5CD227324Z")
    tpm_text = (ROOT / "data" / "governance" / "cryptohome-tpm-5CD227324Z.txt").read_text(encoding="utf-8")
    if "TpmIsReady: true" not in tpm_text or "TpmIsOwned: true" not in tpm_text:
        fail("cryptohome/TPM telemetry must record TpmIsReady and TpmIsOwned true for host 5CD227324Z")

    if infra_report.get("agent") != "pakeeza-infra-supervisor/v1" or infra_report.get("mode") != "offline":
        fail("infra-supervisor report must be an offline pakeeza-infra-supervisor/v1 report")
    report_checks = infra_report.get("checks") or {}
    if not report_checks or infra_report.get("ok") is not True:
        fail("infra-supervisor report has failing or missing checks; run node tools/ai/infra-supervisor.mjs --write")
    for key in ("endpoint_telemetry", "cryptohome_tpm"):
        chk = report_checks.get(key) or {}
        if chk.get("ok") is not True or chk.get("trust_anchor") is not False or chk.get("context_only") is not True:
            fail(f"infra-supervisor check {key} must pass as context-only with trust_anchor=false")
    for key in ("dataset", "evidence_chain", "supabase_mirror"):
        if (report_checks.get(key) or {}).get("ok") is not True:
            fail(f"infra-supervisor check {key} must be ok=true")
    if (report_checks.get("dataset") or {}).get("detail", "").find("real-only") < 0:
        fail("infra-supervisor dataset check must describe the real-only pack")
    infra_text = (ROOT / "data" / "infra-supervisor-report.json").read_text(encoding="utf-8")
    if "PRIVATE KEY-----" in infra_text or '"private_key"' in infra_text or '"client_secret"' in infra_text:
        fail("data/infra-supervisor-report.json appears to contain private key or client secret material")
    if re.search(r"Bearer\s+[A-Za-z0-9._-]{16,}", infra_text) or re.search(r"ya29\.[A-Za-z0-9._-]{10,}", infra_text):
        fail("data/infra-supervisor-report.json appears to contain an OAuth bearer token")

    # Supabase/Postgres mirror status + platform records analysis: schema-ready,
    # locally validated, no secrets; no hosted Supabase project provisioned and no
    # Supabase key may be shipped to the PWA.
    sup_schema = supabase_status.get("schema_info", {})
    sup_integ = supabase_status.get("integration", {})
    sup_lv = supabase_status.get("local_validation", {})
    sup_ds = supabase_status.get("platform_analysis", {}).get("dataset", {})
    if supabase_status.get("schema") != "pakeeza.supabase-status/v1":
        fail("data/supabase/supabase-status.json schema must be pakeeza.supabase-status/v1")
    if (
        sup_schema.get("public_read_only") is not True
        or sup_schema.get("table_count") != 10
        or sup_schema.get("view_count") != 3
        or sup_schema.get("write_policies_for_anon_authenticated") != 0
    ):
        fail("Supabase status must record 10 tables / 3 views / public read-only RLS with 0 public write policies")
    if (
        sup_lv.get("ok") is not True
        or sup_integ.get("local_validation_ok") is not True
        or sup_integ.get("secrets_stored") is not False
        or sup_integ.get("client_write_access") is not False
        or sup_integ.get("pwa_reads_supabase_directly") is not False
        or sup_integ.get("write_requires_service_role_key") is not True
    ):
        fail("Supabase status must be locally validated and read-only with no client write and no secrets")
    if sup_ds.get("events_total") != 36 or sup_ds.get("real_events") != 36 or sup_ds.get("synthetic_events") != 0:
        fail("Supabase status platform analysis must record 36 real events and 0 synthetic events (real-only pack)")
    for name in SUPABASE_FILES:
        text = (ROOT / "data" / "supabase" / name).read_text(encoding="utf-8")
        if "PRIVATE KEY-----" in text or '"private_key"' in text or '"client_secret"' in text:
            fail(f"data/supabase/{name} appears to contain private key or client secret material")
        if re.search(r"Bearer\s+[A-Za-z0-9._-]{16,}", text) or re.search(r"ya29\.[A-Za-z0-9._-]{10,}", text):
            fail(f"data/supabase/{name} appears to contain a bearer/OAuth token")
        if re.search(r"eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}", text):
            fail(f"data/supabase/{name} appears to contain a JWT/API key")
        if re.search(r"sb_(?:secret|publishable)_[A-Za-z0-9_-]{10,}", text):
            fail(f"data/supabase/{name} appears to contain a Supabase key")

    for name in WEB3_FILES:
        text = (ROOT / "data" / "web3" / name).read_text(encoding="utf-8")
        if "PRIVATE KEY-----" in text or '"private_key"' in text:
            fail(f"data/web3/{name} appears to contain private key material")
    if web3_status.get("offline", {}).get("ok") is not True:
        fail("data/web3/zk-status.json offline verification is not passing; run npm run web3:status")
    web3_summary = web3_status.get("summary", {})
    if web3_summary.get("mainnet", {}).get("deployed") is not False or web3_summary.get("mainnet", {}).get("claimed") is not False:
        fail("mainnet status must be deployed=false and claimed=false")

    if manifest.get("id") != "/" or manifest.get("start_url") != "/" or manifest.get("scope") != "/":
        fail("manifest id, start_url and scope must be /")

    index_html = (APP / "index.html").read_text(encoding="utf-8")
    if "/prototype" in index_html:
        fail("app/index.html must not reference the legacy /prototype path")
    sw_js = (APP / "sw.js").read_text(encoding="utf-8")
    if "/prototype" in sw_js:
        fail("app/sw.js must not reference the legacy /prototype path")

    fingerprints = []
    for statement in assetlinks if isinstance(assetlinks, list) else []:
        for fp in statement.get("target", {}).get("sha256_cert_fingerprints", []):
            fingerprints.append(fp)

    if OUT.exists():
        shutil.rmtree(OUT)
    (OUT / "icons").mkdir(parents=True)
    (OUT / "data" / "web3").mkdir(parents=True)
    (OUT / "data" / "monetization").mkdir(parents=True)
    (OUT / "data" / "governance").mkdir(parents=True)
    (OUT / "data" / "supabase").mkdir(parents=True)
    (OUT / ".well-known").mkdir(parents=True)

    for rel in APP_FILES:
        shutil.copy2(APP / rel, OUT / rel)
    for rel in ICON_FILES:
        shutil.copy2(APP / rel, OUT / rel)
    shutil.copy2(ROOT / "data" / "trust-events.json", OUT / "data" / "trust-events.json")
    shutil.copy2(ROOT / "data" / "evidence-chain.json", OUT / "data" / "evidence-chain.json")
    for name in WEB3_FILES:
        shutil.copy2(ROOT / "data" / "web3" / name, OUT / "data" / "web3" / name)
    for name in MONETIZATION_FILES:
        shutil.copy2(ROOT / "data" / "monetization" / name, OUT / "data" / "monetization" / name)
    for name in GOVERNANCE_FILES:
        shutil.copy2(ROOT / "data" / "governance" / name, OUT / "data" / "governance" / name)
    for name in INFRA_FILES:
        shutil.copy2(ROOT / "data" / name, OUT / "data" / name)
    for name in SUPABASE_FILES:
        shutil.copy2(ROOT / "data" / "supabase" / name, OUT / "data" / "supabase" / name)
    shutil.copy2(ROOT / "private-app" / "assetlinks.json", OUT / ".well-known" / "assetlinks.json")
    shutil.copy2(ROOT / "private-app" / "ads.txt", OUT / "ads.txt")

    print(f"built {OUT.relative_to(ROOT)}")
    print(f"  events: {len(dataset.get('events', []))} | generated_at: {dataset.get('generated_at')}")
    print(
        "  web3/zk:"
        f" {web3_summary.get('network')} chainId {web3_summary.get('chain_id')}"
        f" | offline ok={web3_status.get('offline', {}).get('ok')}"
        f" ({len(web3_status.get('offline', {}).get('checks', []))} checks)"
        f" | live ok={(web3_status.get('live') or {}).get('ok')}"
        " | mainnet deployed/claimed=false"
    )
    mon_summary = monetization_status.get("partner_summary", {})
    print(
        "  monetization/adagio:"
        f" org {monetization_status.get('organization', {}).get('organization_id')}"
        f" | partners {mon_summary.get('total')} (active ads.txt {mon_summary.get('active_ads_txt_lines')},"
        f" pending comment {mon_summary.get('pending_whitelisting_recorded_in_ads_txt')},"
        f" not listed {mon_summary.get('not_listed_in_ads_txt')})"
        " | no ad tags in PWA | no revenue claimed"
    )
    print(
        "  governance/info-org:"
        f" {org_status.get('organization', {}).get('display_name')} ({org_summary.get('organization_id')})"
        f" | org admins {org_summary.get('org_admin_principals')}, probes {org_summary.get('permission_probes_passed')}"
        f" | folder {org_summary.get('folders')}, projects {org_summary.get('projects')}, policies {org_summary.get('org_policies')}"
        " | read-only, no IAM/org-policy changes, no secrets"
    )
    print(
        "  governance/endpoint:"
        f" ChromeOS host {endpoint_telemetry.get('displayName')} enrolled to {endpoint_telemetry.get('deviceEnrollmentDomain')}"
        f" (ChromeOS {endpoint_telemetry.get('osVersion')}, Chrome {endpoint_telemetry.get('browserVersion')})"
        " | context only, NOT a Pakeeza trust anchor; Crostini Linux Chrome is the unmanaged layer"
    )
    print(
        "  infra-supervisor:"
        f" {infra_report.get('mode')} | passed {infra_report.get('summary', {}).get('passed')}"
        f" / failed {infra_report.get('summary', {}).get('failed')} / skipped {infra_report.get('summary', {}).get('skipped')}"
        " (live Jira/Firebase checks skipped, not claimed)"
    )
    sup_records = supabase_status.get("records", {})
    print(
        "  supabase:"
        f" {sup_schema.get('table_count')} tables / {sup_schema.get('view_count')} views"
        f" / {sup_records.get('total_rows')} rows"
        f" | RLS public read-only={sup_schema.get('public_read_only')}"
        f" | local Postgres validation={sup_lv.get('ok')} ({sup_lv.get('checks_passed')}/{sup_lv.get('checks_total')})"
        f" | hosted project provisioned={supabase_status.get('project', {}).get('hosted_project_provisioned')}"
        " | no secrets, no client write"
    )
    print(f"  assetlinks fingerprints: {len(fingerprints)}")
    for fp in fingerprints:
        print(f"    - {fp}")


if __name__ == "__main__":
    main()
