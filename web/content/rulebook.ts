import { companyName } from "./b20-nav";
import { DECISION_PAGES } from "./decision-pages";
import { FACTS, type MandateFacts } from "./facts";
import { andList, formatInt, pctText } from "./format";
import snapshot from "./generated/decisions-snapshot.json" with { type: "json" };
import { LIVE_CAP, mandateRows } from "./mandate";
import { REASON_AT, type RefusalCode } from "./reasons";
import { DECISIONS } from "./weighbook";
import type { CachedLog } from "@/lib/chain/cache";
import { decodeVaultLogs, type VaultEvent } from "@/lib/chain/events";

/**
 * The rulebook card (Night Hall amendment 1, section 4 L12; story plan of 2026-12-03, sections 2.6 and 2.10): the
 * vault's rules in plain words, each with the names the code gives it in small grey type after it, the plan-against-
 * limit bar (chart C5) and what "on the public record" means. Every value is computed here from its source: the deployed
 * mandate (FACTS.mandate, held to contracts/script/MaatConfig.sol by test/facts.test.ts), the live cap (LIVE_CAP, held
 * to the committed keyless reads), the timelock, the agent's policy, and the vault's own logs in the committed snapshot
 * (content/generated/decisions-snapshot.json), decoded against the ABI. No count of rules is typed anywhere.
 */

export interface RuleLine {
  /** The rule, in plain words. */
  text: string;
  /** The names (and raw values) the code gives it, shown small and grey after the rule. */
  code: string;
  /** The Mandate or TokenConfig fields the line covers, for the test that every field is on the card. */
  fields: readonly string[];
}

const WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"] as const;

/** 3 → "three": a small count the copy spells out. A count past nine fails the build until the sentence is rewritten. */
export function smallWord(n: number): string {
  const w = WORDS[n];
  if (w === undefined) throw new Error(`no word for ${n}; update the rulebook's copy`);
  return w;
}

/** Whole hours of a span in seconds; the sentence that says "hours" cannot hold a fraction. */
function wholeHours(sec: number): number {
  if (sec <= 0 || sec % 3600 !== 0) throw new Error(`${sec} s is not a whole number of hours; update the rulebook's copy`);
  return sec / 3600;
}

function wholeMinutes(sec: number): number {
  if (sec <= 0 || sec % 60 !== 0) throw new Error(`${sec} s is not a whole number of minutes; update the rulebook's copy`);
  return sec / 60;
}

const company = (symbol: string) => {
  const name = companyName(symbol);
  if (name === null) throw new Error(`content/rulebook.ts: no company for ${symbol}`);
  return name;
};

/**
 * The rule lines, in the story plan's order (section 2.10), with one line it lacked: the swap floor (maxSlippageBps),
 * which the vault enforces on every trade, so that every field of the sheet the vault trades by is on the card. The
 * lending fields are not rules in force: `lendingRows` gives them for the fold under the card.
 */
export function ruleLines(
  m: MandateFacts = FACTS.mandate.value,
  capBps: number = LIVE_CAP.bps,
  basket: readonly string[] = FACTS.basket.value,
  timelockHours: number = FACTS.timelockHours.value,
): RuleLine[] {
  if (m.sessionMode !== "REGULAR") throw new Error(`sessionMode ${m.sessionMode}: "Only while NYSE is open" no longer holds`);
  const sec = (s: number) => `${formatInt(s)} s`;
  return [
    {
      text: `Only ${smallWord(basket.length)} stocks: ${andList(basket.map(company))}.`,
      code: `tokenConfig.allowed: ${basket.join(" · ")}`,
      fields: [],
    },
    {
      text: `At most $${m.perTradeCapUsd} a trade, $${m.dailyCapUsd} a day.`,
      code: `perTradeCapUsd ${m.perTradeCapUsd} · dailyCapUsd ${m.dailyCapUsd}`,
      fields: ["perTradeCapUsd", "dailyCapUsd"],
    },
    {
      text: `No buy may take one stock past ${pctText(capBps)} of the vault.`,
      code: `maxWeightBps ${capBps}`,
      fields: ["maxWeightBps"],
    },
    {
      text: "Only while NYSE (the New York Stock Exchange) is open.",
      code: `sessionMode ${m.sessionMode}`,
      fields: ["sessionMode"],
    },
    {
      text: `The official price must be under ${wholeHours(m.maxStalenessSec)} hours old.`,
      code: `maxStaleness ${sec(m.maxStalenessSec)}`,
      fields: ["maxStaleness"],
    },
    {
      text: `The trading price must be within ${pctText(m.maxPremiumBps)} of the official price, averaged over ${wholeMinutes(m.twapWindowSec)} minutes.`,
      code: `maxPremiumBps ${m.maxPremiumBps} · twapWindow ${sec(m.twapWindowSec)}`,
      fields: ["maxPremiumBps", "twapWindow"],
    },
    {
      text: `Each swap must get back at least ${pctText(10_000 - m.maxSlippageBps)} of what the official price says it is worth.`,
      code: `maxSlippageBps ${m.maxSlippageBps}`,
      fields: ["maxSlippageBps"],
    },
    {
      text: `A ${wholeHours(m.multiplierCooldownSec)}-hour pause after a stock split.`,
      code: `multiplierCooldown ${sec(m.multiplierCooldownSec)}`,
      fields: ["multiplierCooldown"],
    },
    {
      text: "Bills are paid only to an approved address (today, the owner's).",
      code: "allowedPayee",
      fields: [],
    },
    {
      text: `Any rule change waits ${timelockHours} hours in public, even for the owner.`,
      code: `TIMELOCK ${timelockHours} h`,
      fields: [],
    },
    {
      text: "The owner can still pause the vault or take its money out at once.",
      code: "setPaused · withdraw",
      fields: [],
    },
  ];
}

export const RULE_LINES = ruleLines();

/** The lending rows of the sheet: written into the mandate, built and tested on a copy of Base, not switched on. */
export const LENDING_ROWS = mandateRows(FACTS.mandate.value).filter((r) => !RULE_LINES.some((l) => l.fields.includes(r.k)));

/** The fold's summary over the lending rows. */
export const LENDING_SUMMARY = "Lending rules: built and tested on a copy of Base, not switched on.";

/** The chip under the lines (story plan section 2.10). */
export const RULEBOOK_CHIP = "The agent's wallet can only ask; it can't change the rules.";

const EVENTS: readonly VaultEvent[] = decodeVaultLogs(snapshot.logs as readonly CachedLog[]);

/** The mandate the vault holds: its last MandateApplied in the snapshot, as the card's short chip. */
export function mandateHashChip(events: readonly VaultEvent[] = EVENTS): string {
  const applied = events.filter((e) => e.name === "MandateApplied").at(-1);
  if (!applied || applied.name !== "MandateApplied") throw new Error("the snapshot holds no MandateApplied");
  const h = applied.mandateHash;
  return `mandateHash ${h.slice(0, 8)}…${h.slice(-4)}`;
}

const capOf = (configKey: string) => Number(configKey.split("|").at(-1));

/**
 * The per-stock cap's change, read from the vault's own logs: the cap each stock was deployed with (its first
 * TokenConfigApplied), the cap it holds now (its last), and whether every change between came through the timelock: a
 * TokenConfigChangeQueued with the same stock and config before each later TokenConfigApplied, and no stock applied
 * before its queued eta (the live cap's block time is the last apply). When that does not hold, `public` is false and
 * the band drops "that way".
 */
export function capChange(
  events: readonly VaultEvent[] = EVENTS,
  basket: readonly string[] = FACTS.basket.value,
  live: { bps: number; blockTime: number } = LIVE_CAP,
): { fromBps: number; toBps: number; public: boolean } {
  const fromBps = FACTS.mandate.value.maxWeightBps;
  let ok = true;
  const stocks = new Map<string, { first: number; last: number; changes: number }>();
  const queued: { token: string; configKey: string; eta: number }[] = [];
  for (const e of events) {
    if (e.name === "TokenConfigChangeQueued") queued.push({ token: e.token, configKey: e.configKey, eta: e.eta });
    if (e.name !== "TokenConfigApplied") continue;
    const s = stocks.get(e.token);
    if (!s) {
      stocks.set(e.token, { first: capOf(e.configKey), last: capOf(e.configKey), changes: 0 });
      continue;
    }
    const q = queued.findIndex((x) => x.token === e.token && x.configKey === e.configKey);
    if (q < 0 || queued[q]!.eta > live.blockTime) ok = false;
    else queued.splice(q, 1);
    s.last = capOf(e.configKey);
    s.changes += 1;
  }
  const all = [...stocks.values()];
  if (all.length !== basket.length) ok = false;
  if (!all.every((s) => s.first === fromBps && s.last === live.bps && s.changes > 0)) ok = false;
  return { fromBps, toBps: live.bps, public: ok };
}

export const CAP_CHANGE = capChange();

/** The share of the vault the agent's policy keeps in cash (agent/src/policy.ts), as a percent. */
const cashPct = FACTS.cashReserveBps.value / 100;

/**
 * Apple's weight before Decision 8, by price moves, in Claude's own words in that Decision's calldata ("AAPLc is the most
 * overweight at 27.4%"). The vault did not force a sale: the cap checks buys only, and Claude chose to sell.
 */
function appleBeforeD8(): { pct: number; n: number } {
  const page = DECISION_PAGES.find((p) => p.row.action === "SELL" && p.row.symbol === "AAPLc" && p.claude !== null);
  const pct = page ? /AAPLc is the most overweight at (\d+(?:\.\d+)?)%/.exec(page.claude!.text)?.[1] : undefined;
  if (!page || pct === undefined) throw new Error("content/rulebook.ts: no Decision in Claude's words gives Apple's weight before a sell");
  return { pct: Number(pct), n: page.n };
}

/** The plan per stock: what is not kept in cash, split evenly, rounded down to whole bps as the policy does. */
const planBps = Math.floor((10_000 - FACTS.cashReserveBps.value) / FACTS.basket.value.length);

const APPLE = appleBeforeD8();

/** Chart C5: one 0-30% bar with the plan, the limit and Apple before Decision 8. Every value in percent. */
export const CAP_BAR = {
  max: 30,
  planPct: Math.round(planBps / 10) / 10,
  capPct: LIVE_CAP.bps / 100,
  apple: { pct: APPLE.pct, decision: APPLE.n },
  cashPct,
  axis: [0, 10, 20, 30],
} as const;

/** The sentence on top of C5, and the note under it. */
export const CAP_SENTENCE = `The agent aims for ${CAP_BAR.planPct}% per stock. The vault refuses any buy that would take a stock past ${CAP_BAR.capPct}%.`;
export const CAP_NOTE = `The plan: keep ${cashPct}% in cash and split the rest evenly across ${andList(FACTS.basket.value.map(company))}. The limit stops buys only: price moves took Apple past it, and Claude chose to sell`;

/**
 * "What 'on the public record' means", moved to the end of the rulebook (amendment 1, L12; story plan P1-7): each line
 * with its figure, which the band sets large over it.
 */
export const RECORD_LINES_TITLE = "What “on the public record” means";
export const RECORD_LINES = [
  {
    figure: `${DECISIONS.hashMatched} of ${DECISIONS.claude}`,
    text: `Nobody can edit it later, us included: ${DECISIONS.hashMatched} of ${DECISIONS.claude} of Claude's reasons still match their stored fingerprint.`,
  },
  { figure: `${DECISIONS.refused} of ${DECISIONS.total}`, text: `The no's are kept too: ${DECISIONS.refused} of ${DECISIONS.total}.` },
  {
    figure: `${pctText(CAP_CHANGE.fromBps)} → ${pctText(CAP_CHANGE.toBps)}`,
    text: `Even the owner waits ${FACTS.timelockHours.value} hours, in public, to change a rule: the per-stock cap went from ${pctText(CAP_CHANGE.fromBps)} to ${pctText(CAP_CHANGE.toBps)}${CAP_CHANGE.public ? " that way" : ""}.`,
  },
] as const;

export const MANDATE_HASH_CHIP = mandateHashChip();

/**
 * One cell of "The mandate, check by check", the strip under 04 #how's checks (paper redesign, PLAN section 2, "04
 * #how"): a limit the vault enforces, its value set large and the check that enforces it, or "The rulebook" for a rule
 * that is not one of the nine checks. `check` is that check's number (1 to 9), from the refusal code it returns
 * (REASON_AT), so a cell can never name a check that does not return its refusal; null for a rulebook cell.
 */
export interface RuleCell {
  check: number | null;
  value: string;
  text: string;
  /** Where the cell's words lead, when a page holds the rule in full. */
  href?: string;
}

/** The check a refusal code stops at, from REASON_AT; throws for a code no check returns. */
function checkOf(code: RefusalCode): number {
  const at = REASON_AT[code];
  if (!("check" in at)) throw new Error(`content/rulebook.ts: no check returns ${code}`);
  return at.check;
}

/** A minute of the day as a dial reads it, without am or pm: 570 → "9:30", 960 → "4:00". */
function dialTime(min: number): string {
  return `${Math.floor(min / 60) % 12 || 12}:${String(min % 60).padStart(2, "0")}`;
}

/**
 * The strip's eight cells: six limits, each from the deployed mandate (FACTS.mandate), the basket, the calendar or the
 * live cap (LIVE_CAP), and tagged with the check that returns its refusal; then two rulebook cells, the typed refusals
 * and the timelock. Values are computed here; none is typed. Each cell's words read as a whole line on their own, with
 * the value written into them (the large figure beside them repeats it), so no line leans on that figure with a "this"
 * (check 09 once read "no buy may take a stock past this of the vault" on the live landing).
 */
export function ruleCells(
  m: MandateFacts = FACTS.mandate.value,
  capBps: number = LIVE_CAP.bps,
  basket: readonly string[] = FACTS.basket.value,
  session: { open: number; close: number } = FACTS.nyseSessionMin.value,
): RuleCell[] {
  if (m.sessionMode !== "REGULAR") throw new Error(`sessionMode ${m.sessionMode}: "only while NYSE is open" no longer holds`);
  return [
    { check: checkOf("TOKEN_NOT_ALLOWED"), value: String(basket.length), text: `stocks only: ${basket.map(company).join(", ")}` },
    { check: checkOf("MARKET_CLOSED"), value: `${dialTime(session.open)}–${dialTime(session.close)}`, text: "only while NYSE is open, New York time" },
    { check: checkOf("FEED_STALE"), value: `${wholeHours(m.maxStalenessSec)} h`, text: `the official price must be under ${wholeHours(m.maxStalenessSec)} hours old` },
    { check: checkOf("PREMIUM_TOO_HIGH"), value: pctText(m.maxPremiumBps), text: `trading price within ${pctText(m.maxPremiumBps)} of the official price` },
    { check: checkOf("SIZE_LIMIT"), value: `$${m.perTradeCapUsd}`, text: `at most $${m.perTradeCapUsd} a trade, and $${m.dailyCapUsd} a day` },
    { check: checkOf("CONCENTRATION"), value: pctText(capBps), text: `no buy may take one stock past ${pctText(capBps)} of the vault` },
    {
      check: null,
      value: String(FACTS.refusalCount.value),
      text: `${FACTS.refusalCount.value} typed ways to say no, each written down`,
      href: "/docs/concepts/refusal-codes",
    },
    { check: null, value: `${FACTS.timelockHours.value} h`, text: `a rule change waits ${FACTS.timelockHours.value} hours in public before it counts` },
  ];
}

export const RULE_CELLS = ruleCells();
