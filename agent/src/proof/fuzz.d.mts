import type { OracleReason, OracleState } from "./oracle.mjs";

/** Types for fuzz.mjs (the differential fuzz, WOW plan T2). */

export declare const LABEL: string;
export declare const FUZZ_SEED: number;
export declare const UNKNOWN_ACTIONS: readonly number[];
export declare const MAX_UINT: bigint;
export declare const ZERO: string;
export declare const DEAD: string;
export declare const ADDRESS_POOL: number;
export declare const INTERVAL_METHOD: string;
export declare const ACTION_WEIGHTS: readonly (readonly [string, number])[];
export declare const CLASSES: readonly DisagreementClass[];

export declare function mulberry32(seed: number): () => number;
export declare function fnv1a(s: string): number;
export declare function contextSeed(seed: number, contextId: string): number;
export declare class Rng {
  constructor(seed: number);
  next(): number;
  int(n: number): number;
  pick<T>(list: readonly T[]): T;
  weighted(entries: readonly (readonly [string, number])[]): string;
  u32(): number;
  bits(n: number): bigint;
  hex(bytes: number): string;
}
export declare function addressPool(seed: number, n?: number): string[];

/** A generated intent: addresses lowercase, amounts bigint, action any uint8. */
export interface FuzzIntent {
  id: `0x${string}`;
  action: number;
  token: `0x${string}`;
  amount: bigint;
  minOut: bigint;
  payee: `0x${string}`;
  rationaleHash: `0x${string}`;
}
export interface FuzzTags {
  action: string;
  asset: string;
  amount: string;
  payee: string;
}
export interface Generated {
  case: number;
  intent: FuzzIntent;
  tags: FuzzTags;
}

export declare function weightEdge(state: OracleState, t: OracleState["tokens"][number]): bigint | null;
export declare function rawAbove(t: OracleState["tokens"][number], usd6: bigint): bigint | null;
export declare function amountEdges(state: OracleState, action: string, token: string): [string, bigint][];
export declare function generateIntents(state: OracleState, o: { seed: number; context: string; count: number; start?: number }): Generated[];

export type VaultAnswer = OracleReason | "UNKNOWN";
export type Verdict = "agree" | "disagree" | "abstain" | "error";
export declare const ABSTAIN_ANSWERS: { readonly borrow: readonly VaultAnswer[]; readonly zeroAddress: readonly VaultAnswer[] };
export declare function abstainAnswers(note: string | undefined): readonly VaultAnswer[];
export declare function verdict(oracle: OracleReason, vault: VaultAnswer | undefined | null, note?: string): Verdict;

export interface Compared {
  case: number;
  tags: FuzzTags;
  intent: FuzzIntent;
  oracle: OracleReason;
  note?: string;
  vault: VaultAnswer;
  verdict: Verdict;
}
export declare function compare(state: OracleState, generated: readonly Generated[], vaultAnswers: readonly VaultAnswer[]): Compared[];
export declare function runContext(o: {
  state: OracleState;
  generated: readonly Generated[];
  preview: (intents: FuzzIntent[]) => Promise<readonly VaultAnswer[]>;
  chunk?: number;
}): Promise<Compared[]>;

export interface Counts {
  intents: number;
  agree: number;
  disagree: number;
  abstain: number;
  errors: number;
}
export interface Tally extends Counts {
  decided: number;
  matrix: Record<string, number>;
  byAction: Record<string, Counts>;
  vaultReasons: Record<string, number>;
}
export declare function tally(rows: readonly Compared[]): Tally;
export declare function addTallies(list: readonly Tally[]): Tally;

export interface Interval {
  method: string;
  disagree: number;
  decided: number;
  rate: number;
  lo: number;
  hi: number;
  upper: number;
}
export declare function interval(disagree: number, decided: number): Interval;
export declare function signature(r: Pick<Compared, "tags" | "oracle" | "vault">): string;

export declare function encodeAnswers(answers: readonly VaultAnswer[]): string;
export declare function decodeAnswers(s: string): VaultAnswer[];
export declare function shares(total: number, ids: readonly string[]): Record<string, number>;
export declare function intentJson(i: FuzzIntent): {
  id: string;
  action: number;
  asset: string;
  amount: string;
  minOut: string;
  payee: string;
  rationaleHash: string;
};
export declare function sha256(s: string): string;

export type DisagreementClass = "oracle bug" | "vault behaviour the oracle does not model" | "real vault finding" | "unclassified";
export type Classes = Record<string, { class: Exclude<DisagreementClass, "unclassified">; why: string }>;

/** The answers file: what a run read and what the vault answered, enough to rebuild the results with no network. */
export interface AnswersDoc {
  v: 1;
  kind: "full" | "pilot";
  seed: number;
  fork: { rpc: string; block: number; timestamp: number; iso: string };
  anvil: string;
  node: string;
  vault: string;
  executor: string | null;
  harnessCommit: string;
  command: string;
  startedAt: string;
  finishedAt: string;
  retried: number;
  skipped: { id: string; why: string }[];
  contexts: {
    id: string;
    label: string;
    at: string;
    block: number;
    timestamp: number;
    setup: Record<string, unknown>[];
    stateJson: string;
    stateSha256: string;
    /** One character per intent (encodeAnswers). */
    answers: string;
  }[];
}

export declare function reproduceLine(doc: Pick<AnswersDoc, "fork" | "seed">, context: string, i: number): string;

export interface Disagreement {
  context: string;
  case: number;
  signature: string;
  class: DisagreementClass;
  tags: FuzzTags;
  intent: ReturnType<typeof intentJson>;
  oracle: OracleReason;
  note?: string;
  vault: VaultAnswer;
  reproduce: string;
}

export interface Results {
  v: 1;
  label: string;
  kind: "full" | "pilot";
  seed: number;
  intents: number;
  fork: AnswersDoc["fork"];
  anvil: string;
  node: string;
  vault: string;
  executor: string | null;
  harnessCommit: string;
  command: string;
  verify: string;
  startedAt: string;
  finishedAt: string;
  retried: number;
  skipped: AnswersDoc["skipped"];
  compared: { oracle: string; vault: string };
  totals: Counts & { decided: number; contexts: number; reasonsReached: { vault: number; oracle: number; of: number } };
  interval: Interval;
  vaultReasons: Record<string, number>;
  matrix: Record<string, number>;
  byAction: Record<string, Counts>;
  contexts: (Counts & {
    id: string;
    label: string;
    at: string;
    block: number;
    timestamp: number;
    marketOpen: boolean | null;
    paused: boolean;
    stateSha256: string;
    setup: Record<string, unknown>[];
    vaultReasons: Record<string, number>;
  })[];
  groups: { signature: string; count: number; class: DisagreementClass; why: string | null }[];
  disagreements: Disagreement[];
}
export declare function buildResults(doc: AnswersDoc, classes?: Classes): Results;
export declare function resultsText(results: Results): string;
