import { FACTS, type MandateFacts } from "./facts";
import { bpsText, clockLabel } from "./format";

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

/** The mandate sheet, in the comp's row order and units. */
export function mandateRows(m: MandateFacts): MandateRow[] {
  return [
    { label: "Trading session", k: "sessionMode", v: m.sessionMode },
    { label: "Oldest price it will use", k: "maxStaleness", v: `${m.maxStalenessSec} s` },
    { label: "Pool price vs Chainlink", k: "maxPremiumBps", v: bpsText(m.maxPremiumBps) },
    { label: "Slippage per swap", k: "maxSlippageBps", v: bpsText(m.maxSlippageBps) },
    { label: "Pool price averaged over", k: "twapWindow", v: `${m.twapWindowSec} s` },
    { label: "Pause after a split", k: "multiplierCooldown", v: `${m.multiplierCooldownSec / 3600} h` },
    { label: "Per-trade cap", k: "perTradeCapUsd", v: `$${m.perTradeCapUsd}` },
    { label: "Daily cap", k: "dailyCapUsd", v: `$${m.dailyCapUsd}` },
    { label: "Weight per stock", k: "maxWeightBps", v: bpsText(m.maxWeightBps) },
    { label: "Health factor floor", k: "minHealthFactor", v: m.minHealthFactor.toFixed(1) },
    { label: "Health factor target", k: "targetHealthFactor", v: m.targetHealthFactor.toFixed(1) },
    {
      label: "De-risk before the weekend",
      k: "deriskWindow",
      v: `${m.deriskWindowSec / 3600} h before Fri ${clockLabel(FACTS.feedEdgeMin.value)} ET`,
    },
  ];
}
