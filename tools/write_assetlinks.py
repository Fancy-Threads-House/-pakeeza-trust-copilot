#!/usr/bin/env python3
"""Write private-app/assetlinks.json for the Pakeeza Trust Copilot TWA.

Usage:
    python3 tools/write_assetlinks.py <sha256_fingerprint> [more fingerprints...]

Fingerprints may be colon-separated (AA:BB:...) or bare hex. The Play App
Signing key fingerprint must be added after the first upload; keep the upload
key fingerprint too so locally-installed builds keep verifying.
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "private-app" / "assetlinks.json"
PACKAGE = "com.fancythreadshouse.pakeezatrustcopilot"


def normalize(value: str) -> str:
    fp = value.strip().replace(":", "").upper()
    if not re.fullmatch(r"[0-9A-F]{64}", fp):
        raise SystemExit(f"not a SHA-256 fingerprint: {value!r}")
    return ":".join(fp[i : i + 2] for i in range(0, 64, 2))


def main() -> None:
    if len(sys.argv) < 2:
        raise SystemExit(__doc__)
    fingerprints = []
    for arg in sys.argv[1:]:
        fp = normalize(arg)
        if fp not in fingerprints:
            fingerprints.append(fp)

    statements = [
        {
            "relation": ["delegate_permission/common.handle_all_urls"],
            "target": {
                "namespace": "android_app",
                "package_name": PACKAGE,
                "sha256_cert_fingerprints": fingerprints,
            },
        }
    ]
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(statements, indent=2) + "\n", encoding="utf-8")
    print(f"wrote {OUT.relative_to(ROOT)}")
    for fp in fingerprints:
        print(f"  {fp}")


if __name__ == "__main__":
    main()
