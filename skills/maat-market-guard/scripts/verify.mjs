#!/usr/bin/env node
// verify.mjs: check what a Maat vault Decision on Base commits to, from the transaction's own bytes, with no clone.
//
//   node verify.mjs --tx 0xHash --rpc https://mainnet.base.org [--journal <file or URL> ...] [--vault 0xVault]
//   node verify.mjs --input 0x4ad3993f... [--tx 0xHash] [--journal <file or URL> ...] [--rationale "text"]
//
// A zero-dependency port of agent/scripts/verify-decision.ts in https://github.com/duongnq2798/maat, which prints the
// same lines and exits with the same codes. It re-derives the maat:v1 rationale blob from the tx input (the bytes
// between the execute call and the ERC-8021 Builder Code suffix), checks its keccak256 against the intent's
// rationaleHash and, with --rpc, against the vault's Decision log in the receipt, labels the sender from tx.from and
// the vault's owner(), and with --journal checks the agent's hash-chained journal and the row the blob's `j` names
// (docs/superpowers/specs/2026-11-25-maat-v1-rationale-blob-design.md §1 to §4).
//
// --input is the tx input (`cast tx <hash> input`) as hex, or a file holding it. With --rpc, --tx reads the input, the
// receipt and the vault's owner() over that RPC, retrying a failed read --retries times (default 3); without it, --tx
// only finds the journal's sent or reconcile row for the tx. --vault is the vault the tx must call, the Base mainnet
// MandateVault by default. --journal takes the published day files in order (a path, or an http(s) URL such as
// https://raw.githubusercontent.com/duongnq2798/maat/agent-journal/journal/2026-11-27.jsonl), or the agent's local
// journal.jsonl, and may be given more than once. --rationale is the text a Decision with no blob commits to.
//
// Exit code 0: PASS. 1: FAIL. 2: PENDING (the journal has no row for the tx yet). 3: bad arguments, an unreadable
// file or a failed read. It makes JSON-RPC reads only (eth_getTransactionByHash, eth_getTransactionReceipt, eth_call),
// sends nothing, holds no key and reads no settings file; the RPC URL is never printed. Node.js 18.3 or later, built-ins
// only: fetch came in 18.0 and util.parseArgs in 18.3. util is imported whole, so an older Node.js still loads this
// file and the script can say which of the two it lacks, with exit code 3.

import { realpathSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { basename } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import * as util from "node:util";

/** The Base mainnet MandateVault (deployments/README.md): the vault --rpc checks a tx against unless --vault names one. */
export const DEFAULT_VAULT = "0x3F956072d18ddD20d5eFb74e9CCabf8Deade699b";
export const DEFAULT_RETRIES = 3;

// ------------------------------------------------------------------ keccak-256

// A verbatim copy of ops/journal/lib/keccak.mjs from "const RC" to the end, so this file runs alone; a test holds the
// copy to that file. Keccak-256 as Ethereum uses it (the original Keccak padding, not SHA3-256 padding): node:crypto's
// "sha3-256" gives other values. Each 64-bit lane is two 32-bit words, low word first.

const RC = [
  0x0000000000000001n, 0x0000000000008082n, 0x800000000000808an, 0x8000000080008000n, 0x000000000000808bn,
  0x0000000080000001n, 0x8000000080008081n, 0x8000000000008009n, 0x000000000000008an, 0x0000000000000088n,
  0x0000000080008009n, 0x000000008000000an, 0x000000008000808bn, 0x800000000000008bn, 0x8000000000008089n,
  0x8000000000008003n, 0x8000000000008002n, 0x8000000000000080n, 0x000000000000800an, 0x800000008000000an,
  0x8000000080008081n, 0x8000000000008080n, 0x0000000080000001n, 0x8000000080008008n,
];
const RC_LO = Uint32Array.from(RC, (c) => Number(c & 0xffffffffn));
const RC_HI = Uint32Array.from(RC, (c) => Number(c >> 32n));

/** The rho rotation of lane x + 5y. */
const ROT = [0, 1, 62, 28, 27, 36, 44, 6, 55, 20, 3, 10, 43, 25, 39, 41, 45, 15, 21, 8, 18, 2, 61, 56, 14];
/** The pi step moves lane x + 5y to lane y + 5((2x + 3y) mod 5). */
const PI = Array.from({ length: 25 }, (_, i) => {
  const x = i % 5;
  const y = (i - x) / 5;
  return y + 5 * ((2 * x + 3 * y) % 5);
});

const RATE = 136;

/** @param {Uint32Array} s 50 words: the 25 lanes. */
function permute(s) {
  const c = new Uint32Array(10);
  const b = new Uint32Array(50);
  for (let round = 0; round < 24; round++) {
    for (let x = 0; x < 5; x++) {
      c[2 * x] = s[2 * x] ^ s[2 * x + 10] ^ s[2 * x + 20] ^ s[2 * x + 30] ^ s[2 * x + 40];
      c[2 * x + 1] = s[2 * x + 1] ^ s[2 * x + 11] ^ s[2 * x + 21] ^ s[2 * x + 31] ^ s[2 * x + 41];
    }
    for (let x = 0; x < 5; x++) {
      const n = (x + 1) % 5;
      const p = (x + 4) % 5;
      const lo = c[2 * p] ^ ((c[2 * n] << 1) | (c[2 * n + 1] >>> 31));
      const hi = c[2 * p + 1] ^ ((c[2 * n + 1] << 1) | (c[2 * n] >>> 31));
      for (let y = 0; y < 25; y += 5) {
        s[2 * (x + y)] ^= lo;
        s[2 * (x + y) + 1] ^= hi;
      }
    }
    for (let i = 0; i < 25; i++) {
      const lo = s[2 * i];
      const hi = s[2 * i + 1];
      const r = ROT[i];
      const j = PI[i];
      if (r === 0) {
        b[2 * j] = lo;
        b[2 * j + 1] = hi;
      } else if (r < 32) {
        b[2 * j] = (lo << r) | (hi >>> (32 - r));
        b[2 * j + 1] = (hi << r) | (lo >>> (32 - r));
      } else if (r === 32) {
        b[2 * j] = hi;
        b[2 * j + 1] = lo;
      } else {
        const m = r - 32;
        b[2 * j] = (hi << m) | (lo >>> (32 - m));
        b[2 * j + 1] = (lo << m) | (hi >>> (32 - m));
      }
    }
    for (let y = 0; y < 25; y += 5) {
      for (let x = 0; x < 5; x++) {
        const i = x + y;
        const i1 = ((x + 1) % 5) + y;
        const i2 = ((x + 2) % 5) + y;
        s[2 * i] = b[2 * i] ^ (~b[2 * i1] & b[2 * i2]);
        s[2 * i + 1] = b[2 * i + 1] ^ (~b[2 * i1 + 1] & b[2 * i2 + 1]);
      }
    }
    s[0] ^= RC_LO[round];
    s[1] ^= RC_HI[round];
  }
}

const encoder = new TextEncoder();

/**
 * Keccak-256 of `input`: a string is hashed as its UTF-8 bytes, as viem's keccak256(toBytes(text)) does.
 * @param {string | Uint8Array} input
 * @returns {string} 0x and 64 lowercase hex digits
 */
export function keccak256(input) {
  const bytes = typeof input === "string" ? encoder.encode(input) : input;
  const padded = new Uint8Array(bytes.length + RATE - (bytes.length % RATE));
  padded.set(bytes);
  padded[bytes.length] ^= 0x01;
  padded[padded.length - 1] ^= 0x80;
  const s = new Uint32Array(50);
  for (let off = 0; off < padded.length; off += RATE) {
    for (let k = 0; k < RATE; k += 4) {
      s[k >> 2] ^= padded[off + k] | (padded[off + k + 1] << 8) | (padded[off + k + 2] << 16) | (padded[off + k + 3] << 24);
    }
    permute(s);
  }
  let hex = "0x";
  for (let w = 0; w < 8; w++) {
    for (let k = 0; k < 4; k++) hex += ((s[w] >>> (8 * k)) & 0xff).toString(16).padStart(2, "0");
  }
  return hex;
}

// ------------------------------------------------------------------ bytes and addresses

const HEX_BYTES_RE = /^0x[0-9a-fA-F]*$/;
const ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;

/** @param {string} hex */
function hexToBytes(hex) {
  const h = hex.slice(2);
  const out = new Uint8Array(h.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(h.slice(2 * i, 2 * i + 2), 16);
  return out;
}
/** @param {Uint8Array} b */
function bytesToHex(b) {
  let hex = "0x";
  for (const x of b) hex += x.toString(16).padStart(2, "0");
  return hex;
}
/** @param {Uint8Array} b */
const ascii = (b) => String.fromCharCode(...b);

/**
 * The EIP-55 checksummed form of an address.
 * @param {string} address
 */
export function checksum(address) {
  if (!ADDRESS_RE.test(address)) throw new Error(`not an address: ${address}`);
  const lower = address.slice(2).toLowerCase();
  const h = keccak256(lower).slice(2);
  let out = "0x";
  for (let i = 0; i < 40; i++) out += parseInt(h[i], 16) >= 8 ? lower[i].toUpperCase() : lower[i];
  return out;
}

// ------------------------------------------------------------------ canonical JSON and the sanitizer (spec §2.2, §2.3)

/**
 * Canonical JSON: object keys sorted at every level, undefined members left out, no whitespace, safe integers only.
 * @param {unknown} v
 * @returns {string}
 */
export function canon(v) {
  if (v === null || typeof v === "string" || typeof v === "boolean") return JSON.stringify(v);
  if (typeof v === "number") {
    if (!Number.isSafeInteger(v)) throw new Error("integers only");
    return JSON.stringify(v);
  }
  if (Array.isArray(v)) return `[${v.map(canon).join(",")}]`;
  if (typeof v !== "object") throw new Error(`no canonical form for ${typeof v}`);
  const o = /** @type {Record<string, unknown>} */ (v);
  const keys = Object.keys(o)
    .filter((k) => o[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canon(o[k])}`).join(",")}}`;
}

const URL_RE = /\b[a-z][a-z0-9+.-]*:\/\/\S*|\bwww\.\S*|\b(?:[a-z0-9-]+\.)+[a-z]{2,}\b(?:\/\S*)?/gi;
const HEX_RE = /\b(?:0x)?[0-9a-f]{64,}\b/gi;
const KEY_RE = /\b(?:sk|pk|rk)-[A-Za-z0-9_-]{16,}|\bgh[pousr]_[A-Za-z0-9]{20,}|\bgithub_pat_[A-Za-z0-9_]{20,}|\bxox[abprs]-[A-Za-z0-9-]{10,}|\bAKIA[0-9A-Z]{16}\b|-----BEGIN[A-Z ]*-----/g;
const LONG_RE = /[A-Za-z0-9+\/_-]{40,}={0,2}/g;

/** @param {RegExp} re @param {string} s */
const matches = (re, s) => new RegExp(re.source, re.flags.replace("g", "")).test(s);

/** @param {number} cp */
function mapCodePoint(cp) {
  if (cp >= 0x20 && cp <= 0x7e) return String.fromCodePoint(cp);
  if (
    cp <= 0x1f ||
    (cp >= 0x7f && cp <= 0x9f) ||
    cp === 0xa0 ||
    (cp >= 0x2000 && cp <= 0x200a) ||
    cp === 0x2028 ||
    cp === 0x2029 ||
    cp === 0x202f ||
    cp === 0x205f ||
    cp === 0x3000
  )
    return " ";
  if (cp === 0x2018 || cp === 0x2019 || cp === 0x201a || cp === 0x2032) return "'";
  if (cp === 0x201c || cp === 0x201d || cp === 0x201e || cp === 0x2033) return '"';
  if ((cp >= 0x2010 && cp <= 0x2015) || cp === 0x2212) return "-";
  if (cp === 0x2026) return "...";
  if (cp === 0x2192) return "->";
  if (cp === 0x2190) return "<-";
  if (cp === 0x2248) return "~";
  if (cp === 0xd7) return "x";
  return "";
}

/** Sanitizer steps 1 to 3: printable ASCII, the four patterns replaced, spaces collapsed and trimmed. @param {string} text */
function clean(text) {
  let out = "";
  for (const ch of text) out += mapCodePoint(/** @type {number} */ (ch.codePointAt(0)));
  return out
    .replace(URL_RE, "[url]")
    .replace(HEX_RE, "[hex]")
    .replace(KEY_RE, "[key]")
    .replace(LONG_RE, "[key]")
    .replace(/ {2,}/g, " ")
    .trim();
}

/** sanitize(text, max): the cleaned text, "(no text)" if empty, cut on a space to fit. @param {string} text @param {number} max */
function sanitize(text, max) {
  const t = clean(text) || "(no text)";
  if (t.length <= max) return t;
  for (let i = t.lastIndexOf(" "); i > 0; i = t.lastIndexOf(" ", i - 1)) {
    if (i + 4 <= max) return `${t.slice(0, i)} ...`;
  }
  return "...";
}

// ------------------------------------------------------------------ the maat:v1 blob (spec §2)

const BLOB_PREFIX = "maat:v1:";
const MAX_BLOB_BYTES = 1024;
const MAX_TEXT_CHARS = 600;
const MAX_SOURCES = 16;
const MAX_REPLY_CHARS = 200;
const GENESIS = `0x${"0".repeat(64)}`;
const PROBE_TEXT_PREFIX = "PROBE v1, not a Claude proposal";
const BILL_TEXT_PREFIX = "Compute bill: ";

const KEYS = new Set(["b", "c", "j", "k", "m", "q", "r", "s", "t"]);
const COMMIT_RE = /^(?:[0-9a-f]{40}(?:-dirty)?|unknown)$/;
const HASH_RE = /^0x[0-9a-f]{64}$/;
const MODEL_RE = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,63}$/;
const RUN_RE = /^[A-Za-z0-9._:-]{1,64}$/;
const SYM_RE = /^(?:[A-Za-z0-9]{1,16}|0x[0-9a-f]{40})$/;
const ROUND_RE = /^(?:0|[1-9][0-9]{0,24})$/;
const PRINTABLE_RE = /^[\x20-\x7e]*$/;

/** @param {unknown} v */
const isNat = (v) => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
/** @param {string} s */
const plain = (s) => !matches(URL_RE, s) && !matches(KEY_RE, s);

/** @param {unknown} e */
function isSource(e) {
  if (!Array.isArray(e) || e.length !== 4) return false;
  const [sym, roundId, updatedAt, premiumBps] = e;
  return (
    typeof sym === "string" &&
    SYM_RE.test(sym) &&
    (roundId === null || (typeof roundId === "string" && ROUND_RE.test(roundId))) &&
    (updatedAt === null || isNat(updatedAt)) &&
    (premiumBps === null || (typeof premiumBps === "number" && Number.isSafeInteger(premiumBps)))
  );
}

/** @param {unknown} q */
const briefIds = (q) => Array.isArray(q) && q.length >= 1 && q.length <= 3 && q.every(isNat) && q.every((x, i) => i === 0 || x > q[i - 1]);

/** The first §2.1 rule the fields other than `t` break, or null. @param {Record<string, unknown>} o */
function headProblem(o) {
  if (!isNat(o.b)) return "b is not a block number (a safe integer >= 0)";
  if (typeof o.c !== "string" || !COMMIT_RE.test(o.c)) return "c is not a gitCommit() value (40 hex, 40 hex-dirty or unknown)";
  if (typeof o.j !== "string" || !HASH_RE.test(o.j)) return "j is not a lowercase 32-byte hash";
  const hasK = o.k !== undefined;
  if (hasK && o.k !== "probe" && o.k !== "bill") return 'k is not "probe" or "bill"';
  if (hasK && o.m !== undefined) return "m is forbidden when k is present";
  if (!hasK && o.m === undefined) return "m is required when k is absent";
  if (!hasK && (typeof o.m !== "string" || !MODEL_RE.test(o.m) || !plain(o.m))) return "m is not a model id, or reads as a URL or a key";
  if (o.q !== undefined && hasK) return "q is forbidden when k is present";
  if (o.q !== undefined && !briefIds(o.q)) return "q is not 1 to 3 strictly ascending brief ids";
  if (typeof o.r !== "string" || !RUN_RE.test(o.r) || !plain(o.r)) return "r is not a run id, or reads as a URL or a key";
  if (!Array.isArray(o.s)) return "s is not a list";
  if (o.s.length > MAX_SOURCES) return `s has ${o.s.length} entries, more than ${MAX_SOURCES}`;
  const bad = o.s.findIndex((e) => !isSource(e));
  if (bad >= 0) return `s entry ${bad + 1} is not [symbol, round id, updatedAt, premiumBps]`;
  return null;
}

/** The first rule `t` breaks, or null. @param {Record<string, unknown>} o */
function textProblem(o) {
  if (typeof o.t !== "string" || o.t.length < 1 || o.t.length > MAX_TEXT_CHARS) return `t is not 1 to ${MAX_TEXT_CHARS} characters`;
  if (!PRINTABLE_RE.test(o.t)) return "t is not printable ASCII";
  if (o.k === "probe" && !o.t.startsWith(PROBE_TEXT_PREFIX)) return `a probe's t must start with "${PROBE_TEXT_PREFIX}"`;
  if (o.k === "bill" && !o.t.startsWith(BILL_TEXT_PREFIX)) return `a bill's t must start with "${BILL_TEXT_PREFIX}"`;
  return null;
}

/**
 * Decoder validation (§2.6): v1 when every byte, key, type and rule holds and the bytes are canonical.
 * @param {Uint8Array} bytes
 * @returns {{ status: "v1", fields: Record<string, unknown> } | { status: "invalid", problem: string }}
 */
export function validateBlob(bytes) {
  const invalid = (problem) => ({ status: /** @type {const} */ ("invalid"), problem });
  if (bytes.length > MAX_BLOB_BYTES) return invalid(`it is ${bytes.length} bytes, more than ${MAX_BLOB_BYTES}`);
  if (bytes.some((x) => x < 0x20 || x > 0x7e)) return invalid("it holds a byte outside printable ASCII");
  const text = ascii(bytes);
  if (!text.startsWith(BLOB_PREFIX)) return invalid(`it does not start with ${BLOB_PREFIX}`);
  let parsed;
  try {
    parsed = JSON.parse(text.slice(BLOB_PREFIX.length));
  } catch {
    return invalid(`the text after ${BLOB_PREFIX} is not JSON`);
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return invalid(`the text after ${BLOB_PREFIX} is not a JSON object`);
  const o = /** @type {Record<string, unknown>} */ (parsed);
  const extra = Object.keys(o).find((k) => !KEYS.has(k));
  if (extra !== undefined) return invalid(`it has a key the spec does not allow: ${JSON.stringify(extra)}`);
  const problem = headProblem(o) ?? textProblem(o);
  if (problem) return invalid(problem);
  let canonical;
  try {
    canonical = BLOB_PREFIX + canon(o);
  } catch {
    return invalid("it holds a number that is not a safe integer");
  }
  if (canonical !== text) return invalid("it is not in canonical form (key order, whitespace or a repeated key)");
  return { status: "v1", fields: o };
}

// ------------------------------------------------------------------ the tx input (spec §1)

/** execute((bytes32,uint8,address,uint256,uint256,address,bytes32)). */
const EXECUTE_SELECTOR = "0x4ad3993f";
/** `execute(Intent)` calldata is always this long: a static struct of seven words after the selector. */
export const EXECUTE_BYTES = 228;
const MARKER = hexToBytes("0x80218021802180218021802180218021");
/** The intent's rationaleHash is its seventh word. */
const HASH_AT = 196;

/**
 * §1 decoder steps 1-4 for the input of a transaction to the vault. Null when it is not a direct execute call.
 * @param {string} input
 */
export function decodeExecuteInput(input) {
  const d = hexToBytes(input);
  const L = d.length;
  if (L < EXECUTE_BYTES || bytesToHex(d.subarray(0, 4)) !== EXECUTE_SELECTOR) return null;

  let S = L;
  /** @type {string[] | null} */
  let codes = null;
  if (L >= EXECUTE_BYTES + 18 && MARKER.every((x, i) => d[L - 16 + i] === x) && d[L - 17] === 0x00) {
    const start = L - 18 - d[L - 18];
    if (start >= EXECUTE_BYTES) {
      S = start;
      codes = ascii(d.subarray(start, L - 18)).split(",");
    }
  }

  const id = bytesToHex(d.subarray(4, 36));
  const rationaleHash = bytesToHex(d.subarray(HASH_AT, EXECUTE_BYTES));
  const region = d.subarray(EXECUTE_BYTES, S);
  const base = { id, rationaleHash, blobBytes: region.length, codes, suffixStart: S };
  if (region.length === 0) return { ...base, status: "none", blob: null, blobHash: null, hashTick: null };

  const blobHash = keccak256(region);
  const tick = { blobHash, hashTick: blobHash === rationaleHash };
  if (ascii(region.subarray(0, BLOB_PREFIX.length)) !== BLOB_PREFIX) return { ...base, ...tick, status: "foreign", blob: null };
  const check = validateBlob(region);
  return check.status === "v1"
    ? { ...base, ...tick, status: "v1", blob: ascii(region), fields: check.fields }
    : { ...base, ...tick, status: "invalid", blob: ascii(region), problem: check.problem };
}

/**
 * Who sent a Decision (§4), first match wins. `execute` reverts unless msg.sender is the executor and the vault's
 * owner is immutable, so a direct call from the owner is the owner acting as executor, whatever its calldata carries.
 * @param {{ from: string, owner: string, decoded: ReturnType<typeof decodeExecuteInput> }} o
 */
function senderLabel(o) {
  if (checksum(o.from) === checksum(o.owner)) return "owner, by hand";
  const f = o.decoded?.status === "v1" ? o.decoded.fields : undefined;
  if (f?.k === "probe") return "probe";
  if (f?.q !== undefined) return "brief-driven";
  return "agent";
}

// ------------------------------------------------------------------ the journal (spec §3)

const COMMON = ["ts", "kind", "runId", "commit", "prev", "hash"];
const BY_KIND = new Map([
  ["run", ["block", "day", "mode", "ok", "costUsd6", "suggestions", "proposals"]],
  ["intent", ["index", "intentId", "action", "symbol", "amountUsd6", "rationaleHash", "blob", "preview", "gate", "txHash", "gasUsed", "decision"]],
  ["sent", ["index", "intentId", "action", "symbol", "amountUsd6", "rationaleHash", "blob", "preview", "gate", "txHash", "gas"]],
  ["reconcile", ["intentId", "action", "txHash", "outcome", "decision"]],
  ["mismatch", ["intentId", "preview", "decision"]],
  ["housekeeping", ["call", "token", "txHash", "gas", "gasUsed"]],
  ["skip", ["index", "symbol", "action"]],
  ["probe", ["at", "expected", "outcome"]],
  ["brief", ["briefId", "from", "txHash", "logIndex", "block", "outcome", "cap", "adopted"]],
]);

/** The public projection of a local row (§3.2): the fields a row's hash covers. @param {Record<string, unknown>} row */
function project(row) {
  /** @type {Record<string, unknown>} */
  const p = {};
  const kind = typeof row.kind === "string" ? row.kind : "";
  for (const k of [...COMMON, ...(BY_KIND.get(kind) ?? [])]) if (row[k] !== undefined) p[k] = row[k];
  if (kind === "run") {
    if (typeof row.summary === "string" && clean(row.summary) !== "") p.summary = sanitize(row.summary, MAX_TEXT_CHARS);
    if (typeof row.error === "string" && row.error.startsWith("llm cap: ")) p.capped = true;
  }
  if (kind === "brief" && typeof row.reply === "string" && clean(row.reply) !== "") p.reply = sanitize(row.reply, MAX_REPLY_CHARS);
  return p;
}

/** keccak256 of the canonical JSON of the projection with `prev`, without `hash` (§3.1). */
const rowHash = (projected, prev) => keccak256(canon({ ...projected, prev, hash: undefined }));

/** @param {string} line @returns {Record<string, unknown> | null} */
function parseObject(line) {
  try {
    const v = JSON.parse(line);
    return v !== null && typeof v === "object" && !Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
}
/** @param {unknown} v */
function canonOr(v) {
  try {
    return canon(v);
  } catch {
    return null;
  }
}

/**
 * Checks a journal's hash chain (§3.6). Published lines (the agent-journal branch) must each be canonical JSON, the
 * first with prev GENESIS. Local lines may begin with rows older code wrote, which have no hash; from the first row
 * with one, every row must have one, and a line a crash cut short is passed over. Which kind follows from line one.
 * @param {string} text
 */
export function verifyJournal(text) {
  const all = text
    .split("\n")
    .map((l, i) => ({ line: l.replace(/\r$/, ""), n: i + 1 }))
    .filter((l) => l.line.trim().length > 0);
  const first = all[0] ? parseObject(all[0].line) : null;
  const published = first !== null && canonOr(first) === all[0].line;
  let head = GENESIS;
  let chained = published;
  let rows = 0;
  let legacy = 0;
  let skipped = 0;
  const fail = (line, problem) => ({ ok: false, published, rows, line, problem });
  for (const { line, n } of all) {
    const row = parseObject(line);
    if (row === null) {
      if (published) return fail(n, "the line is not a JSON object");
      if (chained) skipped++;
      else legacy++;
      continue;
    }
    if (published && canonOr(row) !== line) return fail(n, "the line is not canonical JSON");
    if (typeof row.hash !== "string") {
      if (chained) return fail(n, "the row has no hash, but an earlier row started the chain");
      legacy++;
      continue;
    }
    chained = true;
    if (row.prev !== head) return fail(n, `prev ${String(row.prev)} is not the previous row's hash ${head}`);
    let want;
    try {
      want = rowHash(published ? row : project(row), head);
    } catch (e) {
      return fail(n, `the row has no canonical form: ${e instanceof Error ? e.message : String(e)}`);
    }
    if (want !== row.hash) return fail(n, `the hash ${row.hash} does not match the row (recomputed ${want})`);
    head = want;
    rows++;
  }
  return { ok: true, published, rows, legacy, skipped, head };
}

/** Splits journal files into lines as verifyJournal counts them, each with its `file:line` location. */
function linesOf(files) {
  const locs = [];
  const parts = [];
  for (const f of files) {
    const body = f.text.endsWith("\n") || f.text === "" ? f.text : `${f.text}\n`;
    const lines = body.split("\n");
    lines.pop(); // the empty string after the last LF
    lines.forEach((_, i) => locs.push(`${f.name}:${i + 1}`));
    parts.push(body);
  }
  const text = parts.join("");
  const rows = text
    .split("\n")
    .slice(0, locs.length)
    .map((l, i) => {
      const line = l.replace(/\r$/, "");
      return { at: locs[i], row: line.trim() === "" ? null : parseObject(line) };
    });
  return { text, at: (n) => locs[n - 1] ?? `line ${n}`, rows };
}

/** §3.6 step 4: the journal row for this Decision, and whether `j` names a row before it. */
function anchorCheck(d, j, rows, txHash) {
  const byTx = txHash !== undefined;
  const idx = rows.findIndex(({ row }) =>
    row === null
      ? false
      : byTx
        ? (row.kind === "sent" || row.kind === "reconcile") && typeof row.txHash === "string" && row.txHash.toLowerCase() === txHash.toLowerCase()
        : (row.kind === "sent" || row.kind === "intent") && row.blob === d.blob,
  );
  if (idx < 0) {
    return {
      name: "anchor",
      status: "pending",
      detail: byTx ? `no sent or reconcile row has tx ${txHash} yet: the journal has not caught up` : "no intent or sent row carries this blob yet: the journal has not caught up",
    };
  }
  const found = rows[idx];
  const what = byTx ? `the ${String(found.row.kind)} row for tx ${txHash}` : `the ${String(found.row.kind)} row carrying this blob`;
  if (found.row.kind === "sent" && found.row.blob !== d.blob) return { name: "anchor", status: "fail", detail: `broken: the blob on ${found.at} is not the onchain blob` };
  const before = rows.slice(0, idx).filter((l) => typeof l.row?.hash === "string");
  if (j === GENESIS) {
    if (before.length === 0) return { name: "anchor", status: "pass", detail: `j is GENESIS and no chained row comes before ${found.at} (${what})` };
    return { name: "anchor", status: "fail", detail: `broken: j is GENESIS but ${before[0].at} is a chained row before ${found.at}` };
  }
  const named = before.find((l) => l.row.hash === j);
  if (!named) return { name: "anchor", status: "fail", detail: `broken: j ${j} is not the hash of any row before ${found.at}` };
  return { name: "anchor", status: "pass", detail: `j ${j} is the hash of ${named.at}, before ${found.at} (${what})` };
}

// ------------------------------------------------------------------ the verdict

function done(checks, o) {
  const verdict = checks.some((c) => c.status === "fail") ? "FAIL" : checks.some((c) => c.status === "pending") ? "PENDING" : "PASS";
  return { verdict, checks, intentId: o.intentId, rationaleHash: o.rationaleHash, ...(o.label ? { label: o.label } : {}) };
}

/**
 * Every check §1 to §3.6 allows from the input, and from the receipt and the journal when they are given.
 * @param {{ input: string, txHash?: string, decisionHash?: string | null, rationale?: string,
 *   journal?: { name: string, text: string }[], from?: string, owner?: string, to?: string, vault?: string }} v
 */
export function verifyDecision(v) {
  const checks = [];
  const d = decodeExecuteInput(v.input);
  const target = v.to !== undefined && v.vault !== undefined ? { to: checksum(v.to), vault: checksum(v.vault) } : undefined;
  const elsewhere = target !== undefined && target.to !== target.vault;
  // A tx to another contract says nothing about who sent a vault Decision, so it gets no sender label.
  const label = v.from !== undefined && v.owner !== undefined && !elsewhere ? senderLabel({ from: v.from, owner: v.owner, decoded: d }) : undefined;
  if (elsewhere) checks.push({ name: "calldata", status: "fail", detail: `the tx calls ${target.to}, not the vault ${target.vault}` });
  if (d === null) {
    const n = (v.input.length - 2) / 2;
    checks.push({ name: "calldata", status: "fail", detail: `not a direct execute call: ${n} bytes${n >= 4 ? `, selector ${v.input.slice(0, 10)}` : ""}` });
    return done(checks, { intentId: null, rationaleHash: null, label });
  }
  const codes = d.codes === null ? "no ERC-8021 suffix" : `suffix codes ${d.codes.join(",")}`;
  const to = target === undefined ? "" : ` to the vault ${target.vault}`;
  if (!elsewhere) checks.push({ name: "calldata", status: "pass", detail: `${EXECUTE_BYTES}-byte execute call${to}, ${d.blobBytes}-byte blob, ${codes}` });

  if (d.status === "none") {
    if (v.rationale === undefined) {
      checks.push({ name: "blob", status: "fail", detail: "none: no blob after the call; give its text with --rationale to check the hash" });
    } else {
      checks.push({ name: "blob", status: "pass", detail: "none: no blob after the call; the hash is checked against the given text" });
      const h = keccak256(v.rationale);
      checks.push(
        h === d.rationaleHash
          ? { name: "hash", status: "pass", detail: `keccak256(text) = rationaleHash ${d.rationaleHash}` }
          : { name: "hash", status: "fail", detail: `keccak256(text) ${h} is not the rationaleHash ${d.rationaleHash}` },
      );
    }
  } else {
    if (d.status === "v1") {
      const f = d.fields;
      const who = f.k !== undefined ? `k ${f.k}` : `m ${f.m}${f.q ? `, q ${f.q.join(",")}` : ""}`;
      checks.push({ name: "blob", status: "pass", detail: `maat:v1, ${d.blobBytes} bytes: block ${f.b}, run ${f.r}, ${who}, commit ${f.c}, j ${f.j}` });
    } else if (d.status === "invalid") {
      checks.push({ name: "blob", status: "fail", detail: `invalid: ${d.problem}` });
    } else {
      checks.push({ name: "blob", status: "fail", detail: `foreign: ${d.blobBytes} bytes after the call that do not start with ${BLOB_PREFIX}` });
    }
    checks.push(
      d.hashTick
        ? { name: "hash", status: "pass", detail: `keccak256(blob) = rationaleHash ${d.rationaleHash}` }
        : { name: "hash", status: "fail", detail: `keccak256(blob) ${d.blobHash} is not the rationaleHash ${d.rationaleHash}` },
    );
  }

  if (v.decisionHash !== undefined) {
    checks.push(
      v.decisionHash === null
        ? { name: "decision", status: "fail", detail: "no Decision log for this intent in the receipt" }
        : v.decisionHash.toLowerCase() === d.rationaleHash.toLowerCase()
          ? { name: "decision", status: "pass", detail: "the Decision log's rationaleHash is the intent's" }
          : { name: "decision", status: "fail", detail: `the Decision log's rationaleHash ${v.decisionHash} is not the intent's ${d.rationaleHash}` },
    );
  }

  if (v.journal !== undefined) {
    const j = linesOf(v.journal);
    const chain = verifyJournal(j.text);
    if (!chain.ok) {
      checks.push({ name: "journal", status: "fail", detail: `${j.at(chain.line)}: ${chain.problem}` });
    } else {
      const extra = [chain.legacy ? `${chain.legacy} legacy` : "", chain.skipped ? `${chain.skipped} cut short` : ""].filter(Boolean).join(", ");
      checks.push({ name: "journal", status: "pass", detail: `${chain.rows} chained rows${extra ? ` (and ${extra})` : ""}, head ${chain.head}` });
      if (d.status === "v1") checks.push(anchorCheck(d, d.fields.j, j.rows, v.txHash));
    }
  }
  return done(checks, { intentId: d.id, rationaleHash: d.rationaleHash, label });
}

// ------------------------------------------------------------------ reads over HTTP, with retries

class Usage extends Error {}
class ReadError extends Error {}

/** One line of an error, at most 200 characters. @param {unknown} e */
function oneLine(e) {
  const text = e instanceof Error ? e.message : String(e);
  const first = text.split(/\r?\n/).find((l) => l.trim().length > 0)?.trim() ?? "";
  return first.length > 200 ? `${first.slice(0, 197)}...` : first;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Calls `attempt` until it resolves, at most `retries` more times after the first, waiting 0.5 s, 1 s, 2 s, ...
 * between tries. Only an error marked `retry` (a network failure, a timeout, HTTP 429 or 5xx, a rate-limit answer) is
 * tried again.
 */
async function withRetries(attempt, retries, wait) {
  for (let i = 0; ; i++) {
    try {
      return await attempt();
    } catch (e) {
      if (!(e instanceof ReadError) || !e.retry || i >= retries) throw e;
      await wait(500 * 2 ** i);
    }
  }
}

/** @param {string} message @param {boolean} retry */
const readError = (message, retry) => Object.assign(new ReadError(message), { retry });

/**
 * A JSON-RPC transport over fetch: (method, params) => result, with retries. Its errors never quote the URL.
 * @param {string} url
 * @param {{ fetchImpl?: typeof fetch, retries?: number, timeoutMs?: number, wait?: (ms: number) => Promise<void> }} o
 */
export function httpTransport(url, { fetchImpl = globalThis.fetch, retries = DEFAULT_RETRIES, timeoutMs = 15_000, wait = sleep } = {}) {
  let id = 0;
  return (method, params) =>
    withRetries(
      async () => {
        let res;
        try {
          res = await fetchImpl(url, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }),
            signal: AbortSignal.timeout(timeoutMs),
          });
        } catch (e) {
          throw readError(`${method}: the request failed (${e?.name === "TimeoutError" ? `no answer in ${timeoutMs} ms` : (e?.name ?? "error")})`, true);
        }
        if (!res.ok) throw readError(`${method}: HTTP ${res.status}`, res.status === 429 || res.status >= 500);
        let body;
        try {
          body = await res.json();
        } catch {
          throw readError(`${method}: the answer is not JSON`, true);
        }
        if (body?.error) {
          const msg = oneLine(body.error.message ?? "");
          throw readError(`${method}: JSON-RPC error ${oneLine(body.error.code)}: ${msg}`, body.error.code === -32005 || /rate|limit|too many|timeout|busy/i.test(msg));
        }
        if (body === null || typeof body !== "object" || !("result" in body)) throw readError(`${method}: the answer has no result`, true);
        return body.result;
      },
      retries,
      wait,
    );
}

/** A journal day file over http(s), with retries. Errors name the file, never the whole URL. */
async function fetchText(url, name, { fetchImpl = globalThis.fetch, retries = DEFAULT_RETRIES, timeoutMs = 15_000, wait = sleep } = {}) {
  return withRetries(
    async () => {
      let res;
      try {
        res = await fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs) });
      } catch (e) {
        throw readError(`the request for ${name} failed (${e?.name === "TimeoutError" ? `no answer in ${timeoutMs} ms` : (e?.name ?? "error")})`, true);
      }
      if (!res.ok) throw readError(`${name}: HTTP ${res.status}`, res.status === 429 || res.status >= 500);
      return res.text();
    },
    retries,
    wait,
  );
}

const DECISION_TOPIC = keccak256("Decision(bytes32,uint8,address,uint256,bool,uint8,bytes32)");
const OWNER_SELECTOR = "0x8da5cb5b";

/** The Decision rationaleHash the receipt holds for `id`, from `vault`; null when it has none. */
function decisionHashIn(logs, vault, id) {
  for (const l of Array.isArray(logs) ? logs : []) {
    if (typeof l?.address !== "string" || l.address.toLowerCase() !== vault.toLowerCase()) continue;
    const topics = Array.isArray(l.topics) ? l.topics.map((t) => String(t).toLowerCase()) : [];
    if (topics.length !== 3 || topics[0] !== DECISION_TOPIC || topics[1] !== id.toLowerCase()) continue;
    const data = typeof l.data === "string" ? l.data.toLowerCase() : "";
    if (!HEX_BYTES_RE.test(data) || data.length < 2 + 5 * 64) continue;
    if (!/^0{63}[01]$/.test(data.slice(2 + 2 * 64, 2 + 3 * 64))) continue; // `allowed` must decode as a bool
    return `0x${data.slice(2 + 4 * 64, 2 + 5 * 64)}`;
  }
  return null;
}

// ------------------------------------------------------------------ the command line

const USAGE = "give --input <hex or file>, or --tx <hash> with --rpc <url>";
const HELP = `verify.mjs: check what a Maat vault Decision on Base commits to, read-only.

  node verify.mjs --tx <hash> --rpc <url> [--journal <file or URL> ...] [--vault <address>] [--retries <n>]
  node verify.mjs --input <hex or file> [--tx <hash>] [--journal <file or URL> ...] [--rationale <text>]

Prints one line per check (calldata, blob, hash, decision, journal, anchor), then PASS, FAIL or PENDING.
Exit code 0: PASS. 1: FAIL. 2: PENDING (the journal has no row for the tx yet). 3: bad arguments or a failed read.`;

async function readInput(arg) {
  let text = arg;
  if (!arg.startsWith("0x")) {
    try {
      text = (await readFile(arg, "utf8")).trim();
    } catch (e) {
      throw new Usage(`cannot read --input ${arg}: ${oneLine(e)}`);
    }
  }
  if (!HEX_BYTES_RE.test(text) || text.length % 2 !== 0) throw new Usage("--input is not hex bytes");
  return text;
}

/** The name a journal file is reported by: its file name, or the last segment of its URL's path. */
function journalName(arg) {
  if (!/^https?:\/\//i.test(arg)) return basename(arg);
  try {
    return decodeURIComponent(new URL(arg).pathname.split("/").filter(Boolean).at(-1) ?? "journal");
  } catch {
    return "journal";
  }
}

/**
 * Runs the command line `argv` and returns the exit code.
 * @param {readonly string[]} argv
 * @param {{ out?: (s: string) => void, err?: (s: string) => void, fetchImpl?: typeof fetch, wait?: (ms: number) => Promise<void> }} o
 */
export async function main(argv, o = {}) {
  const out = o.out ?? ((s) => process.stdout.write(`${s}\n`));
  const err = o.err ?? ((s) => process.stderr.write(`${s}\n`));
  const net = { ...(o.fetchImpl ? { fetchImpl: o.fetchImpl } : {}), ...(o.wait ? { wait: o.wait } : {}) };
  try {
    if (typeof util.parseArgs !== "function") {
      throw new Usage(`Node.js ${process.versions.node} has no util.parseArgs: run verify.mjs with Node.js 18.3 or later`);
    }
    let values;
    try {
      ({ values } = util.parseArgs({
        args: [...argv],
        options: {
          input: { type: "string" },
          tx: { type: "string" },
          rpc: { type: "string" },
          vault: { type: "string" },
          journal: { type: "string", multiple: true },
          rationale: { type: "string" },
          retries: { type: "string" },
          help: { type: "boolean", short: "h" },
        },
      }));
    } catch (e) {
      throw new Usage(oneLine(e));
    }
    if (values.help) {
      out(HELP);
      return 0;
    }
    if (values.tx !== undefined && !HEX_BYTES_RE.test(values.tx)) throw new Usage("--tx is not a hash");
    if (values.tx !== undefined && values.tx.length !== 66) throw new Usage("--tx is not a 32-byte hash");
    if (values.vault !== undefined && values.rpc === undefined) throw new Usage("--vault needs --tx with --rpc");
    if (values.vault !== undefined && !ADDRESS_RE.test(values.vault)) throw new Usage("--vault is not an address");
    if (values.retries !== undefined && !/^(?:0|[1-9][0-9]?)$/.test(values.retries)) throw new Usage("--retries is not a whole number from 0 to 99");
    const retries = values.retries === undefined ? DEFAULT_RETRIES : Number(values.retries);
    const reads = values.rpc !== undefined || (values.journal ?? []).some((p) => /^https?:\/\//i.test(p));
    if (reads && typeof (o.fetchImpl ?? globalThis.fetch) !== "function") {
      throw new Usage(`Node.js ${process.versions.node} has no fetch: run verify.mjs with Node.js 18.3 or later`);
    }
    const txHash = values.tx;
    const req = {};
    if (values.rpc !== undefined) {
      if (txHash === undefined || values.input !== undefined) throw new Usage(USAGE);
      const vault = checksum(values.vault ?? DEFAULT_VAULT);
      const rpc = httpTransport(values.rpc, { ...net, retries });
      try {
        const tx = await rpc("eth_getTransactionByHash", [txHash]);
        if (tx === null || typeof tx !== "object") throw new ReadError(`no transaction ${txHash} on this RPC`);
        if (typeof tx.input !== "string" || !HEX_BYTES_RE.test(tx.input) || typeof tx.from !== "string" || !ADDRESS_RE.test(tx.from)) {
          throw new ReadError(`the transaction ${txHash} does not decode`);
        }
        if (tx.to === null || tx.to === undefined) throw new Usage(`tx ${txHash} creates a contract; it calls no vault`);
        if (!ADDRESS_RE.test(tx.to)) throw new ReadError(`the transaction ${txHash} does not decode`);
        req.input = tx.input.toLowerCase();
        req.from = tx.from;
        req.to = tx.to;
        req.vault = vault;
        // The Decision and owner() come from the vault, never from whatever contract the tx called.
        const receipt = await rpc("eth_getTransactionReceipt", [txHash]);
        if (receipt === null || typeof receipt !== "object") throw new ReadError(`no receipt for ${txHash} yet`);
        if (req.input.length >= 2 + 2 * EXECUTE_BYTES && req.input.startsWith(EXECUTE_SELECTOR)) {
          req.decisionHash = decisionHashIn(receipt.logs, vault, `0x${req.input.slice(10, 74)}`);
        }
        const word = await rpc("eth_call", [{ to: vault.toLowerCase(), data: OWNER_SELECTOR }, "latest"]);
        if (typeof word !== "string" || !/^0x0{24}[0-9a-fA-F]{40}$/.test(word)) throw new ReadError("owner() returned no address");
        req.owner = checksum(`0x${word.slice(26)}`);
      } catch (e) {
        if (e instanceof Usage) throw e;
        throw new Usage(`the RPC read failed: ${oneLine(e)}`);
      }
    } else {
      if (values.input === undefined) throw new Usage(USAGE);
      req.input = await readInput(values.input);
    }
    if (values.journal !== undefined) {
      req.journal = await Promise.all(
        values.journal.map(async (path) => {
          const name = journalName(path);
          try {
            const text = /^https?:\/\//i.test(path) ? await fetchText(path, name, { ...net, retries }) : await readFile(path, "utf8");
            return { name, text };
          } catch (e) {
            throw new Usage(`cannot read --journal ${/^https?:\/\//i.test(path) ? name : path}: ${oneLine(e)}`);
          }
        }),
      );
    }
    const r = verifyDecision({
      ...req,
      ...(txHash ? { txHash } : {}),
      ...(values.rationale !== undefined ? { rationale: values.rationale } : {}),
    });
    out(r.intentId === null ? "not an execute call" : `intent ${r.intentId}, rationaleHash ${r.rationaleHash}`);
    if (r.label) out(`sender: ${r.label}`);
    for (const c of r.checks) out(`${c.status.toUpperCase()} ${c.name.padEnd(10)}${c.detail}`);
    out(r.verdict);
    return r.verdict === "PASS" ? 0 : r.verdict === "PENDING" ? 2 : 1;
  } catch (e) {
    if (!(e instanceof Usage)) throw e;
    err(`verify.mjs: ${e.message}`);
    return 3;
  }
}

function invokedDirectly() {
  const entry = process.argv[1];
  if (entry === undefined) return false;
  try {
    return realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (invokedDirectly()) process.exitCode = await main(process.argv.slice(2));
