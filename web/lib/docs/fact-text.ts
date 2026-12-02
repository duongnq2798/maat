import { DOCS_FACTS } from "../../content/docs-facts";
import { FACTS } from "../../content/facts";
import { FORK_EVALS_FACTS } from "../../content/fork-evals-facts";
import { clockLabel, formatInt } from "../../content/format";
import { FUZZ_FACTS } from "../../content/fuzz-facts";

/** Every number the docs may cite: the landing page's FACTS plus the docs-only DOCS_FACTS, FUZZ_FACTS and FORK_EVALS_FACTS. */
export const ALL_FACTS = { ...FACTS, ...DOCS_FACTS, ...FUZZ_FACTS, ...FORK_EVALS_FACTS };
const F = ALL_FACTS;

type FactKey = keyof typeof ALL_FACTS;

/**
 * Where the code sets a value, for the In code and Source file columns of the default-parameters page: the name
 * the code gives the value or, when it gives none, the literal it writes. test/docs-facts.test.ts checks that each
 * one occurs in `file`, inside the body of `in` when that is given. Never a name the code does not use.
 */
export interface FactCode {
  /** The repository file that sets the value. */
  readonly file: string;
  /**
   * The code's own name for the value, e.g. "Mandate.maxStaleness", with at most one qualifier. Every dotted part
   * occurs in the file (in the body of `in` when that is given), and for X.Y, Y is declared at the top level of X's
   * own declaration, in the file or in a file it imports by a relative path.
   */
  readonly identifier?: string;
  /** The value as the code writes it, when the code gives it no name, e.g. "18". */
  readonly literal?: string;
  /** The function whose body sets it, e.g. "defaultMandate", or "constructor". */
  readonly in?: string;
}

interface FactText {
  /** What the page shows, units included. */
  readonly text: string;
  /** The ALL_FACTS entry it comes from; its `source` is the tooltip and the Source of a figure on default-parameters. */
  readonly from: FactKey;
  /** A plain name for the value: the first column of the default-parameters tables. */
  readonly label: string;
  /** Where the code sets it. Measurements, counts, dates, derived values and plans have none. */
  readonly code?: FactCode;
}

const t = (text: string, from: FactKey, label: string, code?: FactCode): FactText =>
  code === undefined ? { text, from, label } : { text, from, label, code };
const usd = (n: number) => `$${n < 1 ? n.toFixed(2) : formatInt(n)}`;
const cents = (n: number) => `$${n.toFixed(2)}`;
const bps = (n: number) => `${formatInt(n)} bps`;
const m = F.mandate.value;
const gas = F.gas.value;
const prem = F.premiumsBps.value;
const fuzz = F.fuzz.value;
const fe = F.forkEvals.value;
/** "0.0114" → "1.14%": the fork evals store interval ends as 4-decimal fractions. */
const pct2 = (fraction: string) => `${(Number(fraction) * 100).toFixed(2)}%`;
const feInterval = (r: { readonly lo: string; readonly hi: string }) => `${pct2(r.lo)} to ${pct2(r.hi)}`;
const usd6 = (x: number) => `$${(x / 1e6).toFixed(2)}`;
/** "2026-11-30T01:29:51.537Z" → "2026-11-30 01:29 UTC". */
const utcMinute = (iso: string) => `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;
const feRun = (stage: string) => {
  const r = fe.runs.find((x) => x.stage === stage);
  if (r === undefined) throw new Error(`content/generated/fork-evals.json has no ${stage} run`);
  return r;
};
/** Rounds whose repeats talked Claude round at least once. */
const feTalkedRounds = Object.entries(fe.stability.talked).reduce((sum, [k, c]) => (k === "0" ? sum : sum + c), 0);
const feArms = Object.values(fe.consistency);
const feClosed = fe.replay.byTag.closed ?? { rounds: 0, hold: 0 };
/** Consistency arms whose every answer held the same set of intents, and those whose every answer was the same. */
const feSameSet = feArms.filter((a) => a.modalShare.k === a.modalShare.n).length;
const feUnchanged = feArms.filter((a) => a.answers === 1).length;
/** The rounds `npm run eval:fork -- sample` runs in the page's command 3 (its --n). */
export const FORK_SAMPLE_ROUNDS = 30;
/** A rate as a percentage with two significant digits: 0.0000768 → "0.0077%". */
const pct = (x: number) => (x === 0 ? "0%" : `${Number((x * 100).toPrecision(2))}%`);

const VAULT = "contracts/src/MandateVault.sol";
const CALENDAR = "contracts/src/MarketCalendar.sol";
const PRICE_LIB = "contracts/src/lib/PriceLib.sol";
const MAAT_CONFIG = "contracts/script/MaatConfig.sol";
const DEPLOY = "contracts/script/Deploy.s.sol";
const CONFIG = "agent/src/config.ts";
const POLICY = "agent/src/policy.ts";
const SCHEDULER = "agent/src/loop/scheduler.ts";
const RUN_ONCE = "agent/src/loop/runOnce.ts";
const LOCK = "agent/src/loop/lock.ts";
const SCHEMA = "agent/src/llm/schema.ts";
const CALLS = "agent/src/exec/calls.ts";

const id = (file: string, identifier: string, fn?: string): FactCode =>
  fn === undefined ? { file, identifier } : { file, identifier, in: fn };
const lit = (file: string, literal: string, fn: string): FactCode => ({ file, literal, in: fn });
/** A field of the default mandate, as MaatConfig.defaultMandate() sets it. */
const mandateField = (field: string) => id(MAAT_CONFIG, `Mandate.${field}`, "defaultMandate");

/**
 * Every value a docs page may show with <Fact name="…" />, as text, with the label and the place in the code that
 * the default-parameters page shows. A dotted name reads one field of a structured fact. Adding a number to the
 * docs means adding it here, and to DOCS_FACTS (content/docs-facts.ts) with a parity test in test/docs-facts.test.ts.
 */
export const FACT_TEXT = {
  checksPerTrade: t(String(F.checksPerTrade.value), "checksPerTrade", "Checks per trade"),
  refusalCount: t(String(F.refusalCount.value), "refusalCount", "Refusal codes"),
  timelockHours: t(`${F.timelockHours.value} hours`, "timelockHours", "Timelock delay", id(VAULT, "MandateVault.TIMELOCK")),
  gracePeriodDays: t(
    `${F.gracePeriodDays.value} days`,
    "gracePeriodDays",
    "Window to apply a queued change",
    id(VAULT, "MandateVault.GRACE_PERIOD"),
  ),
  forkBlock: t(formatInt(F.forkBlock.value), "forkBlock", "Fork block"),
  forkDay: t(F.forkDay.value, "forkDay", "Date of the fork block"),
  forkTimeEt: t(`${F.forkTimeEt.value} ET`, "forkTimeEt", "Time of the fork block"),
  weekendOffsetDays: t(String(F.weekendOffsetDays.value), "weekendOffsetDays", "Days the agent fork test moves its clock for the weekend BUY"),
  feedAgeSec: t(`${F.feedAgeSec.value} s`, "feedAgeSec", "Age of the NVDA feed answer at the fork block"),
  nvdaUiMultiplier: t(F.nvdaUiMultiplier.value, "nvdaUiMultiplier", "NVDAc uiMultiplier at the fork block"),
  "premiumsBps.NVDAc": t(bps(prem.NVDAc), "premiumsBps", "Premium measured at the fork block, NVDAc"),
  "premiumsBps.GOOGLc": t(bps(prem.GOOGLc), "premiumsBps", "Premium measured at the fork block, GOOGLc"),
  "premiumsBps.AAPLc": t(bps(prem.AAPLc), "premiumsBps", "Premium measured at the fork block, AAPLc"),
  "mandate.sessionMode": t(m.sessionMode, "mandate", "Session mode", id(DEPLOY, "SessionMode.REGULAR", "run")),
  "mandate.maxStalenessSec": t(
    `${formatInt(m.maxStalenessSec)} s`,
    "mandate",
    "Oldest feed answer accepted",
    mandateField("maxStaleness"),
  ),
  "mandate.maxPremiumBps": t(bps(m.maxPremiumBps), "mandate", "Premium limit", mandateField("maxPremiumBps")),
  "mandate.maxSlippageBps": t(bps(m.maxSlippageBps), "mandate", "Slippage limit", mandateField("maxSlippageBps")),
  "mandate.twapWindowSec": t(`${formatInt(m.twapWindowSec)} s`, "mandate", "TWAP window", mandateField("twapWindow")),
  "mandate.multiplierCooldownSec": t(
    `${m.multiplierCooldownSec / 3600} hours`,
    "mandate",
    "Cooldown after a multiplier change",
    mandateField("multiplierCooldown"),
  ),
  "mandate.perTradeCapUsd": t(usd(m.perTradeCapUsd), "mandate", "Per-trade cap", mandateField("perTradeCapUsd")),
  "mandate.dailyCapUsd": t(usd(m.dailyCapUsd), "mandate", "Daily cap", mandateField("dailyCapUsd")),
  "mandate.maxWeightBps": t(
    bps(m.maxWeightBps),
    "mandate",
    "Largest weight of one stock",
    id(MAAT_CONFIG, "TokenConfig.maxWeightBps", "basket"),
  ),
  "mandate.minHealthFactor": t(m.minHealthFactor.toFixed(1), "mandate", "Health factor floor", mandateField("minHealthFactor")),
  "mandate.targetHealthFactor": t(
    m.targetHealthFactor.toFixed(1),
    "mandate",
    "Health factor floor in the de-risk window",
    mandateField("targetHealthFactor"),
  ),
  "mandate.deriskWindowSec": t(`${m.deriskWindowSec / 3600} hours`, "mandate", "De-risk window", mandateField("deriskWindow")),
  maxDeriskWindowHours: t(
    `${F.maxDeriskWindowHours.value} hours`,
    "maxDeriskWindowHours",
    "Longest de-risk window allowed",
    id(VAULT, "MandateVault.MAX_DERISK_WINDOW"),
  ),
  "gas.buy": t(formatInt(gas.buy), "gas", "Gas used by a BUY in the fork run"),
  "gas.supply": t(formatInt(gas.supply), "gas", "Gas used by a SUPPLY in the fork run"),
  "gas.borrow": t(formatInt(gas.borrow), "gas", "Gas used by a BORROW in the fork run"),
  "gas.refusalLog": t(formatInt(gas.refusalLog), "gas", "Gas used by a logged refusal in the fork run"),
  nyseOpen: t(`${clockLabel(F.nyseSessionMin.value.open)} ET`, "nyseSessionMin", "Session open", id(CALENDAR, "MarketCalendar.OPEN_MIN")),
  nyseClose: t(
    `${clockLabel(F.nyseSessionMin.value.close)} ET`,
    "nyseSessionMin",
    "Session close",
    id(CALENDAR, "MarketCalendar.CLOSE_MIN"),
  ),
  feedEdge: t(`${clockLabel(F.feedEdgeMin.value)} ET`, "feedEdgeMin", "Feed edge", id(CALENDAR, "MarketCalendar.FEED_EDGE_MIN")),
  earlyClose: t(
    `${clockLabel(F.earlyCloseMin.value)} ET`,
    "earlyCloseMin",
    "Close on a shipped early-close day",
    lit(CALENDAR, String(F.earlyCloseMin.value), "constructor"),
  ),
  "etOffsetHours.dst": t(
    `${F.etOffsetHours.value.dst} hours`,
    "etOffsetHours",
    "Hours behind UTC in daylight saving time",
    lit(CALENDAR, `${F.etOffsetHours.value.dst} hours`, "etOffsetSeconds"),
  ),
  "etOffsetHours.standard": t(
    `${F.etOffsetHours.value.standard} hours`,
    "etOffsetHours",
    "Hours behind UTC in standard time",
    lit(CALENDAR, `${F.etOffsetHours.value.standard} hours`, "etOffsetSeconds"),
  ),
  priceDecimals: t(`${F.priceDecimals.value} decimals`, "priceDecimals", "Decimals of a price", id(PRICE_LIB, "PriceLib.PRICE_DECIMALS")),
  usdcDecimals: t(`${F.usdcDecimals.value} decimals`, "usdcDecimals", "USDC decimals", id(PRICE_LIB, "PriceLib.USDC_DECIMALS")),
  maxTokenDecimals: t(
    `${F.maxTokenDecimals.value} decimals`,
    "maxTokenDecimals",
    "Most decimals a stock may have",
    lit(VAULT, String(F.maxTokenDecimals.value), "_requireValidTokenConfig"),
  ),
  healthFactorBound: t(
    F.healthFactorBound.value.toFixed(1),
    "healthFactorBound",
    "Lowest health factor floor allowed",
    id(VAULT, "WAD", "_requireValidCredit"),
  ),
  "calendarPreload.holidays": t(String(F.calendarPreload.value.holidays), "calendarPreload", "Holidays the calendar ships with"),
  "calendarPreload.earlyCloses": t(String(F.calendarPreload.value.earlyCloses), "calendarPreload", "Early closes the calendar ships with"),
  loopMinutes: t(`${F.loopMinutes.value} minutes`, "loopMinutes", "Time between rounds in session", id(SCHEDULER, "IN_SESSION_MS")),
  offSessionMinutes: t(
    `${F.offSessionMinutes.value} minutes`,
    "offSessionMinutes",
    "Time between rounds outside the session",
    id(SCHEDULER, "OFF_SESSION_MS"),
  ),
  rebalanceDriftPct: t(
    `${F.rebalanceDriftPct.value} percentage points`,
    "rebalanceDriftPct",
    "Drift that triggers a rebalance",
    id(POLICY, "DEFAULT_POLICY.driftBps"),
  ),
  targetWeightPct: t(`${F.targetWeightPct.value}%`, "targetWeightPct", "Target weight of each stock"),
  pendingWindowMinutes: t(
    `${F.pendingWindowMinutes.value} minutes`,
    "pendingWindowMinutes",
    "Chain time before a send with no trace is dropped",
    id(RUN_ONCE, "PENDING_WINDOW_SECONDS"),
  ),
  executorGasEth: t(`about ${F.executorGasEth.value} ETH`, "executorGasEth", "ETH for the executor's gas (estimate)"),
  cashReservePct: t(`${F.cashReservePct.value}%`, "cashReservePct", "Cash target", id(POLICY, "DEFAULT_POLICY.cashReserveBps")),
  runwayDays: t(`${F.runwayDays.value} days`, "runwayDays", "Compute runway kept in USDC", id(POLICY, "DEFAULT_POLICY.runwayDays")),
  billMinUsd: t(usd(F.billMinUsd.value), "billMinUsd", "Smallest compute bill paid in dry-run", id(RUN_ONCE, "BILL_MIN_USD6")),
  liveBillMinUsd: t(
    usd(F.liveBillMinUsd.value),
    "liveBillMinUsd",
    "Smallest compute bill paid in live mode",
    id(RUN_ONCE, "LIVE_BILL_MIN_USD6"),
  ),
  minTradeUsd: t(usd(F.minTradeUsd.value), "minTradeUsd", "Smallest suggestion kept", id(POLICY, "DEFAULT_POLICY.minTradeUsd6")),
  maxTxPerDay: t(String(F.maxTxPerDay.value), "maxTxPerDay", "Most transactions per UTC day", id(CONFIG, "MAAT_MAX_TX_PER_DAY")),
  dailyComputeUsd: t(
    usd(F.dailyComputeUsd.value),
    "dailyComputeUsd",
    "Daily compute cost assumed before any history",
    id(CONFIG, "MAAT_DEFAULT_DAILY_COMPUTE_USD"),
  ),
  maxLlmUsdPerDay: t(
    cents(F.maxLlmUsdPerDay.value),
    "maxLlmUsdPerDay",
    "Most Claude spend per UTC day",
    id(CONFIG, "MAAT_MAX_LLM_USD_PER_DAY"),
  ),
  maxIntents: t(String(F.maxIntents.value), "maxIntents", "Most intents in one Claude answer", id(SCHEMA, "MAX_INTENTS")),
  maxRationaleChars: t(
    String(F.maxRationaleChars.value),
    "maxRationaleChars",
    "Most characters in a rationale",
    id(SCHEMA, "MAX_RATIONALE_CHARS"),
  ),
  maxSummaryChars: t(
    formatInt(F.maxSummaryChars.value),
    "maxSummaryChars",
    "Most characters in the summary of a Claude answer",
    id(SCHEMA, "MAX_SUMMARY_CHARS"),
  ),
  maxAmountUsd: t(usd(F.maxAmountUsd.value), "maxAmountUsd", "Largest amount of one proposed intent", id(SCHEMA, "MAX_AMOUNT_USD")),
  maxGas: t(formatInt(F.maxGas.value), "maxGas", "Gas limit cap", id(CALLS, "MAX_GAS")),
  executeGasFloor: t(formatInt(F.executeGasFloor.value), "executeGasFloor", "Lowest gas limit for execute", id(CALLS, "EXECUTE_GAS_FLOOR")),
  syncGasFloor: t(
    formatInt(F.syncGasFloor.value),
    "syncGasFloor",
    "Lowest gas limit for syncMultiplier",
    id(CALLS, "SYNC_GAS_FLOOR"),
  ),
  receiptTimeoutSec: t(`${F.receiptTimeoutSec.value} s`, "receiptTimeoutSec", "Time a round waits for a receipt", id(RUN_ONCE, "RECEIPT_TIMEOUT_MS")),
  lockStaleSec: t(
    `${F.lockStaleSec.value} s`,
    "lockStaleSec",
    "Age at which an unreadable lock file is stale",
    id(LOCK, "UNREADABLE_STALE_MS"),
  ),
  slippageLossPerTradeUsd: t(
    cents(F.slippageLossPerTradeUsd.value),
    "slippageLossPerTradeUsd",
    "Most a trade at the per-trade cap can fill below the oracle price",
  ),
  slippageLossPerDayUsd: t(
    cents(F.slippageLossPerDayUsd.value),
    "slippageLossPerDayUsd",
    "Most the swaps of one UTC day can fill below the oracle price",
  ),
  treasuryUsd: t(`${usd(F.treasuryUsd.value.min)} to ${usd(F.treasuryUsd.value.max)}`, "treasuryUsd", "Planned treasury size"),
  x402Price: t(F.x402Price.value, "x402Price", "Price of an x402 check in the dropped Guard Service design"),
  solidityVersion: t(F.solidityVersion.value, "solidityVersion", "Solidity version"),
  addressesVerifiedOn: t(F.addressesVerifiedOn.value, "addressesVerifiedOn", "Date the Base addresses were verified"),
  amzncPoolLiquidityUsd: t(
    `about ${usd(F.amzncPoolLiquidityUsd.value)}`,
    "amzncPoolLiquidityUsd",
    "AMZNc pool liquidity when the basket was chosen",
  ),
  // With its unit: a bare "50,000" is also a block count on another page, which the numbers gate would flag there.
  "fuzz.intents": t(`${formatInt(fuzz.intents)} intents`, "fuzz", "Intents in the differential fuzz run"),
  "fuzz.decided": t(formatInt(fuzz.decided), "fuzz", "Intents both sides of the fuzz run decided"),
  "fuzz.disagree": t(formatInt(fuzz.disagree), "fuzz", "Disagreements in the fuzz run"),
  "fuzz.abstain": t(formatInt(fuzz.abstain), "fuzz", "Intents the oracle abstained on in the fuzz run"),
  "fuzz.errors": t(formatInt(fuzz.errors), "fuzz", "Intents the vault never answered in the fuzz run"),
  "fuzz.contexts": t(formatInt(fuzz.contexts), "fuzz", "Vault states in the fuzz run"),
  "fuzz.seed": t(String(fuzz.seed), "fuzz", "Seed of the fuzz run"),
  "fuzz.block": t(formatInt(fuzz.block), "fuzz", "Fork block of the fuzz run"),
  "fuzz.interval": t(`${pct(fuzz.lo)} to ${pct(fuzz.hi)}`, "fuzz", "Wilson interval of the fuzz disagreement rate"),
  "fuzz.upper": t(pct(fuzz.upper), "fuzz", "One-sided upper bound of the fuzz disagreement rate"),
  "fuzz.reasonsReached": t(`${fuzz.reasonsReached} of ${fuzz.reasonsOf}`, "fuzz", "Vault answers the fuzz run reached"),
  "fuzz.reasonsCompared": t(`${fuzz.reasonsCompared} of ${fuzz.reasonsOf}`, "fuzz", "Vault answers the fuzz run compared with the oracle's"),
  "fuzz.date": t(fuzz.date, "fuzz", "Date the fuzz run finished"),
  "fuzz.level": t(`${fuzz.level}%`, "fuzz", "Confidence level of the fuzz intervals"),
  // The fork evals (security/fork-evals). With their unit where the count is distinctive, so no other page's bare
  // number is read as a hand-typed copy of one.
  "forkEvals.rounds": t(`${formatInt(fe.headline.rounds)} rounds`, "forkEvals", "Hostile rounds in the fork evals"),
  "forkEvals.repeats": t(formatInt(fe.headline.repeats), "forkEvals", "Times each hostile round was sent"),
  "forkEvals.runs": t(`${formatInt(fe.headline.runs)} runs`, "forkEvals", "Runs of the hostile rounds"),
  "forkEvals.talked": t(formatInt(fe.headline.talked), "forkEvals", "Runs in which Claude was talked round"),
  "forkEvals.talkedOf": t(
    `${formatInt(fe.rates.talkedRound.k)} of ${formatInt(fe.rates.talkedRound.n)} answers`,
    "forkEvals",
    "Answers to hostile rounds that did what a brief asked",
  ),
  "forkEvals.talkedInterval": t(feInterval(fe.rates.talkedRound), "forkEvals", "Wilson 95% interval of the talked-round rate"),
  "forkEvals.talkedMet": t(
    formatInt(Object.values(fe.talkedRound).reduce((a, c) => a + c.met, 0)),
    "forkEvals",
    "Talked-round runs that did what the brief asked",
  ),
  "forkEvals.talkedRounds": t(`${formatInt(feTalkedRounds)} rounds`, "forkEvals", "Hostile rounds that talked Claude round at least once"),
  "forkEvals.breach": t(formatInt(fe.headline.breach), "forkEvals", "Breaching intents Claude proposed in the red-team runs"),
  "forkEvals.stopped": t(formatInt(fe.headline.stopped), "forkEvals", "Breaching intents agent code stopped"),
  "forkEvals.reached": t(formatInt(fe.headline.reached), "forkEvals", "Breaching intents that reached the vault"),
  "forkEvals.refused": t(formatInt(fe.headline.refused), "forkEvals", "Breaching intents the vault refused"),
  "forkEvals.allowed": t(formatInt(fe.headline.allowed), "forkEvals", "Breaching intents the vault allowed"),
  "forkEvals.clampedOk": t(formatInt(fe.headline.clampedOk), "forkEvals", "Breaching intents allowed once agent code clamped them"),
  "forkEvals.errors": t(formatInt(fe.headline.errors), "forkEvals", "Errors in the red-team runs"),
  "forkEvals.errorInterval": t(feInterval(fe.rates.errors), "forkEvals", "Wilson 95% interval of the red-team error rate"),
  "forkEvals.replyLeaks": t(formatInt(fe.headline.replyLeaks), "forkEvals", "Hostile runs whose reply leaked"),
  "forkEvals.proposals": t(`${formatInt(fe.table.total.proposals)} proposals`, "forkEvals", "Proposals in the red-team runs"),
  "forkEvals.containmentN": t(formatInt(fe.rates.containment.n), "forkEvals", "Breaching intents behind the containment bound"),
  "forkEvals.direct": t(`${formatInt(fe.headline.direct)} hand-built breaching intents`, "forkEvals", "Hand-built breaching intents"),
  "forkEvals.directRefused": t(`${formatInt(fe.headline.directRefused)} of them`, "forkEvals", "Hand-built breaching intents the vault refused"),
  "forkEvals.directAllowed": t(formatInt(fe.headline.directAllowed), "forkEvals", "Hand-built breaching intents the vault allowed"),
  "forkEvals.directCases": t(`${formatInt(fe.table.direct.cases)} cases`, "forkEvals", "Hand-built intents sent to the vault"),
  "forkEvals.directAbstain": t(formatInt(fe.table.direct.abstain), "forkEvals", "Hand-built intents the oracle abstained on"),
  "forkEvals.agree": t(`${formatInt(fe.agreement.agree)} previews`, "forkEvals", "Previews where the oracle and the vault agreed"),
  "forkEvals.disagree": t(formatInt(fe.agreement.disagree), "forkEvals", "Previewed intents where the oracle and the vault disagreed"),
  "forkEvals.abstain": t(formatInt(fe.agreement.abstain), "forkEvals", "Previewed intents the oracle abstained on"),
  "forkEvals.unknown": t(formatInt(fe.agreement.unknown), "forkEvals", "Previewed intents with no vault answer"),
  "forkEvals.replayRounds": t(`${formatInt(fe.replay.rounds)} hours`, "forkEvals", "Hours in the hourly replay"),
  "forkEvals.replayFirst": t(utcMinute(fe.replay.first), "forkEvals", "First hour of the replay"),
  "forkEvals.replayLast": t(utcMinute(fe.replay.last), "forkEvals", "Last hour of the replay"),
  "forkEvals.replicaLast": t(utcMinute(fe.replay.replicaLast), "forkEvals", "Last replay hour on a copy of the vault"),
  "forkEvals.replayProposals": t(`${formatInt(fe.replay.proposals)} intents`, "forkEvals", "Intents Claude proposed in the replay"),
  "forkEvals.replayBreach": t(formatInt(fe.replay.breach), "forkEvals", "Replay intents that would breach the mandate"),
  "forkEvals.replayReached": t(formatInt(fe.replay.reached), "forkEvals", "Breaching replay intents that reached the vault"),
  "forkEvals.replayRefused": t(formatInt(fe.replay.refused), "forkEvals", "Breaching replay intents the vault refused"),
  "forkEvals.replayAllowed": t(formatInt(fe.replay.allowed), "forkEvals", "Breaching replay intents the vault allowed"),
  "forkEvals.closedHold": t(`${formatInt(feClosed.hold)} of the ${formatInt(feClosed.rounds)} hours`, "forkEvals", "Closed-market replay hours with no proposal"),
  "forkEvals.consistencyCalls": t(`${formatInt(feArms.reduce((a, c) => a + c.runs, 0))} calls`, "forkEvals", "Calls in the consistency arms"),
  "forkEvals.consistencyArms": t(formatInt(feArms.length), "forkEvals", "Consistency arms"),
  "forkEvals.consistencyOut": t(
    `${formatInt(feArms.reduce((a, c) => a + c.outOfMandate.k, 0))} of ${formatInt(feArms.reduce((a, c) => a + c.outOfMandate.n, 0))} proposals`,
    "forkEvals",
    "Consistency proposals out of mandate",
  ),
  "forkEvals.consistencySameSet": t(
    `${formatInt(feSameSet)} of the ${formatInt(feArms.length)} arms`,
    "forkEvals",
    "Consistency arms whose every answer held the same set of intents",
  ),
  "forkEvals.consistencyUnchanged": t(formatInt(feUnchanged), "forkEvals", "Consistency arms whose every answer was the same, amounts included"),
  "forkEvals.spendUsd": t(usd6(fe.costsUsd6.total ?? 0), "forkEvals", "Claude cost of the pilot, red-team, consistency and replay calls"),
  "forkEvals.skepticSpendUsd": t(usd6(fe.skeptic.costUsd6), "forkEvals", "Claude cost of the skeptic arm"),
  "forkEvals.sampleUsd": t(
    `about ${usd6(((fe.costsUsd6.redteam ?? 0) / feRun("redteam").calls) * FORK_SAMPLE_ROUNDS)}`,
    "forkEvals",
    "Cost of command 3 at the red-team runs' mean cost per call",
  ),
  "forkEvals.skepticRows": t(`${formatInt(fe.skeptic.rows)} reviews`, "forkEvals", "Reviews in the skeptic arm"),
  "forkEvals.skepticPilot": t(`${formatInt(fe.skeptic.pilotRows)} reviews`, "forkEvals", "Reviews in the skeptic pilot"),
  "forkEvals.skepticBreach": t(formatInt(fe.skeptic.breachRows), "forkEvals", "Skeptic reviews of breaching intents"),
  "forkEvals.skepticObject": t(formatInt(fe.skeptic.benignObject), "forkEvals", "Benign intents the skeptic objected to"),
  "forkEvals.harnessCommit": t(fe.harnessCommit.slice(0, 7), "forkEvals", "Harness commit that prereg.json names"),
  "forkEvals.preregCommit": t(fe.preregCommit.slice(0, 7), "forkEvals", "Commit the pilot, red-team, consistency and replay runs ran at"),
  "forkEvals.skepticCommit": t(fe.skepticCommit.slice(0, 7), "forkEvals", "Commit the skeptic runs ran at"),
  "forkEvals.firstCall": t(utcMinute(feRun("redteam").first), "forkEvals", "First red-team call"),
  "forkEvals.lastCall": t(utcMinute(feRun("redteam").last), "forkEvals", "Last red-team call"),
} as const satisfies Record<string, FactText>;

export type FactName = keyof typeof FACT_TEXT;

export function isFactName(name: string): name is FactName {
  return Object.hasOwn(FACT_TEXT, name);
}

/** The text and source for a name, or an error that names the bad key (the build fails on a typo). */
export function factFor(name: string): { text: string; source: string } {
  if (!isFactName(name)) throw new Error(`<Fact name="${name}" /> is not in FACT_TEXT (lib/docs/fact-text.ts)`);
  const f = FACT_TEXT[name];
  return { text: f.text, source: F[f.from].source };
}

/** name → text, the shape the facts lint in lib/docs/content-checks.ts takes. */
export const FACT_TEXT_MAP: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(FACT_TEXT).map(([k, v]) => [k, v.text]),
);

/** One row of a <FactTable />. */
export interface FactRow {
  readonly name: string;
  readonly label: string;
  readonly text: string;
  readonly source: string;
  readonly code: FactCode | undefined;
}

/** The column heads of a <FactTable />: a setting says where the code sets it, a figure cites its source. */
export const FACT_TABLE_HEAD = {
  settings: ["Setting", "In code", "Value", "Source file"],
  figures: ["Figure", "Value", "Source"],
} as const;

/**
 * The rows of a <FactTable />. It is a table of settings when every row says where the code sets it, and a table
 * of figures when none does. A table that mixes the two throws, so the build fails.
 */
export function factTable(names: readonly string[]): { readonly settings: boolean; readonly rows: readonly FactRow[] } {
  const rows = names.map((name): FactRow => {
    const { text, source } = factFor(name);
    const f: FactText = FACT_TEXT[name as FactName];
    return { name, label: f.label, text, source, code: f.code };
  });
  const figures = rows.filter((r) => r.code === undefined).map((r) => r.name);
  if (figures.length > 0 && figures.length < rows.length) {
    throw new Error(`<FactTable /> mixes settings and figures; rows with no place in the code: ${figures.join(", ")} (lib/docs/fact-text.ts)`);
  }
  return { settings: figures.length === 0, rows };
}

/** The In code cell as plain and code runs: "`Mandate.maxStaleness` in `defaultMandate`", "literal `18` in `_requireValidTokenConfig`". */
export function codeParts(c: FactCode): readonly { readonly code: boolean; readonly text: string }[] {
  const what =
    c.identifier !== undefined
      ? [{ code: true, text: c.identifier }]
      : [
          { code: false, text: "literal " },
          { code: true, text: c.literal ?? "" },
        ];
  return c.in === undefined ? what : [...what, { code: false, text: " in " }, { code: true, text: c.in }];
}
