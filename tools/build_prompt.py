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

    prompt = spec.replace("{{SYSTEM_PROMPT}}", system_prompt).replace("{{DATASET_JSON}}", dataset_text)

    unresolved = sorted(set(re.findall(r"\{\{[A-Z0-9_]+\}\}", prompt)))
    if unresolved:
        raise SystemExit(f"unresolved placeholders: {unresolved}")

    OUT.write_text(prompt, encoding="utf-8")
    digest = hashlib.sha256(prompt.encode("utf-8")).hexdigest()[:16]
    print(f"wrote {OUT.relative_to(REPO)}")
    print(f"  chars: {len(prompt):,}  bytes: {OUT.stat().st_size:,}  sha256: {digest}…")
    print(f"  source dataset: {len(dataset['events'])} events, schema {dataset['schema']}")
    print("  paste the whole file into Google AI Studio -> Build after importing your gdp-event-… project.")


if __name__ == "__main__":
    main()
