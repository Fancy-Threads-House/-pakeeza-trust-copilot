#!/usr/bin/env python3
"""Assemble the static Firebase Hosting bundle for the private Android app (TWA).

Sources of truth stay in the repo:
  prototype/                 -> /prototype/
  data/trust-events.json     -> /data/trust-events.json
  private-app/assetlinks.json-> /.well-known/assetlinks.json
  private-app/ads.txt        -> /ads.txt

Output (git-ignored): private-app/hosting/
Deploy with: firebase deploy --only hosting
"""
from __future__ import annotations

import json
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PROTOTYPE = ROOT / "prototype"
OUT = ROOT / "private-app" / "hosting"

PROTOTYPE_FILES = [
    "index.html",
    "app.js",
    "styles.css",
    "manifest.webmanifest",
    "sw.js",
]
ICON_FILES = [
    "icons/icon-192.png",
    "icons/icon-512.png",
    "icons/icon-maskable-512.png",
]

ROOT_REDIRECT = """<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="refresh" content="0; url=/prototype/">
  <title>Pakeeza Trust Copilot</title>
</head>
<body style="background:#0b1220;color:#e5e7eb;font-family:system-ui,sans-serif;padding:32px">
  <p><a href="/prototype/" style="color:#34d399">Open Pakeeza Trust Copilot →</a></p>
</body>
</html>
"""


def fail(message: str) -> None:
    print(f"build_hosting: {message}", file=sys.stderr)
    raise SystemExit(1)


def main() -> None:
    for rel in PROTOTYPE_FILES + ICON_FILES:
        if not (PROTOTYPE / rel).is_file():
            fail(f"missing prototype/{rel}")
    for rel in ("data/trust-events.json", "private-app/assetlinks.json", "private-app/ads.txt"):
        if not (ROOT / rel).is_file():
            fail(f"missing {rel}")

    try:
        manifest = json.loads((PROTOTYPE / "manifest.webmanifest").read_text(encoding="utf-8"))
        dataset = json.loads((ROOT / "data" / "trust-events.json").read_text(encoding="utf-8"))
        assetlinks = json.loads((ROOT / "private-app" / "assetlinks.json").read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        fail(f"invalid JSON: {exc}")

    if manifest.get("start_url") != "/prototype/" or manifest.get("scope") != "/prototype/":
        fail("manifest start_url and scope must be /prototype/")

    fingerprints = []
    for statement in assetlinks if isinstance(assetlinks, list) else []:
        for fp in statement.get("target", {}).get("sha256_cert_fingerprints", []):
            fingerprints.append(fp)

    if OUT.exists():
        shutil.rmtree(OUT)
    (OUT / "prototype" / "icons").mkdir(parents=True)
    (OUT / "data").mkdir(parents=True)
    (OUT / ".well-known").mkdir(parents=True)

    for rel in PROTOTYPE_FILES:
        shutil.copy2(PROTOTYPE / rel, OUT / "prototype" / rel)
    for rel in ICON_FILES:
        shutil.copy2(PROTOTYPE / rel, OUT / "prototype" / rel)
    shutil.copy2(ROOT / "data" / "trust-events.json", OUT / "data" / "trust-events.json")
    shutil.copy2(ROOT / "private-app" / "assetlinks.json", OUT / ".well-known" / "assetlinks.json")
    shutil.copy2(ROOT / "private-app" / "ads.txt", OUT / "ads.txt")
    (OUT / "index.html").write_text(ROOT_REDIRECT, encoding="utf-8")

    print(f"built {OUT.relative_to(ROOT)}")
    print(f"  events: {len(dataset.get('events', []))} | generated_at: {dataset.get('generated_at')}")
    print(f"  assetlinks fingerprints: {len(fingerprints)}")
    for fp in fingerprints:
        print(f"    - {fp}")


if __name__ == "__main__":
    main()
