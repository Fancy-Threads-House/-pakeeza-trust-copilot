#!/usr/bin/env python3
"""Publish a public, read-only Firebase/Firestore status snapshot from gcloud.

Uses the local `gcloud` admin session (OAuth) to gather non-secret project
metadata, combines it with the verified evidence pack + evidence chain, and
writes one public document:

    Firestore: the-lord-sea/(default)/pakeeza_copilot/public_status

The browser app reads that document through the Firebase JS SDK (App Check +
the public Firestore rules in firebase/firestore.rules) and displays it in the
"Firebase & Google Cloud" panel. No service-account key, Gemini API key, IAM
member email, private key or token is written to the document or the repo.

Usage:
    python3 tools/firebase_sync.py              # publish
    python3 tools/firebase_sync.py --dry-run    # print JSON, do not write
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import re
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PROJECT_ID = "the-lord-sea"
DOC_PATH = "pakeeza_copilot/public_status"
HOSTING_URL = "https://the-lord-sea.web.app/"
SELECTED_SERVICES = [
    "firebasehosting.googleapis.com",
    "firebasevertexai.googleapis.com",
    "generativelanguage.googleapis.com",
    "firebaseappcheck.googleapis.com",
    "recaptchaenterprise.googleapis.com",
    "firestore.googleapis.com",
    "identitytoolkit.googleapis.com",
    "firebaseremoteconfig.googleapis.com",
]


def run(cmd: list[str]) -> str:
    proc = subprocess.run(cmd, capture_output=True, text=True, check=False)
    if proc.returncode != 0:
        raise RuntimeError(f"{' '.join(cmd[:3])} failed: {proc.stderr.strip()[:400]}")
    return proc.stdout


def gcloud_json(args: list[str]):
    out = run(["gcloud", *args, f"--project={PROJECT_ID}", "--format=json"])
    return json.loads(out) if out.strip() else []


def load_public_config() -> dict:
    """Read app/firebase-config.js through Node (no JS parser needed)."""
    node = (
        "global.window={};require(process.argv[1]);"
        "process.stdout.write(JSON.stringify(global.window.PAKEEZA_FIREBASE));"
    )
    config_path = ROOT / "app" / "firebase-config.js"
    out = run(["node", "-e", node, str(config_path)])
    return json.loads(out)


def build_snapshot() -> dict:
    dataset = json.loads((ROOT / "data" / "trust-events.json").read_text(encoding="utf-8"))
    chain = json.loads((ROOT / "data" / "evidence-chain.json").read_text(encoding="utf-8"))
    web3_status = json.loads((ROOT / "data" / "web3" / "zk-status.json").read_text(encoding="utf-8"))
    monetization = json.loads((ROOT / "data" / "monetization" / "adagio-status.json").read_text(encoding="utf-8"))
    org_status = json.loads((ROOT / "data" / "governance" / "info-org-status.json").read_text(encoding="utf-8"))
    supabase_status = json.loads((ROOT / "data" / "supabase" / "supabase-status.json").read_text(encoding="utf-8"))
    org = org_status.get("organization", {})
    org_summary = org_status.get("summary", {})
    org_admin = org_status.get("administrator_authority", {})
    org_impl = org_status.get("implementation", {})
    org_folders = org_status.get("folders", [])
    org_gsa = org_status.get("governance_service_account", {})
    if org_status.get("schema") != "pakeeza.info-org-status/v1":
        raise RuntimeError("data/governance/info-org-status.json schema must be pakeeza.info-org-status/v1")
    if (
        org_impl.get("read_only_snapshot") is not True
        or org_impl.get("iam_modified_by_sync") is not False
        or org_impl.get("org_policies_modified_by_sync") is not False
        or org_impl.get("folders_or_projects_modified_by_sync") is not False
    ):
        raise RuntimeError("refusing to publish: info-org snapshot must be read-only with no IAM/org-policy/folder/project mutations")
    if (
        org_summary.get("organization_id") != "125155450397"
        or org_summary.get("display_name") != "info-org"
        or org_summary.get("org_admin_principals") != 2
        or org_summary.get("organization_admin_verified") is not True
        or org_summary.get("permission_probes_passed") != 2
        or org_summary.get("permissions_per_probe") != 14
        or org_summary.get("folders") != 1
        or org_summary.get("projects") != 8
        or org_summary.get("org_policies") != 8
        or org_summary.get("governance_service_account_org_policy_admin") is not True
        or org_summary.get("governance_service_account_user_managed_keys") != 0
    ):
        raise RuntimeError("refusing to publish: info-org status does not match the verified org-admin / folder / project / policy invariants")
    mon_org = monetization.get("organization", {})
    mon_summary = monetization.get("partner_summary", {})
    mon_ads = monetization.get("ads_txt", {})
    mon_ads_live = mon_ads.get("live") or {}
    mon_api = monetization.get("api") or {}
    mon_quota = mon_api.get("quota") or {}
    mon_integration = monetization.get("integration", {})
    if monetization.get("schema") != "pakeeza.adagio-status/v1":
        raise RuntimeError("data/monetization/adagio-status.json schema must be pakeeza.adagio-status/v1")
    if (
        mon_integration.get("adagio_ad_tag_installed_in_pwa") is not False
        or mon_integration.get("placements_rendered_in_pwa") is not False
        or mon_integration.get("revenue_claimed") is not False
    ):
        raise RuntimeError("refusing to publish: Adagio status must keep no tags/placements in PWA and revenue_claimed=false")
    if mon_summary.get("total") != 14:
        raise RuntimeError("refusing to publish: Adagio status must record 14 connected bidding partners")
    web3_summary = web3_status.get("summary", {})
    web3_offline = web3_status.get("offline", {})
    web3_live = web3_status.get("live") or {}
    web3_offline_checks = web3_offline.get("checks", [])
    web3_live_checks = web3_live.get("checks", []) if isinstance(web3_live, dict) else []
    web3_values = web3_live.get("values") if isinstance(web3_live, dict) else None
    web3_mainnet = web3_summary.get("mainnet", {})
    web3_verifier = web3_summary.get("verifier", {})
    web3_proof = web3_summary.get("proof", {})
    web3_zk_anchor = web3_summary.get("zk_anchor", {})
    web3_ledger_anchor = web3_summary.get("ledger_anchor", {})
    web3_bundle = web3_summary.get("ledger_bundle", {})
    web3_attestation = web3_summary.get("attestation", {})
    if web3_offline.get("ok") is not True:
        raise RuntimeError("data/web3/zk-status.json offline verification is not passing; run npm run web3:status")
    if web3_mainnet.get("deployed") is not False or web3_mainnet.get("claimed") is not False:
        raise RuntimeError("refusing to publish: mainnet must remain deployed=false and claimed=false")
    sup_schema = supabase_status.get("schema_info", {})
    sup_integ = supabase_status.get("integration", {})
    sup_lv = supabase_status.get("local_validation", {})
    sup_records = supabase_status.get("records", {})
    sup_analysis = supabase_status.get("platform_analysis", {})
    sup_ds = sup_analysis.get("dataset", {})
    if supabase_status.get("schema") != "pakeeza.supabase-status/v1":
        raise RuntimeError("data/supabase/supabase-status.json schema must be pakeeza.supabase-status/v1")
    if (
        sup_schema.get("public_read_only") is not True
        or sup_schema.get("table_count") != 10
        or sup_schema.get("view_count") != 3
        or sup_schema.get("public_select_policies") != 10
        or sup_schema.get("write_policies_for_anon_authenticated") != 0
    ):
        raise RuntimeError("refusing to publish: Supabase schema must be 10 tables / 3 views / read-only RLS (10 select, 0 write policies)")
    if (
        sup_integ.get("secrets_stored") is not False
        or sup_integ.get("client_write_access") is not False
        or sup_integ.get("pwa_reads_supabase_directly") is not False
        or sup_integ.get("write_requires_service_role_key") is not True
        or sup_integ.get("local_validation_ok") is not True
        or sup_lv.get("ok") is not True
    ):
        raise RuntimeError("refusing to publish: Supabase status must be locally validated, read-only and secret-free")
    if (
        sup_ds.get("events_total") != 36
        or sup_ds.get("real_events") != 36
        or sup_ds.get("synthetic_events") != 0
        or sup_records.get("total_rows") != 110
    ):
        raise RuntimeError("refusing to publish: Supabase records do not match the verified real-only pack (36 events, 0 synthetic, 110 rows)")
    if re.search(
        r"PRIVATE KEY-----|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}|sb_(?:secret|publishable)_[A-Za-z0-9_-]{10,}|Bearer\s+[A-Za-z0-9._-]{16,}|ya29\.[A-Za-z0-9._-]{10,}",
        json.dumps(supabase_status),
    ):
        raise RuntimeError("refusing to publish: Supabase status appears to contain key/token material")
    public = load_public_config()

    project = gcloud_json(["projects", "describe", PROJECT_ID])
    services = gcloud_json(["services", "list", "--enabled"])
    service_accounts = gcloud_json(["iam", "service-accounts", "list"])
    policy = gcloud_json(["projects", "get-iam-policy", PROJECT_ID])

    enabled = sorted(
        s["config"]["name"] for s in services if s.get("config", {}).get("name") in SELECTED_SERVICES
    )
    metrics = dataset.get("metrics", {})
    policy_meta = dataset.get("policy", {})
    verification = policy_meta.get("verification", {})

    snapshot = {
        "project_id": project.get("projectId", PROJECT_ID),
        "project_number": str(project.get("projectNumber", "")),
        "project_name": project.get("name", ""),
        "hosting_url": public.get("hostingUrl", HOSTING_URL),
        "firebase_app_id": public.get("config", {}).get("appId", ""),
        "firebase_sdk_version": public.get("sdkVersion", ""),
        "ai_backend": "Firebase AI Logic (Gemini Developer API)",
        "ai_model": public.get("ai", {}).get("model", "gemini-3.5-flash-lite"),
        "app_check_provider": "reCAPTCHA Enterprise",
        "policy_sequence": int(policy_meta.get("sequence", 0)),
        "policy_hash": policy_meta.get("policy_hash", ""),
        "ledger_entries": int(verification.get("ledger_entries", len(dataset.get("ledger", [])))),
        "ledger_chain_valid": bool(verification.get("ledger_chain_valid", False)),
        "bundle_signature_valid": bool(verification.get("bundle_signature_valid", False)),
        "real_events": int(metrics.get("real_events", 0)),
        "real_verified": int(metrics.get("real_verified", metrics.get("verified", 0))),
        "real_denied": int(metrics.get("real_denied", metrics.get("denied", 0))),
        "real_warnings": int(metrics.get("real_warnings", metrics.get("warnings", 0))),
        "synthetic_events": int(metrics.get("synthetic_events", 0)),
        "events_total": int(metrics.get("events_total", len(dataset.get("events", [])))),
        "dataset_sha256": chain.get("dataset_sha256", ""),
        "chain_root": chain.get("root", ""),
        "chain_tip": chain.get("tip", ""),
        "chain_event_count": int(chain.get("event_count", 0)),
        "enabled_services": enabled,
        "enabled_service_count": len(services),
        "service_account_count": len(service_accounts),
        "iam_binding_count": len(policy.get("bindings", [])),
        # Web3 / ZK layer: Ethereum Sepolia testnet only; mainnet is NOT deployed or claimed.
        "web3_network": str(web3_status.get("network") or "ethereum-sepolia"),
        "web3_chain_id": int(web3_status.get("chain_id") or 11155111),
        "web3_mainnet_deployed": bool(web3_mainnet.get("deployed")),
        "web3_mainnet_claimed": bool(web3_mainnet.get("claimed")),
        "web3_testnet_only": bool(web3_mainnet.get("testnet_only")),
        "web3_offline_verified": bool(web3_offline.get("ok")),
        "web3_offline_checks_passed": int(sum(1 for c in web3_offline_checks if c.get("ok"))),
        "web3_offline_checks_total": int(len(web3_offline_checks)),
        "web3_live_verified": bool(web3_live.get("ok")) if isinstance(web3_live, dict) else False,
        "web3_live_checks_passed": int(sum(1 for c in web3_live_checks if c.get("ok"))),
        "web3_live_checks_total": int(len(web3_live_checks)),
        "web3_live_rpc": str(web3_live.get("rpc_url") or "") if isinstance(web3_live, dict) else "",
        "web3_live_checked_at": str(web3_status.get("generated_at") or ""),
        "web3_sepolia_latest_block": int(web3_values.get("latest_block") or 0) if isinstance(web3_values, dict) else 0,
        "web3_deployer_balance_eth": str(web3_values.get("deployer_balance_eth") or "") if isinstance(web3_values, dict) else "",
        "web3_zk_scheme": "Groth16 BN128 (ZoKrates)",
        "web3_zk_circuit_sha256": str(web3_summary.get("circuit", {}).get("source_sha256") or ""),
        "web3_zk_proof_sha256": str(web3_proof.get("sha256") or ""),
        "web3_zk_proof_keccak256": str(web3_proof.get("keccak256") or ""),
        "web3_zk_verifier_address": str(web3_verifier.get("address") or ""),
        "web3_zk_verifier_deploy_tx": str(web3_verifier.get("deployment_tx") or ""),
        "web3_zk_anchor_token_id": int(web3_zk_anchor.get("token_id") or 0),
        "web3_zk_anchor_tx": str(web3_zk_anchor.get("transaction_hash") or ""),
        "web3_ledger_anchor_token_id": int(web3_ledger_anchor.get("token_id") or 0),
        "web3_ledger_anchor_tx": str(web3_ledger_anchor.get("transaction_hash") or ""),
        "web3_ledger_bundle_file_sha256": str(web3_ledger_anchor.get("bundle_sha256") or ""),
        "web3_ledger_source_json_sha256": str(web3_bundle.get("source_ledger_json_sha256") or ""),
        "web3_ledger_merkle_root": str(web3_bundle.get("computed_merkle_root") or ""),
        "web3_ledger_records": int(web3_bundle.get("records") or 0),
        "web3_ledger_breakdown": "lease 30 / settlement 30 / vault_withdraw 25",
        "web3_attestation_signer": str(web3_attestation.get("signer") or ""),
        "web3_attestation_message_sha256": str(web3_attestation.get("message_sha256") or ""),
        "web3_attestation_verified": bool(web3_attestation.get("verified_recorded")),
        "web3_zk_eth_call_tests": "verifyTx([10,1])=true, [10,0]=false, [1,1]=false",
        "web3_contracts": "18 Solidity sources in fancy-threads/contracts; local forge build passed (solc 0.8.24); PakeezaCertificateHardened.sol gates mintCertificate with IZKVerifier.verifyTx + usedProofs replay protection",
        # Adagio monetization sync: org 1959 / publisher pub-1841947605974196, 14 connected
        # bidding partners. Read-only metadata; no ad tags in the PWA, no revenue claimed.
        "adagio_organization_id": str(mon_org.get("organization_id") or ""),
        "adagio_publisher_id": str(mon_org.get("publisher_id") or ""),
        "adagio_seller_type": str(mon_org.get("seller_type") or ""),
        "adagio_status_recorded_locally": str(mon_org.get("status_recorded_locally") or ""),
        "adagio_status_source": str(mon_org.get("status_source") or ""),
        "adagio_partners_total": int(mon_summary.get("total") or 0),
        "adagio_partners_with_ads_txt": int(mon_summary.get("with_ads_txt_lines") or 0),
        "adagio_partners_active_ads_txt": int(mon_summary.get("active_ads_txt_lines") or 0),
        "adagio_partners_pending_whitelisting": int(mon_summary.get("pending_whitelisting_recorded_in_ads_txt") or 0),
        "adagio_partners_not_listed": int(mon_summary.get("not_listed_in_ads_txt") or 0),
        "adagio_ads_txt_records": int(mon_ads.get("records_total") or 0),
        "adagio_ads_txt_sha256": str(mon_ads.get("sha256") or ""),
        "adagio_ads_txt_live_verified": bool(mon_integration.get("ads_txt_live_verified")),
        "adagio_ads_txt_live_http_status": int(mon_ads_live.get("http_status") or 0),
        "adagio_api_quota_http_status": int(mon_quota.get("http_status") or 0),
        "adagio_api_monthly_quota": int(mon_quota.get("monthly_quota") or 0),
        "adagio_api_current_count": int(mon_quota.get("current_count") or 0),
        "adagio_api_seats_http_status": int((mon_api.get("seats") or {}).get("http_status") or 0),
        "adagio_pakeeza_io_resolves": bool((monetization.get("domains") or {}).get("pakeeza.io", {}).get("resolves")),
        "adagio_ad_tag_installed_in_pwa": bool(mon_integration.get("adagio_ad_tag_installed_in_pwa")),
        "adagio_revenue_claimed": bool(mon_integration.get("revenue_claimed")),
        "adagio_checked_at": str(monetization.get("checked_at") or ""),
        # Google Cloud organization info-org governance snapshot: read-only metadata.
        # No IAM member email, token, key or secret is written to Firestore.
        "org_organization_id": str(org.get("id") or ""),
        "org_display_name": str(org.get("display_name") or ""),
        "org_lifecycle_state": str(org.get("lifecycle_state") or ""),
        "org_admin_role": str(org_admin.get("role") or ""),
        "org_admin_principals": int(org_summary.get("org_admin_principals") or 0),
        "org_admin_expected_principals": int(org_summary.get("org_admin_expected_principals") or 0),
        "org_admin_permission_probes_passed": int(org_summary.get("permission_probes_passed") or 0),
        "org_admin_permissions_per_probe": int(org_summary.get("permissions_per_probe") or 0),
        "org_admin_verified": bool(org_summary.get("organization_admin_verified")),
        "org_folders": int(org_summary.get("folders") or 0),
        "org_folder_name": str((org_folders[0] if org_folders else {}).get("display_name") or ""),
        "org_projects": int(org_summary.get("projects") or 0),
        "org_policies": int(org_summary.get("org_policies") or 0),
        "org_policies_enforced": int(org_summary.get("org_policies_enforced") or 0),
        "org_policies_reset_to_default": int(org_summary.get("org_policies_reset_to_default") or 0),
        "org_policy_api_enabled": bool(org_summary.get("org_policy_api_enabled")),
        "org_governance_service_account": str(org_summary.get("governance_service_account") or ""),
        "org_governance_service_account_org_policy_admin": bool(org_summary.get("governance_service_account_org_policy_admin")),
        "org_governance_service_account_user_managed_keys": int(org_summary.get("governance_service_account_user_managed_keys") or 0),
        "org_billing_accounts_visible": int(org_summary.get("billing_accounts_visible") or 0),
        "org_read_only_snapshot": bool(org_summary.get("read_only_snapshot")),
        "org_iam_modified_by_sync": bool(org_summary.get("iam_modified_by_sync")),
        "org_org_policies_modified_by_sync": bool(org_summary.get("org_policies_modified_by_sync")),
        "org_no_secrets": bool(org_summary.get("no_secrets")),
        "org_checked_at": str(org_status.get("checked_at") or ""),
        # Supabase/Postgres mirror + platform records analysis. Schema-ready and
        # locally validated (PGlite); no hosted Supabase project is linked in this
        # environment and no Supabase key/token/secret is written to Firestore.
        "supabase_schema": str(supabase_status.get("schema") or ""),
        "supabase_tables": int(sup_schema.get("table_count") or 0),
        "supabase_views": int(sup_schema.get("view_count") or 0),
        "supabase_total_rows": int(sup_records.get("total_rows") or 0),
        "supabase_events_total": int(sup_ds.get("events_total") or 0),
        "supabase_real_events": int(sup_ds.get("real_events") or 0),
        "supabase_synthetic_events": int(sup_ds.get("synthetic_events") or 0),
        "supabase_real_verified": int((sup_ds.get("real_by_decision") or {}).get("verified") or 0),
        "supabase_real_denied": int((sup_ds.get("real_by_decision") or {}).get("denied") or 0),
        "supabase_real_warning": int((sup_ds.get("real_by_decision") or {}).get("warning") or 0),
        "supabase_synthetic_verified": int((sup_ds.get("synthetic_by_decision") or {}).get("verified") or 0),
        "supabase_synthetic_denied": int((sup_ds.get("synthetic_by_decision") or {}).get("denied") or 0),
        "supabase_rls_public_read_only": bool(sup_schema.get("public_read_only")),
        "supabase_public_select_policies": int(sup_schema.get("public_select_policies") or 0),
        "supabase_public_write_policies": int(sup_schema.get("write_policies_for_anon_authenticated") or 0),
        "supabase_local_validation_ok": bool(sup_lv.get("ok")),
        "supabase_local_validation_engine": str(sup_lv.get("engine") or ""),
        "supabase_local_validation_checks": int(sup_lv.get("checks_passed") or 0),
        "supabase_local_validation_checks_total": int(sup_lv.get("checks_total") or 0),
        "supabase_local_validation_at": str(sup_lv.get("validated_at") or ""),
        "supabase_migration_sha256": str(sup_schema.get("migration_sha256") or ""),
        "supabase_hosted_project_provisioned": bool(supabase_status.get("project", {}).get("hosted_project_provisioned")),
        "supabase_hosted_push_performed": bool(supabase_status.get("project", {}).get("hosted_push_performed")),
        "supabase_pwa_reads_supabase_directly": bool(sup_integ.get("pwa_reads_supabase_directly")),
        "supabase_client_write_access": bool(sup_integ.get("client_write_access")),
        "supabase_write_requires_service_role_key": bool(sup_integ.get("write_requires_service_role_key")),
        "supabase_secrets_stored": bool(sup_integ.get("secrets_stored")),
        "supabase_checked_at": str(supabase_status.get("checked_at") or ""),
        "published_at": dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z"),
        "publisher": "tools/firebase_sync.py (gcloud admin)",
    }
    return snapshot


def to_firestore_value(value):
    if isinstance(value, bool):
        return {"booleanValue": value}
    if isinstance(value, int):
        return {"integerValue": str(value)}
    if isinstance(value, list):
        return {"arrayValue": {"values": [to_firestore_value(v) for v in value]}}
    return {"stringValue": str(value)}


def publish(snapshot: dict) -> None:
    token = run(["gcloud", "auth", "print-access-token"]).strip()
    if not token:
        raise RuntimeError("gcloud auth print-access-token returned no token")
    url = (
        "https://firestore.googleapis.com/v1/projects/"
        f"{PROJECT_ID}/databases/(default)/documents/{DOC_PATH}"
    )
    body = {"fields": {k: to_firestore_value(v) for k, v in snapshot.items()}}
    req = urllib.request.Request(
        url,
        data=json.dumps(body).encode("utf-8"),
        method="PATCH",
        headers={
            "Authorization": f"Bearer {token}",
            "x-goog-user-project": PROJECT_ID,
            "Content-Type": "application/json",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            data = resp.read()
            if resp.status not in (200, 201):
                raise RuntimeError(f"Firestore PATCH HTTP {resp.status}: {data[:300]!r}")
    except urllib.error.HTTPError as exc:
        raise RuntimeError(f"Firestore PATCH HTTP {exc.code}: {exc.read().decode('utf-8', 'replace')[:500]}") from exc


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dry-run", action="store_true", help="print the snapshot without writing Firestore")
    args = parser.parse_args()
    try:
        snapshot = build_snapshot()
        if not args.dry_run:
            publish(snapshot)
            print(f"published {DOC_PATH} (project {PROJECT_ID})")
        print(json.dumps(snapshot, indent=2))
    except Exception as exc:  # noqa: BLE001 - CLI boundary
        print(f"firebase_sync: {exc}", file=sys.stderr)
        raise SystemExit(1)


if __name__ == "__main__":
    main()
