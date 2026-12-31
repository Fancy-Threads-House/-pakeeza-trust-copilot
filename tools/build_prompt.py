#!/usr/bin/env python3
"""Assemble the copy-paste AI Studio Build prompt.

Reads:
  - prompts/ai-studio-prompt-spec.md  (instructions + {{PLACEHOLDERS}})
  - prompts/system-prompt.md          (Gemini system instruction)
  - data/trust-events.json            (verified evidence pack)

Writes:
  - prompts/ai-studio-build-prompt.md

Usage:
  python3 tools/build_prompt.py
"""
from __future__ import annotations

import hashlib
import json
import re
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
SPEC = REPO / "prompts" / "ai-studio-prompt-spec.md"
SYSTEM = REPO / "prompts" / "system-prompt.md"
DATASET = REPO / "data" / "trust-events.json"
OUT = REPO / "prompts" / "ai-studio-build-prompt.md"


def main() -> None:
    spec = SPEC.read_text(encoding="utf-8")
    system_prompt = SYSTEM.read_text(encoding="utf-8").strip()
    dataset_text = DATASET.read_text(encoding="utf-8").strip()
    dataset = json.loads(dataset_text)

    # Validate the embedded JSON is parseable and has expected identity.
    assert dataset.get("schema") == "pakeeza.trust-copilot.dataset.v1", "unexpected dataset schema"
    assert "{{SYSTEM_PROMPT}}" in spec and "{{DATASET_JSON}}" in spec, "spec is missing placeholders"

    # The pack is real-only: every evidence event is a recorded/verified local
    # artifact (0 synthetic rows), so the full dataset is small enough to embed.
    all_events = dataset.get("events", [])
    real_events = [e for e in all_events if not e.get("synthetic") and e.get("evidence_class") != "synthetic_scale_test"]
    synthetic_events = [e for e in all_events if e.get("synthetic") or e.get("evidence_class") == "synthetic_scale_test"]
    assert len(real_events) == len(all_events), "dataset must be real-only (no synthetic events)"
    assert not synthetic_events, "dataset must contain zero synthetic events"
    decisions = [e.get("decision") for e in real_events]
    prompt_metrics = {
        "events_total": len(real_events),
        "verified": decisions.count("verified"),
        "denied": decisions.count("denied"),
        "warnings": decisions.count("warning"),
        "devices": len(dataset.get("devices", [])),
        "policy_sequence": dataset.get("policy", {}).get("sequence"),
        "ledger_entries": len(dataset.get("ledger", [])),
        "sources": sorted({e.get("source") for e in real_events}),
        "real_events": len(real_events),
        "real_verified": decisions.count("verified"),
        "real_denied": decisions.count("denied"),
        "real_warnings": decisions.count("warning"),
        "real_trust_anchors": sum(1 for e in real_events if e.get("trust_anchor") is True),
        "real_recorded_mtls": sum(1 for e in real_events if e.get("type") == "mtls_handshake"),
        "synthetic_events": 0,
        "synthetic_verified": 0,
        "synthetic_denied": 0,
        "synthetic_warnings": 0,
    }
    prompt_dataset = dict(dataset)
    prompt_dataset["events"] = real_events
    prompt_dataset["metrics"] = prompt_metrics
    dataset_for_prompt = json.dumps(prompt_dataset, indent=2, ensure_ascii=False)

    prompt = spec.replace("{{SYSTEM_PROMPT}}", system_prompt).replace("{{DATASET_JSON}}", dataset_for_prompt)

    unresolved = sorted(set(re.findall(r"\{\{[A-Z0-9_]+\}\}", prompt)))
    if unresolved:
        raise SystemExit(f"unresolved placeholders: {unresolved}")

    OUT.write_text(prompt, encoding="utf-8")
    digest = hashlib.sha256(prompt.encode("utf-8")).hexdigest()[:16]
    print(f"wrote {OUT.relative_to(REPO)}")
    print(f"  chars: {len(prompt):,}  bytes: {OUT.stat().st_size:,}  sha256: {digest}…")
    print(
        f"  embedded dataset: {len(real_events)} real events + 0 synthetic events "
        f"(real-only pack, total hosted {len(all_events)}), schema {dataset['schema']}"
    )
    print("  paste the whole file into Google AI Studio -> Build after importing your gdp-event-… project.")


if __name__ == "__main__":
    main()
