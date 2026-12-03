import { formatUnits, getAddress, type Hash } from "viem";
import addresses from "./generated/base-addresses.json" with { type: "json" };
import { tickerCompany, USDC_DECIMALS } from "@/content/b20-nav";
import type { RecordedLog } from "@/content/facts";
import { DECISION_ORDER, decisionPath } from "@/content/decision-numbers";
import { RECORDED_CALLDATA } from "@/content/recorded-calldata";
import { RECORDED_DECIMALS } from "@/content/recorded-decisions";
import { decodeVaultLogs } from "@/lib/chain/events";
import { amountInUsdc, decisionIntent, toMainnetDecisions, type MainnetDecision, type SenderLabel } from "@/lib/chain/ledger";
import { claudeWrote, decodeExecuteInput } from "@/lib/chain/rationale";

/**
 * One page per Decision this build records, /ledger/<n> (app/(site)/ledger/[n]/page.tsx), each with its own link
 * preview (app/og/ledger/[n]/route.ts). Everything on a page comes from the committed record: the Decision's log, block
 * time, gas and sender (content/recorded-decisions.ts) and its calldata (content/recorded-calldata.ts). A page never
 * reads Base, so it says it is recorded and links the transaction on Basescan to check it there.
 */
export interface DecisionPage {
  /** The page's number: the Decision's place among the recorded ones, oldest first by block, then by log index. */
  n: number;
  log: RecordedLog;
  /** The Decision as /ledger's rows draw it: verdict, reason, action, token, amount and time. */
  row: MainnetDecision;
  /**
   * The Decision's `amount` exactly, where the heading rounds it: the units its log carries, the decimals they count
   * (USDC's for an amount in USDC, else the token's own, as the record holds them), and the figure they make with its
   * unit, "0.00385131 AAPLc" or "4.637004 USDC".
   */
  amount: { units: bigint; decimals: number; text: string };
  /** Who sent it, as the record labels it (lib/chain/ledger.ts senderLabel). */
  sender: SenderLabel;
  /**
   * Claude's sentence: the `t` of the maat:v1 blob the calldata carries, with the model the blob names as its writer.
   * Null when the calldata carries none, or when the agent's code wrote the text (lib/chain/rationale.ts claudeWrote):
   * a Decision the owner sent by hand has no blob, a probe's blob is written by no model (its `k` is "probe"), and a
   * compute bill's or a brief round's text is a template, even when the blob names the model of its round.
   */
  claude: { text: string; model: string } | null;
  /**
   * A probe's note: the `t` of the maat:v1 blob whose `k` is "probe", the team's fixed-time check, in its own words
   * ("PROBE v1, not a Claude proposal. ..."). Null for every other Decision.
   */
  probe: string | null;
  /**
   * A compute bill's note: the `t` of the maat:v1 blob whose `k` is "bill", which the agent's code writes for its own
   * Claude API usage ("Compute bill: $1.002822 of Claude API usage unpaid as of UTC day 20788"), never a model. Null for
   * every other Decision, a PAY_EXPENSE with no such blob included.
   */
  bill: string | null;
}

const USDC = getAddress(addresses.find((a) => a.name === "USDC")!.value);

/** The recorded logs in page order (content/decision-numbers.ts). */
const ORDERED = DECISION_ORDER;

function blobOf(txHash: Hash) {
  const tx = RECORDED_CALLDATA[txHash];
  const call = tx ? decodeExecuteInput(tx.input) : null;
  return call?.blob.status === "v1" ? call.blob.fields : null;
}

function claudeOf(txHash: Hash): DecisionPage["claude"] {
  const f = blobOf(txHash);
  if (!f || f.m === undefined || !claudeWrote(f)) return null;
  return { text: f.t, model: f.m };
}

function probeOf(txHash: Hash): DecisionPage["probe"] {
  const f = blobOf(txHash);
  return f?.k === "probe" ? f.t : null;
}

function billOf(txHash: Hash, row: MainnetDecision): DecisionPage["bill"] {
  const f = blobOf(txHash);
  return row.action === "PAY_EXPENSE" && f?.k === "bill" ? f.t : null;
}

const ROWS = toMainnetDecisions(
  decodeVaultLogs(ORDERED.map((l) => ({ blockNumber: l.blockNumber, logIndex: l.logIndex, transactionHash: l.transactionHash, topics: [...l.topics], data: l.data }))),
  {
    blockTimes: Object.fromEntries(ORDERED.map((l) => [l.blockNumber, l.blockTime])),
    gasUsed: Object.fromEntries(ORDERED.map((l) => [l.transactionHash.toLowerCase(), l.gasUsed])),
    decimals: RECORDED_DECIMALS,
    usdc: USDC,
  },
);

function amountOf(row: MainnetDecision): DecisionPage["amount"] {
  const usdc = amountInUsdc(row.action);
  const decimals = usdc ? USDC_DECIMALS : RECORDED_DECIMALS[row.token.toLowerCase()];
  if (decimals === undefined) throw new Error(`content/decision-pages.ts: the record holds no decimals for ${row.token}`);
  return { units: row.amount, decimals, text: `${formatUnits(row.amount, decimals)} ${usdc ? "USDC" : row.symbol}` };
}

/** Every page, n = 1 first. */
export const DECISION_PAGES: readonly DecisionPage[] = ORDERED.map((log, i) => {
  const row = ROWS.find((r) => r.txHash.toLowerCase() === log.transactionHash.toLowerCase() && r.key.endsWith(`:${log.logIndex}`));
  if (!row) throw new Error(`content/decision-pages.ts: the recorded log ${log.transactionHash}:${log.logIndex} is no Decision`);
  const { transactionHash: tx } = log;
  return { n: i + 1, log, row, amount: amountOf(row), sender: log.sender, claude: claudeOf(tx), probe: probeOf(tx), bill: billOf(tx, row) };
});

/** The page of Decision `n`, or undefined when the build records no such Decision. */
export function decisionPage(n: number): DecisionPage | undefined {
  return DECISION_PAGES[n - 1];
}

export { decisionNumber, decisionPath } from "@/content/decision-numbers";

/**
 * "BUY GOOGLc $11.50": the Decision alone, as its card draws it under the verdict's badge. An amount in the stock's own
 * units already names it, so a sell reads "SELL 0.0039 AAPLc", as the landing's card line does (intentText) and every
 * other surface (lib/chain/ledger.ts decisionIntent). A compute bill reads by its name, "Compute bill $1.00", as the
 * landing names it (content/bill.ts), never as a trade.
 */
export const decisionLine = (p: DecisionPage) => (p.bill !== null ? `Compute bill ${p.row.amountLabel}` : decisionIntent(p.row, " ", " "));

/**
 * "Refused: BUY GOOGLc (Alphabet) $4.68": the page's h1 and the start of its title, with the stock's company after its
 * ticker (story plan of 2026-12-03, P0-4). A compute bill the vault allowed is "Paid", as the landing's card says of
 * it, never "Allowed", which reads as a trade.
 */
export const decisionHeading = (p: DecisionPage) => {
  const line = decisionLine(p);
  const named = p.bill === null ? line.split(` ${p.row.symbol}`).join(` ${tickerCompany(p.row.symbol)}`) : line;
  return `${p.row.allowed ? (p.bill !== null ? "Paid" : "Allowed") : "Refused"}: ${named}`;
};

/** A page's card as its metadata names it, under /og as the other cards are (app/og/ledger/[n]/route.ts draws it). */
export function decisionOgImage(p: DecisionPage) {
  return {
    url: `/og${decisionPath(p.n)}.png`,
    type: "image/png",
    width: 1200,
    height: 630,
    alt: `Maat's mark and Recorded Decision ${p.n}, ${decisionHeading(p)}, with its reason code ${p.row.reason}, its sender ${p.sender}${p.probe ? " (a fixed-time check, not a Claude proposal)" : ""}, its block and time, and its transaction hash.`,
  };
}

/** A transaction hash in groups of four after its 0x, as the page and its card draw it so two hashes compare by group. */
export function hashGroups(hash: string): string[] {
  return hash.slice(2).match(/.{1,4}/g) ?? [];
}
