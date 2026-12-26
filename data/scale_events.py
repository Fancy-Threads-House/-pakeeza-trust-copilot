#!/usr/bin/env python3
"""Deterministic synthetic scale-test event generator for Pakeeza Trust Copilot.

The real evidence pack has 20 events. To exercise the timeline, search, filters
and pagination at realistic volume (default: 10,000 total events), this module
generates synthetic mTLS handshake *simulations* from the real signed policy
bundle's devices and the real gateway access matrix.

Honesty rules:
  - Synthetic events are always tagged `synthetic: true`,
    `evidence_class: "synthetic_scale_test"` and `trust_anchor: false`.
  - They are never counted as real evidence, never carry a signature/hash
    claim, and are never produced by a real gateway or ledger.
  - Decisions are computed deterministically from the same scope rules the
    access Check and offline local analyst fallback; deterministic synthetic
    generator mirrors the PWA's scope check; they are illustrative load-test
    data only.

The algorithm here mirrors the client-side generator described in
prompts/ai-studio-prompt-spec.md (mulberry32 + weighted device pick, same
timestamps/fields) so the hosted PWA and an AI Studio build scale to the
same 10,000-event shape.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

SYNTHETIC_SOURCE = "Synthetic scale-test replay (not real gateway data)"
SYNTHETIC_NOTE = (
    "Generated synthetic event for scale/load testing. Not a recorded gateway "
    "log and not cryptographic evidence."
)
DEFAULT_SCALE_TOTAL = 10_000
DEFAULT_SEED = 20261226
# Synthetic timestamps are all older than the earliest real evidence event
# (2026-12-19T03:13:28Z) so real evidence stays at the top of the timeline.
SYNTHETIC_START = datetime(2026, 12, 18, 23, 59, 59, tzinfo=timezone.utc)


def _route_parts(route: str) -> tuple[str, str]:
    method, _, path = route.partition(" ")
    return method or "GET", path or route


def _decide(dev: dict, route: dict, all_scopes: set[str]) -> tuple[bool, str | None]:
    """Deterministic scope check mirroring app/app.js evalAccess()."""
    if dev.get("revoked"):
        return False, "revoked"
    req = route.get("required_scope")
    action = route.get("required_action")
    if req:
        return req in dev.get("scopes", []), req
    if action:
        if action in all_scopes:
            return action in dev.get("scopes", []), action
        return True, None
    return True, None


def generate_synthetic_events(
    devices: list[dict],
    access_matrix: list[dict],
    *,
    count: int,
    seed: int = DEFAULT_SEED,
) -> list[dict]:
    """Return `count` deterministic synthetic mtls_handshake events (newest first)."""
    if count <= 0:
        return []
    if not devices or not access_matrix:
        raise ValueError("devices and access_matrix are required to generate scale events")

    import random

    rng = random.Random(seed)
    all_scopes = {scope for dev in devices for scope in dev.get("scopes", [])}
    # Keep the mix closer to real steady-state (more allowed than denied) while
    # still producing denied simulations for every scope gap.
    weights = []
    for dev in devices:
        base = 5 if not dev.get("revoked") else 1
        base += len(dev.get("scopes", []))
        if dev.get("cn") == "penguin-sovereign-01":
            base += 4
        weights.append(base)

    events: list[dict] = []
    ts = SYNTHETIC_START
    for i in range(1, count + 1):
        dev = rng.choices(devices, weights=weights, k=1)[0]
        route_info = rng.choice(access_matrix)
        route = route_info["route"]
        method, path = _route_parts(route)
        allowed, gating = _decide(dev, route_info, all_scopes)
        decision = "verified" if allowed else "denied"
        scope_list = list(dev.get("scopes", []))
        if gating and gating != "revoked":
            scope_text = (
                f"required scope {gating} is {'present' if allowed else 'missing'}"
            )
        elif gating == "revoked":
            scope_text = "device certificate is revoked in the current policy"
        else:
            scope_text = "route has no scope requirement; signed action header checked at request time"
        summary = (
            f"[SYNTHETIC LOAD TEST] Simulated mTLS handshake for {dev['cn']} on {route}: "
            f"{decision} by deterministic policy-scope check ({scope_text}). Not a recorded gateway event."
        )
        events.append({
            "id": f"synthetic-mtls-{i:06d}",
            "ts": ts.isoformat(timespec="seconds").replace("+00:00", "Z"),
            "source": SYNTHETIC_SOURCE,
            "type": "mtls_handshake",
            "actor": dev["cn"],
            "role": dev.get("role"),
            "action": route,
            "decision": decision,
            "summary": summary,
            "evidence": {
                "event": "synthetic_handshake_simulation",
                "synthetic": True,
                "generator": "data/scale_events.py",
                "seed": seed,
                "cn": dev["cn"],
                "role": dev.get("role"),
                "method": method,
                "path": path,
                "scopes": scope_list,
                "required_scope": gating if gating != "revoked" else None,
                "scope_satisfied": bool(allowed),
                "note": SYNTHETIC_NOTE,
            },
            "trust_anchor": False,
            "evidence_class": "synthetic_scale_test",
            "synthetic": True,
        })
        # 45s spacing with deterministic jitter, walking backwards in time.
        jitter = rng.randint(-12, 12)
        ts -= timedelta(seconds=45 + jitter)
    return events


def scale_summary(
    devices: list[dict],
    access_matrix: list[dict],
    synthetic_events: list[dict],
    *,
    seed: int = DEFAULT_SEED,
) -> dict:
    decisions = [e["decision"] for e in synthetic_events]
    return {
        "generator": "data/scale_events.py",
        "seed": seed,
        "method": "synthetic_scale_test",
        "events_total": len(synthetic_events),
        "verified": decisions.count("verified"),
        "denied": decisions.count("denied"),
        "warnings": decisions.count("warning"),
        "source": SYNTHETIC_SOURCE,
        "note": SYNTHETIC_NOTE,
        "derived_from": ["devices (signed policy bundle)", "access_matrix"],
        "devices_count": len(devices),
        "routes_count": len(access_matrix),
    }
