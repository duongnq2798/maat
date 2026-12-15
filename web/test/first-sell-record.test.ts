import { readFileSync } from "node:fs";
import { formatUnits, getAddress, type Address } from "viem";
import { describe, expect, it } from "vitest";
import { weekDecisions } from "@/components/live/NowDecisions";
import { intentText, recordedRows } from "@/components/sections/vault-rows";
import { USDC_DECIMALS } from "@/content/b20-nav";
import { decisionPage, decisionNumber } from "@/content/decision-pages";
import { FACTS } from "@/content/facts";
import { formatInt } from "@/content/format";
import addresses from "@/content/generated/base-addresses.json";
import snapshot from "@/content/generated/decisions-snapshot.json";
import deployments from "@/content/generated/deployments.json";
import { MAINNET_DECISIONS, RECORDED_DECIMALS } from "@/content/recorded-decisions";
import { REASONS } from "@/content/reasons";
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

/** Every allowed SELL whose receipt the fixture records, oldest first: the first is the agent's first sell. */
const SELL_TXS = Object.keys(txs.swaps).filter((k) => k !== "source") as (keyof typeof txs.swaps & `0x${string}`)[];
const SELL_TX = SELL_TXS[0]!;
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

  it("holds every recorded sell's receipt to its logged amount and route, and status.mdx links each", () => {
    for (const tx of SELL_TXS) {
      const log = RECORDED.find((l) => l.transactionHash === tx)!;
      const sell = decodeVaultLogs([{ ...log, topics: [...log.topics] }]).find((e): e is DecisionEvent => e.name === "Decision")!;
      const swap = txs.swaps[tx] as { sold: Transfer; paid: Transfer; received: Transfer };
      expect(sell, tx).toMatchObject({ action: "SELL", allowed: true, reason: "OK" });
      expect(log.sender).toBe("agent");
      expect(BigInt(swap.sold.units)).toBe(sell.amount);
      expect(BigInt(swap.paid.units)).toBe(sell.amount);
      expect(same(swap.sold.asset, sell.token) && same(swap.paid.asset, sell.token)).toBe(true);
      expect(same(swap.sold.from, VAULT) && same(swap.sold.to, ADAPTER) && same(swap.paid.from, ADAPTER)).toBe(true);
      expect(same(swap.received.asset, USDC) && same(swap.received.to, VAULT) && same(swap.received.from, swap.paid.to)).toBe(true);
      // status.mdx links it (test/vault-decisions.test.tsx holds its block and time there).
      expect(STATUS).toContain(`(https://basescan.org/tx/${tx})`);
    }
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
    // Every trade; a compute bill reads by its name on the landing ("Compute bill · $1.00"), never as a trade.
    const trades = decisions.filter((d) => d.action !== "PAY_EXPENSE");
    expect(trades.map((d) => decisionIntent(d, " ", " · "))).toEqual(rows.filter((r) => r.bill === null).map(intentText));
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

describe("the README and the docs that tell the first sell", () => {
  const prose = (path: string) => readFileSync(path, "utf8").replace(/[ \t]*\n[ \t]*/g, " ");
  const README = prose("../README.md");
  const NOT_CLAIMED = prose("content/docs/security/not-claimed.mdx");
  const LOOP = prose("content/docs/concepts/treasury-loop.mdx");
  const WORD = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen"];
  const word = (n: number) => WORD[n]!;

  const qty = formatUnits(SELL.amount, DECIMALS);
  const usdc = formatUnits(BigInt(SWAP.received.units), USDC_DECIMALS);
  const [sellDate, sellTime] = utc(LOG.blockTime);
  const [capDate, capTime] = utc(txs.caps.blockTime);
  const [snapDate, snapTime] = utc(txs.snapshot.blockTime);
  /** "30 November", as the README's story names a day. */
  const dayMonth = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });
  const [after, before] = [txs.caps.after / 100, txs.caps.before / 100];
  const call = decodeExecuteInput(txs.txs[SELL_TX as keyof typeof txs.txs].input as `0x${string}`);
  const blob = call?.blob.status === "v1" ? call.blob.fields : null;
  const [, cash, target] = blob!.t.match(/Cash weight ([\d.]+%) is [\d.]+ points under the ([\d.]+%) target/)!;
  const [, weight, cap, usd] = blob!.t.match(/at ([\d.]+%) and above its ([\d.]+%) cap, so selling about (\$[\d.]+)/)!;

  const decisions = toMainnetDecisions(decodeVaultLogs(RECORDED.map((l) => ({ ...l, topics: [...l.topics] }))), {
    blockTimes: Object.fromEntries(RECORDED.map((l) => [l.blockNumber, l.blockTime])),
    gasUsed: {},
    decimals: RECORDED_DECIMALS,
    usdc: USDC,
  });
  const senderOf = (txHash: string) => RECORDED.find((l) => l.transactionHash === txHash)!.sender;
  const sentByAgent = decisions.filter((d) => senderOf(d.txHash) === "agent");
  /** The agent's Decisions from Claude's proposals: every one but its compute bills, which its code sends, not a Claude proposal. */
  const agent = sentByAgent.filter((d) => d.action !== "PAY_EXPENSE");
  const bills = sentByAgent.length - agent.length;
  const probes = decisions.filter((d) => senderOf(d.txHash) === "probe").length;
  /** "compute bill" or "compute bills", as the README and the docs write the agent's count of them. */
  const billWord = bills === 1 ? "compute bill" : "compute bills";
  /** "sell" or "sells", as the README writes a count of them. */
  const sellWord = (n: number) => (n === 1 ? "sell" : "sells");
  const count = (action: string, allowed?: boolean) => agent.filter((d) => d.action === action && (allowed === undefined || d.allowed === allowed)).length;

  it("read the snapshot's block and time as Base gives them, with no trade after the newest recorded sell", () => {
    expect(Number(snapshot.block)).toBe(txs.snapshot.block);
    expect(snapshot.blockHash).toBe(txs.snapshot.blockHash);
    expect(txs.snapshot.blockTime).toBeGreaterThan(LOG.blockTime);
    const trades = decisions.filter((d) => d.action !== "PAY_EXPENSE");
    // The newest trade is the newest sell whose receipt the fixture records, so every sell's receipt is in it.
    const newest = RECORDED.find((l) => l.transactionHash === SELL_TXS.at(-1))!;
    expect(newest.blockNumber).toBe(String(trades.reduce((max, d) => (d.blockNumber > max ? d.blockNumber : max), 0n)));
    expect(trades.filter((d) => d.action === "SELL").map((d) => d.txHash).sort()).toEqual([...SELL_TXS].sort());
    // Every Decision so far is a buy, a sell or the agent's compute bill: nothing supplied, borrowed or repaid.
    expect(decisions.every((d) => d.action === "BUY" || d.action === "SELL" || d.action === "PAY_EXPENSE")).toBe(true);
    expect(bills).toBe(4);
    expect(cap).toBe(`${after}%`);
  });

  it("tell the sell in the README with its amounts, Claude's figures, the cap and the record's block", () => {
    expect(README).toContain(`From ${capTime.slice(0, 5)} UTC on ${dayMonth(capDate)} each stock's cap was ${after}% of the vault's equity, down from the deploy default of ${before}%`);
    expect(README).toContain(`Claude read cash at ${cash} against its ${target} target and ${SYMBOL} at ${weight}, above its cap, and proposed selling about ${usd} of ${SYMBOL}.`);
    expect(README).toContain(`the vault swapped ${qty} ${SYMBOL} for ${usdc} USDC ([tx](https://basescan.org/tx/${SELL_TX}#eventlog))`);
    expect(README).toContain(`up to block ${formatInt(txs.snapshot.block)} (${snapTime.slice(0, 5)} UTC on ${dayMonth(snapDate)}), it had emitted ${word(RECORDED.length)} \`Decision\` events`);
    const sell = decisions.find((d) => d.txHash === SELL_TX)!;
    expect(README).toContain(`| ${sell.timeLabel} | Maat's agent, Claude's proposal | SELL ${qty} ${SYMBOL} | Allowed · All checks passed (OK) |`);
    const code = SELL.reason === "OK" ? 0 : REASONS.indexOf(SELL.reason) + 1;
    expect(README).toContain(`| ${formatInt(Number(LOG.blockNumber))} | ${sellDate} ${sellTime} | The agent; Claude, live round \`${blob!.r}\` | \`SELL\` ${SYMBOL}, ${formatInt(Number(SELL.amount))} | ${code} | ${usdc} USDC |`);
    expect(README).toContain(`as read from Base up to block ${formatInt(txs.snapshot.block)} (${snapTime} UTC on ${snapDate})`);
    expect(README).toContain(`above its cap, ${after}% of the vault's equity since ${dayMonth(capDate)}`);
    expect(README).toContain(`${after}% on the live vault since ${capDate}, ${before}% by default`);
    expect(README).toContain(`its sell of ${qty} ${SYMBOL}, then above the ${after}% cap, was allowed, and on 2026-12-09 its sell of 0.00393897 GOOGLc, the most overweight stock, was allowed, and on 2026-12-15 its sells of 0.00577252 NVDAc and 0.00151203 AAPLc were allowed: ${word(count("SELL", true))} sells so far ([the ${word(RECORDED.length)} Decisions]`);
    expect(README).toContain(`no stock above ${before}% of net equity after a buy`);
    expect(README).toContain(`lowered each stock's cap to ${after}% through that timelock; it took effect on ${capDate}.`);
    expect(README).toContain(`stands on each, as of ${capDate}:`);
  });

  it("count the live record in the README from the record", () => {
    expect(README).toContain(
      `up to block ${formatInt(txs.snapshot.block)} (${snapTime.slice(0, 5)} UTC on ${dayMonth(snapDate)}), ${word(count("BUY", false))} refused buy, ${word(count("BUY", true))} allowed buys and ${word(count("SELL", true))} allowed ${sellWord(count("SELL", true))} from Claude, plus ${word(probes)} probes and ${word(bills)} ${billWord}.`,
    );
    expect(README).toContain(
      `its record up to block ${formatInt(txs.snapshot.block)} (${snapTime.slice(0, 5)} UTC on ${snapDate}) was ${word(agent.length)} \`Decision\` events from Claude's proposals, ${word(count("BUY"))} buys and ${word(count("SELL"))} ${sellWord(count("SELL"))}, ${word(probes)} probes and ${word(bills)} ${billWord}`,
    );
  });

  it("tell the sell in What Maat does not claim, and the live cap in the treasury loop", () => {
    expect(NOT_CLAIMED).toContain(`On ${sellDate} at ${sellTime.slice(0, 5)} UTC the vault allowed the agent's first sell, ${qty} ${SYMBOL} that Claude proposed to bring cash back toward its ${target} target`);
    expect(NOT_CLAIMED).toContain(`Apart from those ${word(sentByAgent.length + probes)}, all the execution evidence`);
    expect(NOT_CLAIMED).toContain(
      `On ${sellDate} at ${sellTime.slice(0, 5)} UTC (block \`${LOG.blockNumber}\`) the vault allowed the agent's first sell: Claude proposed selling ${qty} ${SYMBOL} to bring cash back toward its ${target} target, and the vault swapped it for ${usdc} USDC`,
    );
    expect(NOT_CLAIMED).toContain(`records all ${word(RECORDED.length)}, with the ${word(probes)} probes and the ${word(bills)} ${billWord}`);
    expect(LOOP).toContain(`<Fact name="mandate.maxWeightBps" /> (${after}% on Maat's live vault since ${capDate})`);
  });
});
