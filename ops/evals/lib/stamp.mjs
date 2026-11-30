// Shared code for timestamp.mjs and check-timestamp.mjs: the sha256 of a file as git holds it at a commit, the owner's
// one cast command that stamps it on Base with EAS, and the keyless reads that find the stamp again. No dependencies.
//
// EAS on Base is the OP Stack predeploy at 0x4200...0021 (a proxy; version() answers "1.4.1-beta.3").
//   timestamp(bytes32 data) returns (uint64)         selector 0x4d003070; a second stamp of the same data reverts
//                                                     with AlreadyTimestamped() (0x2e267946)
//   getTimestamp(bytes32 data) view returns (uint64) selector 0xd45c4435; 0 while the data has no stamp
//   event Timestamped(bytes32 indexed data, uint64 indexed timestamp)
//         topic0 0x5aafceeb1c7ad58e4a84898bdee37c02c0fc46e7d24e6b60e8209449f183459f, empty data
// Both fields of the event are indexed, so a log carries the stamped data in topics[1] and its block time in topics[2].
// Read on 30 Nov 2026 from Base mainnet, keyless: version() and getTimestamp by eth_call, and a Timestamped log that
// someone else's transaction left in block 63,641,311 (tx 0xa6f3feb3...d226: three topics, data "0x"). The selectors
// and topic0 are the keccak-256 of the signatures above. test/fixtures/fork-receipt.json is a send of timestamp() on a
// local base-anvil fork.
//
// Base mainnet makes a block every 200 ms (30 Nov 2026: 1,000,000 blocks in 200,000 s), so about five blocks share
// each second of block time. A scan for a stamp therefore reads every block whose time is the stamped second.
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { isAbsolute, relative, resolve } from "node:path";

export const EAS = "0x4200000000000000000000000000000000000021";
export const TIMESTAMP_SIG = "timestamp(bytes32)";
export const TIMESTAMP_SELECTOR = "0x4d003070";
export const GET_TIMESTAMP_SIG = "getTimestamp(bytes32)";
export const GET_TIMESTAMP_SELECTOR = "0xd45c4435";
export const TIMESTAMPED_EVENT = "Timestamped(bytes32,uint64)";
export const TIMESTAMPED_TOPIC = "0x5aafceeb1c7ad58e4a84898bdee37c02c0fc46e7d24e6b60e8209449f183459f";
export const BASE_CHAIN_ID = 8453;

/** The keyless public endpoints: one for calls, one that answers eth_getLogs. */
export const CALL_RPC = "https://mainnet.base.org";
export const LOGS_RPC = "https://base-rpc.publicnode.com";

/** The owner's cast on the PC that holds the maat-owner keystore. */
export const OWNER_CAST = "C:\\Users\\eric\\.foundry\\bin\\cast.exe";
export const OWNER_ACCOUNT = "maat-owner";

export const REPO_SLUG = "duongnq2798/maat";

/** web3_clientVersion of a local development node (base-anvil answers "anvil/v1.6.0"). */
const LOCAL_CLIENT = /^(?:anvil|hardhat|ganache)\b/i;

/** The most blocks one stamped second may span before a scan gives up (five today). */
export const MAX_SCAN_BLOCKS = 256n;

const HASH_RE = /^[0-9a-f]{64}$/;
const TX_RE = /^0x[0-9a-fA-F]{64}$/;
const ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;

/** @param {Uint8Array} bytes @returns {string} 64 lowercase hex characters, no 0x */
export function sha256Hex(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

/** @param {string} hash */
export function assertHash(hash) {
  if (!HASH_RE.test(hash)) throw new Error(`not a sha256 (64 lowercase hex characters): ${hash}`);
  return hash;
}

/** @param {string} tx */
export function isTxHash(tx) {
  return TX_RE.test(tx);
}

/** @param {string} a */
export function isAddress(a) {
  return ADDRESS_RE.test(a);
}

/**
 * Runs git and returns stdout as bytes. Throws with git's own message on a non-zero exit.
 * @param {string} cwd @param {readonly string[]} args
 */
function git(cwd, args) {
  const r = spawnSync("git", args, { cwd, maxBuffer: 256 * 1024 * 1024 });
  if (r.error) throw r.error;
  if (r.status !== 0) {
    const why = (r.stderr?.toString("utf8") ?? "").trim().split("\n")[0] || `exit ${r.status}`;
    throw new Error(`git ${args.join(" ")}: ${why}`);
  }
  return r.stdout;
}

/**
 * The file's path from the repository root, with forward slashes, for `cwd` and a path relative to it (or absolute).
 * @param {string} cwd @param {string} input
 */
export function repoPath(cwd, input) {
  const top = git(cwd, ["rev-parse", "--show-toplevel"]).toString("utf8").trim();
  const rel = relative(resolve(top), resolve(cwd, input)).replaceAll("\\", "/");
  if (rel === "" || rel.startsWith("../") || rel === ".." || isAbsolute(rel)) {
    throw new Error(`${input} is not a file inside the repository at ${top}`);
  }
  return { top, path: rel };
}

/**
 * The bytes of `path` as committed at `ref` (git cat-file blob, which applies no line-ending or other filter), never
 * the working copy, so neither a local edit nor core.autocrlf nor a .gitattributes eol rule changes the hash. Returns
 * the full commit id the ref names.
 * @param {string} cwd @param {string} ref @param {string} input
 */
export function blobAt(cwd, ref, input) {
  if (!ref || ref.startsWith("-")) throw new Error(`not a git ref: ${ref}`);
  const { top, path } = repoPath(cwd, input);
  const commit = git(top, ["rev-parse", "--verify", "--quiet", "--end-of-options", `${ref}^{commit}`]).toString("utf8").trim();
  const type = git(top, ["cat-file", "-t", `${commit}:${path}`]).toString("utf8").trim();
  if (type !== "blob") throw new Error(`${path} at ${commit} is a ${type}, not a file`);
  const bytes = git(top, ["cat-file", "blob", `${commit}:${path}`]);
  return { top, commit, path, bytes };
}

/** @param {string} cwd @param {string} ref @param {string} input */
export function stampOf(cwd, ref, input) {
  const { commit, path, bytes } = blobAt(cwd, ref, input);
  return { commit, path, size: bytes.length, hash: sha256Hex(bytes) };
}

/** Quotes a path for PowerShell and POSIX shells when it needs it. @param {string} p */
const shPath = (p) => (/^[A-Za-z0-9_.:\\/-]+$/.test(p) ? p : `"${p}"`);

/**
 * The owner's one command, for Windows PowerShell. It sends EAS.timestamp(0x<hash>) from the maat-owner keystore.
 * @param {string} hash @param {string} [cast]
 */
export function ownerCommand(hash, cast = OWNER_CAST) {
  assertHash(hash);
  return `& "${cast}" send ${EAS} "${TIMESTAMP_SIG}" 0x${hash} --account ${OWNER_ACCOUNT} --rpc-url ${CALL_RPC}`;
}

/**
 * A keyless read the owner can run first: it prints 0 while the hash has no stamp (a second stamp would revert), and
 * the block time of the stamp after it.
 * @param {string} hash @param {string} [cast]
 */
export function precheckCommand(hash, cast = OWNER_CAST) {
  assertHash(hash);
  return `& "${cast}" call ${EAS} "${GET_TIMESTAMP_SIG}(uint64)" 0x${hash} --rpc-url ${CALL_RPC}`;
}

/**
 * The command anyone runs from a clone to check the stamp: by scanning the stamped second's blocks, or with the
 * transaction hash when it is known.
 * @param {string} path @param {string} commit @param {string} [tx]
 */
export function checkCommand(path, commit, tx) {
  return `node ops/evals/check-timestamp.mjs ${shPath(path)} ${commit}${tx === undefined ? "" : ` --tx ${tx}`}`;
}

/** The file's bytes as GitHub serves them at the commit (raw blob). @param {string} commit @param {string} path */
export function rawUrl(commit, path) {
  return `https://raw.githubusercontent.com/${REPO_SLUG}/${commit}/${path.split("/").map(encodeURIComponent).join("/")}`;
}

/** Calldata of getTimestamp(bytes32). @param {string} hash */
export function getTimestampCalldata(hash) {
  return `${GET_TIMESTAMP_SELECTOR}${assertHash(hash)}`;
}

/** A 32-byte word as a uint64; throws if it is not one. @param {string} word */
export function decodeUint64(word) {
  if (typeof word !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(word)) throw new Error(`not a 32-byte word: ${word}`);
  const v = BigInt(word);
  if (v >= 1n << 64n) throw new Error(`not a uint64: ${word}`);
  return v;
}

/** A uint64 as a 32-byte topic. @param {bigint} v */
export function uint64Topic(v) {
  return `0x${v.toString(16).padStart(64, "0")}`;
}

/** @param {bigint} n */
const hexOf = (n) => `0x${n.toString(16)}`;

/** @param {bigint} unix */
export const isoOf = (unix) => new Date(Number(unix) * 1000).toISOString().replace(".000Z", "Z");

/**
 * The Timestamped log for `hash` among a receipt's logs, or null. Only EAS can emit a log with EAS's address, so the
 * log proves the stamp whichever contract or account called timestamp().
 * @param {{ logs?: ReadonlyArray<{ address: string; topics: readonly string[]; data?: string; logIndex?: string }> }} receipt
 * @param {string} hash
 */
export function findStampLog(receipt, hash) {
  const want = `0x${assertHash(hash)}`;
  for (const log of receipt?.logs ?? []) {
    if (String(log.address).toLowerCase() !== EAS.toLowerCase()) continue;
    const [t0, t1, t2] = (log.topics ?? []).map((t) => String(t).toLowerCase());
    if (t0 !== TIMESTAMPED_TOPIC || t1 !== want || t2 === undefined) continue;
    return { timestamp: decodeUint64(t2), logIndex: log.logIndex ?? null };
  }
  return null;
}

/** JSON-RPC error codes a keyless endpoint returns when it is busy: limit exceeded, request limit reached, HTTP 429. */
const BUSY_CODES = new Set([-32005, -32011, 429]);
const BUSY_TEXT = /rate.?limit|request limit|too many requests|timed? ?out|temporarily|try again/i;

/** @param {number} ms */
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

/**
 * A JSON-RPC client over fetch that tries a call up to `tries` times, waiting 0.5 s, 1 s, 2 s... between tries, when
 * the endpoint is busy or unreachable (a network error, a timeout, HTTP 429 or 5xx, a busy JSON-RPC error). Any other
 * error, such as a refused archive read, fails at once. `fetchImpl` and `sleep` let the tests answer without a network.
 * @param {string} url
 * @param {typeof fetch} [fetchImpl]
 * @param {{ tries?: number; sleep?: (ms: number) => Promise<unknown>; timeoutMs?: number }} [o]
 */
export function rpcClient(url, fetchImpl = globalThis.fetch, { tries = 4, sleep = wait, timeoutMs = 20_000 } = {}) {
  let id = 0;
  /** @param {string} method @param {unknown[]} params */
  async function once(method, params) {
    let res;
    try {
      res = await fetchImpl(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (e) {
      return { busy: true, why: e instanceof Error ? e.message : String(e) };
    }
    let body;
    try {
      body = await res.json();
    } catch {
      body = undefined;
    }
    if (body?.error) {
      const code = Number(body.error.code);
      const msg = String(body.error.message ?? JSON.stringify(body.error));
      return { busy: res.status === 429 || res.status >= 500 || BUSY_CODES.has(code) || BUSY_TEXT.test(msg), why: msg };
    }
    if (!res.ok) return { busy: res.status === 429 || res.status >= 500, why: `HTTP ${res.status}` };
    if (typeof body !== "object" || body === null || !("result" in body)) return { busy: true, why: "the answer is not JSON-RPC" };
    return { result: body.result };
  }
  return async function rpc(method, params) {
    for (let i = 1; ; i++) {
      const r = await once(method, params);
      if ("result" in r) return r.result;
      if (!r.busy) throw new Error(`${method} at ${url}: ${r.why}`);
      if (i >= tries) throw new Error(`${method} at ${url}: ${r.why} (tried ${tries} times)`);
      await sleep(500 * 2 ** (i - 1));
    }
  };
}

/**
 * The blocks whose time is exactly `unix`, as [first, last], or null when no block has that time. It guesses from the
 * block rate between the latest block and one 100,000 blocks earlier, widens the guess to a bracket, then bisects, so
 * it reads about 30 blocks; block times never decrease, and blocks read twice come from a cache.
 * @param {(m: string, p: unknown[]) => Promise<any>} rpc @param {bigint} unix
 * @returns {Promise<[bigint, bigint] | null>}
 */
export async function blocksAt(rpc, unix) {
  /** @type {Map<bigint, bigint>} */
  const times = new Map();
  const time = async (/** @type {bigint} */ n) => {
    let t = times.get(n);
    if (t === undefined) {
      const b = await rpc("eth_getBlockByNumber", [hexOf(n), false]);
      if (!b) throw new Error(`no block ${n}`);
      t = BigInt(b.timestamp);
      times.set(n, t);
    }
    return t;
  };
  const latest = await rpc("eth_getBlockByNumber", ["latest", false]);
  const top = BigInt(latest.number);
  times.set(top, BigInt(latest.timestamp));
  if ((await time(top)) < unix) throw new Error(`no block yet at ${isoOf(unix)}: the latest block ${top} is older`);

  /** The first block with time >= target, given lo < answer <= hi (lo may be -1). */
  const firstFrom = async (/** @type {bigint} */ target, /** @type {bigint} */ lo, /** @type {bigint} */ hi) => {
    while (hi - lo > 1n) {
      const mid = (lo + hi) / 2n;
      if ((await time(mid)) >= target) hi = mid;
      else lo = mid;
    }
    return hi;
  };

  const back = top < 100_000n ? top : 100_000n;
  const span = (await time(top)) - (await time(top - back));
  let guess = span > 0n ? top - ((await time(top)) - unix) * back / span : top;
  if (guess < 0n) guess = 0n;
  if (guess > top) guess = top;

  // Widen [lo, hi] around the guess until time(lo) < unix <= time(hi), with lo = -1 standing for "before block 0".
  let lo = guess;
  let hi = guess;
  let step = 64n;
  while (lo >= 0n && (await time(lo)) >= unix) {
    hi = lo;
    lo = lo - step < 0n ? -1n : lo - step;
    step *= 2n;
  }
  step = 64n;
  while ((await time(hi)) < unix) {
    lo = hi;
    hi = hi + step > top ? top : hi + step;
    step *= 2n;
  }
  const first = await firstFrom(unix, lo, hi);
  if ((await time(first)) !== unix) return null;

  // The last block of that second: the block before the first one with a later time, at most MAX_SCAN_BLOCKS on.
  const cap = first + MAX_SCAN_BLOCKS > top ? top : first + MAX_SCAN_BLOCKS;
  if ((await time(cap)) === unix) {
    if (cap === top) return [first, top];
    throw new Error(`more than ${MAX_SCAN_BLOCKS} blocks have the time ${unix}; pass --tx <hash>`);
  }
  return [first, (await firstFrom(unix + 1n, first, cap)) - 1n];
}

/**
 * Finds and checks the stamp of `hash`. With `tx`, reads that transaction's receipt; without it, finds the blocks
 * mined in the stamped second and reads their Timestamped log for the hash with one eth_getLogs. PASS needs:
 * getTimestamp(hash) is not 0, a successful Base transaction holds a log from EAS of Timestamped(hash, t) with the same
 * t, t is the time of its block, and t is not after `by` when given; with `signer`, the transaction came from that
 * address. A PASS from a local node (anvil and the like answer chain id 8453 on a fork) is labelled FORK.
 * @param {{ hash: string; tx?: string; by?: Date; signer?: string; call: (m: string, p: unknown[]) => Promise<any>; logs: (m: string, p: unknown[]) => Promise<any> }} o
 * @returns {Promise<{ ok: boolean; lines: string[]; stamp?: { timestamp: bigint; block: bigint; tx: string; from: string } }>}
 */
export async function checkStamp({ hash, tx, by, signer, call, logs }) {
  assertHash(hash);
  const fail = (why, lines = []) => ({ ok: false, lines: [...lines, `FAIL: ${why}`] });
  const lines = [];

  const chainId = BigInt(await call("eth_chainId", []));
  if (chainId !== BigInt(BASE_CHAIN_ID)) return fail(`the RPC is chain ${chainId}, not Base (${BASE_CHAIN_ID})`);
  // A local fork of Base answers chain id 8453 too, so its PASS is labelled as a fork's.
  let client = "";
  try {
    client = String(await call("web3_clientVersion", []));
  } catch {
    // Not every endpoint answers web3_clientVersion; the check does not need it.
  }
  const fork = LOCAL_CLIENT.test(client);
  if (fork) lines.push(`FORK: the RPC is ${client}, a local node, so this check proves nothing about Base mainnet`);

  const word = await call("eth_call", [{ to: EAS, data: getTimestampCalldata(hash) }, "latest"]);
  const onchain = decodeUint64(word);
  if (onchain === 0n) return fail(`EAS.getTimestamp(0x${hash}) is 0 on Base: this hash has no stamp`);
  lines.push(`EAS.getTimestamp(0x${hash}) = ${onchain} (${isoOf(onchain)})`);

  let txHash = tx;
  if (txHash === undefined) {
    const range = await blocksAt(call, onchain);
    if (range === null) return fail(`no Base block has the time ${onchain}`, lines);
    const [from, to] = range;
    const where = from === to ? `block ${from}` : `blocks ${from}-${to}`;
    let found;
    try {
      found = await logs("eth_getLogs", [
        { address: EAS, fromBlock: hexOf(from), toBlock: hexOf(to), topics: [TIMESTAMPED_TOPIC, `0x${hash}`, uint64Topic(onchain)] },
      ]);
    } catch (e) {
      // Keyless RPCs serve logs of recent blocks only; a receipt by transaction hash works for any block.
      const why = e instanceof Error ? e.message : String(e);
      throw new Error(`${why} (reading ${where}); pass --tx <hash>, or --logs-rpc with an RPC that serves those logs`);
    }
    if (!Array.isArray(found) || found.length === 0) return fail(`no Timestamped log for this hash in ${where}`, lines);
    txHash = found[0].transactionHash;
    lines.push(`found the Timestamped log by scanning ${where}`);
  }
  if (!isTxHash(String(txHash))) return fail(`not a transaction hash: ${txHash}`, lines);

  const receipt = await call("eth_getTransactionReceipt", [txHash]);
  if (!receipt) return fail(`no receipt for ${txHash} on Base`, lines);
  if (receipt.status !== "0x1") return fail(`${txHash} reverted (status ${receipt.status})`, lines);
  const log = findStampLog(receipt, hash);
  if (!log) return fail(`${txHash} holds no Timestamped log from EAS for 0x${hash}`, lines);
  if (log.timestamp !== onchain) return fail(`the log says ${log.timestamp}, getTimestamp says ${onchain}`, lines);
  const block = BigInt(receipt.blockNumber);
  const mined = await call("eth_getBlockByNumber", [receipt.blockNumber, false]);
  if (!mined || BigInt(mined.timestamp) !== log.timestamp) return fail(`block ${block} is not at ${log.timestamp}`, lines);
  const from = String(receipt.from);
  lines.push(`tx ${txHash}, block ${block}, from ${from}, to ${receipt.to}`);

  if (signer !== undefined && from.toLowerCase() !== signer.toLowerCase()) return fail(`sent by ${from}, not ${signer}`, lines);
  if (by !== undefined && Number(log.timestamp) * 1000 > by.getTime()) {
    return fail(`stamped at ${isoOf(log.timestamp)}, after ${by.toISOString()}`, lines);
  }
  lines.push(
    fork
      ? `PASS (FORK, not Base mainnet): 0x${hash} was timestamped on the local fork at ${isoOf(log.timestamp)}`
      : `PASS: 0x${hash} was timestamped on Base at ${isoOf(log.timestamp)}`,
  );
  return { ok: true, lines, stamp: { timestamp: log.timestamp, block, tx: String(txHash), from } };
}
