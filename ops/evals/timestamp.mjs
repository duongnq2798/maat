#!/usr/bin/env node
// Prints the sha256 of a file as git holds it at a ref, and the owner's one command that stamps that hash on Base with
// EAS.timestamp(bytes32). It reads nothing but git, sends nothing and needs no key: the owner runs the printed command.
//
//   node ops/evals/timestamp.mjs <file> [<ref>]        ref defaults to HEAD
//   node ops/evals/timestamp.mjs <file> <ref> --json   the same facts as one JSON object
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { CALL_RPC, EAS, checkCommand, ownerCommand, precheckCommand, rawUrl, stampOf } from "./lib/stamp.mjs";

const USAGE = "usage: node ops/evals/timestamp.mjs <file> [<ref>] [--json]";

/** @param {readonly string[]} argv @param {string} cwd */
export function run(argv, cwd = process.cwd()) {
  const json = argv.includes("--json");
  const rest = argv.filter((a) => a !== "--json");
  if (rest.length < 1 || rest.length > 2 || rest.some((a) => a.startsWith("-"))) return { code: 2, out: "", err: USAGE };
  const [file, ref = "HEAD"] = rest;
  let s;
  try {
    s = stampOf(cwd, ref, file);
  } catch (e) {
    return { code: 2, out: "", err: `timestamp: ${e instanceof Error ? e.message : String(e)}` };
  }
  const facts = {
    file: s.path,
    ref,
    commit: s.commit,
    bytes: s.size,
    sha256: s.hash,
    raw: rawUrl(s.commit, s.path),
    eas: EAS,
    rpc: CALL_RPC,
    precheck: precheckCommand(s.hash),
    owner: ownerCommand(s.hash),
    check: checkCommand(s.path, s.commit),
  };
  if (json) return { code: 0, out: JSON.stringify(facts, null, 2), err: "" };
  const out = [
    `file     ${facts.file}`,
    `commit   ${facts.commit} (${ref})`,
    `bytes    ${facts.bytes}`,
    `sha256   ${facts.sha256}`,
    `raw      ${facts.raw}`,
    "",
    "Before (keyless, prints 0 while the hash has no stamp):",
    facts.precheck,
    "",
    "Owner command (Windows PowerShell; signs with the maat-owner keystore):",
    facts.owner,
    "",
    "Then anyone checks it from a clone, keyless (it finds the log by scanning; --tx <hash> reads the receipt instead):",
    facts.check,
  ].join("\n");
  return { code: 0, out, err: "" };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const r = run(process.argv.slice(2));
  if (r.out) process.stdout.write(`${r.out}\n`);
  if (r.err) process.stderr.write(`${r.err}\n`);
  process.exitCode = r.code;
}
