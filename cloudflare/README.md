# Pakeeza Web3/ZK edge verifier (Cloudflare Worker)

> **STATUS: NOT DEPLOYED.** This directory is a ready-to-deploy, locally
> testable edge function. No Cloudflare API token, account ID, zone, Worker or
> DNS record was created or changed for this project. `pakeeza.io` and
> `fancythreadshouse.com` did not resolve in DNS when checked, and the only
> Cloudflare-related artifact found in Google Cloud was the service account
> `cloudflare-casb-auditor@the-lord-sea.iam.gserviceaccount.com` (description
> "connecting account cloudflare-gcp"), which is a CASB audit identity, not a
> Workers deployment credential.

`worker.mjs` is a read-only edge verifier for the **Ethereum Sepolia testnet**
Web3/ZK artifacts served from `https://the-lord-sea.web.app/data/web3/*`. It is
an edge mirror of the Node endpoint `GET /api/web3/verify` in `server.mjs`,
using the same zero-dependency primitives in `app/web3-zk.js`.

## Endpoints

| Route | What it does |
| --- | --- |
| `GET /api/web3/verify` | Fetches `/data/web3/zk-status.json`, `proof.json`, `pakeeza-ledger-proof-bundle.json` and `quality_check.zok` from `ORIGIN`, then recomputes SHA-256 (circuit, proof, bundle, attestation message), Keccak-256 (proof), all 85 Merkle leaves + sorted-pair root and the mainnet `NOT deployed / NOT claimed` assertion. |
| `GET /api/web3/verify?live=1` | Adds read-only Sepolia JSON-RPC checks in batches of 4 with timeout + retries: `eth_chainId`, `eth_blockNumber`, `eth_getCode`, three `eth_call verifyTx` calls (`[10,1]`→true, `[10,0]`→false, `[1,1]`→false), deployment + anchor receipts (incl. ERC-721 `Transfer` to the signer), anchor transaction inputs (selector `0x7cfd5cd5`, root, token CID) and signer balance. |
| `GET /` or `/health` | Service card: `chain_id=11155111`, `mainnet_deployed=false`, `mainnet_claimed=false`, read-only note. |

Read-only by construction: no wallet, no private key, no signing, no
transactions. No TPM/HSM/KMS custody or independent audit is claimed. Mainnet is
**not** deployed and **not** claimed.

## Configuration (`wrangler.toml`)

| Variable | Default | Purpose |
| --- | --- | --- |
| `ORIGIN` | `https://the-lord-sea.web.app` | Static origin hosting `/data/web3/*` |
| `RPC_URL` | `https://sepolia.gateway.tenderly.co` | Sepolia JSON-RPC endpoint |
| `RPC_TIMEOUT_MS` | `10000` | Per-batch RPC timeout |

The public RPC `ethereum-sepolia-rpc.publicnode.com` returned `null` receipts
for older Sepolia transactions; `sepolia.gateway.tenderly.co` works and allows
CORS/batch POST, but can rate-limit (429), so the worker chunks calls in 4s and
retries with backoff.

## Deploy later (requires your Cloudflare account)

```bash
npm install -g wrangler        # or: npx wrangler --version
wrangler login                 # or export CLOUDFLARE_API_TOKEN + CLOUDFLARE_ACCOUNT_ID
cd ~/projects/pakeeza-trust-copilot
wrangler deploy -c cloudflare/wrangler.toml --dry-run   # bundle check, no deploy
wrangler deploy -c cloudflare/wrangler.toml             # creates the Worker on workers.dev
# Optional: attach a route on a zone you control, then edit [vars] / routes in wrangler.toml
```

If you attach a `pakeeza.io` route and want `https://pakeeza.io/api/web3/verify`
to work, add the zone route and make sure the site's own API routing does not
conflict with Firebase Hosting. Nothing in the repo currently points the PWA at
this Worker; the hosted PWA calls the Tenderly Sepolia RPC directly for live
read-only checks and the local Node server for `/api/web3/verify` when run
locally.

## Local test without Cloudflare

The Worker module can be imported in Node 22 (it has a `fetch(request, env)`
handler):

```bash
node -e '
  import("./cloudflare/worker.mjs").then(async ({ default: w }) => {
    const r = await w.fetch(new Request("https://edge.test/api/web3/verify?live=1"), { ORIGIN: "http://127.0.0.1:8080" });
    const j = await r.json();
    console.log(r.status, j.ok, j.offline?.checks?.length, j.live?.checks?.length);
  });
'
```

(Start `node server.mjs` first so `http://127.0.0.1:8080` serves `/data/web3/*`.)
