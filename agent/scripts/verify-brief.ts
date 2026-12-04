// Prints a brief's proof line, as /ask shows it under the reply (traction plan T7): the journal row that answers the
// brief, linked to that line on the public agent-journal branch, the round that wrote it and the row's hash; then
// "Sealed onchain by Decision N" only when a Decision's maat:v1 blob hashes to its onchain rationaleHash and the blob's
// journal head `j` is that row or a later one, else "Not sealed yet".
//   npm run verify:brief -- --tx 0xBriefTxHash [--rpc <url>] [--journal day.jsonl ...]   (from agent/)
// --tx is the transaction that sent the brief to MaatInbox. --rpc is a Base mainnet JSON-RPC that allows eth_getLogs
// over 50,000 blocks (base-rpc.publicnode.com by default): the vault's Decision logs are read from its deploy block, so
// each Decision gets the number its /ledger page has. --journal takes the published day files in order; without it,
// the script reads journal/index.json and its day files from the agent-journal branch on GitHub.
// Every journal line is re-hashed (§3.6 step 2 of docs/superpowers/specs/2026-11-25-maat-v1-rationale-blob-design.md)
// and nothing after the first line that fails is read. Exit code 0: sealed. 2: not sealed yet, or the journal has no
// row for the brief yet. 1: the brief or the journal does not check. 3: bad arguments or a failed read. It sends
// nothing, holds no key, reads no settings file and is never part of the live agent; the RPC URL is never printed.
import { realpathSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { basename } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { createPublicClient, getAddress, http, isHex, parseAbiItem, parseEventLogs, type Address, type Hex, type Log } from "viem";
import { base } from "viem/chains";
import { mandateVaultAbi } from "../src/abi/index.js";
import { rowHash } from "../src/ledger/journal.js";
import { GENESIS } from "../src/rationale/blob.js";
import { decodeExecuteInput } from "../src/rationale/calldata.js";
import { canon } from "../src/rationale/canon.js";
import { oneLine } from "../src/redact.js";

/** MaatInbox and MandateVault on Base mainnet, and the vault's deploy block (deployments/README.md). */
export const INBOX: Address = "0x6a3D27f2d8a5BC991Bf4511aAA698A5B2DCDf12a";
export const VAULT: Address = "0x3F956072d18ddD20d5eFb74e9CCabf8Deade699b";
export const VAULT_DEPLOY_BLOCK = 61_698_517n;
export const DEFAULT_RPC = "https://base-rpc.publicnode.com";
/** Blocks per eth_getLogs: the most base-rpc.publicnode.com answers. */
export const LOG_WINDOW = 50_000n;
/** Raw files of the agent-journal branch, and one line of a day file on GitHub (web/lib/chain/ledger.ts). */
export const JOURNAL_RAW_URL = "https://raw.githubusercontent.com/duongnq2798/maat/agent-journal/journal/";
export const journalRowUrl = (file: string, line: number) => `https://github.com/duongnq2798/maat/blob/agent-journal/journal/${encodeURIComponent(file)}#L${line}`;

const BRIEF_EVENT = parseAbiItem("event Brief(uint256 indexed id, address indexed from, string text)");
const ROW_HASH_RE = /^0x[0-9a-f]{64}$/;
const DAY_FILE_RE = /^\d{4}-\d{2}-\d{2}\.jsonl$/;
/** web/lib/chain/inbox.ts ROUND_RE and agent/src/rationale COMMIT_RE: anything else is not printed. */
const ROUND_RE = /^[0-9a-z][0-9a-z-]{0,63}$/;
const COMMIT_RE = /^(?:[0-9a-f]{40}(?:-dirty)?|unknown)$/;

/** The brief as its Brief log has it. */
export interface BriefRef {
  id: number;
  txHash: Hex;
  logIndex: number;
  blockNumber: bigint;
}

/** One vault Decision: its number among every Decision of the vault, oldest first, and the transaction that made it. */
export interface DecisionRead {
  n: number;
  txHash: Hex;
  blockNumber: bigint;
  logIndex: number;
  rationaleHash: Hex;
  /** The transaction's `to` and input; absent for a Decision older than the brief, whose transaction is not read. */
  tx?: { to: Address | null; input: Hex };
}

/** A published journal line that verified. */
export interface Row {
  file: string;
  line: number;
  hash: Hex;
  fields: Readonly<Record<string, unknown>>;
}

export interface Chain {
  rows: Row[];
  failure: { file: string; line: number; problem: string } | null;
}

/** Re-hashes published day files in order, as web/lib/chain/ledger.ts verifyJournal does; stops at the first failure. */
export function verifyDays(files: readonly { name: string; text: string }[]): Chain {
  const rows: Row[] = [];
  let prev: Hex = GENESIS;
  for (const { name, text } of files) {
    if (text === "") continue;
    const lines = text.split("\n");
    const last = lines.pop();
    for (const [i, line] of lines.entries()) {
      const fail = (problem: string): Chain => ({ rows, failure: { file: name, line: i + 1, problem } });
      let fields: Record<string, unknown>;
      try {
        const v: unknown = JSON.parse(line);
        if (v === null || typeof v !== "object" || Array.isArray(v)) return fail("the line is not a JSON object");
        fields = v as Record<string, unknown>;
      } catch {
        return fail("the line is not JSON");
      }
      let want: string;
      try {
        want = canon(fields);
      } catch {
        return fail("the line has no canonical form");
      }
      if (want !== line) return fail("the line is not in canonical form");
      if (typeof fields.hash !== "string" || !ROW_HASH_RE.test(fields.hash)) return fail("hash is missing or not a lowercase 32-byte hash");
      if (fields.prev !== prev) return fail("prev is not the hash of the line before it");
      if (rowHash(fields, prev) !== fields.hash) return fail("hash is not keccak256 of the line's other fields");
      rows.push({ file: name, line: i + 1, hash: fields.hash as Hex, fields });
      prev = fields.hash as Hex;
    }
    if (last !== "") return { rows, failure: { file: name, line: lines.length + 1, problem: "the line does not end with a line feed" } };
  }
  return { rows, failure: null };
}

export type Seal =
  | { state: "sealed"; by: DecisionRead; names: Row }
  | { state: "unsealed"; reason: string }
  | { state: "unknown"; reason: string };

export interface BriefProof {
  /** The journal row that answers the brief, or null when the verified journal has none. */
  row: Row | null;
  seal: Seal | null;
}

const oldestFirst = (a: DecisionRead, b: DecisionRead) => (a.blockNumber === b.blockNumber ? a.logIndex - b.logIndex : a.blockNumber < b.blockNumber ? -1 : 1);

/** web/lib/chain/ledger.ts anchorState: false when the Decision's journal row contradicts its blob or its `j`. */
function anchorBroken(d: DecisionRead, blob: string, j: Hex, rows: readonly Row[]): boolean {
  const at = rows.findIndex(
    (r) => (r.fields.kind === "sent" || r.fields.kind === "reconcile") && typeof r.fields.txHash === "string" && r.fields.txHash.toLowerCase() === d.txHash.toLowerCase(),
  );
  if (at < 0) return false;
  const jOk = j === GENESIS ? at === 0 : rows.slice(0, at).some((r) => r.hash === j);
  const blobOk = rows[at]!.fields.kind !== "sent" || rows[at]!.fields.blob === blob;
  return !(jOk && blobOk);
}

/**
 * The brief's journal row and its seal, by the rule /ask uses (web/lib/chain/ledger.ts sealOf): the oldest Decision
 * sent to the vault whose maat:v1 blob hashes to its onchain rationaleHash and whose `j` is the hash of the brief's row
 * or of a later verified row, unless that Decision's own journal row contradicts it. Each row's hash covers the row
 * before it, so a `j` at or after the brief's row commits to it as well.
 */
export function briefProof(brief: BriefRef, chain: Chain, decisions: readonly DecisionRead[], vault: Address = VAULT): BriefProof {
  const tx = brief.txHash.toLowerCase();
  const row =
    chain.rows.find((r) => r.fields.kind === "brief" && r.fields.briefId === brief.id && typeof r.fields.txHash === "string" && r.fields.txHash.toLowerCase() === tx && r.fields.logIndex === brief.logIndex) ??
    null;
  if (row === null) return { row, seal: null };
  const at = chain.rows.indexOf(row);
  const index = new Map(chain.rows.map((r, i) => [r.hash, i]));
  let unknown = 0;
  let unchecked = 0;
  for (const d of [...decisions].sort(oldestFirst)) {
    if (d.blockNumber < brief.blockNumber || d.tx === undefined) continue;
    const call = d.tx.to !== null && getAddress(d.tx.to) === getAddress(vault) ? decodeExecuteInput(d.tx.input) : null;
    if (call === null || call.status !== "v1" || call.blob === null || call.fields === undefined || call.blobHash?.toLowerCase() !== d.rationaleHash.toLowerCase()) {
      unchecked += 1;
      continue;
    }
    const j = call.fields.j as Hex;
    if (j === GENESIS) continue;
    const named = index.get(j);
    if (named === undefined) {
      unknown += 1;
      continue;
    }
    if (named < at || anchorBroken(d, call.blob, j, chain.rows)) continue;
    return { row, seal: { state: "sealed", by: d, names: chain.rows[named]! } };
  }
  if (unknown > 0) return { row, seal: { state: "unsealed", reason: "Not sealed yet: a newer Decision names a journal row this check has not verified yet." } };
  if (unchecked > 0) return { row, seal: { state: "unsealed", reason: "Not sealed yet: no Decision since this reply carries a blob that checks against its rationaleHash." } };
  return { row, seal: { state: "unsealed", reason: "Not sealed yet: no Decision since this reply." } };
}

const day = (file: string) => file.replace(/\.jsonl$/, "");
const short = (h: string) => `${h.slice(0, 6)}…${h.slice(-4)}`;

/** The proof line as /ask words it, then the full row hash and the links, one fact per line. */
export function proofLines(p: BriefProof): string[] {
  if (p.row === null) return ["No journal row for this brief yet: the agent has not read it, or the publisher has not caught up."];
  const f = p.row.fields;
  const round = typeof f.runId === "string" && ROUND_RE.test(f.runId) ? ` · round ${f.runId}` : "";
  const commit = typeof f.commit === "string" && COMMIT_RE.test(f.commit) ? `agent commit ${f.commit === "unknown" ? "unknown" : f.commit.slice(0, 7)}${f.commit.endsWith("-dirty") ? "-dirty" : ""}` : "no agent commit";
  const out = [`Journal ${day(p.row.file)} line ${p.row.line}${round} · row ${short(p.row.hash)} · ${commit}`, `  ${journalRowUrl(p.row.file, p.row.line)}`, `  row hash ${p.row.hash}`];
  const s = p.seal;
  if (s === null) return out;
  if (s.state !== "sealed") return [...out, s.reason];
  return [
    ...out,
    `Sealed onchain by Decision ${s.by.n} · its blob checks against its rationaleHash and names journal ${day(s.names.file)} line ${s.names.line}`,
    `  https://maatonbase.xyz/ledger/${s.by.n}`,
    `  https://basescan.org/tx/${s.by.txHash}`,
  ];
}

/** The reads main makes: viem's public client has each of them. */
export interface BriefClient {
  getBlockNumber(): Promise<bigint>;
  getTransactionReceipt(a: { hash: Hex }): Promise<{ status: "success" | "reverted"; blockNumber: bigint; logs: readonly Log[] }>;
  getTransaction(a: { hash: Hex }): Promise<{ to: Address | null; input: Hex }>;
  getLogs(a: { address: Address; event: unknown; fromBlock: bigint; toBlock: bigint }): Promise<readonly Log[]>;
}

class Usage extends Error {}

const DECISION_EVENT = mandateVaultAbi.find((x) => x.type === "event" && x.name === "Decision")!;

/** Every Decision of the vault, numbered oldest first, with the transaction of each one from `since` on. */
export async function readDecisions(client: BriefClient, vault: Address, since: bigint): Promise<DecisionRead[]> {
  const head = await client.getBlockNumber();
  const logs: Log[] = [];
  for (let from = VAULT_DEPLOY_BLOCK; from <= head; from += LOG_WINDOW) {
    const to = from + LOG_WINDOW - 1n < head ? from + LOG_WINDOW - 1n : head;
    logs.push(...(await client.getLogs({ address: vault, event: DECISION_EVENT, fromBlock: from, toBlock: to })));
  }
  const parsed = parseEventLogs({ abi: mandateVaultAbi, eventName: "Decision", logs, strict: true })
    .filter((l) => getAddress(l.address) === getAddress(vault))
    .map((l) => ({ txHash: l.transactionHash!, blockNumber: l.blockNumber!, logIndex: l.logIndex!, rationaleHash: l.args.rationaleHash as Hex }))
    .sort((a, b) => (a.blockNumber === b.blockNumber ? a.logIndex - b.logIndex : a.blockNumber < b.blockNumber ? -1 : 1));
  return Promise.all(
    parsed.map(async (d, i) => ({ ...d, n: i + 1, ...(d.blockNumber >= since ? { tx: await client.getTransaction({ hash: d.txHash }) } : {}) })),
  );
}

/** journal/index.json and its day files from the agent-journal branch. */
async function fetchDays(get: typeof fetch): Promise<{ name: string; text: string }[]> {
  const index = await get(`${JOURNAL_RAW_URL}index.json`);
  if (!index.ok) throw new Usage(`GitHub answered HTTP ${index.status} for journal/index.json`);
  const { days } = (await index.json()) as { days?: unknown };
  if (!Array.isArray(days)) throw new Usage("journal/index.json lists no days");
  // A day is listed as "2026-11-27" or "2026-11-27.jsonl" (web/lib/chain/ledger.ts dayFile reads both).
  const names = days.map((d) => (typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) ? `${d}.jsonl` : String(d)));
  const bad = names.find((n) => !DAY_FILE_RE.test(n));
  if (bad !== undefined) throw new Usage(`journal/index.json lists ${JSON.stringify(bad)}, which is not a day`);
  return Promise.all(
    names.map(async (name) => {
      const r = await get(`${JOURNAL_RAW_URL}${name}`);
      if (!r.ok) throw new Usage(`GitHub answered HTTP ${r.status} for journal/${name}`);
      return { name, text: await r.text() };
    }),
  );
}

const rpcClient = (url: string): BriefClient => createPublicClient({ chain: base, transport: http(url) }) as unknown as BriefClient;

export async function main(
  argv: readonly string[],
  o: { out?: (s: string) => void; err?: (s: string) => void; client?: (url: string) => BriefClient; fetch?: typeof fetch } = {},
): Promise<number> {
  const out = o.out ?? console.log;
  const err = o.err ?? console.error;
  try {
    let values: { tx?: string; rpc?: string; journal?: string[] };
    try {
      ({ values } = parseArgs({ args: [...argv], options: { tx: { type: "string" }, rpc: { type: "string" }, journal: { type: "string", multiple: true } } }));
    } catch (e) {
      throw new Usage(oneLine(e));
    }
    if (values.tx === undefined) throw new Usage("give --tx <the brief's transaction hash>");
    if (!isHex(values.tx, { strict: true }) || values.tx.length !== 66) throw new Usage("--tx is not a 32-byte hash");
    const txHash = values.tx as Hex;
    const client = (o.client ?? rpcClient)(values.rpc ?? DEFAULT_RPC);
    let brief: BriefRef;
    let decisions: DecisionRead[];
    try {
      const receipt = await client.getTransactionReceipt({ hash: txHash });
      if (receipt.status !== "success") {
        out(`${txHash} reverted: no brief was recorded.`);
        return 1;
      }
      const log = parseEventLogs({ abi: [BRIEF_EVENT], logs: receipt.logs as Log[], strict: true }).find((l) => getAddress(l.address) === INBOX);
      if (!log) {
        out(`${txHash} holds no Brief log of MaatInbox ${INBOX}.`);
        return 1;
      }
      brief = { id: Number(log.args.id), txHash, logIndex: log.logIndex!, blockNumber: receipt.blockNumber };
      decisions = await readDecisions(client, VAULT, brief.blockNumber);
    } catch (e) {
      if (e instanceof Usage) throw e;
      throw new Usage(`the RPC read failed: ${oneLine(e)}`);
    }
    let days: { name: string; text: string }[];
    if (values.journal !== undefined) {
      days = await Promise.all(
        values.journal.map(async (path) => {
          try {
            return { name: basename(path), text: await readFile(path, "utf8") };
          } catch (e) {
            throw new Usage(`cannot read --journal ${path}: ${oneLine(e)}`);
          }
        }),
      );
    } else {
      try {
        days = await fetchDays(o.fetch ?? fetch);
      } catch (e) {
        if (e instanceof Usage) throw e;
        throw new Usage(`the journal read failed: ${oneLine(e)}`);
      }
    }
    const chain = verifyDays(days);
    out(`Brief #${brief.id}, block ${brief.blockNumber}, tx ${txHash}`);
    if (chain.failure) out(`Journal checked up to ${chain.failure.file} line ${chain.failure.line}, which fails: ${chain.failure.problem}.`);
    const proof = briefProof(brief, chain, decisions);
    for (const line of proofLines(proof)) out(line);
    if (proof.row === null) return chain.failure ? 1 : 2;
    return proof.seal?.state === "sealed" ? 0 : 2;
  } catch (e) {
    if (!(e instanceof Usage)) throw e;
    err(`verify-brief: ${e.message}`);
    return 3;
  }
}

function invokedDirectly(): boolean {
  const entry = process.argv[1];
  if (entry === undefined) return false;
  try {
    return realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (invokedDirectly()) process.exitCode = await main(process.argv.slice(2));
