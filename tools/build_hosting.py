#!/usr/bin/env python3
"""Assemble the static Firebase Hosting bundle for Pakeeza Trust Copilot.

Sources of truth stay in the repo:
  app/                       -> / (index.html, app.js, web3-zk.js, styles.css, sw.js, manifest, icons)
  data/trust-events.json     -> /data/trust-events.json
  data/evidence-chain.json   -> /data/evidence-chain.json
  data/web3/*                -> /data/web3/* (Sepolia testnet ZK proof + ledger anchors)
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
    "web3-zk.js",
    "firebase-config.js",
    "styles.css",
    "manifest.webmanifest",
    "sw.js",
]
WEB3_FILES = [
    "quality_check.zok",
    "proof.json",
    "zk-verification.json",
    "anchor-receipt.json",
    "deployment-manifest.json",
    "pakeeza-ledger-proof-bundle.json",
    "mainnet-status.json",
    "zk-status.json",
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
    for name in WEB3_FILES:
        if not (ROOT / "data" / "web3" / name).is_file():
            fail(f"missing data/web3/{name}")

    try:
        manifest = json.loads((APP / "manifest.webmanifest").read_text(encoding="utf-8"))
        dataset = json.loads((ROOT / "data" / "trust-events.json").read_text(encoding="utf-8"))
        assetlinks = json.loads((ROOT / "private-app" / "assetlinks.json").read_text(encoding="utf-8"))
        web3_status = json.loads((ROOT / "data" / "web3" / "zk-status.json").read_text(encoding="utf-8"))
        for name in WEB3_FILES:
            if name.endswith(".json"):
                json.loads((ROOT / "data" / "web3" / name).read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        fail(f"invalid JSON: {exc}")

    # Public Web3/ZK artifacts must never carry private keys. mainnet must remain
    # explicitly not deployed/claimed until a real mainnet deployment exists.
    for name in WEB3_FILES:
        text = (ROOT / "data" / "web3" / name).read_text(encoding="utf-8")
        if "PRIVATE KEY-----" in text or '"private_key"' in text:
            fail(f"data/web3/{name} appears to contain private key material")
    if web3_status.get("offline", {}).get("ok") is not True:
        fail("data/web3/zk-status.json offline verification is not passing; run npm run web3:status")
    web3_summary = web3_status.get("summary", {})
    if web3_summary.get("mainnet", {}).get("deployed") is not False or web3_summary.get("mainnet", {}).get("claimed") is not False:
        fail("mainnet status must be deployed=false and claimed=false")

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
    (OUT / "data" / "web3").mkdir(parents=True)
    (OUT / ".well-known").mkdir(parents=True)

    for rel in APP_FILES:
        shutil.copy2(APP / rel, OUT / rel)
    for rel in ICON_FILES:
        shutil.copy2(APP / rel, OUT / rel)
    shutil.copy2(ROOT / "data" / "trust-events.json", OUT / "data" / "trust-events.json")
    shutil.copy2(ROOT / "data" / "evidence-chain.json", OUT / "data" / "evidence-chain.json")
    for name in WEB3_FILES:
        shutil.copy2(ROOT / "data" / "web3" / name, OUT / "data" / "web3" / name)
    shutil.copy2(ROOT / "private-app" / "assetlinks.json", OUT / ".well-known" / "assetlinks.json")
    shutil.copy2(ROOT / "private-app" / "ads.txt", OUT / "ads.txt")

    print(f"built {OUT.relative_to(ROOT)}")
    print(f"  events: {len(dataset.get('events', []))} | generated_at: {dataset.get('generated_at')}")
    print(
        "  web3/zk:"
        f" {web3_summary.get('network')} chainId {web3_summary.get('chain_id')}"
        f" | offline ok={web3_status.get('offline', {}).get('ok')}"
        f" ({len(web3_status.get('offline', {}).get('checks', []))} checks)"
        f" | live ok={(web3_status.get('live') or {}).get('ok')}"
        " | mainnet deployed/claimed=false"
    )
    print(f"  assetlinks fingerprints: {len(fingerprints)}")
    for fp in fingerprints:
        print(f"    - {fp}")


if __name__ == "__main__":
    main()
