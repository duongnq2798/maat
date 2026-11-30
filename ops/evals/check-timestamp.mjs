#!/usr/bin/env node
// Checks an EAS timestamp on Base, keyless: recomputes the sha256 of a file as git holds it at a ref, reads
// EAS.getTimestamp of that hash, and finds the Timestamped(data, timestamp) log that set it, from the transaction hash
// or, without one, by one eth_getLogs over the few blocks mined in the stamped second. Busy RPC answers are retried.
// Prints PASS or FAIL.
//
//   node ops/evals/check-timestamp.mjs <file> <ref> [--tx <hash>] [--by <ISO time>] [--signer <address>]
//                                      [--rpc <url>] [--logs-rpc <url>]
// Exit codes: 0 PASS, 1 FAIL, 2 bad arguments or an RPC error.
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { CALL_RPC, LOGS_RPC, checkStamp, isAddress, isTxHash, rpcClient, stampOf } from "./lib/stamp.mjs";

const USAGE =
  "usage: node ops/evals/check-timestamp.mjs <file> <ref> [--tx <hash>] [--by <ISO time>] [--signer <address>] [--rpc <url>] [--logs-rpc <url>]";
const FLAGS = new Set(["--tx", "--by", "--signer", "--rpc", "--logs-rpc"]);

/** @param {readonly string[]} argv */
export function parseArgs(argv) {
  const pos = [];
  /** @type {Record<string, string>} */
  const opt = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (FLAGS.has(a)) {
      const v = argv[++i];
      if (v === undefined || v.startsWith("--")) throw new Error(`${a} needs a value`);
      if (a in opt) throw new Error(`${a} given twice`);
      opt[a] = v;
    } else if (a.startsWith("-")) {
      throw new Error(`unknown option ${a}`);
    } else pos.push(a);
  }
  if (pos.length !== 2) throw new Error("give a file and a ref");
  const [file, ref] = pos;
  if (opt["--tx"] !== undefined && !isTxHash(opt["--tx"])) throw new Error(`--tx is not a transaction hash: ${opt["--tx"]}`);
  if (opt["--signer"] !== undefined && !isAddress(opt["--signer"])) throw new Error(`--signer is not an address: ${opt["--signer"]}`);
  let by;
  if (opt["--by"] !== undefined) {
    by = new Date(opt["--by"]);
    if (Number.isNaN(by.getTime()) || !/(?:Z|[+-]\d{2}:\d{2})$/.test(opt["--by"])) {
      throw new Error(`--by needs an ISO time with a zone, such as 2026-11-29T14:00:00Z: ${opt["--by"]}`);
    }
  }
  return {
    file,
    ref,
    tx: opt["--tx"],
    by,
    signer: opt["--signer"],
    rpc: opt["--rpc"] ?? CALL_RPC,
    logsRpc: opt["--logs-rpc"] ?? opt["--rpc"] ?? LOGS_RPC,
  };
}

/** @param {readonly string[]} argv @param {{ cwd?: string; fetch?: typeof fetch }} [env] */
export async function run(argv, env = {}) {
  let args;
  try {
    args = parseArgs(argv);
  } catch (e) {
    return { code: 2, out: "", err: `check-timestamp: ${e instanceof Error ? e.message : String(e)}\n${USAGE}` };
  }
  let s;
  try {
    s = stampOf(env.cwd ?? process.cwd(), args.ref, args.file);
  } catch (e) {
    return { code: 2, out: "", err: `check-timestamp: ${e instanceof Error ? e.message : String(e)}` };
  }
  const head = [`file     ${s.path}`, `commit   ${s.commit} (${args.ref})`, `bytes    ${s.size}`, `sha256   ${s.hash}`, `rpc      ${args.rpc}`];
  try {
    const r = await checkStamp({
      hash: s.hash,
      tx: args.tx,
      by: args.by,
      signer: args.signer,
      call: rpcClient(args.rpc, env.fetch),
      logs: rpcClient(args.logsRpc, env.fetch),
    });
    return { code: r.ok ? 0 : 1, out: [...head, ...r.lines].join("\n"), err: "" };
  } catch (e) {
    return { code: 2, out: head.join("\n"), err: `check-timestamp: ${e instanceof Error ? e.message : String(e)}` };
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const r = await run(process.argv.slice(2));
  if (r.out) process.stdout.write(`${r.out}\n`);
  if (r.err) process.stderr.write(`${r.err}\n`);
  process.exitCode = r.code;
}
