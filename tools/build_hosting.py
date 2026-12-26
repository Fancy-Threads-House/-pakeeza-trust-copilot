#!/usr/bin/env python3
"""Assemble the static Firebase Hosting bundle for Pakeeza Trust Copilot.

Sources of truth stay in the repo:
  app/                       -> / (index.html, app.js, styles.css, sw.js, manifest, icons)
  data/trust-events.json     -> /data/trust-events.json
  data/evidence-chain.json   -> /data/evidence-chain.json
  private-app/assetlinks.json-> /.well-known/assetlinks.json
  private-app/ads.txt        -> /ads.txt

Output (git-ignored): private-app/hosting/
Deploy with: firebase deploy --only hosting --project the-lord-sea
"""
from __future__ import annotations

import json
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
APP = ROOT / "app"
OUT = ROOT / "private-app" / "hosting"

APP_FILES = [
    "index.html",
    "app.js",
    "firebase-config.js",
    "styles.css",
    "manifest.webmanifest",
    "sw.js",
]
ICON_FILES = [
    "icons/icon-192.png",
    "icons/icon-512.png",
    "icons/icon-maskable-512.png",
]


def fail(message: str) -> None:
    print(f"build_hosting: {message}", file=sys.stderr)
    raise SystemExit(1)


def main() -> None:
    for rel in APP_FILES + ICON_FILES:
        if not (APP / rel).is_file():
            fail(f"missing app/{rel}")
    for rel in ("data/trust-events.json", "data/evidence-chain.json", "private-app/assetlinks.json", "private-app/ads.txt"):
        if not (ROOT / rel).is_file():
            fail(f"missing {rel}")

    try:
        manifest = json.loads((APP / "manifest.webmanifest").read_text(encoding="utf-8"))
        dataset = json.loads((ROOT / "data" / "trust-events.json").read_text(encoding="utf-8"))
        assetlinks = json.loads((ROOT / "private-app" / "assetlinks.json").read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        fail(f"invalid JSON: {exc}")

    if manifest.get("id") != "/" or manifest.get("start_url") != "/" or manifest.get("scope") != "/":
        fail("manifest id, start_url and scope must be /")

    index_html = (APP / "index.html").read_text(encoding="utf-8")
    if "/prototype" in index_html:
        fail("app/index.html must not reference the legacy /prototype path")
    sw_js = (APP / "sw.js").read_text(encoding="utf-8")
    if "/prototype" in sw_js:
        fail("app/sw.js must not reference the legacy /prototype path")

    fingerprints = []
    for statement in assetlinks if isinstance(assetlinks, list) else []:
        for fp in statement.get("target", {}).get("sha256_cert_fingerprints", []):
            fingerprints.append(fp)

    if OUT.exists():
        shutil.rmtree(OUT)
    (OUT / "icons").mkdir(parents=True)
    (OUT / "data").mkdir(parents=True)
    (OUT / ".well-known").mkdir(parents=True)

    for rel in APP_FILES:
        shutil.copy2(APP / rel, OUT / rel)
    for rel in ICON_FILES:
        shutil.copy2(APP / rel, OUT / rel)
    shutil.copy2(ROOT / "data" / "trust-events.json", OUT / "data" / "trust-events.json")
    shutil.copy2(ROOT / "data" / "evidence-chain.json", OUT / "data" / "evidence-chain.json")
    shutil.copy2(ROOT / "private-app" / "assetlinks.json", OUT / ".well-known" / "assetlinks.json")
    shutil.copy2(ROOT / "private-app" / "ads.txt", OUT / "ads.txt")

    print(f"built {OUT.relative_to(ROOT)}")
    print(f"  events: {len(dataset.get('events', []))} | generated_at: {dataset.get('generated_at')}")
    print(f"  assetlinks fingerprints: {len(fingerprints)}")
    for fp in fingerprints:
        print(f"    - {fp}")


if __name__ == "__main__":
    main()
