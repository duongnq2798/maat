import { FACTS, type MandateFacts } from "./facts";
import { bpsText, clockLabel, durationText } from "./format";

export interface MandateRow {
  /** Plain-English name for a reader who has never seen the contract. */
  label: string;
  /** The field name onchain: the Mandate struct, or TokenConfig for maxWeightBps. */
  k: string;
  v: string;
}

/**
 * The weight cap of every stock on Maat's live vault, as keyless reads of Base recorded it (test/fixtures/
 * decision-txs.json, "caps"). The owner's change, queued through the timelock, took tokenConfig(stock).maxWeightBps of
 * NVDAc, GOOGLc and AAPLc from the default (FACTS.mandate.maxWeightBps) to `bps`; the last of the three applied in
 * `block`, whose time is `blockTime` (unix seconds). test/mandate.test.ts holds each field to that file. The landing's
 * Mandate card shows it until the page's own read of the vault gives the cap live (components/sections/WeightCap.tsx).
 */
export const LIVE_CAP = { bps: 2500, block: 64_042_927, blockTime: 1_795_998_961 } as const;

/**
 * The mandate sheet, in the comp's row order. Plain names, with the field name onchain beside them, and human units:
 * hours, minutes and the percent before its bps (story plan of 2026-12-03, section 5.1).
 */
export function mandateRows(m: MandateFacts): MandateRow[] {
  return [
    { label: "Trading session", k: "sessionMode", v: m.sessionMode },
    { label: "Oldest official price it will use", k: "maxStaleness", v: durationText(m.maxStalenessSec) },
    { label: "Trading price vs official price", k: "maxPremiumBps", v: bpsText(m.maxPremiumBps) },
    { label: "Slippage per swap", k: "maxSlippageBps", v: bpsText(m.maxSlippageBps) },
    { label: "Trading price averaged over", k: "twapWindow", v: durationText(m.twapWindowSec) },
    { label: "Pause after a split", k: "multiplierCooldown", v: durationText(m.multiplierCooldownSec) },
    { label: "Per-trade cap", k: "perTradeCapUsd", v: `$${m.perTradeCapUsd}` },
    { label: "Daily cap", k: "dailyCapUsd", v: `$${m.dailyCapUsd}` },
    { label: "Weight per stock", k: "maxWeightBps", v: bpsText(m.maxWeightBps) },
    { label: "Loan safety margin, floor", k: "minHealthFactor", v: m.minHealthFactor.toFixed(1) },
    { label: "Loan safety margin, target", k: "targetHealthFactor", v: m.targetHealthFactor.toFixed(1) },
    {
      label: "Extra loan safety before the weekend",
      k: "deriskWindow",
      v: `${durationText(m.deriskWindowSec)} before Fri ${clockLabel(FACTS.feedEdgeMin.value)} ET`,
    },
  ];
}
