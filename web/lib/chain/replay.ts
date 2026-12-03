import { getAddress, type Address, type Hash, type Hex } from "viem";
import { CHECK_LABELS, type CheckMark } from "@/content/engine";
import { numberWord } from "@/content/format";
import { REASON_LABEL, type ReasonCode } from "@/content/reasons";
import { byOwnList, notATrade } from "@/lib/live/action-checks";
import { ACTION_CHECKS, type OtherAction } from "@/lib/live/action-checks-table";
import { isTrade, weighMarks } from "@/lib/live/weigh";
import type { CachedLog } from "./cache";
import { decodeVaultLogs, type DecisionEvent } from "./events";
import { claudeWrote, decodeExecuteInput, EXECUTE_BYTES, type BlobV1, type ExecuteCall } from "./rationale";

/**
 * "Replay this Decision" (redesign "One Balance", X1; WOW plan V2): one Decision told again, step by step, from the bytes
 * Base gives the browser when the visitor asks for it. Nothing here is recorded or typed by hand: the transaction's
 * input comes from eth_getTransactionByHash, the Decision log and the receipt's status from eth_getTransactionReceipt,
 * and keccak256 runs on the blob's bytes in the browser (lib/chain/rationale.ts decodeExecuteInput).
 */

/** The two reads a replay makes; a viem PublicClient satisfies it, and tests pass a fake. */
export interface ReplayClient {
  getTransaction(args: { hash: Hash }): Promise<{ input: Hex; to: Address | null; blockNumber: bigint | null }>;
  getTransactionReceipt(args: { hash: Hash }): Promise<{
    status: "success" | "reverted";
    blockNumber: bigint;
    logs: readonly { address: Address; topics: readonly Hex[]; data: Hex; logIndex: number | null; blockNumber: bigint | null; transactionHash: Hash | null }[];
  }>;
}

/** How the bytes of the input split (spec 2026-11-25 maat:v1 blob, section 1): the intent, the blob, the suffix. */
export interface InputSplit {
  /** execute(Intent): the selector and seven words, 228 bytes. */
  intent: number;
  /** The bytes between the intent and the suffix: a maat:v1 blob, or bytes that are not one. */
  blob: number;
  /** The ERC-8021 suffix: its codes, their length, the schema id and the 16-byte marker. */
  suffix: number;
}

/** What the blob's keccak256, computed now, says against the rationaleHash the vault logged. */
export type HashCheck = "match" | "mismatch" | "none";

export interface Replay {
  txHash: Hash;
  /** The transaction's block, from its receipt. */
  block: bigint;
  /** The receipt's status: Basescan's "Success" is "success". */
  status: "success" | "reverted";
  /** The input as Base gave it. */
  input: Hex;
  /** The input's length in bytes. */
  bytes: number;
  /** The input split as a direct execute call, or null when it is not one (then it carries no blob the page reads). */
  call: ExecuteCall | null;
  split: InputSplit | null;
  /** The vault's Decision log in this transaction, or null when the receipt holds none. */
  decision: DecisionEvent | null;
  /** keccak256 of the blob's bytes, computed in this browser; null when there are none. */
  blobHash: Hash | null;
  check: HashCheck;
  /** The nine ticks, as the vault's checks met this Decision (lib/live/weigh.ts weighMarks). */
  marks: CheckMark[];
}

/** The blob's length in bytes, from what decodeExecuteInput found between the intent and the suffix. */
function blobBytes(call: ExecuteCall): number {
  switch (call.blob.status) {
    case "none":
      return 0;
    case "v1":
      // A valid blob is printable ASCII only, so its text is one character per byte.
      return call.blob.text.length;
    default:
      return call.blob.bytes;
  }
}

/** The vault's Decision logs in the receipt, in log order; another contract's logs are never read as one. */
function vaultDecisions(txHash: Hash, receipt: Awaited<ReturnType<ReplayClient["getTransactionReceipt"]>>, vault: Address): DecisionEvent[] {
  const own: CachedLog[] = receipt.logs
    .filter((l) => getAddress(l.address) === getAddress(vault))
    .map((l) => ({
      blockNumber: (l.blockNumber ?? receipt.blockNumber).toString(),
      logIndex: l.logIndex ?? 0,
      transactionHash: txHash,
      topics: [...l.topics],
      data: l.data,
    }));
  return decodeVaultLogs(own).filter((e): e is DecisionEvent => e.name === "Decision");
}

/**
 * The replay of one Decision from its transaction and receipt as Base gave them: the vault's Decision log (at
 * `logIndex` when the caller names the row, else the receipt's first), the input split, and the blob's hash against the
 * logged rationaleHash. Throws when the receipt holds no Decision of `vault`: there is nothing to replay.
 */
export function replayOf(
  txHash: Hash,
  tx: Awaited<ReturnType<ReplayClient["getTransaction"]>>,
  receipt: Awaited<ReturnType<ReplayClient["getTransactionReceipt"]>>,
  vault: Address,
  logIndex?: number,
): Replay {
  const decisions = vaultDecisions(txHash, receipt, vault);
  const decision = (logIndex === undefined ? decisions[0] : decisions.find((d) => d.logIndex === logIndex)) ?? null;
  if (!decision) throw new Error(`the receipt of ${txHash} holds no Decision log of the vault ${vault}`);
  const bytes = (tx.input.length - 2) / 2;
  const call = decodeExecuteInput(tx.input);
  const blob = call ? blobBytes(call) : 0;
  const split = call ? { intent: EXECUTE_BYTES, blob, suffix: bytes - EXECUTE_BYTES - blob } : null;
  const blobHash = call?.blobHash ?? null;
  const check: HashCheck = blobHash === null ? "none" : blobHash.toLowerCase() === decision.rationaleHash.toLowerCase() ? "match" : "mismatch";
  const reason: ReasonCode = decision.reason;
  return {
    txHash,
    block: receipt.blockNumber,
    status: receipt.status,
    input: tx.input,
    bytes,
    call,
    split,
    decision,
    blobHash,
    check,
    marks: weighMarks(reason, isTrade(decision.action)),
  };
}

/**
 * One replay per Decision `vault` logged in the transaction, in log order: a transaction that logged two Decisions
 * replays both, in one dialog, from the same two answers. Throws when the receipt holds no Decision of `vault`.
 */
export function replaysOf(
  txHash: Hash,
  tx: Awaited<ReturnType<ReplayClient["getTransaction"]>>,
  receipt: Awaited<ReturnType<ReplayClient["getTransactionReceipt"]>>,
  vault: Address,
): Replay[] {
  const decisions = vaultDecisions(txHash, receipt, vault);
  if (decisions.length === 0) return [replayOf(txHash, tx, receipt, vault)];
  return decisions.map((d) => replayOf(txHash, tx, receipt, vault, d.logIndex));
}

/** Reads the transaction and its receipt from Base now, both at once, and builds the replay. */
export async function readReplay(client: ReplayClient, txHash: Hash, vault: Address, logIndex?: number): Promise<Replay> {
  const [tx, receipt] = await Promise.all([client.getTransaction({ hash: txHash }), client.getTransactionReceipt({ hash: txHash })]);
  return replayOf(txHash, tx, receipt, vault, logIndex);
}

/** Reads the transaction and its receipt from Base now, both at once, and builds the replay of each of its Decisions. */
export async function readReplays(client: ReplayClient, txHash: Hash, vault: Address): Promise<Replay[]> {
  const [tx, receipt] = await Promise.all([client.getTransaction({ hash: txHash }), client.getTransactionReceipt({ hash: txHash })]);
  return replaysOf(txHash, tx, receipt, vault);
}

/** What the plate says above every replay, as V1's says PREVIEW: never a new Decision, every byte read now. */
export const REPLAY_PLATE = "REPLAY · read from Base at view time · not a new Decision";

/**
 * The line under the blob step's `t`: who wrote it, said only where the blob says so. A blob that does not hash to the
 * logged rationaleHash names no writer; a probe's or a bill's note is the code's; a template the agent's code wrote for a
 * round that read MaatInbox briefs (`q`, or OWN_TEXT_RE) names its model for the round, never as the writer of `t`. Only
 * Claude's own sentence (claudeWrote) reads "written by", the same test that gives it Claude's look.
 */
export function blobCaption(f: Pick<BlobV1, "k" | "m" | "q" | "t">, check: HashCheck): string {
  if (check === "mismatch")
    return "t, as this input carries it: it does not hash to the logged rationaleHash (step 03), so it is not the text the vault committed to, and this page names no writer for it.";
  if (f.k === "probe") return "t, a probe's note (k is probe): a fixed-time check, written by no model.";
  if (f.k === "bill") return "t, a compute bill's note (k is bill), written by code, not by a model.";
  if (claudeWrote(f)) return `t, the sentence, written by ${f.m}.`;
  return "t, a template the agent's code wrote for a round that read MaatInbox briefs: not Claude's words.";
}

/** The steps of a replay, in the order the page shows them. */
export const REPLAY_STEPS = ["input", "blob", "hash", "checks", "stamp", "basescan"] as const;
export type ReplayStep = (typeof REPLAY_STEPS)[number];

/** "01-03": a run of check numbers, two digits each as the Balance's ticks count them. */
export function checkRun(from: number, to: number): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return from === to ? two(from) : `${two(from)}-${two(to)}`;
}

/** A 32-byte hash in groups of four after its 0x, as the Decision pages draw one, so two hashes compare by group. */
export function groupsOf(hash: string): string[] {
  return hash.slice(2).match(/.{1,4}/g) ?? [];
}

/** "08 Within size limits" for one check, "01-03" for a run, "01-02 and 04-06" for two: checks of the nine, by number. */
export function checkList(checks: readonly number[]): string {
  const [only] = checks;
  if (checks.length === 1 && only !== undefined) return `${checkRun(only, only)} ${CHECK_LABELS[only - 1]}`;
  const runs: [number, number][] = [];
  for (const n of checks) {
    const last = runs.at(-1);
    if (last && n === last[1] + 1) last[1] = n;
    else runs.push([n, n]);
  }
  const words = runs.map(([from, to]) => checkRun(from, to));
  return words.length > 1 ? `${words.slice(0, -1).join(", ")} and ${words.at(-1)}` : (words[0] ?? "");
}

/**
 * An allowed payment or credit action's verdict: every check on its own list passed. Never "All checks passed" under a
 * step titled with the nine, where it would read as all nine passing for an action that shares some or none of them.
 */
export const LIST_PASSED = "every check on its list passed";

/**
 * The ticks in words, one part each: "01-03 passed", "04 NYSE is open: failed", "05-09 not reached". A trade the vault
 * refused outside the checks says so after the checks it ran or did not reach, so a trade refused before its first
 * check never reads as one that runs none of them. An action other than a trade lights no tick, and its parts say
 * which of the nine its own list shares with a trade (lib/live/action-checks-table.ts ACTION_CHECKS), then its verdict
 * on that list (LIST_PASSED, or the refusal's label).
 */
export function checksLine(r: Pick<Replay, "decision" | "marks">): string[] {
  const n = r.marks.length;
  const d = r.decision!;
  if (!isTrade(d.action)) {
    const { always, withDebt } = ACTION_CHECKS[d.action as OtherAction];
    const shares =
      always.length === 0
        ? `which shares none of the ${numberWord(n).toLowerCase()}`
        : `which shares ${checkList(always)} with a trade${withDebt ? `, and ${checkList(withDebt)} while debt is open` : ""}`;
    return [notATrade(d.action), `${byOwnList("it")}, ${shares}`, d.reason === "OK" ? LIST_PASSED : `refused: ${REASON_LABEL[d.reason]}`];
  }
  const passed = r.marks.filter((m) => m === "PASS").length;
  const fail = r.marks.indexOf("FAIL");
  const parts: string[] = [];
  if (passed > 0) parts.push(`${checkRun(1, passed)} passed`);
  if (fail >= 0) parts.push(`${checkRun(fail + 1, fail + 1)} ${CHECK_LABELS[fail]}: failed`);
  const reached = fail >= 0 ? fail + 1 : passed;
  if (reached < n) parts.push(`${checkRun(reached + 1, n)} not reached`);
  if (fail < 0 && d.reason !== "OK") parts.push(`refused outside the checks: ${REASON_LABEL[d.reason]}`);
  return parts;
}
