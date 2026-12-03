import { getAddress, type Address } from "viem";
import addresses from "@/content/generated/base-addresses.json";
import { decodeVaultLogs } from "./events";
import { summarize } from "./ledger";
import { parseSnapshot } from "./snapshot";

/**
 * What /ledger's Summary tiles show before the browser has read Base: the counts the committed snapshot of the vault's
 * logs holds (content/generated/decisions-snapshot.json, npm run snapshot), summed as a read of Base sums them
 * (lib/chain/ledger.ts summarize), so the read that lands after them changes a number only when Base holds a newer log.
 */
export interface SnapshotKpis {
  /** The snapshot's block N. */
  block: number;
  allowed: number;
  refused: number;
  revenueUsd6: bigint;
  expensesUsd6: bigint;
}

const USDC: Address = getAddress(addresses.find((a) => a.name === "USDC")!.value);

/** The Summary counts of the snapshot in `raw` (parsed JSON) for `vault`, or null when it is no snapshot of that vault. */
export function snapshotKpis(raw: unknown, vault: Address): SnapshotKpis | null {
  const s = parseSnapshot(raw, vault);
  if (!s) return null;
  // Only counts and sums are taken: no block time is needed, and no pending change is shown from here.
  const sum = summarize(decodeVaultLogs(s.logs), { blockTimes: {}, usdc: USDC, nowSec: 0 });
  return { block: Number(s.block), allowed: sum.allowed, refused: sum.refused, revenueUsd6: sum.revenueUsd6, expensesUsd6: sum.expensesUsd6 };
}
