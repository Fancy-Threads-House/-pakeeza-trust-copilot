/* Pakeeza Trust Copilot — shared Web3/ZK verification primitives.
 *
 * Zero dependencies; used by the browser PWA, the Node server/verifier and
 * the optional Cloudflare Worker. Pure functions only — no keys, no signing,
 * no transactions. Implements:
 *   - Keccak-256 (Ethereum padding 0x01), used for the proof-file hash and
 *     the sorted-pair Merkle tree of the ledger proof bundle;
 *   - Groth16 verifier calldata encoding for verifyTx(Proof,uint256[2])
 *     with selector 0x43cd76fc (Groth16Proof struct from verifier.sol);
 *   - offline recomputation of the 85-leaf Merkle bundle root.
 *
 * Honesty: this file recomputes hashes and encodes read-only eth_call data.
 * It does not prove Groth16 pairings locally; that is checked by the deployed
 * Sepolia verifier via eth_call (or recorded from that check).
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module && module.exports) module.exports = api;
  if (root) root.PakeezaWeb3 = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var MASK64 = (1n << 64n) - 1n;
  var RATE_BYTES = 136; // Keccak-256 rate = 1088 bits

  var ROT = [
    [0n, 36n, 3n, 41n, 18n],
    [1n, 44n, 10n, 45n, 2n],
    [62n, 6n, 43n, 15n, 61n],
    [28n, 55n, 25n, 21n, 56n],
    [27n, 20n, 39n, 8n, 14n],
  ];

  var RC = [
    0x0000000000000001n, 0x0000000000008082n, 0x800000000000808an, 0x8000000080008000n,
    0x000000000000808bn, 0x0000000080000001n, 0x8000000080008081n, 0x8000000000008009n,
    0x000000000000008an, 0x0000000000000088n, 0x0000000080008009n, 0x000000008000000an,
    0x000000008000808bn, 0x800000000000008bn, 0x8000000000008089n, 0x8000000000008003n,
    0x8000000000008002n, 0x8000000000000080n, 0x000000000000800an, 0x800000008000000an,
    0x8000000080008081n, 0x8000000000008080n, 0x0000000080000001n, 0x8000000080008008n,
  ];

  function rotl64(v, n) {
    if (n === 0n) return v & MASK64;
    return ((v << n) | (v >> (64n - n))) & MASK64;
  }

  function keccakF(state) {
    var A = state;
    var B = new Array(25);
    var C = new Array(5);
    var D = new Array(5);
    for (var round = 0; round < 24; round++) {
      var x, y, i;
      // theta
      for (x = 0; x < 5; x++) {
        C[x] = A[x] ^ A[x + 5] ^ A[x + 10] ^ A[x + 15] ^ A[x + 20];
      }
      for (x = 0; x < 5; x++) {
        D[x] = C[(x + 4) % 5] ^ rotl64(C[(x + 1) % 5], 1n);
      }
      for (i = 0; i < 25; i++) A[i] = (A[i] ^ D[i % 5]) & MASK64;
      // rho + pi
      for (x = 0; x < 5; x++) {
        for (y = 0; y < 5; y++) {
          B[y + 5 * ((2 * x + 3 * y) % 5)] = rotl64(A[x + 5 * y], ROT[x][y]);
        }
      }
      // chi
      for (y = 0; y < 5; y++) {
        for (x = 0; x < 5; x++) {
          A[x + 5 * y] = (B[x + 5 * y] ^ ((~B[((x + 1) % 5) + 5 * y] & MASK64) & B[((x + 2) % 5) + 5 * y])) & MASK64;
        }
      }
      // iota
      A[0] = (A[0] ^ RC[round]) & MASK64;
    }
    return A;
  }

  function utf8Bytes(str) {
    return new TextEncoder().encode(String(str));
  }

  function hexToBytes(hex) {
    var h = String(hex || "").replace(/^0x/i, "");
    if (h.length % 2 !== 0) h = "0" + h;
    var out = new Uint8Array(h.length / 2);
    for (var i = 0; i < out.length; i++) out[i] = parseInt(h.slice(i * 2, i * 2 + 2), 16);
    return out;
  }

  function bytesToHex(bytes) {
    var out = "";
    for (var i = 0; i < bytes.length; i++) out += bytes[i].toString(16).padStart(2, "0");
    return out;
  }

  function concatBytes(a, b) {
    var out = new Uint8Array(a.length + b.length);
    out.set(a, 0);
    out.set(b, a.length);
    return out;
  }

  function keccak256Bytes(input) {
    var msg = input instanceof Uint8Array ? input : typeof input === "string" ? utf8Bytes(input) : new Uint8Array(input || []);
    var paddedLen = Math.ceil((msg.length + 1) / RATE_BYTES) * RATE_BYTES;
    if (paddedLen === msg.length + 1 && (msg.length + 1) % RATE_BYTES === 0) {
      // exact fit after the 0x01 pad byte: last byte gets 0x80 too below
    }
    var padded = new Uint8Array(paddedLen);
    padded.set(msg, 0);
    padded[msg.length] ^= 0x01;
    padded[paddedLen - 1] ^= 0x80;

    var state = new Array(25).fill(0n);
    for (var off = 0; off < padded.length; off += RATE_BYTES) {
      for (var lane = 0; lane < RATE_BYTES / 8; lane++) {
        var v = 0n;
        for (var b = 7; b >= 0; b--) {
          v = (v << 8n) | BigInt(padded[off + lane * 8 + b]);
        }
        state[lane] ^= v;
      }
      keccakF(state);
    }
    var out = new Uint8Array(32);
    for (var i = 0; i < 4; i++) {
      var w = state[i];
      for (var j = 0; j < 8; j++) {
        out[i * 8 + j] = Number(w & 0xffn);
        w >>= 8n;
      }
    }
    return out;
  }

  /** Keccak-256 of a UTF-8 string or Uint8Array, returned as 0x-prefixed hex. */
  function keccak256Hex(input) {
    return "0x" + bytesToHex(keccak256Bytes(input));
  }

  /** Recompute the 85-leaf sorted-pair, duplicate-last Merkle root. */
  function verifyMerkleBundle(bundle) {
    var records = (bundle && bundle.records) || [];
    var bad = [];
    var level = [];
    for (var i = 0; i < records.length; i++) {
      var r = records[i];
      var pre = typeof r.leaf_preimage === "string" ? r.leaf_preimage : "";
      var leaf = keccak256Hex(pre);
      if (!r.leaf || String(r.leaf).toLowerCase() !== leaf) bad.push(i);
      level.push(leaf);
    }
    if (!level.length) {
      return { ok: false, leaf_count: 0, bad_leaves: [], computed_root: null, recorded_root: (bundle && bundle.merkle && bundle.merkle.root) || null, root_matches: false };
    }
    while (level.length > 1) {
      var next = [];
      for (var k = 0; k < level.length; k += 2) {
        var a = level[k];
        var b = k + 1 < level.length ? level[k + 1] : level[k];
        var pair = a <= b ? a + b.slice(2) : b + a.slice(2);
        next.push(keccak256Hex(hexToBytes(pair)));
      }
      level = next;
    }
    var recorded = bundle && bundle.merkle && bundle.merkle.root ? String(bundle.merkle.root).toLowerCase() : null;
    var computed = level[0];
    return {
      ok: bad.length === 0 && !!recorded && computed === recorded,
      leaf_count: records.length,
      bad_leaves: bad,
      computed_root: computed,
      recorded_root: recorded,
      root_matches: !!recorded && computed === recorded,
    };
  }

  function wordFromValue(value) {
    var v;
    if (typeof value === "bigint") v = value;
    else if (typeof value === "number") v = BigInt(value);
    else {
      var s = String(value).trim();
      v = /^0x/i.test(s) ? BigInt(s) : BigInt(s);
    }
    if (v < 0n) throw new Error("negative uint256 value");
    var hex = v.toString(16);
    if (hex.length > 64) throw new Error("value exceeds uint256");
    return hex.padStart(64, "0");
  }

  var VERIFY_TX_SELECTOR = "43cd76fc"; // keccak256("verifyTx(((uint256,uint256),(uint256[2],uint256[2]),(uint256,uint256)),uint256[2])")[0:4]
  var MINT_DATA_SHARD_SELECTOR = "7cfd5cd5"; // keccak256("mintDataShard(bytes32,string)")[0:4]

  /**
   * ABI-encode verifyTx(proof, [threshold, result]) for the verifier.sol
   * contract. proof = { a:[2], b:[[2],[2]], c:[2] } (Groth16 BN128).
   */
  function encodeVerifyTx(proof, inputs) {
    if (!proof || !proof.a || !proof.b || !proof.c) throw new Error("proof missing a/b/c");
    if (!Array.isArray(inputs) || inputs.length !== 2) throw new Error("inputs must be [threshold, result]");
    var words = [
      proof.a[0], proof.a[1],
      proof.b[0][0], proof.b[0][1],
      proof.b[1][0], proof.b[1][1],
      proof.c[0], proof.c[1],
      inputs[0], inputs[1],
    ].map(wordFromValue);
    return "0x" + VERIFY_TX_SELECTOR + words.join("");
  }

  function decodeBoolResult(hex) {
    if (typeof hex !== "string" || !/^0x[0-9a-fA-F]*$/.test(hex)) return null;
    if (hex.length <= 2) return null;
    try {
      return BigInt(hex) !== 0n;
    } catch (_) {
      return null;
    }
  }

  return {
    keccak256Bytes: keccak256Bytes,
    keccak256Hex: keccak256Hex,
    utf8Bytes: utf8Bytes,
    hexToBytes: hexToBytes,
    bytesToHex: bytesToHex,
    concatBytes: concatBytes,
    verifyMerkleBundle: verifyMerkleBundle,
    encodeVerifyTx: encodeVerifyTx,
    decodeBoolResult: decodeBoolResult,
    VERIFY_TX_SELECTOR: VERIFY_TX_SELECTOR,
    MINT_DATA_SHARD_SELECTOR: MINT_DATA_SHARD_SELECTOR,
  };
});
