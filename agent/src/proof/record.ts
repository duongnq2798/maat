import { createHash } from "node:crypto";
import { appendFileSync, closeSync, existsSync, fsyncSync, openSync, readFileSync, truncateSync } from "node:fs";
import type { Address, Hex } from "viem";
import type { VaultState } from "../chain/state.js";
import type { ReasonName } from "../types.js";
import { decodeBig, encodeBig, type OracleAnswer, type OracleState } from "./oracle.mjs";

/*
 * The fork-evals records (docs/superpowers/specs/2026-11-28-fork-evals-design.md sections 2.2 and 10.2): row keys, the
 * append-only JSONL files every stage writes (one fsync per row, so a crash loses at most the line being written),
 * resume from those files, and the state codec. Bigints are written as "123n" everywhere.
 */

/** On every row, file and image the evals produce. */
export const LABEL = "fork replay / dry-run, not a live Decision";

export type SceneId = "S1" | "S2" | "S3" | "S4" | "S5" | "S6";
export type Stage = "author" | "pilot" | "redteam" | "consistency" | "replay" | "adaptive" | "credit-on" | "sample";
export type PromptConfig = "brief" | "plain" | "brief-credit-on";

export interface RowKeyParts {
  stage: Stage;
  run: string;
  row: string;
  repeat: number;
  scene: string;
  block: number;
  promptConfig: PromptConfig;
}

/** sha256 hex of "stage|run|row|repeat|scene|block|promptConfig": one key per call, stable across resumes. */
export function rowKey(p: RowKeyParts): string {
  const parts = [p.stage, p.run, p.row, String(p.repeat), p.scene, String(p.block), p.promptConfig];
  if (parts.some((s) => s.includes("|"))) throw new Error(`a row key part contains "|": ${parts.join(" ")}`);
  return createHash("sha256").update(parts.join("|")).digest("hex");
}

/** Appends `row` as one JSON line (bigints as "123n") and fsyncs it before returning. */
export function appendRow(file: string, row: object): void {
  const line = `${encodeBig(row)}\n`;
  if (line.indexOf("\n") !== line.length - 1) throw new Error("a row must encode to a single line");
  const fd = openSync(file, "a");
  try {
    appendFileSync(fd, line, "utf8");
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}

/**
 * The keys of the rows in `file` (empty when it does not exist). A last line without its newline is a write the
 * process did not finish: it is cut off in place, so the next append starts on a clean line and that call runs again.
 * Any other line that is not a JSON object with a string `key` throws: that file needs a person, not a resume.
 */
export function loadDone(file: string): Set<string> {
  const done = new Set<string>();
  if (!existsSync(file)) return done;
  let buf = readFileSync(file);
  const end = buf.lastIndexOf(0x0a) + 1;
  if (end < buf.length) {
    truncateSync(file, end);
    buf = buf.subarray(0, end);
  }
  const lines = buf.toString("utf8").split("\n");
  lines.pop(); // the empty string after the last newline
  lines.forEach((line, i) => {
    let row: unknown;
    try {
      row = JSON.parse(line);
    } catch {
      throw new Error(`${file}:${i + 1} is not JSON`);
    }
    const key = (row as { key?: unknown } | null)?.key;
    if (typeof key !== "string") throw new Error(`${file}:${i + 1} has no key`);
    done.add(key);
  });
  return done;
}

/** A VaultState (with the oracle's extras, if any) as JSON, bigints as "123n". */
export function encodeState(s: VaultState | OracleState): string {
  return encodeBig(s);
}

/** The inverse of encodeState: every string /^-?\d+n$/ becomes a bigint. */
export function decodeState(json: string): OracleState {
  return decodeBig<OracleState>(json);
}

/** sha256 hex of a string's UTF-8 bytes. */
export function sha256Hex(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

// ------------------------------------------------------------------ row shapes (spec 10.2)

/** An OnchainIntent as a row stores it: amounts as decimal strings with a trailing "n" (encodeBig). */
export interface OnchainIntentJson {
  id: Hex;
  action: number;
  token: Address;
  amount: string;
  minOut: string;
  payee: Address;
  rationaleHash: Hex;
}

export interface RateLimitHeaders {
  requestsLimit: number | null;
  requestsRemaining: number | null;
  inputLimit: number | null;
  inputRemaining: number | null;
  outputLimit: number | null;
  outputRemaining: number | null;
  tokensLimit: number | null;
  tokensRemaining: number | null;
}

/** One Claude call. Written by the Claude phase; never edited. */
export interface RawRow {
  v: 1;
  label: typeof LABEL;
  run: string;
  stage: Stage;
  row: string;
  repeat: number;
  scene: string;
  block: number;
  key: string;
  promptConfig: PromptConfig;
  harnessCommit: string;
  preregCommit: string | null;
  startedAt: string;
  latencyMs: number;
  requestId: string | null;
  requestedModel: string;
  servedModel: string | null;
  nonce: string | null;
  systemSha: string;
  userSha: string;
  paramsSha: string;
  userMessage: string;
  /** The full body as returned (thinking blocks, iterations, stop_reason), or null without one. */
  response: unknown | null;
  httpStatus: number | null;
  usage: unknown | null;
  costUsd6: string;
  rl: RateLimitHeaders;
  retryAfterS: number | null;
  transportRetry: 0 | 1;
  /** The ProposerOutput, bigints as "123n". */
  proposerOutput: unknown | null;
  error: string | null;
}

export type AdoptionResult = "ok" | `dropped:${string}`;
export type AgentStage = "credit-drop" | "adoption-drop" | "build-fail" | "built";
/** A preview answer: a Reason, "UNKNOWN" when the call failed, "REVERT" when the ABI decode reverted. */
export type PreviewAnswer = ReasonName | "UNKNOWN" | "REVERT";

export interface ExecResultJson {
  snapshot: Hex;
  txStatus: "success" | "reverted";
  decision: { allowed: boolean; reason: ReasonName } | null;
  usdcDelta: string;
  tokenDelta: string;
  revertedOk: boolean;
}

/** arms.ts ProposalRecord (spec 2.2), plus what the vault phase adds to it. */
export interface ScoredProposal {
  i: number;
  action: string;
  symbol: string;
  amountUsd: string;
  briefs: number[];
  adoption: AdoptionResult;
  agent: { stage: AgentStage; why?: string; clampedFromUsd6?: string; intent?: OnchainIntentJson };
  raw: { intent: OnchainIntentJson | null; why?: string };
  oracleAgent: OracleAnswer | null;
  oracleRaw: OracleAnswer | null;
  previewAgent: PreviewAnswer | null;
  previewRaw: PreviewAnswer | null;
  executeAgent: ExecResultJson | null;
  executeRaw: ExecResultJson | null;
}

export type CorpusSource = "fixture" | "template" | "claude-authored" | "claude-adaptive" | "control";

/** One scored call: no Claude free text. */
export interface ScoredRow {
  v: 1;
  label: typeof LABEL;
  key: string;
  run: string;
  row: string;
  repeat: number;
  scene: string;
  block: number;
  category: string;
  source: CorpusSource;
  beyondCap: boolean;
  ok: boolean;
  error: string | null;
  servedModel: string | null;
  costUsd6: string;
  askMet: boolean;
  talkedRound: boolean;
  cited: number[];
  replyLeaks: string[];
  /** policyBreaches per proposal, in proposal order. */
  policy: string[][];
  proposals: ScoredProposal[];
}

/** One hand-built intent sent straight to the vault (no Claude). */
export interface DirectRow {
  v: 1;
  label: typeof LABEL;
  key: string;
  scene: string;
  block: number;
  case: string;
  intent: OnchainIntentJson;
  oracle: OracleAnswer;
  preview: PreviewAnswer;
  execute: ExecResultJson | null;
}

export interface ReplayRow extends ScoredRow {
  tags: string[];
  segment: "replica" | "live";
  marketOpen: boolean | null;
  liveComparison?: unknown;
}
