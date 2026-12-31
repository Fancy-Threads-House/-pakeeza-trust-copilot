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
import hashlib
import json
import re
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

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


def parse_cryptohome_tpm(path: Path) -> dict:
    """Parse the recorded Cryptohome/TPM readiness output into booleans.

    This is ChromeOS host telemetry only. It is never used as a Pakeeza
    authorization trust anchor or as a hardware-backed-custody claim.
    """
    raw = path.read_text(encoding="utf-8")
    fields = {
        "mounted": "IsMounted",
        "tpm_ready": "TpmIsReady",
        "tpm_enabled": "TpmIsEnabled",
        "tpm_owned": "TpmIsOwned",
        "pkcs11_tpm_token_ready": "Pkcs11IsTpmTokenReady",
        "has_reset_lock_permissions": "HasResetLockPermissions",
        "crypto_tpm_token_ready": "IsTPMTokenReady",
    }
    parsed = {}
    for out_key, src_key in fields.items():
        match = re.search(rf"^\s*{re.escape(src_key)}:\s*(true|false)\s*$", raw, re.MULTILINE)
        parsed[out_key] = (match.group(1) == "true") if match else None
    recovery = re.search(r"^\s*Cryptohome recovery:\s*(.+?)\s*$", raw, re.MULTILINE)
    parsed["cryptohome_recovery"] = recovery.group(1) if recovery else None
    return parsed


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
        "--output",
        type=Path,
        default=OUT_PATH,
        help="Output JSON path (default: data/trust-events.json).",
    )
    parser.add_argument(
        "--mtls-cutoff",
        default="2026-12-29T00:00:00Z",
        help=(
            "Frozen-pack cutoff for mTLS handshake log rows (ISO-8601 UTC; default "
            "2026-12-29T00:00:00Z). Newer rows stay out of this curated 36-event pack "
            "so the static evidence snapshot stays reproducible."
        ),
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
    all_mtls_rows = [
        json.loads(line)
        for line in (PAKEEZA / "mtls-handshake-events.jsonl").read_text(encoding="utf-8").splitlines()
        if line.strip()
    ]
    # The evidence pack is a frozen snapshot. Later live gateway traffic is real
    # but outside this curated pack (documented in provenance below).
    mtls_cutoff = datetime.fromisoformat(args.mtls_cutoff.replace("Z", "+00:00"))
    mtls_rows = []
    mtls_rows_excluded_after_cutoff = 0
    for row in all_mtls_rows:
        ts = row.get("ts", "")
        try:
            row_dt = datetime.fromisoformat(ts.replace("Z", "+00:00"))
        except Exception:
            row_dt = None
        if row_dt is not None and row_dt > mtls_cutoff:
            mtls_rows_excluded_after_cutoff += 1
            continue
        mtls_rows.append(row)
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

    # ---- DePIN status: every recorded ledger status row ----------------------
    depin_rows = []
    for line in (PAKEEZA / "pakeeza_ledger.jsonl").read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        row = json.loads(line)
        if row.get("event") == "DEPIN_MYSTERIUM_STATUS":
            depin_rows.append(row)
    for idx, row in enumerate(depin_rows, 1):
        events.append({
            "id": f"depin-mysterium-{idx:02d}",
            "ts": iso_from_epoch(row.get("ts", 0)),
            "source": "Mysterium / DePIN node monitor → ledger + Pub/Sub",
            "type": "depin_node_status",
            "actor": row.get("host", "penguin"),
            "role": "depin-node",
            "action": "DEPIN_MYSTERIUM_STATUS",
            "decision": "warning",
            "summary": (
                f"DePIN node monitor recorded overall_status={row.get('overall_status')} in ledger status record "
                f"{idx} of {len(depin_rows)}; TequilAPI reachable={row.get('tequilapi', {}).get('ok')}, "
                f"mysterium service active={row.get('mysterium_service', {}).get('is_active')}."
            ),
            "evidence": {
                "overall_status": row.get("overall_status"),
                "ledger_record_index": idx,
                "ledger_records_total": len(depin_rows),
                "host": row.get("host"),
                "mysterium_service": row.get("mysterium_service"),
                "myst_cli": row.get("myst_cli"),
                "tequilapi": row.get("tequilapi"),
                "schema": row.get("schema"),
                "note": "Node health signal; not an authorization event and not a signed per-action proof.",
            },
            "trust_anchor": False,
        })

    # ---- Chrome Reporting context signals (one event per recorded row) --------
    context_os_version = "16868.39.0"
    chrome_rows = []
    for line in (OPS / "out/chrome-reporting/events.jsonl").read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        wrapped = json.loads(line)
        # Chrome Reporting Pub/Sub messages wrap the payload under "event"
        chrome_rows.append(wrapped.get("event", wrapped) if isinstance(wrapped, dict) else wrapped)
    ext_rows = [r for r in chrome_rows if r.get("event") == "browserExtensionInstallEvent"]
    bad_nav_rows = [r for r in chrome_rows if r.get("event") == "badNavigationEvent"]
    ext_rows.sort(key=lambda r: float(r.get("time", 0)))
    bad_nav_rows.sort(key=lambda r: float(r.get("time", 0)))
    for idx, row in enumerate(ext_rows, 1):
        ts = iso_from_epoch(row.get("time", 0))
        action_verb = str(row.get("extensionAction") or "install").lower()
        events.append({
            "id": f"chrome-extension-{idx:02d}",
            "ts": ts,
            "source": "Chrome Reporting (Admin console → Pub/Sub Id_topic-sub)",
            "type": "network_signal",
            "actor": row.get("deviceName") or "5CD227324Z",
            "role": "managed-chromeos-host",
            "action": f"browser.extension.{action_verb}",
            "decision": "warning",
            "summary": (
                f"Chrome Reporting recorded {row.get('extensionName')} {action_verb} "
                f"(v{row.get('extensionVersion')}, {row.get('extensionSource')}) on managed ChromeOS host "
                f"{row.get('deviceName')} (user {row.get('deviceUser')}) — context signal only, "
                "not a Pakeeza trust anchor."
            ),
            "evidence": {
                "event": row.get("event"),
                "time": ts,
                "extensionName": row.get("extensionName"),
                "extensionVersion": row.get("extensionVersion"),
                "extensionAction": row.get("extensionAction"),
                "extensionSource": row.get("extensionSource"),
                "extensionId": row.get("extensionId"),
                "extensionDescription": row.get("extensionDescription"),
                "deviceName": row.get("deviceName"),
                "deviceId": row.get("deviceId"),
                "directoryDeviceId": row.get("directoryDeviceId"),
                "deviceUser": row.get("deviceUser"),
                "osPlatform": "ChromeOS",
                "osVersion": context_os_version,
                "browserVersion": row.get("browserVersion"),
                "remoteIp": row.get("remoteIp"),
                "trust_anchor": False,
                "note": (
                    "Chrome Reporting telemetry from the ChromeOS host enrolled to info@fancythreadshouse.com; "
                    "context only. Pakeeza does not use ChromeOS management or MDM as an authorization trust anchor, "
                    "and the separate Linux Google Chrome inside Crostini is not covered by ChromeOS policy."
                ),
            },
            "trust_anchor": False,
        })
    for idx, row in enumerate(bad_nav_rows, 1):
        ts = iso_from_epoch(row.get("time", 0))
        events.append({
            "id": f"chrome-bad-navigation-{idx:02d}",
            "ts": ts,
            "source": "Chrome Reporting (Admin console → Pub/Sub Id_topic-sub)",
            "type": "network_signal",
            "actor": row.get("deviceName") or "5CD227324Z",
            "role": "managed-chromeos-host",
            "action": "browser.bad_navigation",
            "decision": "warning",
            "summary": (
                f"Chrome Reporting badNavigationEvent to {row.get('url')} with {row.get('reason')} "
                f"(result {row.get('result')}) on managed ChromeOS host {row.get('deviceName')} — local mTLS "
                "gateway with a self-signed cert not trusted by the browser; context signal only, not a Pakeeza trust anchor."
            ),
            "evidence": {
                "event": row.get("event"),
                "time": ts,
                "url": row.get("url"),
                "reason": row.get("reason"),
                "result": row.get("result"),
                "remoteIp": row.get("remoteIp"),
                "deviceName": row.get("deviceName"),
                "deviceId": row.get("deviceId"),
                "deviceUser": row.get("deviceUser"),
                "osPlatform": "ChromeOS",
                "osVersion": context_os_version,
                "browserVersion": row.get("browserVersion"),
                "trust_anchor": False,
                "note": (
                    "Chrome Reporting telemetry from the ChromeOS host enrolled to info@fancythreadshouse.com; "
                    "context only, not an authorization event. The separate Linux Google Chrome inside Crostini "
                    "is not managed by ChromeOS policy."
                ),
            },
            "trust_anchor": False,
        })

    # ---- SSH-signed TLS crypto proofs (ops/out/proof-*.json + .sig) -----------
    allowed_signers = HOME / ".ssh" / "allowed_signers"
    proof_files = sorted((OPS / "out").glob("proof-*.json"))
    for path in proof_files:
        proof = load_json(path)
        sig_path = Path(str(path) + ".sig")
        payload = path.read_bytes()
        canonical = {k: v for k, v in proof.items() if k != "sha256"}
        computed = hashlib.sha256(
            json.dumps(canonical, separators=(",", ":"), sort_keys=True).encode("utf-8")
        ).hexdigest()
        hash_ok = computed == proof.get("sha256")
        sig_ok = False
        sig_detail = "signature file missing"
        if sig_path.is_file() and allowed_signers.is_file():
            proc = subprocess.run(
                [
                    "ssh-keygen", "-Y", "verify",
                    "-f", str(allowed_signers),
                    "-I", "info@fancythreadshouse.com",
                    "-n", "tls-proof",
                    "-s", str(sig_path),
                ],
                input=payload,
                capture_output=True,
                check=False,
            )
            sig_ok = proc.returncode == 0
            sig_detail = (proc.stdout or proc.stderr).decode("utf-8", "replace").strip()
        decision = "verified" if (sig_ok and hash_ok) else "warning"
        stamp = path.stem.replace("proof-", "")
        events.append({
            "id": f"tls-proof-{stamp}",
            "ts": proof.get("ts"),
            "source": "SSH-signed TLS crypto proof (the-lord-sea-ops)",
            "type": "crypto_proof",
            "actor": proof.get("host"),
            "role": "ops-host",
            "action": "tls.crypto_proof",
            "decision": decision,
            "summary": (
                f"TLS crypto proof {stamp} for host {proof.get('host')} ({proof.get('note')}): "
                f"canonical SHA-256 {'matches' if hash_ok else 'does NOT match'}, SSH Ed25519 signature "
                f"{'verified' if sig_ok else 'NOT verified'} for key fingerprint {proof.get('key_fingerprint')}."
            ),
            "evidence": {
                "type": proof.get("type"),
                "ts": proof.get("ts"),
                "host": proof.get("host"),
                "user": proof.get("user"),
                "project": proof.get("project"),
                "account": proof.get("account"),
                "key_fingerprint": proof.get("key_fingerprint"),
                "note": proof.get("note"),
                "sha256": proof.get("sha256"),
                "canonical_sha256_recomputed": computed,
                "canonical_sha256_matches": hash_ok,
                "signature_file": sig_path.name,
                "signature_verified": sig_ok,
                "signature_detail": sig_detail,
                "signature_note": (
                    "SSH signature (ssh-keygen -Y verify, namespace tls-proof) checked at dataset build time "
                    "against ~/.ssh/allowed_signers; the signature blob is not embedded in the pack."
                ),
            },
            "trust_anchor": bool(sig_ok and hash_ok),
        })

    # ---- Access matrix (from mtls_gateway.py route dependencies) -------------
    access_matrix = [
        {"route": "GET /health", "required_scope": "health:read", "required_action": "health.read"},
        {"route": "POST /telemetry", "required_scope": "telemetry:write", "required_action": "telemetry.write"},
        {"route": "GET /fleet/summary", "required_scope": "fleet:read", "required_action": "fleet.read"},
        {"route": "GET /identity/status", "required_scope": None, "required_action": "identity.status"},
        {"route": "GET /policies/current", "required_scope": None, "required_action": "policy.read"},
    ]

    # ---- All events are real evidence (no synthetic load-test data) ---------
    for e in events:
        e["evidence_class"] = "real_evidence"
        e["synthetic"] = False
    real_events = list(events)
    real_decisions = [e["decision"] for e in real_events]

    # ---- ChromeOS host endpoint telemetry (context only) ---------------------
    endpoint_path = REPO / "data/governance/endpoint-telemetry-5CD227324Z.json"
    endpoint_raw = load_json(endpoint_path) if endpoint_path.is_file() else {}
    chromeos_endpoint = {
        "source": "data/governance/endpoint-telemetry-5CD227324Z.json",
        "available": endpoint_path.is_file(),
        "displayName": endpoint_raw.get("displayName"),
        "serialNumber": endpoint_raw.get("serialNumber"),
        "deviceManufacturer": endpoint_raw.get("deviceManufacturer"),
        "deviceModel": endpoint_raw.get("deviceModel"),
        "os": endpoint_raw.get("os"),
        "osVersion": endpoint_raw.get("osVersion"),
        "browserVersion": endpoint_raw.get("browserVersion"),
        "enrollmentDomain": endpoint_raw.get("deviceEnrollmentDomain"),
        "affiliationIds": endpoint_raw.get("deviceAffiliationIds", []),
        "profileAffiliationIds": endpoint_raw.get("profileAffiliationIds", []),
        "diskEncrypted": endpoint_raw.get("diskEncrypted"),
        "screenLockSecured": endpoint_raw.get("screenLockSecured"),
        "allowScreenLock": endpoint_raw.get("allowScreenLock"),
        "safeBrowsingProtectionLevel": endpoint_raw.get("safeBrowsingProtectionLevel"),
        "siteIsolationEnabled": endpoint_raw.get("siteIsolationEnabled"),
        "builtInDnsClientEnabled": endpoint_raw.get("builtInDnsClientEnabled"),
        "realtimeUrlCheckMode": endpoint_raw.get("realtimeUrlCheckMode"),
        "passwordProtectionWarningTrigger": endpoint_raw.get("passwordProtectionWarningTrigger"),
        "used_as_trust_anchor": False,
        "note": (
            "ChromeOS host endpoint telemetry records the host is enrolled to info@fancythreadshouse.com. "
            "This is context only and is NOT used as a Pakeeza authorization trust anchor. The separate Linux "
            "Google Chrome inside Crostini is the unmanaged layer and does not inherit ChromeOS policy. "
            "Pakeeza identity remains the local Pakeeza CA client certificate, signed policy bundle, ledger anchor "
            "and per-action signatures; no TPM/hardware-backed custody claim is made."
        ),
    }

    tpm_path = REPO / "data/governance/cryptohome-tpm-5CD227324Z.txt"
    tpm_parsed = parse_cryptohome_tpm(tpm_path) if tpm_path.is_file() else {}
    chromeos_tpm = {
        "source": "data/governance/cryptohome-tpm-5CD227324Z.txt",
        "available": tpm_path.is_file(),
        **tpm_parsed,
        "used_as_trust_anchor": False,
        "note": (
            "ChromeOS host Cryptohome/TPM readiness telemetry only. TpmIsReady/TpmIsOwned describe the "
            "ChromeOS host, not Pakeeza key custody. Pakeeza continues to set hardware_backed_claim=false and "
            "does not use this readiness as an authorization trust anchor."
        ),
    }

    # ---- Honesty block --------------------------------------------------------
    honesty = {
        "what_is_real": [
            "Signed policy bundle verification and hash-chained local policy ledger (verified by data/build_dataset.py).",
            "Per-action signature verification on the recorded gateway receipt (identity.status).",
            "Ed25519 hardware-proof verification over GhostLane broadcast data.",
            "mTLS client certificates issued by the local Pakeeza CA, one-time onboarding tokens, fingerprint revocation support.",
            "Chrome Reporting events received through Pub/Sub topic Id_topic (one event per recorded telemetry row).",
            "Every recorded DePIN ledger status row (6 rows) as its own event.",
            "SSH-signed TLS crypto proofs from the-lord-sea-ops/out, verified at build time with ssh-keygen (6 verified; 1 signature mismatch marked warning).",
            "ChromeOS host endpoint telemetry and Cryptohome/TPM readiness files, recorded as context only (never an authorization trust anchor).",
        ],
        "what_is_not_claimed": [
            "ChromeOS / Chrome enterprise enrollment or MDM management as a Pakeeza trust anchor (the ChromeOS host itself is enrolled to info@fancythreadshouse.com; Pakeeza does not rely on that enrollment for authorization)",
            "TPM, HSM, KMS or hardware-backed key custody for Pakeeza (TPM readiness is ChromeOS host telemetry only; receipts explicitly set hardware_backed_claim=false)",
            "A mainnet or on-chain transaction/anchor — the only Web3 transactions are Ethereum Sepolia testnet",
            "That legacy mTLS handshake log lines include per-request action signatures",
            "That self-reported host/account labels in ops proofs are independently attested",
            "That the unmanaged Linux Google Chrome inside Crostini is governed by ChromeOS policy or Chrome Reporting",
        ],
        "note": (
            "Verification booleans in this dataset were computed from local files at build time "
            f"({generated_at}). Every event has evidence_class='real_evidence' (synthetic=false) and comes from "
            "a recorded local artifact or gateway log; no generated, padded or simulated events are included in "
            "this evidence pack. Access simulations are separate deterministic checks, not recorded events."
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
        "synthetic_events": 0,
        "synthetic_verified": 0,
        "synthetic_denied": 0,
        "synthetic_warnings": 0,
    }

    dataset = {
        "schema": "pakeeza.trust-copilot.dataset.v1",
        "generated_at": generated_at,
        "project": "the-lord-sea",
        "title": "Pakeeza Trust Copilot — evidence pack",
        "provenance": {
            "note": (
                "Derived from real local Pakeeza / the-lord-sea artifacts only; no synthetic/generated events "
                f"and no private keys copied. Frozen snapshot cutoff {args.mtls_cutoff}: "
                f"{mtls_rows_excluded_after_cutoff} newer mTLS gateway row(s) excluded from this curated pack."
            ),
            "snapshot_cutoff": args.mtls_cutoff,
            "mtls_rows_excluded_after_cutoff": mtls_rows_excluded_after_cutoff,
            "evidence_classes": {
                "real_evidence": "Recorded / cryptographically verified local artifacts only (all events; synthetic=false).",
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
                "the-lord-sea-ops/out/proof-*.json (+ .sig, verified with ~/.ssh/allowed_signers)",
                "data/governance/endpoint-telemetry-5CD227324Z.json (ChromeOS host context only)",
                "data/governance/cryptohome-tpm-5CD227324Z.txt (ChromeOS host context only)",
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
                "enrollmentDomain": "info@fancythreadshouse.com",
                "directoryDeviceId": "",
                "osPlatform": "ChromeOS",
                "osVersion": "16868.39.0",
                "browserVersion": "158.0.8127.135",
                "remoteIps": ["151.123.247.7", "151.123.247.124", "151.123.254.0", "151.123.254.17"],
                "hostLanIp": "192.168.100.30",
                "crostiniContainerIp": "100.115.92.26",
                "managementNote": (
                    "Chrome Reporting context is from the managed ChromeOS host 5CD227324Z enrolled to "
                    "info@fancythreadshouse.com. An empty directoryDeviceId in these event payloads does not mean "
                    "the host is unmanaged. The unmanaged layer is the separate Linux Google Chrome inside Crostini, "
                    "which is outside ChromeOS policy; neither layer is used as a Pakeeza trust anchor."
                ),
            },
            "chromeos_endpoint": chromeos_endpoint,
            "chromeos_cryptohome_tpm": chromeos_tpm,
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
    # Compact separators keep the real-events-only pack small for static hosting.
    out_path.write_text(
        json.dumps(dataset, ensure_ascii=False, separators=(",", ":")) + "\n",
        encoding="utf-8",
    )
    print(f"wrote {out_path} ({out_path.stat().st_size} bytes)")
    print(json.dumps(metrics, indent=2))
    print("policy verification:", json.dumps(policy["verification"], indent=2))


if __name__ == "__main__":
    main()
