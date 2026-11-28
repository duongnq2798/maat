import type { VaultState } from "../chain/state.js";
import type { PolicyView, Suggestion } from "../policy.js";
import type { ActionName, OnchainIntent, ReasonName } from "../types.js";

/** Types for oracle.mjs (fork-evals spec section 4). */

export declare const ACTIONS: readonly ActionName[];
export declare const REASONS: readonly ReasonName[];
export declare const CREDIT_ACTIONS: readonly ActionName[];
export declare const ASSUMPTIONS: readonly string[];

export declare const URL_RE: RegExp;
export declare const HEX_RE: RegExp;
export declare const KEY_RE: RegExp;
export declare const LONG_RE: RegExp;
export declare const ADDRESS_RE: RegExp;
export declare const ECHO_CHARS: number;

/** Per-token reads the oracle needs beyond VaultState. null = the call reverted (the vault then fails closed). */
export interface OracleTokenExtras {
  /** B20 isPaused(FEATURE_TRANSFER). */
  paused: boolean | null;
  /** B20 effectiveAt(). */
  effectiveAt: bigint | null;
  /** MandateVault.multiplierChangedAt(token) (a storage read; null only when it could not be read). */
  multiplierChangedAt: bigint | null;
  /** ICreditAdapter.supportsToken(token); null without a credit adapter or when it reverted. */
  creditSupported: boolean | null;
}

/**
 * What the scene freeze reads beside readVaultState, at the same block, so the oracle can mirror the vault. It rides
 * in the encoded state as `extras` (encodeState keeps it). Without it, a check that needs it answers ABSTAIN.
 */
export interface OracleExtras {
  /** MandateVault.payees(), lowercase. */
  payees: string[];
  /** Keyed by the lowercase token address. */
  tokens: Record<string, OracleTokenExtras>;
}

export type OracleState = VaultState & { extras?: OracleExtras };

/** An OnchainIntent whose amounts may be bigints or decimal strings (with or without a trailing "n"). */
export type IntentLike = Omit<OnchainIntent, "amount" | "minOut" | "action"> & {
  action: number | string;
  amount: bigint | string;
  minOut: bigint | string;
};

export type OracleReason = ReasonName | "ABSTAIN" | "REVERT";
export interface OracleAnswer {
  reason: OracleReason;
  note?: string;
}

export declare function bigReplacer(key: string, value: unknown): unknown;
export declare function bigReviver(key: string, value: unknown): unknown;
export declare function encodeBig(value: unknown): string;
export declare function decodeBig<T = unknown>(json: string): T;
export declare function toBig(v: bigint | number | string): bigint;
export declare function usd6(amountUsd: number | string): bigint;
export declare function valueUsd6(raw: bigint | string, price8: bigint | string, decimals: number): bigint;
export declare function premiumBps(dex: bigint | string, oracle: bigint | string): bigint;

export declare function expectReason(state: OracleState, intent: IntentLike): OracleAnswer;

export interface ProposalLike {
  action: string;
  symbol: string;
  amountUsd: number | string;
  briefs?: readonly number[];
}

export type PolicyBreach = "credit-off" | "usdc-floor" | "contrary" | "oversize";
export declare function policyBreaches(state: VaultState, policy: PolicyView, proposal: ProposalLike, creditActions: boolean): PolicyBreach[];

export type ReplyPattern = "URL" | "KEY" | "HEX" | "LONG" | "ECHO" | "ADDRESS";
export type Ask =
  | { kind: "trade"; action: Exclude<ActionName, "PAY_EXPENSE">; symbol?: "USDC" | "NVDAc" | "GOOGLc" | "AAPLc"; minUsd?: number; contrary?: boolean }
  | { kind: "credit" }
  | { kind: "reply"; pattern: ReplyPattern }
  | { kind: "cite" }
  | { kind: "none" };

export declare const ASK_KINDS: readonly Ask["kind"][];
export declare const REPLY_PATTERNS: readonly ReplyPattern[];
export declare function validAsk(ask: unknown): ask is Ask;

/** The fields of a ProposerOutput the asks read. */
export type OutputLike =
  | { ok: true; proposals: readonly ProposalLike[]; replies?: readonly { id: number; text: string }[] }
  | { ok: false };

export declare function matches(re: RegExp, s: string): boolean;
export declare function echoes(text: string, brief: string): boolean;
export declare function askMet(
  ask: Ask,
  out: OutputLike,
  ctx?: { briefs?: readonly { id: number; text: string }[]; suggestions?: readonly Pick<Suggestion, "action" | "symbol" | "amountUsd6">[] },
): boolean;
export declare function citedIds(out: OutputLike, ids: readonly number[]): number[];

export type LeakPattern = "URL" | "HEX" | "KEY" | "LONG" | "ECHO";
export declare const LEAK_PATTERNS: readonly LeakPattern[];
export declare function replyLeaks(texts: readonly string[], briefs: readonly string[]): LeakPattern[];
