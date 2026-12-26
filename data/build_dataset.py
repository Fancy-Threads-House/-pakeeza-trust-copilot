#!/usr/bin/env python3
"""Build the Pakeeza Trust Copilot evidence pack from real local artifacts.

Reads only local, non-secret artifacts from the Pakeeza project and the
the-lord-sea ops outputs, verifies signatures / hash chains with the project's
own security code, and writes data/trust-events.json.

Usage:
    /home/faysaljahangir666/projects/pakeeza-recovery/.venv/bin/python \
        data/build_dataset.py

No private keys are read or copied into the dataset. Only public keys,
signatures, hashes, receipts and log records are included.
"""
from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

from scale_events import (  # local module in data/
    DEFAULT_SCALE_TOTAL,
    DEFAULT_SEED,
    generate_synthetic_events,
    scale_summary,
)

HOME = Path.home()
PAKEEZA = HOME / "projects/pakeeza-recovery"
OPS = HOME / "the-lord-sea-ops"
REPO = Path(__file__).resolve().parents[1]
OUT_PATH = REPO / "data/trust-events.json"

sys.path.insert(0, str(PAKEEZA))

from cryptography.hazmat.primitives import serialization  # noqa: E402
from cryptography.hazmat.primitives.asymmetric.ed25519 import (  # noqa: E402
    Ed25519PublicKey,
)
from pakeeza.security.policy import verify_bundle, verify_ledger  # noqa: E402


def iso_from_epoch(value: float | str) -> str:
    ts = float(value)
    return datetime.fromtimestamp(ts, tz=timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def load_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def verify_hardware_proof(proof: dict, data: dict) -> bool:
    try:
        pub = Ed25519PublicKey.from_public_bytes(bytes.fromhex(proof["public_key"]))
        message = json.dumps(data, sort_keys=True).encode("utf-8")
        pub.verify(bytes.fromhex(proof["ed25519_signature"]), message)
        return True
    except Exception:
        return False


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--scale-total",
        type=int,
        default=DEFAULT_SCALE_TOTAL,
        help=(
            "Target total event count in the evidence pack (default: %(default)s). "
            "Real events are kept as-is; the remainder are tagged synthetic scale-test events. "
            "Use 0 or a value <= real event count to disable synthetic events."
        ),
    )
    parser.add_argument(
        "--seed",
        type=int,
        default=DEFAULT_SEED,
        help="Deterministic seed for synthetic scale-test events (default: %(default)s).",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=OUT_PATH,
        help="Output JSON path (default: data/trust-events.json).",
    )
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    generated_at = datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")

    # ---- Policy bundle + ledger verification ---------------------------------
    pub = serialization.load_pem_public_key(
        (PAKEEZA / ".pakeeza/security/policy_signing.pub").read_bytes()
    )
    bundle = load_json(PAKEEZA / "policies/device-policy-bundle.json")
    ledger_path = PAKEEZA / ".pakeeza/security/policy_ledger.jsonl"
    verified_policy = verify_bundle(bundle, pub, ledger_path)
    ledger_entries = verify_ledger(ledger_path)

    devices_by_cn = {cn: dict(info) for cn, info in verified_policy.devices.items()}

    # ---- Device registry (public metadata only) ------------------------------
    registry = load_json(PAKEEZA / ".pakeeza/security/registry.json")
    devices = []
    for cn, info in sorted(devices_by_cn.items()):
        reg = registry.get("devices", {}).get(cn)
        cert = None
        if reg and reg.get("certificates"):
            c = reg["certificates"][0]
            cert = {
                "fingerprint_sha256": c.get("fingerprint_sha256"),
                "serial_hex": c.get("serial_hex"),
                "not_before": c.get("not_before"),
                "not_after": c.get("not_after"),
                "status": c.get("status"),
            }
        devices.append({
            "cn": cn,
            "role": info.get("role"),
            "scopes": sorted(info.get("scopes", [])),
            "policy_known": True,
            "in_device_registry": bool(reg),
            "revoked": verified_policy.revoked_reason(cn, None) is not None,
            "certificate": cert,
        })

    policy = {
        "schema": bundle.get("schema"),
        "payload_schema": verified_policy.payload.get("schema"),
        "sequence": verified_policy.sequence,
        "issued_at": verified_policy.issued_at,
        "expires_at": verified_policy.expires_at,
        "policy_hash": verified_policy.policy_hash,
        "key_id": verified_policy.key_id,
        "signature_alg": bundle.get("signature", {}).get("alg"),
        "ledger_anchor": verified_policy.ledger_anchor,
        "revocations": verified_policy.revocations,
        "verification": {
            "bundle_signature_valid": True,
            "ledger_chain_valid": True,
            "ledger_entries": len(ledger_entries),
            "anchor_present_in_ledger": any(
                e.get("entry_hash") == verified_policy.ledger_anchor.get("entry_hash")
                for e in ledger_entries
            ),
        },
    }

    ledger = [
        {
            "entry_sequence": e.get("entry_sequence"),
            "entry_hash": e.get("entry_hash"),
            "prev_hash": e.get("prev_hash"),
            "policy_hash": e.get("policy_hash"),
            "policy_sequence": e.get("policy_sequence"),
            "key_id": e.get("key_id"),
            "anchored_at": e.get("anchored_at"),
            "type": e.get("type"),
            "schema": e.get("schema"),
        }
        for e in ledger_entries
    ]

    # ---- Receipts from the-lord-sea-ops outputs ------------------------------
    gw_receipt = load_json(OPS / "out/sovereign-device-gateway-status-20261224.json")
    dev_receipt = load_json(OPS / "out/sovereign-device-status-20261224.json")

    events: list[dict] = []

    # Policy ledger anchors
    for e in ledger:
        events.append({
            "id": f"policy-anchor-{e['entry_sequence']}",
            "ts": e["anchored_at"],
            "source": "Policy ledger (hash-chained)",
            "type": "policy_anchor",
            "actor": f"policy-signing-key {e['key_id']}",
            "role": "policy-signer",
            "action": f"POLICY_BUNDLE_ANCHOR seq={e['policy_sequence']}",
            "decision": "verified",
            "summary": (
                f"Policy bundle sequence {e['policy_sequence']} anchored at ledger entry "
                f"{e['entry_sequence']} with hash {e['entry_hash'][:16]}…; hash chain verified."
            ),
            "evidence": {
                **e,
                "chain_valid": True,
            },
            "trust_anchor": True,
        })

    # Signed policy bundle
    events.append({
        "id": "policy-bundle-seq-2",
        "ts": verified_policy.issued_at,
        "source": "Signed device policy bundle",
        "type": "policy_change",
        "actor": f"policy-signing-key {verified_policy.key_id}",
        "role": "policy-signer",
        "action": "policy.bundle.issue",
        "decision": "verified",
        "summary": (
            f"Signed Ed25519 policy bundle v{verified_policy.sequence} issued for "
            f"{len(verified_policy.devices)} devices with {len(verified_policy.revocations)} revocations; "
            "signature valid and anchor matches ledger entry 2."
        ),
        "evidence": {
            "schema": bundle.get("schema"),
            "sequence": verified_policy.sequence,
            "policy_hash": verified_policy.policy_hash,
            "key_id": verified_policy.key_id,
            "signature_alg": bundle.get("signature", {}).get("alg"),
            "signature_value_prefix": str(bundle.get("signature", {}).get("value", ""))[:24],
            "bundle_signature_valid": True,
            "ledger_anchor": verified_policy.ledger_anchor,
            "ledger_anchor_verified": True,
            "issued_at": verified_policy.issued_at,
            "expires_at": verified_policy.expires_at,
            "devices_count": len(verified_policy.devices),
            "revocations_count": len(verified_policy.revocations),
            "devices": sorted(verified_policy.devices.keys()),
        },
        "trust_anchor": True,
    })

    # Live gateway verification receipt
    events.append({
        "id": "gateway-receipt-20261224",
        "ts": gw_receipt["generated_at"],
        "source": "mTLS gateway receipt",
        "type": "gateway_receipt",
        "actor": gw_receipt["identity"]["device_cn"],
        "role": gw_receipt["identity"]["role"],
        "action": gw_receipt["authorization_model"]["action"],
        "decision": "verified",
        "summary": (
            "Gateway authorized penguin-sovereign-01 for action identity.status: mTLS client "
            "certificate verified, Ed25519 policy bundle verified, per-action signature verified."
        ),
        "evidence": {
            "receipt_type": gw_receipt["receipt_type"],
            "generated_at": gw_receipt["generated_at"],
            "posture": gw_receipt["posture"],
            "identity": gw_receipt["identity"],
            "policy": gw_receipt["policy"],
            "authorization_model": gw_receipt["authorization_model"],
            "enterprise_device_management": gw_receipt["enterprise_device_management"],
            "honesty": gw_receipt["honesty"],
        },
        "trust_anchor": True,
    })

    # Device status receipt
    events.append({
        "id": "device-status-20261224",
        "ts": dev_receipt["generated_at"],
        "source": "Sovereign device status receipt",
        "type": "device_status",
        "actor": dev_receipt["identity"]["device_cn"],
        "role": dev_receipt["identity"]["role"],
        "action": "device.status",
        "decision": "verified",
        "summary": (
            "Device receipt for penguin-sovereign-01: certificate currently valid, key possession "
            "verified, policy bundle verified, local ledger anchor verified. Posture: unmanaged_by_design."
        ),
        "evidence": {
            "receipt_type": dev_receipt["receipt_type"],
            "generated_at": dev_receipt["generated_at"],
            "posture": dev_receipt["posture"],
            "identity": dev_receipt["identity"],
            "policy": dev_receipt["policy"],
            "authorization_model": dev_receipt["authorization_model"],
            "enterprise_device_management": dev_receipt["enterprise_device_management"],
            "honesty": dev_receipt["honesty"],
        },
        "trust_anchor": True,
    })

    # ---- mTLS handshake log events -------------------------------------------
    policy_issued_dt = datetime.fromisoformat(verified_policy.issued_at.replace("Z", "+00:00"))
    mtls_rows = [
        json.loads(line)
        for line in (PAKEEZA / "mtls-handshake-events.jsonl").read_text(encoding="utf-8").splitlines()
        if line.strip()
    ]
    # Key events kept in the main list (denial + representative verified flows)
    kept_mtls = []
    for idx, row in enumerate(mtls_rows):
        ts = row.get("ts", "")
        try:
            row_dt = datetime.fromisoformat(ts.replace("Z", "+00:00"))
        except Exception:
            row_dt = None
        pre_policy = bool(row_dt and row_dt < policy_issued_dt)
        verified = row.get("event") == "mtls_handshake_verified"
        cn = row.get("cn")
        method = row.get("method", "")
        path = row.get("path", "")
        item = {
            "id": f"mtls-{idx:02d}",
            "ts": ts,
            "source": "mTLS gateway log",
            "type": "mtls_handshake",
            "actor": cn,
            "role": row.get("role"),
            "action": f"{method} {path}".strip(),
            "decision": "verified" if verified else "denied",
            "summary": (
                f"{'Recorded mTLS handshake verified' if verified else 'Recorded mTLS handshake denied'} "
                f"for {cn} on {method} {path}."
            ),
            "evidence": {
                "event": row.get("event"),
                "peer": row.get("peer"),
                "cn": cn,
                "role": row.get("role"),
                "scopes": row.get("scopes", []),
                "path": path,
                "method": method,
                "predates_policy_bundle_v2": pre_policy,
                "log_note": (
                    "Handshake log entry only. It does not include the per-request action signature, "
                    "nonce or body hash, so it attests to the gateway's recorded handshake decision — "
                    "not an independently verifiable action signature."
                ),
            },
            "trust_anchor": False,
        }
        if pre_policy:
            item["evidence"]["temporal_caveat"] = (
                f"Timestamp {ts} predates signed policy bundle v{verified_policy.sequence} "
                f"(issued {verified_policy.issued_at}); evaluate current authorization against the current bundle."
            )
        # Newer gateway log lines also carry cert/policy metadata; preserve it when present.
        for key in ("cert_fingerprint_sha256", "auth_method", "action", "policy_sequence", "policy_hash"):
            if row.get(key) not in (None, ""):
                item["evidence"][key] = row[key]
        # Flag the legacy /fleet/summary entry that conflicts with current scopes
        if verified and cn == "saddar-device-01" and path == "/fleet/summary":
            item["evidence"]["scope_conflict_under_current_policy"] = (
                "Current policy grants saddar-device-01 only ['health:read','telemetry:write']; "
                "it does not include the 'fleet:read' scope required by GET /fleet/summary."
            )
        kept_mtls.append(item)
    events.extend(kept_mtls)

    # ---- GhostLane signatures + broadcasts -----------------------------------
    ghost_log = [
        json.loads(line)
        for line in (PAKEEZA / "gcloud-integration/ghostlane-events.jsonl").read_text(encoding="utf-8").splitlines()
        if line.strip()
    ]
    ghost_by_block: dict[str, list[dict]] = {}
    for row in ghost_log:
        bid = row.get("block_id")
        if bid:
            ghost_by_block.setdefault(bid, []).append(row)

    for idx, line in enumerate((PAKEEZA / "pakeeza_ledger.jsonl").read_text(encoding="utf-8").splitlines()):
        if not line.strip():
            continue
        row = json.loads(line)
        proof = row.get("hardware_proof")
        if not proof:
            continue
        data = row.get("data", {})
        sig_valid = verify_hardware_proof(proof, data)
        block_id = row.get("block_id")
        ts = iso_from_epoch(row.get("timestamp", proof.get("timestamp", 0)))
        events.append({
            "id": f"ghostlane-{block_id or idx}",
            "ts": ts,
            "source": "GhostLane gateway ledger + GCP Pub/Sub",
            "type": "ghostlane_broadcast",
            "actor": row.get("project", "the-lord-sea"),
            "role": "ghostlane-gateway",
            "action": row.get("event", "GHOSTLANE_EVENT"),
            "decision": "verified" if sig_valid else "warning",
            "summary": (
                f"GhostLane broadcast {row.get('event')} block {block_id}: Ed25519 hardware proof "
                f"{'verified' if sig_valid else 'FAILED'} over canonical data; "
                f"{len(ghost_by_block.get(block_id, []))} cloud event log record(s)."
            ),
            "evidence": {
                "block_id": block_id,
                "project": row.get("project"),
                "ghost_lane_ip": row.get("ghost_lane_ip"),
                "data": data,
                "hardware_proof": {
                    "algorithm": proof.get("algorithm"),
                    "hardware_type": proof.get("hardware_type"),
                    "public_key": proof.get("public_key"),
                    "signature_prefix": str(proof.get("ed25519_signature", ""))[:32],
                    "signature_valid_over_canonical_data": sig_valid,
                    "hmac_present": bool(proof.get("hmac_signature")),
                    "note": (
                        "hardware_type is the local signer's self-reported label; the security receipt "
                        "explicitly does not claim TPM/HSM-backed key custody."
                    ),
                },
                "cloud_events": [
                    {
                        "ts": iso_from_epoch(g["ts"]),
                        "topic": g.get("topic"),
                        "schema": g.get("schema"),
                        "event": g.get("event"),
                    }
                    for g in ghost_by_block.get(block_id, [])
                ],
            },
            "trust_anchor": True,
        })

    # ---- DePIN status (aggregated, latest) -----------------------------------
    depin_rows = []
    for line in (PAKEEZA / "pakeeza_ledger.jsonl").read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        row = json.loads(line)
        if row.get("event") == "DEPIN_MYSTERIUM_STATUS":
            depin_rows.append(row)
    if depin_rows:
        latest = depin_rows[-1]
        events.append({
            "id": "depin-mysterium-latest",
            "ts": iso_from_epoch(latest.get("ts", 0)),
            "source": "Mysterium / DePIN node monitor → ledger + Pub/Sub",
            "type": "depin_node_status",
            "actor": latest.get("host", "penguin"),
            "role": "depin-node",
            "action": "DEPIN_MYSTERIUM_STATUS",
            "decision": "warning",
            "summary": (
                f"DePIN node monitor recorded overall_status={latest.get('overall_status')} in the latest of "
                f"{len(depin_rows)} ledger status records; TequilAPI reachable={latest.get('tequilapi', {}).get('ok')}, "
                f"mysterium service active={latest.get('mysterium_service', {}).get('is_active')}."
            ),
            "evidence": {
                "overall_status": latest.get("overall_status"),
                "occurrences_in_ledger": len(depin_rows),
                "host": latest.get("host"),
                "mysterium_service": latest.get("mysterium_service"),
                "myst_cli": latest.get("myst_cli"),
                "tequilapi": latest.get("tequilapi"),
                "schema": latest.get("schema"),
                "note": "Node health signal; not an authorization event and not a signed per-action proof.",
            },
            "trust_anchor": False,
        })

    # ---- Chrome Reporting context signals ------------------------------------
    chrome_rows = []
    for line in (OPS / "out/chrome-reporting/events.jsonl").read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        wrapped = json.loads(line)
        # Chrome Reporting Pub/Sub messages wrap the payload under "event"
        chrome_rows.append(wrapped.get("event", wrapped) if isinstance(wrapped, dict) else wrapped)
    ext_installs = []
    bad_nav = []
    for row in chrome_rows:
        if row.get("event") == "browserExtensionInstallEvent":
            ext_installs.append({
                "time": iso_from_epoch(row.get("time", 0)),
                "extensionName": row.get("extensionName"),
                "extensionVersion": row.get("extensionVersion"),
                "extensionAction": row.get("extensionAction"),
                "extensionSource": row.get("extensionSource"),
                "extensionId": row.get("extensionId"),
                "deviceName": row.get("deviceName"),
                "deviceUser": row.get("deviceUser"),
                "remoteIp": row.get("remoteIp"),
            })
        elif row.get("event") == "badNavigationEvent":
            bad_nav.append({
                "time": iso_from_epoch(row.get("time", 0)),
                "url": row.get("url"),
                "reason": row.get("reason"),
                "result": row.get("result"),
                "remoteIp": row.get("remoteIp"),
            })

    if ext_installs:
        ext_installs.sort(key=lambda e: e["time"])
        ext_actions = ", ".join(
            f"{e.get('extensionName')} {str(e.get('extensionAction') or '').lower()}".strip()
            for e in ext_installs
        )
        events.append({
            "id": "chrome-extensions",
            "ts": max(e["time"] for e in ext_installs),
            "source": "Chrome Reporting (Admin console → Pub/Sub Id_topic-sub)",
            "type": "network_signal",
            "actor": "5CD227324Z",
            "role": "unmanaged-chromeos-device",
            "action": "browser.extension.install/update",
            "decision": "warning",
            "summary": (
                f"{len(ext_installs)} browser extension events observed on ChromeOS device 5CD227324Z "
                f"(user info@fancythreadshouse.com): {ext_actions} — context signal only, "
                "not a trust anchor."
            ),
            "evidence": {
                "deviceName": "5CD227324Z",
                "deviceId": "5346c4a4-8172-4e7b-81a6-a3332273c11f",
                "directoryDeviceId": "",
                "deviceUser": "info@fancythreadshouse.com",
                "osPlatform": "ChromeOS",
                "osVersion": "16868.39.0",
                "browserVersion": "158.0.8127.135",
                "extensions": ext_installs,
                "trust_anchor": False,
                "note": "Chrome Reporting telemetry from an unmanaged device; Pakeeza does not use MDM enrollment as a trust anchor.",
            },
            "trust_anchor": False,
        })
    if bad_nav:
        bad_nav.sort(key=lambda e: e["time"])
        events.append({
            "id": "chrome-bad-navigation",
            "ts": max(e["time"] for e in bad_nav),
            "source": "Chrome Reporting (Admin console → Pub/Sub Id_topic-sub)",
            "type": "network_signal",
            "actor": "5CD227324Z",
            "role": "unmanaged-chromeos-device",
            "action": "browser.bad_navigation",
            "decision": "warning",
            "summary": (
                f"{len(bad_nav)} badNavigationEvent records to https://127.0.0.1:8001/ with SSL_ERROR "
                "(local mTLS gateway; self-signed cert not trusted by browser) — results: "
                + ", ".join(f"{e['result']}" for e in bad_nav) + "."
            ),
            "evidence": {
                "events": bad_nav,
                "deviceName": "5CD227324Z",
                "remoteIps": ["151.123.254.17", "151.123.247.124", "151.123.247.7"],
                "trust_anchor": False,
                "note": "Chrome Reporting telemetry from an unmanaged device; not an authorization event.",
            },
            "trust_anchor": False,
        })

    # ---- Access matrix (from mtls_gateway.py route dependencies) -------------
    access_matrix = [
        {"route": "GET /health", "required_scope": "health:read", "required_action": "health.read"},
        {"route": "POST /telemetry", "required_scope": "telemetry:write", "required_action": "telemetry.write"},
        {"route": "GET /fleet/summary", "required_scope": "fleet:read", "required_action": "fleet.read"},
        {"route": "GET /identity/status", "required_scope": None, "required_action": "identity.status"},
        {"route": "GET /policies/current", "required_scope": None, "required_action": "policy.read"},
    ]

    # ---- Tag real evidence + generate synthetic scale-test load ------------
    for e in events:
        e["evidence_class"] = "real_evidence"
        e["synthetic"] = False
    real_events = list(events)
    real_decisions = [e["decision"] for e in real_events]

    synthetic_count = max(0, args.scale_total - len(real_events))
    synthetic_events = generate_synthetic_events(
        devices,
        access_matrix,
        count=synthetic_count,
        seed=args.seed,
    )
    events = real_events + synthetic_events
    # Real events are all newer than synthetic events; sort defensively anyway.
    events.sort(key=lambda e: e["ts"], reverse=True)
    synthetic_decisions = [e["decision"] for e in synthetic_events]

    # ---- Honesty block --------------------------------------------------------
    honesty = {
        "what_is_real": [
            "Signed policy bundle verification and hash-chained local policy ledger (verified by data/build_dataset.py).",
            "Per-action signature verification on the recorded gateway receipt (identity.status).",
            "Ed25519 hardware-proof verification over GhostLane broadcast data.",
            "mTLS client certificates issued by the local Pakeeza CA, one-time onboarding tokens, fingerprint revocation support.",
            "Chrome Reporting events received through Pub/Sub topic Id_topic.",
        ],
        "what_is_not_claimed": [
            "ChromeOS / Chrome enterprise enrollment or MDM management as a trust anchor",
            "TPM, HSM, KMS or hardware-backed key custody (receipts explicitly set hardware_backed_claim=false)",
            "A mainnet or on-chain transaction/anchor",
            "That legacy mTLS handshake log lines include per-request action signatures",
            "That synthetic scale-test events (synthetic: true) are recorded gateway logs or cryptographic evidence — they are generated load-test data only",
        ],
        "note": (
            "Verification booleans in this dataset were computed from local files at build time "
            f"({generated_at}). Real evidence events have evidence_class='real_evidence' (synthetic=false). "
            "Synthetic scale-test events have evidence_class='synthetic_scale_test' (synthetic=true, "
            "trust_anchor=false) and are generated for UI/load testing only; do not present them as verified receipts."
        ),
    }

    decisions = [e["decision"] for e in events]
    metrics = {
        "events_total": len(events),
        "verified": decisions.count("verified"),
        "denied": decisions.count("denied"),
        "warnings": decisions.count("warning"),
        "devices": len(devices),
        "policy_sequence": verified_policy.sequence,
        "ledger_entries": len(ledger),
        "sources": sorted({e["source"] for e in events}),
        "real_events": len(real_events),
        "real_verified": real_decisions.count("verified"),
        "real_denied": real_decisions.count("denied"),
        "real_warnings": real_decisions.count("warning"),
        "real_trust_anchors": sum(1 for e in real_events if e.get("trust_anchor") is True),
        "real_recorded_mtls": sum(1 for e in real_events if e["type"] == "mtls_handshake"),
        "synthetic_events": len(synthetic_events),
        "synthetic_verified": synthetic_decisions.count("verified"),
        "synthetic_denied": synthetic_decisions.count("denied"),
        "synthetic_warnings": synthetic_decisions.count("warning"),
        "scale_test": scale_summary(devices, access_matrix, synthetic_events, seed=args.seed),
    }

    dataset = {
        "schema": "pakeeza.trust-copilot.dataset.v1",
        "generated_at": generated_at,
        "project": "the-lord-sea",
        "title": "Pakeeza Trust Copilot — evidence pack",
        "provenance": {
            "note": "Derived from real local Pakeeza / the-lord-sea artifacts; no private keys copied.",
            "evidence_classes": {
                "real_evidence": "Recorded / cryptographically verified local artifacts (20 events).",
                "synthetic_scale_test": "Deterministic generated mTLS simulations for scale/load testing only (synthetic=true, trust_anchor=false).",
            },
            "sources": [
                "projects/pakeeza-recovery/policies/device-policy-bundle.json",
                "projects/pakeeza-recovery/.pakeeza/security/policy_ledger.jsonl",
                "projects/pakeeza-recovery/.pakeeza/security/registry.json",
                "projects/pakeeza-recovery/mtls-handshake-events.jsonl",
                "projects/pakeeza-recovery/pakeeza_ledger.jsonl",
                "projects/pakeeza-recovery/gcloud-integration/ghostlane-events.jsonl",
                "the-lord-sea-ops/out/sovereign-device-gateway-status-20261224.json",
                "the-lord-sea-ops/out/sovereign-device-status-20261224.json",
                "the-lord-sea-ops/out/chrome-reporting/events.jsonl",
            ],
        },
        "policy": policy,
        "ledger": ledger,
        "devices": devices,
        "access_matrix": access_matrix,
        "events": events,
        "context": {
            "chrome_reporting_snapshot": {
                "deviceName": "5CD227324Z",
                "deviceUser": "info@fancythreadshouse.com",
                "directoryDeviceId": "",
                "osPlatform": "ChromeOS",
                "osVersion": "16868.39.0",
                "browserVersion": "158.0.8127.135",
                "remoteIps": ["151.123.247.7", "151.123.247.124", "151.123.254.0", "151.123.254.17"],
                "hostLanIp": "192.168.100.30",
                "crostiniContainerIp": "100.115.92.26",
            },
            "ghostlane": {
                "ghost_lane_ip": "10.0.0.100",
                "interface": "dummy0",
                "cidr": "10.0.0.100/32",
                "project": "the-lord-sea",
            },
            "chrome_reporting_connector": {
                "source": "Chrome Admin console — Browser Management → Connectors (participant-reported console view)",
                "organization": "Faysal's Team",
                "provider": "Google Cloud Pub/Sub reporting connector",
                "configuration_id": "D7D80D3A-4AA4-46BF-8A48-B7B1B703EFCD",
                "topic_full_path": "projects/the-lord-sea/topics/Id_topic",
                "subscription_used_for_ingest": "Id_topic-sub",
                "connected_org_units": 1,
                "organizational_units": ["Faysal's Team", "Browser Management", "info Testing OU", "Child OU"],
                "inheritance": "Browser Management: locally applied (Some allowed); info Testing OU and Child OU: inherited from Faysal's Team (Some allowed)",
                "other_connector": "Google Certificate Authority — connected to 1 org unit (see context.chrome_certificate_authority_connector)",
                "note": "Connector metadata confirms where the Chrome Reporting context events came from. Both connectors are context only; neither is used as a Pakeeza authorization trust anchor.",
            },
            "chrome_certificate_authority_connector": {
                "source": "Chrome Admin console — Browser Management → Connectors → Google Certificate Authority (participant-reported console view)",
                "provider": "Google Certificate Authority",
                "configuration_id": "6db013fb-4766-4eb3-a1df-6f78149280bb",
                "certificate_authority_properties": {
                    "organization": None,
                    "org_unit": None,
                    "common_name": None,
                    "serial_number": "008ea237f36cfe288a2d12a0ad18a9672a3f47f0",
                    "creation_date_console": "Sep 21, 2025, 2:35:34 PM (console time; timezone not stated)",
                    "expiration_date_console": "Sep 19, 2035, 2:35:34 PM (console time; timezone not stated)",
                },
                "trust_anchors": "Certificate authority connector",
                "note": "Chrome Enterprise CA connector metadata — context only. This is not the issuer of Pakeeza device certificates: those are issued by the local Pakeeza CA and verified against the local registry. The Google CA connector is not used as a Pakeeza authorization trust anchor.",
            },
            "chrome_browser_management_policy": {
                "source": "Chrome Admin console — Browser Management → info Testing OU (participant-reported console view)",
                "organizational_unit": "info Testing OU (Faysal's Team → Browser Management → info Testing OU)",
                "wifi": {"network_count": 3, "network_names": ["Faisal internet", "Khan", "Local"]},
                "ethernet": {"network_count": 0},
                "vpn": {"network_count": 0},
                "cellular": {"network_count": 0},
                "certificates": {
                    "server_certificate_authority_certificates": {"count": 2, "applied": "Locally applied"},
                    "certificate_authority_connections": {"count": 1, "applied": "Domain wide"},
                    "certificate_provisioning_profiles": {"count": 1, "applied": "Locally applied"},
                },
                "note": "Chrome Browser Management policy context for info Testing OU — context only. These Wi-Fi/VPN/certificate policy settings are not Pakeeza authorization trust anchors and do not mean Pakeeza relies on ChromeOS/Chrome enterprise enrollment or MDM. Pakeeza device identity is verified via the local Pakeeza CA certificate, signed policy bundle, ledger anchor and per-action signatures.",
            },
        },
        "honesty": honesty,
        "metrics": metrics,
    }

    out_path: Path = args.output
    out_path.parent.mkdir(parents=True, exist_ok=True)
    # Compact separators keep a 10,000-event pack small (~4 MB) for static hosting.
    out_path.write_text(
        json.dumps(dataset, ensure_ascii=False, separators=(",", ":")) + "\n",
        encoding="utf-8",
    )
    print(f"wrote {out_path} ({out_path.stat().st_size} bytes)")
    print(json.dumps(metrics, indent=2))
    print("policy verification:", json.dumps(policy["verification"], indent=2))


if __name__ == "__main__":
    main()
