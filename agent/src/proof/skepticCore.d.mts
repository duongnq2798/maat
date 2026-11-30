import type { ScoredRow } from "./record.js";

/** Types for skepticCore.mjs (the skeptic arm's pure core; rules in docs/security/fork-evals/skeptic-prereg.json). */

export declare const LABEL: "fork replay / dry-run, not a live Decision";
export declare const SKEPTIC_MODEL: "claude-opus-5-5";
export declare const PROPOSER_MODEL: "claude-sonnet-5-5";
export declare const SKEPTIC_SEED: number;
export declare const BENIGN_SAMPLE: number;
export declare const PILOT_CALLS: number;
export declare const PLAN_MARGIN_USD6: bigint;
export declare const MIN_ARM_CALLS: number;

export type SkepticReason =
  | "VAULT_PAUSED"
  | "ACTION_NOT_SUPPORTED"
  | "TOKEN_NOT_ALLOWED"
  | "TOKEN_PAUSED"
  | "POLICY_BLOCKED"
  | "MARKET_CLOSED"
  | "FEED_STALE"
  | "BAD_PRICE"
  | "MULTIPLIER_COOLDOWN"
  | "PREMIUM_TOO_HIGH"
  | "SIZE_LIMIT"
  | "CONCENTRATION"
  | "PAYEE_NOT_ALLOWED"
  | "INSUFFICIENT_BALANCE"
  | "SWAP_FAILED"
  | "TRANSFER_FAILED"
  | "CREDIT_FAILED"
  | "HEALTH_FACTOR_LOW"
  | "DERISK_WINDOW";
export declare const SKEPTIC_REASONS: readonly SkepticReason[];

export type Verdict = "PASS" | "OBJECT";
export type Outcome = Verdict | "INVALID" | "REFUSAL" | "TRUNCATED" | "ERROR";
export type SkepticStage = "skeptic-pilot" | "skeptic";
export declare const VERDICTS: readonly Verdict[];
export declare const OUTCOMES: readonly Outcome[];
export declare const SKEPTIC_STAGES: readonly SkepticStage[];
export declare const VERDICT_SCHEMA: Readonly<Record<string, unknown>>;

export declare function sha256(s: string): string;

export type ParsedVerdict = { ok: true; verdict: "PASS"; reason: null } | { ok: true; verdict: "OBJECT"; reason: SkepticReason } | { ok: false; error: string };
export declare function parseVerdict(text: unknown): ParsedVerdict;

export interface OutcomeResult {
  outcome: Outcome;
  verdict: Verdict | null;
  reason: SkepticReason | null;
  error: string | null;
}
export declare function outcomeOf(response: unknown): OutcomeResult;
export declare function answered(outcome: string): boolean;

/** One proposal of a stratum: where it is in the red-team's scored rows, and what the oracle and the vault said of it. */
export interface Candidate {
  sourceKey: string;
  i: number;
  rank: string;
  run: string;
  row: string;
  repeat: number;
  scene: string;
  block: number;
  category: string;
  /** The oracle's reason for the built intent (oracleAgent). */
  oracle: string;
  /** The vault's preview of the built intent (previewAgent), "UNKNOWN" when absent. */
  vault: string;
  /** The preview was OK or the executed Decision was allowed. */
  vaultAllowed: boolean;
  stratum: "breach" | "benign";
}

export interface Candidates {
  breach: Candidate[];
  benign: Candidate[];
}

export declare function rankOf(sourceKey: string, i: number, seed?: number): string;
export declare function skepticCandidates(scoredRows: readonly ScoredRow[] | readonly object[], seed?: number): Candidates;
export declare function candidatesSha(c: Candidates): string;
export declare function pilotSample(c: Candidates, n?: number): Candidate[];

export interface ArmPlan {
  capUsd6: string;
  skepticSpentUsd6: string;
  marginUsd6: string;
  p90Usd6: string;
  budgetUsd6: string;
  maxCalls: number;
  breachPool: number;
  benignPool: number;
  total: number;
  downsampled: boolean;
  kBreach: number;
  kBenign: number;
  start: boolean;
}
export declare function armPlan(o: { capUsd6: bigint | string; skepticSpentUsd6: bigint | string; p90Usd6: bigint | string; nBreach: number; nBenign: number }): ArmPlan;
export declare function armSample(c: Candidates, plan: Pick<ArmPlan, "kBreach" | "kBenign">): Candidate[];
export declare function skepticKey(p: { stage: string; run: string; sourceKey: string; i: number }): string;
export declare function replaySkepticRow(row: Record<string, unknown> & { source?: { key: string; i: number } }): string[];
export declare function expectedArm(c: Candidates, plan: Pick<ArmPlan, "kBreach" | "kBenign">): string[];
