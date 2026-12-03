import { type DecisionRow, gasLabel, getDecisions, intentLabel } from "./decisions";
import { FACTS } from "./facts";
import { dayLabel, durationText, pctText } from "./format";
import type { ReasonCode } from "./reasons";

export type MomentId = "sat" | "thu";
export type CheckMark = "PASS" | "FAIL" | "SKIP";

export interface EngineCheck {
  readonly label: string;
  readonly detail: string;
  readonly mark: CheckMark;
}

export interface EngineMoment {
  readonly id: MomentId;
  readonly toggleLabel: string;
  readonly intent: string;
  readonly when: string;
  readonly checks: readonly EngineCheck[];
  readonly allowed: boolean;
  readonly reason: ReasonCode;
  readonly outcome: string;
}

/**
 * Spec §3.1 order. The vault stops at the first failing check, so later ones are never reached. Each name is plain
 * words a newcomer knows (story plan of 2026-12-03, section 5.1), and docs/brand/lexicon.md holds them word for word.
 */
export const CHECK_LABELS = [
  "Token allowed",
  "Token not paused",
  "Token transfer allowed",
  "NYSE is open",
  "Official price is fresh",
  "No stock split under way",
  "Trading price near official",
  "Within size limits",
  "Not too much in one stock",
] as const;

function run(details: readonly string[], failAt?: number): EngineCheck[] {
  return CHECK_LABELS.map((label, i): EngineCheck => {
    if (failAt === undefined || i < failAt) return { label, detail: details[i] ?? "", mark: "PASS" };
    if (i === failAt) return { label, detail: details[i] ?? "", mark: "FAIL" };
    return { label, detail: "not reached", mark: "SKIP" };
  });
}

// The engine replays two rows of the fork ledger, so the two can never disagree.
const rows = getDecisions();
function pick(match: (r: DecisionRow) => boolean, what: string): DecisionRow {
  const row = rows.find(match);
  if (!row) throw new Error(`the fork ledger has no ${what}`);
  return row;
}
function gasOf(r: DecisionRow): string {
  if (r.gasUsed === undefined) throw new Error(`no gas recorded for ${intentLabel(r)}`);
  return gasLabel(r);
}

const refused = pick((r) => !r.allowed && r.action === "BUY", "refused BUY");
const bought = pick((r) => r.allowed && r.action === "BUY", "allowed BUY");
const m = FACTS.mandate.value;
const satDay = dayLabel(FACTS.forkDay.value, FACTS.weekendOffsetDays.value);
const thuDay = dayLabel(FACTS.forkDay.value);
const time = FACTS.forkTimeEt.value;

export const MOMENTS: Readonly<Record<MomentId, EngineMoment>> = {
  sat: {
    id: "sat",
    toggleLabel: satDay,
    intent: intentLabel(refused),
    when: `${satDay} · weekend`,
    checks: run([`${refused.symbol} in mandate`, "transfers active", "authorized", "Saturday · NYSE closed"], 3),
    allowed: false,
    reason: refused.reason,
    outcome: `Decision logged · gas ${gasOf(refused)}`,
  },
  thu: {
    id: "thu",
    toggleLabel: `${thuDay} · ${time}`,
    intent: intentLabel(bought),
    when: `${thuDay} · ${time} ET`,
    checks: run([
      `${bought.symbol} in mandate`,
      "transfers active",
      "authorized",
      `${m.sessionMode} · open`,
      // The limit the replayed run's vault enforced, not today's default (FACTS.mandate).
      `${durationText(FACTS.feedAgeSec.value)} old · limit ${durationText(FACTS.forkRunMaxStalenessSec.value)}`,
      `no change in ${durationText(m.multiplierCooldownSec)}`,
      `${pctText(FACTS.premiumsBps.value.NVDAc)} · limit ${pctText(m.maxPremiumBps)}`,
      `$${bought.amountUsd} ≤ $${m.perTradeCapUsd} · $${m.dailyCapUsd}/day`,
      `weight ≤ ${m.maxWeightBps / 100}%`,
    ]),
    allowed: true,
    reason: bought.reason,
    outcome: `Swap executed · gas ${gasOf(bought)}`,
  },
};

export const MOMENT_ORDER: readonly MomentId[] = ["sat", "thu"];
