#!/usr/bin/env node
// Prepares a brief to Maat's agent for your own wallet to sign, and reads one back once it is sent. It never asks
// for, reads or holds a key: it prints the transaction (to, value 0, data) and a `cast send` line that signs with
// your own Foundry keystore or hardware wallet. The data is brief(text) for MaatInbox on Base mainnet, then the
// ERC-8021 suffix of the Builder Code on the vault's first Decision, the code /ask adds, read from the chain each
// run (web/lib/wallet/builder-code.ts reads it the same way). A brief is public and stays onchain for good.
//
//   node scripts/brief.mjs "<text>" [--from <your address>] [--rpc <url>] [--no-code]
//   node scripts/brief.mjs --status <tx hash> [--rpc <url>] [--logs-rpc <url>]
//
// --status also prints the brief's proof line, as /ask shows it under the reply (traction plan T7): the journal row
// that answers it on the public agent-journal branch, re-hashed here, with its round and row hash; then "Sealed onchain
// by Decision N" only when a vault Decision's maat:v1 blob hashes to its onchain rationaleHash and names that row or a
// later one as its journal head `j`, else "Not sealed yet". agent/scripts/verify-brief.ts checks the same with viem.
//
// No dependency: Node's built-ins and fetch only, so this one file can be copied out of the repository and run with
// Node.js 18.3 or later. web/test/brief-script.test.ts checks its addresses against deployments/README.md and its
// calldata against the site's own encoder.

import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";

/**
 * Base's own keyless RPC, which the script reads with and the cast line sends to, and the one it reads logs from
 * (scripts/recount.mjs reads logs there too). base-rpc.publicnode.com answers a receipt it does not have with HTTP
 * 403, so it is not the default for --status.
 */
export const DEFAULT_RPC = "https://mainnet.base.org";
export const DEFAULT_LOGS_RPC = "https://base-rpc.publicnode.com";
export const BASE_CHAIN_ID = 8453;
/** MaatInbox and MandateVault on Base mainnet, and the vault's deploy block, as deployments/README.md records them. */
export const INBOX = "0x6a3D27f2d8a5BC991Bf4511aAA698A5B2DCDf12a";
export const VAULT = "0x3F956072d18ddD20d5eFb74e9CCabf8Deade699b";
export const VAULT_DEPLOY_BLOCK = 61_698_517n;
/** MaatInbox.MAX_BYTES. */
export const MAX_BYTES = 280;
// Node has no keccak, so the selector and topics are written here; the test recomputes each with viem.
/** The selector of brief(string). */
export const BRIEF_SELECTOR = "0x96a440f9";
/** keccak256("Brief(uint256,address,string)"). */
export const BRIEF_TOPIC = "0x6990c09d9f6bf654815df468a70bea4545776ea2b7316f7340b23b30e1d45936";
/** keccak256("Decision(bytes32,uint8,address,uint256,bool,uint8,bytes32)"). */
export const DECISION_TOPIC = "0x31e6f801fe8c4e61fff662a75a05831c8f1341359c56a18463b2a33bfa2df322";
/** The selector of owner(). */
const OWNER_SELECTOR = "0x8da5cb5b";
/** Blocks per eth_getLogs while looking for the vault's first Decision. */
const LOG_WINDOW = 10_000n;
/** The 16 bytes that end an ERC-8021 suffix, and the Builder Codes registry's rule for a code. */
const MARKER = "8021".repeat(8);
export const BUILDER_CODE_RE = /^[a-z0-9_]{1,32}$/;
/** The code points the agent's prompt and /ask show as U+FFFD (web/lib/chain/inbox.ts UNSAFE). */
const UNSAFE = /[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}]/gu;

const USAGE = `Prepares a brief to Maat's agent for your own wallet to sign. It never asks for a key.

  node scripts/brief.mjs "<text>" [--from <your address>] [--rpc <url>] [--logs-rpc <url>] [--no-code]
  node scripts/brief.mjs --status <tx hash> [--rpc <url>] [--logs-rpc <url>]

  "<text>"        the brief: 1 to ${MAX_BYTES} bytes of UTF-8, public and onchain for good
  --from <addr>   the address you will send from: the brief is simulated from it first
  --rpc <url>     a Base mainnet JSON-RPC (default ${DEFAULT_RPC})
  --logs-rpc <u>  read eth_getLogs from this one (default ${DEFAULT_LOGS_RPC})
  --no-code       leave out the Builder Code suffix
  --status <tx>   read a sent brief back: its id, sender and text, then its proof line`;

const hex = (bytes) => Buffer.from(bytes).toString("hex");
const pad32 = (h) => h.padEnd(Math.ceil(h.length / 64) * 64, "0");
const word = (n) => n.toString(16).padStart(64, "0");

// ------------------------------------------------------------------ keccak-256

// A verbatim copy of ops/journal/lib/keccak.mjs from "const RC" to the end, so this file runs alone; a test holds the
// copy to that file. Keccak-256 as Ethereum uses it: node:crypto's "sha3-256" gives other values.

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

/**
 * `text` with controls, escapes and invisible code points shown as U+FFFD, so nothing read from a chain or an RPC can
 * drive the terminal.
 */
export const clean = (text) => String(text).replace(UNSAFE, String.fromCodePoint(0xfffd));

/** The UTF-8 bytes of a brief, the bytes the contract counts. */
export const briefBytes = (text) => new TextEncoder().encode(text);

/** The ERC-8021 schema-0 suffix of one code: its bytes, their count, schema id 0x00, the marker. */
export function erc8021Suffix(code) {
  if (!BUILDER_CODE_RE.test(code)) throw new Error(`"${code}" is not a Builder Code: 1 to 32 of a-z, 0-9 and _`);
  const bytes = hex(new TextEncoder().encode(code));
  return `${bytes}${(bytes.length / 2).toString(16).padStart(2, "0")}00${MARKER}`;
}

/** The first code of the ERC-8021 schema-0 suffix that ends `input`, or null (web/lib/chain/rationale.ts reads it so). */
export function suffixCode(input) {
  const d = input.replace(/^0x/, "").toLowerCase();
  if (d.length < 36 + 8 || !d.endsWith(MARKER) || d.slice(-34, -32) !== "00") return null;
  const n = parseInt(d.slice(-36, -34), 16);
  const start = d.length - 36 - n * 2;
  if (n === 0 || start < 8) return null;
  return Buffer.from(d.slice(start, d.length - 36), "hex").toString("latin1").split(",")[0] ?? null;
}

/** The transaction data of brief(text), then the suffix when there is one. Throws on a text the contract refuses. */
export function briefData(text, suffix = null) {
  const b = briefBytes(text);
  if (b.length === 0 || b.length > MAX_BYTES) throw new Error(`a brief is 1 to ${MAX_BYTES} bytes; this one is ${b.length}`);
  return `${BRIEF_SELECTOR}${word(32)}${word(b.length)}${pad32(hex(b))}${suffix ?? ""}`;
}

/** The Brief event in a receipt's logs, decoded, or null. */
export function briefFromLogs(logs) {
  const log = logs.find((l) => l.address?.toLowerCase() === INBOX.toLowerCase() && l.topics?.[0]?.toLowerCase() === BRIEF_TOPIC);
  if (!log || !/^0x[0-9a-f]{64}$/i.test(log.topics[1] ?? "") || !/^0x0{24}[0-9a-f]{40}$/i.test(log.topics[2] ?? "") || !/^0x([0-9a-f]{2})*$/i.test(log.data)) return null;
  const d = log.data.slice(2);
  const len = Number(BigInt(`0x${d.slice(64, 128)}`));
  return {
    id: BigInt(log.topics[1]),
    from: `0x${log.topics[2].slice(26)}`,
    text: Buffer.from(d.slice(128, 128 + len * 2), "hex").toString("utf8"),
    ...(log.logIndex === undefined ? {} : { logIndex: Number(BigInt(log.logIndex)) }),
  };
}

/** One JSON-RPC call; a rate-limited one waits as Retry-After says (2 s by default) and tries again, 3 times at most. */
async function rpc(url, method, params) {
  let res;
  for (let tries = 0; ; tries++) {
    res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
    if (res.status !== 429 || tries === 3) break;
    const wait = Math.min(Number(res.headers.get("retry-after")) || 2, 30);
    await new Promise((r) => setTimeout(r, wait * 1000));
  }
  let body = null;
  try {
    body = await res.json();
  } catch {
    // not JSON: the status says enough
  }
  if (body?.error) throw new Error(`${method}: ${clean(body.error.message ?? "error").slice(0, 200)}${res.ok ? "" : ` (HTTP ${res.status})`}`);
  if (!res.ok || body === null) throw new Error(`${method}: HTTP ${res.status}`);
  return body.result;
}

/**
 * The Builder Code on the vault's first Decision, when the vault's owner sent it as a direct call: { code } or
 * { why }, where `why` finishes "No Builder Code: ...".
 */
export async function readBuilderCode(url, logsUrl = url) {
  try {
    const owner = `0x${(await rpc(url, "eth_call", [{ to: VAULT, data: OWNER_SELECTOR }, "latest"])).slice(26)}`.toLowerCase();
    const head = BigInt(await rpc(url, "eth_blockNumber", []));
    for (let lo = VAULT_DEPLOY_BLOCK; lo <= head; lo += LOG_WINDOW) {
      const hi = lo + LOG_WINDOW - 1n < head ? lo + LOG_WINDOW - 1n : head;
      const logs = await rpc(logsUrl, "eth_getLogs", [{ address: VAULT, topics: [DECISION_TOPIC], fromBlock: `0x${lo.toString(16)}`, toBlock: `0x${hi.toString(16)}` }]);
      if (logs.length === 0) continue;
      const tx = await rpc(url, "eth_getTransactionByHash", [logs[0].transactionHash]);
      if (tx.from.toLowerCase() !== owner) return { why: "the vault's first Decision was not sent by its owner" };
      if (tx.to?.toLowerCase() !== VAULT.toLowerCase()) return { why: "the vault's first Decision was not a direct call" };
      const code = suffixCode(tx.input);
      if (code === null) return { why: "the vault's first Decision carries no Builder Code" };
      if (!BUILDER_CODE_RE.test(code)) return { why: "the code on the vault's first Decision is not a valid Builder Code" };
      return { code };
    }
    return { why: "the vault has no Decision yet" };
  } catch (e) {
    return { why: `the chain could not be read (${e.message})` };
  }
}

async function checkChain(url) {
  const id = Number(BigInt(await rpc(url, "eth_chainId", [])));
  if (id !== BASE_CHAIN_ID) throw new Error(`${url} is chain ${id}, not Base mainnet (${BASE_CHAIN_ID})`);
}

async function prepare(text, opts) {
  const bytes = briefBytes(text).length;
  if (bytes === 0 || bytes > MAX_BYTES) {
    console.error(`A brief is 1 to ${MAX_BYTES} bytes of UTF-8; this one is ${bytes}.`);
    return 2;
  }
  await checkChain(opts.rpc);
  const unsafe = text.match(UNSAFE)?.length ?? 0;
  console.log(`Brief: ${bytes} of ${MAX_BYTES} bytes.`);
  if (unsafe > 0) console.log(`Note: ${unsafe} code point(s), such as line breaks or invisible marks, will show as U+FFFD to the agent and on /ask.`);

  let suffix = null;
  if (opts.noCode) console.log("Builder Code: left out (--no-code).");
  else {
    const r = await readBuilderCode(opts.rpc, opts.logsRpc);
    if (r.code) {
      suffix = erc8021Suffix(r.code);
      console.log(`Builder Code: ${r.code}, read from the vault's first Decision; MaatInbox ignores it.`);
    } else console.log(`No Builder Code: ${r.why}. The brief goes without one.`);
  }
  const data = briefData(text, suffix);

  if (opts.from) {
    try {
      const id = BigInt(await rpc(opts.rpc, "eth_call", [{ from: opts.from, to: INBOX, data }, "latest"]));
      const gas = BigInt(await rpc(opts.rpc, "eth_estimateGas", [{ from: opts.from, to: INBOX, data }]));
      console.log(`Simulated from ${opts.from}: it would be brief #${id} now, about ${gas} gas.`);
    } catch (e) {
      console.error(`The simulation from ${opts.from} failed: ${e.message}. Nothing was sent.`);
      return 1;
    }
  }

  console.log(`
Send it from your own wallet on Base mainnet (chain ${BASE_CHAIN_ID}). It carries no ETH; you pay only gas.

  to     ${INBOX}  (MaatInbox)
  value  0
  data   0x${data.slice(2)}

With Foundry, signed by your own keystore (or --ledger):

  cast send ${INBOX} 0x${data.slice(2)} --rpc-url ${DEFAULT_RPC} --account <your keystore>

Then read it back:

  node scripts/brief.mjs --status <tx hash>`);
  return 0;
}

// ------------------------------------------------------------------ the proof line (traction plan T7)

/** Raw files of the agent-journal branch, and one line of a day file on GitHub (web/lib/chain/ledger.ts). */
export const JOURNAL_RAW_URL = "https://raw.githubusercontent.com/duongnq2798/maat/agent-journal/journal/";
export const journalRowUrl = (file, line) => `https://github.com/duongnq2798/maat/blob/agent-journal/journal/${encodeURIComponent(file)}#L${line}`;
/** Blocks per eth_getLogs while reading every Decision: the most base-rpc.publicnode.com answers. */
const PROOF_LOG_WINDOW = 50_000n;
const GENESIS = `0x${"0".repeat(64)}`;
const HASH_RE = /^0x[0-9a-f]{64}$/;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_FILE_RE = /^\d{4}-\d{2}-\d{2}\.jsonl$/;
/** web/lib/chain/inbox.ts ROUND_RE and the spec's COMMIT_RE: anything else is not printed. */
const RUN_ID_RE = /^[0-9a-z][0-9a-z-]{0,63}$/;
const COMMIT_RE = /^(?:[0-9a-f]{40}(?:-dirty)?|unknown)$/;
/** The selector of execute(Intent) and its fixed length: the selector and seven static words (maat:v1 spec §1). */
const EXECUTE_SELECTOR = "4ad3993f";
const EXECUTE_BYTES = 228;
const BLOB_PREFIX = "maat:v1:";

/** Canonical JSON (maat:v1 spec §2.2): keys sorted at every level, undefined keys left out, integers only. */
export function canon(v) {
  if (v === null || typeof v === "string" || typeof v === "boolean") return JSON.stringify(v);
  if (typeof v === "number") {
    if (!Number.isSafeInteger(v)) throw new Error("integers only");
    return JSON.stringify(v);
  }
  if (Array.isArray(v)) return `[${v.map(canon).join(",")}]`;
  if (typeof v !== "object") throw new Error(`no canonical form for ${typeof v}`);
  const keys = Object.keys(v).filter((k) => v[k] !== undefined).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canon(v[k])}`).join(",")}}`;
}

/**
 * Re-hashes published day files in order (web/lib/chain/ledger.ts verifyJournal): each line is canonical JSON, its
 * `hash` is keccak256 of its other fields and its `prev` is the hash of the line before it. Stops at the first failure.
 */
export function verifyDays(files) {
  const rows = [];
  let prev = GENESIS;
  for (const { name, text } of files) {
    if (text === "") continue;
    const lines = text.split("\n");
    const last = lines.pop();
    for (const [i, line] of lines.entries()) {
      const fail = (problem) => ({ rows, failure: { file: name, line: i + 1, problem } });
      let fields;
      try {
        fields = JSON.parse(line);
      } catch {
        return fail("the line is not JSON");
      }
      if (fields === null || typeof fields !== "object" || Array.isArray(fields)) return fail("the line is not a JSON object");
      let want;
      try {
        want = canon(fields);
      } catch {
        return fail("the line has no canonical form");
      }
      if (want !== line) return fail("the line is not in canonical form");
      const { hash, ...rest } = fields;
      if (typeof hash !== "string" || !HASH_RE.test(hash)) return fail("hash is missing or not a lowercase 32-byte hash");
      if (rest.prev !== prev) return fail("prev is not the hash of the line before it");
      if (keccak256(canon(rest)) !== hash) return fail("hash is not keccak256 of the line's other fields");
      rows.push({ file: name, line: i + 1, hash, fields });
      prev = hash;
    }
    if (last !== "") return { rows, failure: { file: name, line: lines.length + 1, problem: "the line does not end with a line feed" } };
  }
  return { rows, failure: null };
}

/**
 * The maat:v1 blob of a direct execute call to the vault, and its `j`, only when keccak256 of the bytes between the
 * call and the ERC-8021 suffix is the Decision's onchain rationaleHash; else null. The blob must be printable ASCII,
 * start with maat:v1:, be canonical JSON and carry a lowercase 32-byte `j`: the fields the seal reads.
 */
export function checkedBlob(tx, rationaleHash) {
  if (!tx || tx.to?.toLowerCase() !== VAULT.toLowerCase() || !/^0x([0-9a-f]{2})*$/i.test(tx.input ?? "")) return null;
  const d = Buffer.from(tx.input.slice(2), "hex");
  if (d.length < EXECUTE_BYTES || d.subarray(0, 4).toString("hex") !== EXECUTE_SELECTOR) return null;
  let end = d.length;
  if (d.length >= EXECUTE_BYTES + 18 && d.subarray(d.length - 16).toString("hex") === MARKER && d[d.length - 17] === 0) {
    const start = d.length - 18 - d[d.length - 18];
    if (start >= EXECUTE_BYTES) end = start;
  }
  const b = d.subarray(EXECUTE_BYTES, end);
  if (b.length === 0 || keccak256(new Uint8Array(b)) !== rationaleHash.toLowerCase()) return null;
  if (b.some((x) => x < 0x20 || x > 0x7e)) return null;
  const text = b.toString("latin1");
  if (!text.startsWith(BLOB_PREFIX)) return null;
  let o;
  try {
    o = JSON.parse(text.slice(BLOB_PREFIX.length));
    if (o === null || typeof o !== "object" || Array.isArray(o) || BLOB_PREFIX + canon(o) !== text) return null;
  } catch {
    return null;
  }
  return typeof o.j === "string" && HASH_RE.test(o.j) ? { text, j: o.j } : null;
}

const oldestFirst = (a, b) => (a.blockNumber === b.blockNumber ? a.logIndex - b.logIndex : a.blockNumber < b.blockNumber ? -1 : 1);

/**
 * The brief's journal row and its seal, by the rule /ask uses (web/lib/chain/ledger.ts sealOf): the oldest Decision
 * since the brief whose checked blob names the brief's row or a later verified row as `j`, unless that Decision's own
 * sent or reconcile row contradicts it (anchorState "broken"). Each row's hash covers the row before it, so a `j` at
 * or after the brief's row commits to it as well. `decisions` are { n, txHash, blockNumber, logIndex, rationaleHash,
 * tx }, numbered among every Decision of the vault.
 */
export function briefProof(brief, chain, decisions) {
  const tx = brief.txHash.toLowerCase();
  const row =
    chain.rows.find((r) => r.fields.kind === "brief" && r.fields.briefId === brief.id && typeof r.fields.txHash === "string" && r.fields.txHash.toLowerCase() === tx && r.fields.logIndex === brief.logIndex) ?? null;
  if (row === null) return { row, seal: null };
  const at = chain.rows.indexOf(row);
  const index = new Map(chain.rows.map((r, i) => [r.hash, i]));
  let unknown = 0;
  let unchecked = 0;
  for (const d of [...decisions].sort(oldestFirst)) {
    if (d.blockNumber < brief.blockNumber) continue;
    const blob = checkedBlob(d.tx, d.rationaleHash);
    if (blob === null) {
      unchecked += 1;
      continue;
    }
    if (blob.j === GENESIS) continue;
    const named = index.get(blob.j);
    if (named === undefined) {
      unknown += 1;
      continue;
    }
    if (named < at) continue;
    const sent = chain.rows.findIndex((r) => (r.fields.kind === "sent" || r.fields.kind === "reconcile") && typeof r.fields.txHash === "string" && r.fields.txHash.toLowerCase() === d.txHash.toLowerCase());
    if (sent >= 0 && (sent <= named || (chain.rows[sent].fields.kind === "sent" && chain.rows[sent].fields.blob !== blob.text))) continue;
    return { row, seal: { state: "sealed", by: d, names: chain.rows[named] } };
  }
  if (unknown > 0) return { row, seal: { state: "unsealed", reason: "Not sealed yet: a newer Decision names a journal row this check has not verified yet." } };
  if (unchecked > 0) return { row, seal: { state: "unsealed", reason: "Not sealed yet: no Decision since this reply carries a blob that checks against its rationaleHash." } };
  return { row, seal: { state: "unsealed", reason: "Not sealed yet: no Decision since this reply." } };
}

const dayOf = (file) => file.replace(/\.jsonl$/, "");

/** The proof line as /ask words it, then the full row hash and the links (agent/scripts/verify-brief.ts prints the same). */
export function proofLines(p) {
  if (p.row === null) return ["No journal row for this brief yet: the agent has not read it, or the publisher has not caught up."];
  const f = p.row.fields;
  const round = typeof f.runId === "string" && RUN_ID_RE.test(f.runId) ? ` · round ${f.runId}` : "";
  const commit = typeof f.commit === "string" && COMMIT_RE.test(f.commit) ? `agent commit ${f.commit === "unknown" ? "unknown" : f.commit.slice(0, 7)}${f.commit.endsWith("-dirty") ? "-dirty" : ""}` : "no agent commit";
  const h = p.row.hash;
  const out = [`Journal ${dayOf(p.row.file)} line ${p.row.line}${round} · row ${h.slice(0, 6)}…${h.slice(-4)} · ${commit}`, `  ${journalRowUrl(p.row.file, p.row.line)}`, `  row hash ${h}`];
  const s = p.seal;
  if (s === null) return out;
  if (s.state !== "sealed") return [...out, s.reason];
  return [
    ...out,
    `Sealed onchain by Decision ${s.by.n} · its blob checks against its rationaleHash and names journal ${dayOf(s.names.file)} line ${s.names.line}`,
    `  https://maatonbase.xyz/ledger/${s.by.n}`,
    `  https://basescan.org/tx/${s.by.txHash}`,
  ];
}

/** journal/index.json and its day files from the agent-journal branch. */
async function readDays() {
  const index = await fetch(`${JOURNAL_RAW_URL}index.json`);
  if (!index.ok) throw new Error(`GitHub answered HTTP ${index.status} for journal/index.json`);
  const { days } = await index.json();
  if (!Array.isArray(days)) throw new Error("journal/index.json lists no days");
  const names = days.map((d) => (typeof d === "string" && DAY_RE.test(d) ? `${d}.jsonl` : String(d)));
  const bad = names.find((n) => !DAY_FILE_RE.test(n));
  if (bad !== undefined) throw new Error(`journal/index.json lists ${JSON.stringify(clean(bad))}, which is not a day`);
  return Promise.all(
    names.map(async (name) => {
      const r = await fetch(`${JOURNAL_RAW_URL}${name}`);
      if (!r.ok) throw new Error(`GitHub answered HTTP ${r.status} for journal/${name}`);
      return { name, text: await r.text() };
    }),
  );
}

/** Every Decision of the vault, numbered oldest first as /ledger numbers its pages, with the transaction of each since `since`. */
async function readDecisions(opts, since) {
  const head = BigInt(await rpc(opts.rpc, "eth_blockNumber", []));
  const logs = [];
  for (let lo = VAULT_DEPLOY_BLOCK; lo <= head; lo += PROOF_LOG_WINDOW) {
    const hi = lo + PROOF_LOG_WINDOW - 1n < head ? lo + PROOF_LOG_WINDOW - 1n : head;
    logs.push(...(await rpc(opts.logsRpc, "eth_getLogs", [{ address: VAULT, topics: [DECISION_TOPIC], fromBlock: `0x${lo.toString(16)}`, toBlock: `0x${hi.toString(16)}` }])));
  }
  const decisions = logs
    .filter((l) => l.address?.toLowerCase() === VAULT.toLowerCase() && l.topics?.[0]?.toLowerCase() === DECISION_TOPIC && /^0x[0-9a-f]{320}$/i.test(l.data))
    .map((l) => ({ txHash: l.transactionHash, blockNumber: BigInt(l.blockNumber), logIndex: Number(BigInt(l.logIndex)), rationaleHash: `0x${l.data.slice(-64).toLowerCase()}` }))
    .sort(oldestFirst);
  return Promise.all(decisions.map(async (d, i) => ({ ...d, n: i + 1, tx: d.blockNumber >= since ? await rpc(opts.rpc, "eth_getTransactionByHash", [d.txHash]) : null })));
}

/** Prints the proof line of a brief that is onchain; a failed read says what failed and changes nothing else. */
async function printProof(brief, opts) {
  try {
    const [days, decisions] = await Promise.all([readDays(), readDecisions(opts, brief.blockNumber)]);
    const chain = verifyDays(days);
    console.log("\nProof line, checked here:\n");
    if (chain.failure) console.log(`  The journal checks up to ${chain.failure.file} line ${chain.failure.line}, which fails: ${chain.failure.problem}.`);
    for (const line of proofLines(briefProof(brief, chain, decisions))) console.log(`  ${line}`);
  } catch (e) {
    console.log(`\nProof line not read: ${clean(e.message)}`);
  }
}

async function status(txHash, opts) {
  if (!/^0x[0-9a-fA-F]{64}$/.test(txHash)) {
    console.error(`"${txHash}" is not a transaction hash.`);
    return 2;
  }
  await checkChain(opts.rpc);
  const receipt = await rpc(opts.rpc, "eth_getTransactionReceipt", [txHash]);
  if (!receipt) {
    console.log(`${txHash} has no receipt yet: it is pending or unknown to ${opts.rpc}.`);
    return 1;
  }
  if (receipt.status !== "0x1") {
    console.log(`${txHash} reverted in block ${BigInt(receipt.blockNumber)}: no brief was recorded.`);
    return 1;
  }
  const b = briefFromLogs(receipt.logs);
  if (!b) {
    console.log(`${txHash} holds no Brief log of MaatInbox ${INBOX}.`);
    return 1;
  }
  console.log(`Brief #${b.id} from ${b.from}, block ${BigInt(receipt.blockNumber)}:\n\n  ${clean(b.text)}\n
https://basescan.org/tx/${txHash}`);
  await printProof({ id: Number(b.id), txHash, logIndex: b.logIndex, blockNumber: BigInt(receipt.blockNumber) }, opts);
  return 0;
}

export async function main(argv) {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      options: { from: { type: "string" }, rpc: { type: "string" }, "logs-rpc": { type: "string" }, "no-code": { type: "boolean" }, status: { type: "string" }, help: { type: "boolean", short: "h" } },
    });
  } catch (e) {
    console.error(`${e.message}\n\n${USAGE}`);
    return 2;
  }
  const { values: v, positionals } = parsed;
  if (v.help) {
    console.log(USAGE);
    return 0;
  }
  if (v.from !== undefined && !/^0x[0-9a-fA-F]{40}$/.test(v.from)) {
    console.error(`--from "${v.from}" is not an address.`);
    return 2;
  }
  const opts = { rpc: v.rpc ?? DEFAULT_RPC, logsRpc: v["logs-rpc"] ?? v.rpc ?? DEFAULT_LOGS_RPC, from: v.from, noCode: v["no-code"] === true };
  try {
    if (v.status !== undefined) return positionals.length === 0 ? await status(v.status, opts) : (console.error(USAGE), 2);
    if (positionals.length !== 1) {
      console.error(USAGE);
      return 2;
    }
    return await prepare(positionals[0], opts);
  } catch (e) {
    console.error(clean(e.message));
    return 1;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) process.exitCode = await main(process.argv.slice(2));
