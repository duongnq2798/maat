/**
 * The weight cap of every stock on Maat's live vault, as keyless reads of Base recorded it (test/fixtures/
 * decision-txs.json, "caps"). The owner's change, queued through the timelock, took tokenConfig(stock).maxWeightBps of
 * NVDAc, GOOGLc and AAPLc from the default (FACTS.mandate.maxWeightBps) to `bps`; the last of the three applied in
 * `block`, whose time is `blockTime` (unix seconds). test/mandate.test.ts holds each field to that file. The docs'
 * rulebook shows it until the page's own read of the vault gives the cap live (components/docs/RulebookCap.tsx, on /docs/concepts/mandate).
 *
 * A module of its own, re-exported by content/mandate.ts, so the simulator (a client component that checks this cap,
 * story plan of 2026-12-03, R2) takes the number without the mandate sheet: the landing's gzip budget.
 */
export const LIVE_CAP = { bps: 2500, block: 64_042_927, blockTime: 1_795_998_961 } as const;
