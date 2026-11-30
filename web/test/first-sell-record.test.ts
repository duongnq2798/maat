import { readFileSync } from "node:fs";
import { formatUnits, getAddress, type Address } from "viem";
import { describe, expect, it } from "vitest";
import { weekDecisions } from "@/components/live/NowDecisions";
import { intentText, recordedRows } from "@/components/sections/vault-rows";
import { USDC_DECIMALS } from "@/content/b20-nav";
import { decisionPage, decisionNumber } from "@/content/decision-pages";
import { FACTS } from "@/content/facts";
import addresses from "@/content/generated/base-addresses.json";
import deployments from "@/content/generated/deployments.json";
import { MAINNET_DECISIONS, RECORDED_DECIMALS } from "@/content/recorded-decisions";
import { deploymentConfig } from "@/lib/chain/config";
import { decodeVaultLogs, type DecisionEvent } from "@/lib/chain/events";
import { decisionIntent, toMainnetDecisions } from "@/lib/chain/ledger";
import { decodeExecuteInput } from "@/lib/chain/rationale";
import { symbolOf } from "@/lib/chain/tokens";
import txs from "./fixtures/decision-txs.json";

// Every number the docs print about the agent's first sell (Decision 8) and the cap change before it, held to the record
// (content/recorded-decisions.ts) and to the keyless Base reads in test/fixtures/decision-txs.json, so no edit can change
// one by hand without a test failing. Vitest runs in web/.

const RECORDED = MAINNET_DECISIONS.value;
const VAULT = deploymentConfig(deployments)!.vault;
const ADAPTER = getAddress(deployments.find((d) => d.network === "Base mainnet" && d.contract === "AerodromeSwapAdapter")!.address);
const USDC = getAddress(addresses.find((a) => a.name === "USDC")!.value);
const same = (a: string, b: string) => getAddress(a) === getAddress(b);

const SELL_TX = Object.keys(txs.swaps).find((k) => k !== "source") as keyof typeof txs.swaps & `0x${string}`;
const SWAP = txs.swaps[SELL_TX] as { sold: Transfer; paid: Transfer; received: Transfer };
interface Transfer {
  asset: string;
  from: string;
  to: string;
  units: string;
}

const LOG = RECORDED.find((l) => l.transactionHash === SELL_TX)!;
const SELL = decodeVaultLogs([{ ...LOG, topics: [...LOG.topics] }]).find((e): e is DecisionEvent => e.name === "Decision")!;
const SYMBOL = symbolOf(SELL.token as Address);
const DECIMALS = txs.decimals[SELL.token.toLowerCase() as keyof typeof txs.decimals];
const STATUS = readFileSync("content/docs/get-started/status.mdx", "utf8");

/** "2026-11-30" and "00:36:01" in UTC for unix seconds. */
function utc(ts: number): [string, string] {
  const [date, time] = new Date(ts * 1000).toISOString().replace(/\.\d+Z$/, "").split("T");
  return [date!, time!];
}

describe("the agent's first sell, as its receipt and the record give it", () => {
  it("is a recorded SELL the vault allowed, and its receipt moves the logged amount", () => {
    expect(SELL).toMatchObject({ action: "SELL", allowed: true, reason: "OK" });
    expect(LOG.sender).toBe("agent");
    expect(DECIMALS).toBe(RECORDED_DECIMALS[SELL.token.toLowerCase()]);
    // The vault sent the stock to its swap adapter, the adapter paid the pool, and the pool paid the vault in USDC.
    expect(same(SWAP.sold.asset, SELL.token) && same(SWAP.paid.asset, SELL.token)).toBe(true);
    expect(BigInt(SWAP.sold.units)).toBe(SELL.amount);
    expect(BigInt(SWAP.paid.units)).toBe(SELL.amount);
    expect(same(SWAP.sold.from, VAULT) && same(SWAP.sold.to, ADAPTER) && same(SWAP.paid.from, ADAPTER)).toBe(true);
    expect(same(SWAP.received.asset, USDC) && same(SWAP.received.to, VAULT) && same(SWAP.received.from, SWAP.paid.to)).toBe(true);
  });

  it("is told in status.mdx with the amounts and the route of its receipt", () => {
    const line = STATUS.split("\n").find((l) => l.includes(`(https://basescan.org/tx/${SELL_TX})`))!;
    expect(line).toContain(`(\`amount\` \`${SWAP.sold.units}\`; ${SYMBOL} has ${DECIMALS} decimals)`);
    expect(line).toContain(`The vault swapped the ${SYMBOL} on the ${SYMBOL} pool, through its \`AerodromeSwapAdapter\`, and received \`${SWAP.received.units}\` USDC units.`);
  });

  it("reads exactly on its own page, where the heading rounds it", () => {
    const page = decisionPage(decisionNumber(SELL_TX)!)!;
    expect(page.amount).toEqual({ units: SELL.amount, decimals: DECIMALS, text: `${formatUnits(SELL.amount, DECIMALS)} ${SYMBOL}` });
    expect(page.amount.text).not.toBe(page.row.amountLabel);
    // A buy's amount counts USDC: the owner's first allowed buy reads in USDC's 6 decimals.
    const buy = decisionPage(2)!;
    expect(buy.row.action).toBe("BUY");
    expect(buy.amount).toEqual({ units: buy.row.amount, decimals: USDC_DECIMALS, text: `${formatUnits(buy.row.amount, USDC_DECIMALS)} USDC` });
  });

  it("names its stock once on every surface, as the landing's card does", () => {
    const decisions = toMainnetDecisions(decodeVaultLogs(RECORDED.map((l) => ({ ...l, topics: [...l.topics] }))), {
      blockTimes: Object.fromEntries(RECORDED.map((l) => [l.blockNumber, l.blockTime])),
      gasUsed: {},
      decimals: RECORDED_DECIMALS,
      usdc: USDC,
    });
    const rows = recordedRows(RECORDED);
    expect(decisions.map((d) => decisionIntent(d, " ", " · "))).toEqual(rows.map(intentText));
    const sell = decisions.find((d) => d.txHash === SELL_TX)!;
    expect(decisionIntent(sell)).toBe(`SELL · ${sell.amountLabel}`);
    expect(decisionIntent(sell)).not.toContain(`${SYMBOL} ·`);
    // /now's week names it once too, its amount bound by no-break spaces so it never splits across two lines.
    const nbsp = String.fromCharCode(0xa0);
    const week = weekDecisions(decisions).find((w) => w.txHash === SELL_TX)!;
    expect(week.intent).toBe(`SELL ${sell.amountLabel.replaceAll(" ", nbsp)}`);
    expect(week.intent.replaceAll(nbsp, " ")).toBe(rows.map(intentText)[decisions.indexOf(sell)]);
  });
});

describe("the cap change before it, as Base gives it", () => {
  it("lowered every stock's cap from the deploy default", () => {
    expect(txs.caps.before).toBe(FACTS.mandate.value.maxWeightBps);
    expect(txs.caps.after).toBeLessThan(txs.caps.before);
    expect(txs.caps.stocks).toHaveLength(Object.keys(txs.decimals).length);
    expect(txs.caps.block).toBeLessThan(Number(LOG.blockNumber));
  });

  it("is told in status.mdx with its block, its time and both caps", () => {
    const [date, time] = utc(txs.caps.blockTime);
    const line = STATUS.split("\n").find((l) => l.includes(`block \`${txs.caps.block}\``))!;
    expect(line.startsWith(`On ${date} `)).toBe(true);
    expect(line).toContain(`from the deploy default of ${txs.caps.before / 100}% to ${txs.caps.after / 100}%`);
    expect(line).toContain(`\`maxWeightBps\` \`${txs.caps.after}\``);
    expect(line).toContain(`at ${time} UTC, in block \`${txs.caps.block}\``);
    expect(line).toContain(`above its ${txs.caps.after / 100}% cap`);
  });

  it("is the cap Claude's sentence cites for the sell", () => {
    const call = decodeExecuteInput(txs.txs[SELL_TX as keyof typeof txs.txs].input as `0x${string}`);
    expect(call?.blob.status).toBe("v1");
    const text = call?.blob.status === "v1" ? call.blob.fields.t : "";
    expect(text).toContain(`${txs.caps.after / 100}% cap`);
    expect(text).toContain(SYMBOL);
  });
});
