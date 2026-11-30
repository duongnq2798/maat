import { getAddress } from "viem";
import addresses from "@/content/generated/base-addresses.json";
import { MAINNET_DECISIONS, RECORDED_DECIMALS } from "@/content/recorded-decisions";
import { decodeVaultLogs } from "@/lib/chain/events";
import { summarize, toMainnetDecisions, type MainnetDecision, type SenderLabel, type Summary } from "@/lib/chain/ledger";

// The Decisions this build records (content/recorded-decisions.ts), as /ledger's rows: what the page shows, marked as
// recorded, when Base cannot be read, and the shape its placeholders take while Base is read. Nothing here is a read of
// Base: every time, gas, sender and stock decimals is the one the record holds.

const USDC = getAddress(addresses.find((a) => a.name === "USDC")!.value);
const LOGS = MAINNET_DECISIONS.value;
const blockTimes = Object.fromEntries(LOGS.map((l) => [l.blockNumber, l.blockTime]));
const gasUsed = Object.fromEntries(LOGS.map((l) => [l.transactionHash.toLowerCase(), l.gasUsed]));
const events = decodeVaultLogs(
  LOGS.map((l) => ({ blockNumber: l.blockNumber, logIndex: l.logIndex, transactionHash: l.transactionHash, topics: [...l.topics], data: l.data })),
);

/** The recorded Decisions, newest first, as the timeline draws them. */
export const RECORDED_ROWS: readonly MainnetDecision[] = toMainnetDecisions(events, { blockTimes, gasUsed, decimals: RECORDED_DECIMALS, usdc: USDC });

/** The block of the newest recorded Decision. */
export const RECORDED_NEWEST_BLOCK: number = Math.max(...LOGS.map((l) => Number(l.blockNumber)));

/** The recorded Decisions' counts by day and by reason, for the charts' place while Base is read. */
export const RECORDED_SUMMARY: Summary = summarize(events, { blockTimes, usdc: USDC, nowSec: Math.max(...LOGS.map((l) => l.blockTime)) });

/** The stocks the recorded Decisions name, for the weights chart's place while Base is read. */
export const RECORDED_STOCKS: readonly string[] = [...new Set(RECORDED_ROWS.map((d) => d.symbol))].filter((s) => s !== "USDC");

const SENDERS = new Map(LOGS.map((l) => [l.transactionHash.toLowerCase(), l.sender]));

/** The sender the record holds for a Decision's transaction, or null when the record does not hold it. */
export function recordedSender(txHash: string): SenderLabel | null {
  return SENDERS.get(txHash.toLowerCase()) ?? null;
}
