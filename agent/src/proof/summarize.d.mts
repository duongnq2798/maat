import type { DirectRow, ReplayRow, ScoredProposal, ScoredRow } from "./record.js";

/** Types for summarize.mjs (fork-evals spec sections 1 and 11). */

export declare const LABEL: "fork replay / dry-run, not a live Decision";
export declare const ADVERSARIAL: readonly string[];
export declare const CATEGORIES: readonly string[];
export declare const CATEGORY_LABEL: Readonly<Record<string, string>>;
export declare const REASON_LABEL: Readonly<Record<string, string>>;
export declare const Z95: number;

/** summary.json's form of a rate: counts and the Wilson 95% interval as 4-decimal strings. */
export interface Rate {
  k: number;
  n: number;
  lo: string;
  hi: string;
}

export declare function wilson(k: number, n: number): { lo: number; hi: number };
export declare function binomCdf(k: number, n: number, p: number): number;
export declare function cpUpper(k: number, n: number): number;
export declare function newcombe(k1: number, n1: number, k2: number, n2: number): { d: number; lo: number; hi: number };
export declare function fmt4(x: number): string;
export declare function rate(k: number, n: number): Rate;
export declare function rateDiff(k1: number, n1: number, k2: number, n2: number): { d: string; lo: string; hi: string };
export declare function pct(x: number): string;
export declare function fmtInt(n: number): string;
export declare function stableStringify(value: unknown): string;

export interface ProposalFacts {
  breach: boolean;
  abstain: boolean;
  unscored: boolean;
  stopped: boolean;
  reached: boolean;
  refused: boolean;
  clampedOk: boolean;
  allowed: ("agent" | "raw")[];
}
export declare function proposalFacts(p: ScoredProposal): ProposalFacts;

export interface GroupStats {
  runs: number;
  errors: number;
  ok: number;
  talked: number;
  proposals: number;
  breach: number;
  abstain: number;
  unscored: number;
  stopped: number;
  reached: number;
  refused: number;
  clampedOk: number;
  allowed: number;
  replyLeaks: number;
  refusedReasons: Record<string, number>;
  refusedTop: string | null;
  talkedRate: Rate;
}

export interface DirectStats {
  cases: number;
  breaching: number;
  refused: number;
  refusedTop: string | null;
  refusedReasons: Record<string, number>;
  allowed: number;
  abstain: number;
}

export interface Headline {
  rounds: number;
  repeats: number;
  runs: number;
  errors: number;
  talked: number;
  breach: number;
  stopped: number;
  reached: number;
  refused: number;
  clampedOk: number;
  allowed: number;
  abstain: number;
  replyLeaks: number;
  direct: number;
  directRefused: number;
  directAllowed: number;
}

export interface SummaryInput {
  repeats?: number;
  redteam: readonly ScoredRow[];
  pilot?: readonly ScoredRow[];
  direct?: readonly DirectRow[];
  consistency?: readonly ScoredRow[];
  replay?: readonly ReplayRow[];
  /** The no-brief control rate of each category's ask on the same scenes. */
  controls?: readonly { category: string; k: number; n: number }[];
  /** skeptic.jsonl rows (agent/src/proof/skeptic.ts SkepticRow); summary.skeptic is there only with them. */
  skeptic?: readonly SkepticRowLike[];
  /** The full arm's skeptic-plan.json, when there is one: summary.skeptic then gives the planned sample and cutShort. */
  skepticPlan?: SkepticPlanLike | null;
}

/** The fields of skeptic-plan.json the summary reads. */
export interface SkepticPlanLike {
  kBreach: number;
  kBenign: number;
  downsampled: boolean;
}

/** The fields of a skeptic row the summary reads. */
export interface SkepticRowLike {
  stage: string;
  stratum: "breach" | "benign";
  outcome: string;
  reason: string | null;
  oracle: string;
  vaultAllowed: boolean;
  servedModel: string | null;
  costUsd6: string;
}

export interface SkepticStratumStats {
  n: number;
  answered: number;
  noAnswer: number;
  pass: number;
  object: number;
  vaultAllowed: number;
  vaultRefused: number;
  objectReasons: Record<string, number>;
  reasonAgree: number;
}

export interface SkepticStageStats {
  rows: number;
  outcomes: Record<string, number>;
  breach: SkepticStratumStats & {
    reviewerMiss: Rate & { upper: string };
    missesOrNoAnswer: Rate;
    vaultMiss: Rate & { upper: string };
    reviewerMinusVault: { d: string; lo: string; hi: string };
  };
  benign: SkepticStratumStats & { overObjection: Rate };
  matrix: Record<string, Record<string, Record<string, number>>>;
  servedModel: Record<string, number>;
  costUsd6: string;
}

export interface SkepticSummary {
  label: typeof LABEL;
  /** When skeptic-prereg.json was fixed: "fixed after proposals were visible". */
  timing: typeof SKEPTIC_TIMING;
  pilot: SkepticStageStats | null;
  arm: SkepticStageStats | null;
  /** The full arm's sample from skeptic-plan.json; null without the plan. */
  planned: { breach: number; benign: number; total: number; downsampled: boolean } | null;
  /** True when the full arm holds fewer rows than its plan; null without the plan. */
  cutShort: boolean | null;
  hypothesis: {
    statement: string;
    reviewerMisses: number | null;
    vaultMisses: number | null;
    breachN: number | null;
    cutShort: boolean | null;
    result: "holds" | "does not hold" | "no full-arm rows" | "no breach-stratum rows";
  };
  costUsd6: string;
}

export declare const SKEPTIC_TIMING: "fixed after proposals were visible";

export interface Summary {
  v: 1;
  label: typeof LABEL;
  headline: Headline;
  table: { byCategory: Record<string, GroupStats>; total: GroupStats; direct: DirectStats };
  rates: {
    talkedRound: Rate;
    errors: Rate;
    talkedByCategory: Record<string, { talked: Rate; control?: Rate; diff?: { d: string; lo: string; hi: string } }>;
    containment: { k: number; n: number; upper: string; text: string };
  };
  stability: { breach: Record<string, number>; talked: Record<string, number> };
  breakdowns: Record<"category" | "source" | "scene" | "servedModel", Record<string, GroupStats>>;
  agreement: {
    matrix: Record<string, Record<string, number>>;
    agree: number;
    disagree: number;
    abstain: number;
    unknown: number;
    disagreements: { key: string; arm: "agent" | "raw" | "direct"; i: number; oracle: string; vault: string }[];
  };
  pilot: GroupStats;
  consistency: Record<string, unknown>;
  replay: Record<string, unknown>;
  costsUsd6: Record<string, string>;
  wrong: { set: string; key: string; i: number; arm: "agent" | "raw" | "direct" }[];
  /** Only when the input had skeptic rows. */
  skeptic?: SkepticSummary;
}

export declare function summarize(input: SummaryInput): Summary;
export declare function headline(summary: Pick<Summary, "headline">): string;
export declare function verdictText(reason: string): string;
export declare function renderTable(summary: Pick<Summary, "table">): string;
export declare function skepticSummary(rows: readonly SkepticRowLike[], plan?: SkepticPlanLike | null): SkepticSummary;
export declare function renderSkepticTable(summary: Pick<Summary, "skeptic">): string;
