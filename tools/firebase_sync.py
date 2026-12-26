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
