#!/usr/bin/env python3
"""Validate the Pakeeza Trust Copilot evidence pack after build.

Checks schema shape, unique IDs, honesty tags for real vs synthetic events,
metric consistency and absence of obviously private key material.
Run in CI (.github/workflows/ci.yml) and before deploying hosting.

Usage:
  python3 tools/validate_dataset.py [path/to/trust-events.json]
"""
from __future__ import annotations

import json
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_PATH = ROOT / "data" / "trust-events.json"


def fail(message: str) -> None:
    print(f"validate_dataset: FAIL: {message}", file=sys.stderr)
    raise SystemExit(1)


def main() -> None:
    path = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else DEFAULT_PATH
    if not path.is_file():
        fail(f"missing dataset: {path}")
    text = path.read_text(encoding="utf-8")
    if "PRIVATE KEY-----" in text:
        fail("dataset appears to contain private key material")
    try:
        data = json.loads(text)
    except json.JSONDecodeError as exc:
        fail(f"invalid JSON: {exc}")

    required_top = [
        "schema", "generated_at", "project", "policy", "ledger", "devices",
        "access_matrix", "events", "context", "honesty", "metrics", "provenance",
    ]
    for key in required_top:
        if key not in data:
            fail(f"missing top-level key: {key}")
    if data["schema"] != "pakeeza.trust-copilot.dataset.v1":
        fail(f"unexpected schema: {data['schema']!r}")

    events = data["events"]
    if not isinstance(events, list) or not events:
        fail("events must be a non-empty list")

    ids = set()
    real_events = []
    synthetic_events = []
    for i, e in enumerate(events):
        for key in ("id", "ts", "source", "type", "actor", "action", "decision", "summary", "evidence", "trust_anchor"):
            if key not in e:
                fail(f"event[{i}] missing key {key!r}")
        if e["id"] in ids:
            fail(f"duplicate event id: {e['id']}")
        ids.add(e["id"])
        if e["decision"] not in ("verified", "denied", "warning", "info"):
            fail(f"event {e['id']} has invalid decision {e['decision']!r}")
        if not isinstance(e["evidence"], dict):
            fail(f"event {e['id']} evidence must be an object")
        if e.get("synthetic") is True:
            if e.get("evidence_class") != "synthetic_scale_test":
                fail(f"synthetic event {e['id']} must set evidence_class='synthetic_scale_test'")
            if e.get("trust_anchor") is not False:
                fail(f"synthetic event {e['id']} must set trust_anchor=false")
            if e["evidence"].get("synthetic") is not True:
                fail(f"synthetic event {e['id']} must set evidence.synthetic=true")
            if not e["evidence"].get("note"):
                fail(f"synthetic event {e['id']} must carry an honesty note")
            if e.get("type") != "mtls_handshake":
                fail(f"synthetic event {e['id']} has unexpected type {e.get('type')!r}")
            synthetic_events.append(e)
        else:
            if e.get("evidence_class") != "real_evidence":
                fail(f"real event {e['id']} must set evidence_class='real_evidence'")
            if e.get("synthetic") is not False:
                fail(f"real event {e['id']} must set synthetic=false")
            real_events.append(e)

    if not real_events:
        fail("no real evidence events found")
    if not synthetic_events and data["metrics"].get("synthetic_events", 0) > 0:
        fail("metrics claim synthetic events but none found")

    decisions_all = Counter(e["decision"] for e in events)
    decisions_real = Counter(e["decision"] for e in real_events)
    decisions_syn = Counter(e["decision"] for e in synthetic_events)
    m = data["metrics"]
    expected = {
        "events_total": len(events),
        "verified": decisions_all["verified"],
        "denied": decisions_all["denied"],
        "warnings": decisions_all["warning"],
        "real_events": len(real_events),
        "real_verified": decisions_real["verified"],
        "real_denied": decisions_real["denied"],
        "real_warnings": decisions_real["warning"],
        "synthetic_events": len(synthetic_events),
        "synthetic_verified": decisions_syn["verified"],
        "synthetic_denied": decisions_syn["denied"],
        "synthetic_warnings": decisions_syn["warning"],
        "devices": len(data["devices"]),
        "policy_sequence": data["policy"]["sequence"],
        "ledger_entries": len(data["ledger"]),
    }
    for key, want in expected.items():
        if m.get(key) != want:
            fail(f"metrics.{key}={m.get(key)!r} does not match computed {want!r}")

    if not data["policy"].get("verification", {}).get("bundle_signature_valid"):
        fail("policy bundle signature is not verified in dataset")
    if not data["policy"].get("verification", {}).get("ledger_chain_valid"):
        fail("policy ledger chain is not verified in dataset")
    if data["metrics"].get("real_trust_anchors", 0) < 1:
        fail("expected at least one real trust anchor event")

    # Synthetic IDs must never collide with real IDs (unique check already ran)
    # and synthetic timestamps must stay older than the newest real evidence so
    # real evidence stays at the top of the timeline.
    if synthetic_events and real_events:
        newest_real = max(e["ts"] for e in real_events)
        newest_syn = max(e["ts"] for e in synthetic_events)
        if newest_syn >= newest_real:
            fail(f"newest synthetic event ({newest_syn}) must be older than newest real event ({newest_real})")

    print("validate_dataset: OK")
    print(
        json.dumps(
            {
                "events_total": len(events),
                "real_events": len(real_events),
                "synthetic_events": len(synthetic_events),
                "real_by_decision": dict(decisions_real),
                "synthetic_by_decision": dict(decisions_syn),
                "devices": len(data["devices"]),
                "bytes": path.stat().st_size,
            },
            indent=2,
        )
    )


if __name__ == "__main__":
    main()
