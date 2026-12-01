import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { decodeEventLog, getAddress, type Hash, type Hex } from "viem";
import { inboxAbi } from "@/lib/chain/inbox";
import { createLedgerClient, DEFAULT_RPCS } from "@/lib/chain/rpc";
import type { Captures } from "./model";
import { capChange, checkTimestampCommand, decisionOf, deploymentsOf, filmExpect, firstSell, REPO_ROOT, stampTable, verifyCommand, VERIFY_SCRIPT } from "./sources";

// The generator's live side (npm run banner): keyless reads of Base mainnet over the ledger's public RPCs, and the
// repository's own read-only scripts run as a stranger would run them. Nothing here signs or sends; no key is read.
// lib/banner/model.ts compares every value with its committed source and stops on any difference.

/** The RPC the docs run verify.mjs and check-timestamp.mjs against. It never appears on a banner. */
const SCRIPT_RPC = "https://mainnet.base.org";
/** The journal day the brief's reply is in, and the brief it answers. */
const BRIEF_DAY = "2026-11-29.jsonl";
const BRIEF_ID = 1;

/** The vault's per-token settings: its fourth field is the stock's weight cap in basis points. */
const TOKEN_CONFIG_ABI = [
  {
    type: "function",
    name: "tokenConfig",
    stateMutability: "view",
    inputs: [{ name: "token", type: "address" }],
    outputs: [
      { name: "allowed", type: "bool" },
      { name: "feed", type: "address" },
      { name: "pool", type: "address" },
      { name: "maxWeightBps", type: "uint16" },
    ],
  },
] as const;

type LedgerClient = ReturnType<typeof createLedgerClient>;

/**
 * The agent's first sell as Base gives it: the tx (sender and input), its receipt and the vault's Decision log in it,
 * its block's time, and the vault's cap for the sold stock at the cap change's block - 1, at its block and at the
 * sell's block - 1, with the cap change block's time. lib/banner/model.ts compares each with the committed record.
 */
export async function readSell(client: LedgerClient): Promise<Captures["reads"]["sell"]> {
  const d = firstSell();
  const caps = capChange();
  const vault = getAddress(deploymentsOf().vault.address);
  const [tx, receipt] = await Promise.all([client.getTransaction({ hash: d.txHash }), client.getTransactionReceipt({ hash: d.txHash })]);
  const log = receipt.logs.find((l) => l.address.toLowerCase() === vault.toLowerCase() && l.logIndex === d.logIndex);
  if (!log) throw new Error(`${d.txHash} holds no vault log at index ${d.logIndex}`);
  const block = await client.getBlock({ blockNumber: receipt.blockNumber });
  const capAt = async (blockNumber: number) => {
    const r = await client.readContract({ address: vault, abi: TOKEN_CONFIG_ABI, functionName: "tokenConfig", args: [getAddress(d.token)], blockNumber: BigInt(blockNumber) });
    return Number(r[3]);
  };
  const before = await capAt(caps.block - 1);
  const after = await capAt(caps.block);
  const atSell = await capAt(d.blockNumber - 1);
  const capBlock = await client.getBlock({ blockNumber: BigInt(caps.block) });
  return {
    txHash: receipt.transactionHash.toLowerCase(),
    status: receipt.status,
    blockNumber: Number(receipt.blockNumber),
    gasUsed: Number(receipt.gasUsed),
    blockTime: Number(block.timestamp),
    from: tx.from.toLowerCase(),
    input: tx.input.toLowerCase(),
    log: { logIndex: log.logIndex ?? -1, topics: log.topics.map((t) => t.toLowerCase()), data: log.data.toLowerCase() },
    cap: { before, after, atSell, blockTime: Number(capBlock.timestamp) },
  };
}

/** verify.mjs on the agent's first sell, as a stranger runs it with no journal (the agent's chain spans several day files). */
export function verifySell(): { args: string[]; stdout: string; exit: number } {
  const tx = firstSell().txHash;
  const r = run(VERIFY_SCRIPT, ["--tx", tx, "--rpc", SCRIPT_RPC]);
  return { args: ["--tx", tx, "--rpc", "<url>"], stdout: r.stdout, exit: r.exit };
}

const EAS_ABI = [
  { type: "function", name: "getTimestamp", stateMutability: "view", inputs: [{ name: "data", type: "bytes32" }], outputs: [{ name: "", type: "uint64" }] },
] as const;

const git = (...args: string[]) => execFileSync("git", ["-C", REPO_ROOT, ...args], { encoding: "utf8", maxBuffer: 1 << 26 });

/** A keyless RPC under load can take minutes for recount.mjs's full log scan from the deploy block. */
const RUN_TIMEOUT_MS = 360_000;

function run(script: string, args: string[]): { stdout: string; exit: number } {
  const r = spawnSync(process.execPath, [join(REPO_ROOT, script), ...args], { cwd: REPO_ROOT, encoding: "utf8", timeout: RUN_TIMEOUT_MS });
  if (r.error) throw r.error;
  return { stdout: r.stdout, exit: r.status ?? -1 };
}

/** Reads and runs everything the banners print that is not committed. Throws on any failed read. */
export async function captureLive(log: (line: string) => void = () => {}): Promise<Captures> {
  const client = createLedgerClient(DEFAULT_RPCS);
  const at = new Date().toISOString();
  const head = Number(await client.getBlockNumber());
  log(`head block ${head}`);

  // The Thanksgiving Decision's receipt and block.
  const thanks = decisionOf(filmExpect("thanksgiving").hash);
  const receipt = await client.getTransactionReceipt({ hash: thanks.txHash });
  const block = await client.getBlock({ blockNumber: receipt.blockNumber });

  // Brief #1: its tx is the one the journal's reply row names; its log is read and decoded here.
  const journalText = git("show", "origin/agent-journal:journal/2026-11-27.jsonl");
  const briefDay = git("show", `origin/agent-journal:journal/${BRIEF_DAY}`).split("\n");
  const lineIdx = briefDay.findIndex((l) => l.includes(`"briefId":${BRIEF_ID},`) && l.includes(`"kind":"brief"`));
  if (lineIdx < 0) throw new Error(`origin/agent-journal ${BRIEF_DAY} has no reply to brief #${BRIEF_ID}`);
  const briefRowText = briefDay[lineIdx]!;
  const briefTx = (JSON.parse(briefRowText) as { txHash: Hash }).txHash;
  const inbox = deploymentsOf().inbox;
  const bReceipt = await client.getTransactionReceipt({ hash: briefTx });
  const bLog = bReceipt.logs.find((l) => l.address.toLowerCase() === inbox.address.toLowerCase());
  if (!bLog) throw new Error(`${briefTx} holds no log of MaatInbox`);
  const decoded = decodeEventLog({ abi: [inboxAbi[3]], topics: bLog.topics as [Hex, ...Hex[]], data: bLog.data, strict: true });
  const args = decoded.args as { id: bigint; from: string; text: string };
  const bBlock = await client.getBlock({ blockNumber: bReceipt.blockNumber });

  // The prereg stamp: getTimestamp of the README's hash, the tx and its block.
  const t = stampTable();
  const sReceipt = await client.getTransactionReceipt({ hash: t.tx });
  const sTx = await client.getTransaction({ hash: t.tx });
  const sBlock = await client.getBlock({ blockNumber: sReceipt.blockNumber });
  const stamped = await client.readContract({ address: getAddress(t.eas), abi: EAS_ABI, functionName: "getTimestamp", args: [`0x${t.sha256}`] });

  // The scripts, run as the docs run them. verify.mjs reads the journal day from a file named as the branch names it.
  const dir = mkdtempSync(join(tmpdir(), "maat-banner-"));
  let verify: { stdout: string; exit: number };
  const cmd = verifyCommand();
  try {
    writeFileSync(join(dir, cmd.journal), journalText);
    verify = run(VERIFY_SCRIPT, ["--tx", cmd.tx, "--rpc", SCRIPT_RPC, "--journal", join(dir, cmd.journal)]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  log(`verify.mjs exit ${verify.exit}`);
  const ct = checkTimestampCommand();
  const checkTimestamp = run("ops/evals/check-timestamp.mjs", [ct.file, ct.commit, "--tx", ct.tx]);
  log(`check-timestamp.mjs exit ${checkTimestamp.exit}`);
  const sellRun = verifySell();
  log(`verify.mjs on the first sell exit ${sellRun.exit}`);
  const sell = await readSell(client);
  log(`first sell ${sell.txHash} read, block ${sell.blockNumber}`);
  const recountText = run("scripts/recount.mjs", ["--to-block", String(head)]);
  const recountCsv = run("scripts/recount.mjs", ["--to-block", String(head), "--csv"]);
  log(`recount.mjs exit ${recountText.exit} / ${recountCsv.exit}, to block ${head}`);

  return {
    at,
    verify: { args: ["--tx", cmd.tx, "--rpc", "<url>", "--journal", cmd.journal], stdout: verify.stdout, exit: verify.exit },
    verifySell: sellRun,
    checkTimestamp: { args: [ct.file, ct.commit, "--tx", ct.tx], stdout: checkTimestamp.stdout, exit: checkTimestamp.exit },
    recount: { toBlock: head, stdout: recountText.stdout, csv: recountCsv.stdout, exit: recountText.exit === 0 && recountCsv.exit === 0 ? 0 : Math.max(recountText.exit, recountCsv.exit) },
    journalDay: { name: cmd.journal, text: journalText },
    briefRow: { file: BRIEF_DAY, line: lineIdx + 1, text: briefRowText },
    reads: {
      head,
      decisionReceipt: { txHash: receipt.transactionHash.toLowerCase(), status: receipt.status, blockNumber: Number(receipt.blockNumber), gasUsed: Number(receipt.gasUsed), blockTime: Number(block.timestamp) },
      brief: {
        txHash: briefTx.toLowerCase(),
        blockNumber: Number(bReceipt.blockNumber),
        logIndex: bLog.logIndex ?? -1,
        id: Number(args.id),
        from: getAddress(args.from),
        text: args.text,
        blockTime: Number(bBlock.timestamp),
      },
      stamp: { txHash: t.tx, blockNumber: Number(sReceipt.blockNumber), blockTime: Number(sBlock.timestamp), from: getAddress(sTx.from), to: getAddress(sTx.to!), getTimestamp: Number(stamped) },
      sell,
    },
  };
}

/** sha256 of prereg.json as git holds it at the README's commit, and that commit's time: the local generator checks both. */
export function gitStampCheck(): { sha256: string; committedAt: number } {
  const t = stampTable();
  const bytes = execFileSync("git", ["-C", REPO_ROOT, "show", `${t.commit}:docs/security/fork-evals/${t.file}`], { maxBuffer: 1 << 26 });
  return { sha256: createHash("sha256").update(bytes).digest("hex"), committedAt: Number(git("log", "-1", "--format=%ct", t.commit).trim()) };
}
