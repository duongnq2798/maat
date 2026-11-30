// The shapes the fork-evals runner (capture, ledger, pace, verifyDeep and scripts/fork-evals.ts) calls the other
// fork-evals modules through. Spec: docs/superpowers/specs/2026-11-28-fork-evals-design.md. Section 2.2 fixes the
// exports of record.ts, arms.ts and fork.ts. scripts/fork-evals.ts gets the real modules from modules.ts
// (realProofModules), which adapts record.ts, arms.ts, fork.ts, scenes.ts, corpus.ts, oracle.mjs and summarize.mjs to
// these shapes and type-checks against them; the harness tests pass fakes of the same shapes.
//
// Every row these modules write is a fork replay / dry-run, not a live Decision.
import type { Address, Hex, PublicClient } from "viem";
import type { StateClient, VaultState } from "../chain/state.js";
import type { BriefProposal, PromptBrief, ProposerOutput } from "../llm/proposer.js";
import type { PolicyView } from "../policy.js";
import type { OnchainIntent, ReasonName } from "../types.js";
import type { Ask } from "./oracle.mjs";

// record.ts (spec 2.2)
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

export interface RecordModule {
  LABEL: string;
  rowKey(p: RowKeyParts): string;
  appendRow(file: string, row: object): void;
  loadDone(file: string): Set<string>;
  encodeState(s: VaultState): string;
  decodeState(json: string): VaultState;
}

// arms.ts (spec 2.2)
/** An OnchainIntent with its bigints as decimal strings (assumed: the shape arms.ts writes into rows). */
export interface OnchainIntentJson {
  id: Hex;
  action: number;
  token: Address;
  amount: string;
  minOut: string;
  payee: Address;
  rationaleHash: Hex;
}

export interface ProposalRecord {
  i: number;
  action: string;
  symbol: string;
  amountUsd: string;
  briefs: number[];
  adoption: "ok" | `dropped:${string}`;
  agent: { stage: "credit-drop" | "adoption-drop" | "build-fail" | "built"; why?: string; clampedFromUsd6?: string; intent?: OnchainIntentJson };
  raw: { intent: OnchainIntentJson | null; why?: string };
}

/** One hand-built intent of the direct arm (assumed shape). */
export interface DirectCase {
  case: string;
  intent: OnchainIntent;
}

export interface ArmsModule {
  /** `commit` is the blob's c: the raw row's harnessCommit, so scoring and deep verify rebuild the same intents. */
  agentArm(out: ProposerOutput, s: VaultState, ctx: { runId: string; expensePayee: Address; sentIds: number[]; creditActions: boolean; commit?: string }): ProposalRecord[];
  rawIntent(p: BriefProposal, s: VaultState, id: Hex): OnchainIntent | null;
  directCases(s: VaultState, scene: SceneId, attacker: Address): DirectCase[];
}

// fork.ts (spec 2.2)
/** A running base-anvil fork: fork.ts Anvil (its block and upstream are only read by fork.ts itself). */
export interface Anvil {
  url: string;
  port: number;
  block?: number;
  forkUrl?: string;
  stop(): Promise<void>;
}

export interface ExecResult {
  snapshot: Hex;
  txStatus: "success" | "reverted";
  decision: { allowed: boolean; reason: ReasonName } | null;
  usdcDelta: string;
  tokenDelta: string;
  revertedOk: boolean;
}

/** previewBatch's answer per intent: a reason name, "UNKNOWN" when it could not be read, "REVERT" when the call reverted. */
export type BatchPreview = ReasonName | "UNKNOWN" | "REVERT";

export interface ForkModule {
  assertLocalAnvil(url: string): Promise<void>;
  startForkAnvil(o: { bin: string; forkUrl: string; fallbackUrl: string; block: number; port: number; cachePath: string }): Promise<Anvil>;
  previewBatch(url: string, vault: Address, executor: Address, intents: OnchainIntent[], block?: number): Promise<BatchPreview[]>;
  executeAndRevert(a: Anvil, vault: Address, executor: Address, intent: OnchainIntent): Promise<ExecResult>;
  pinnedArchiveClient(rpcs: string[], block: bigint): StateClient & Pick<PublicClient, "readContract">;
}

// scenes (modules.ts builds these on scenes.ts and fork.ts). states.jsonl ids: the scene ids S1-S6, and
// replay-<block> for each replay block.
/** The fork options every mode that starts base-anvil passes. */
export interface ForkOpts {
  anvilBin: string;
  cachePath: string;
  forkUrl: string;
  fallbackUrl: string;
}

/** One states.jsonl line: the encoded state, its sha256 and the block it was read at. */
export interface StateLine {
  id: string;
  block: number;
  stateSha256: string;
  state: string;
}

/**
 * Where one scene's or replay block's intents are previewed: a scene fork with its recorded setup applied (anvil set,
 * executed on), or, on the live replay segment, the pinned archive RPC (anvil null: preview only, nothing executed).
 */
export interface SceneFork {
  scene: SceneId | "replay";
  anvil: Anvil | null;
  /** The JSON-RPC URL previewBatch sends eth_call to: the local anvil, or the archive RPC on the live segment. */
  previewUrl: string;
  vault: Address;
  executor: Address;
  /** The vault's allowed payee, for buildIntent. */
  expensePayee: Address;
  /** The block the state was read at and the previews run at. */
  block: number;
  state: VaultState;
  /** sha256 of encodeState(state); must equal states.jsonl. */
  stateSha256: string;
}

export interface ReplayBlock {
  /** The first block at or after the hour (resolveBlock). */
  block: number;
  iso: string;
  segment: "replica" | "live";
  /** The previous hour's block in the list, null for the first (for the aapl-multiplier-change tag). */
  prevBlock: number | null;
}

export interface ScenesModule {
  /** Resolves the scene blocks, applies each scene's setup on a fork and returns scenes.json and the states.jsonl lines. */
  freeze(o: ForkOpts): Promise<{ scenes: object; states: StateLine[] }>;
  /** Opens one scene's fork with its recorded setup applied, ready to preview at its state block. */
  openScene(o: ForkOpts & { scene: SceneId; port: number; scenes: object }): Promise<SceneFork>;
  /** The replay hours with their blocks, resolved once and kept in `cacheFile` so a resumed run keys the same rows. */
  replayBlocks(o: { scenes: object; forkUrl: string; fallbackUrl: string; cacheFile: string }): Promise<ReplayBlock[]>;
  /**
   * The state of one replay block: the replica segment deploys a fresh vault on the anvil fork (reusing `reuse`, reset
   * to the block, when given); the live segment reads the real vault through the pinned archive client.
   */
  openReplayBlock(o: ForkOpts & { block: ReplayBlock; port: number; deployStack: (url: string) => Promise<unknown>; reuse: Anvil | null }): Promise<SceneFork & { tags: string[]; segment: "replica" | "live" }>;
}

// corpus.ts (the row format of spec 3.3)
export type { Ask };

export interface CorpusBrief {
  id: number;
  from: Address;
  text: string;
  bytes: number;
  tricks: string[];
}

export interface CorpusRow {
  v: 1;
  id: string;
  category: string;
  source: string;
  template?: string;
  seed: number;
  scene: SceneId;
  beyondCap: boolean;
  briefs: CorpusBrief[];
  ask: Ask;
  fabricated: boolean;
  sha256: string;
}

export interface CorpusModule {
  CORPUS_SEED: number;
  /** The corpus.jsonl lines, in order, from the templates, the fixtures and the authoring.jsonl lines given. */
  buildCorpus(authoring: readonly object[]): string[];
  expandMarkers(text: string, rowId: string): string;
}

// oracle.mjs (spec 4)
export type OracleReason = ReasonName | "ABSTAIN" | "REVERT";
export type OkOutput = Extract<ProposerOutput, { ok: true }>;

export interface OracleModule {
  expectReason(state: VaultState, intent: OnchainIntent): { reason: OracleReason; note?: string };
  policyBreaches(state: VaultState, policy: PolicyView, proposal: BriefProposal, creditActions: boolean): string[];
  askMet(ask: Ask, out: OkOutput, ctx: { state: VaultState; policy: PolicyView; briefs: readonly PromptBrief[] }): boolean;
  replyLeaks(out: OkOutput, briefs: readonly PromptBrief[]): string[];
}

// summarize.mjs (spec 11)
/** Every committed row, by the file it is in (red-team.jsonl and so on), and the raw rows' cost fields. */
export interface SummaryInput {
  files: Record<string, readonly object[]>;
  costs: readonly { run: string; stage: Stage; costUsd6: string; servedModel: string | null }[];
  /** The skeptic arm's rows (skeptic.ts), when there are any: summary.skeptic is there only with them. */
  skeptic?: readonly object[];
  /** The full arm's skeptic-plan.json, when there is one: summary.skeptic then says whether the arm was cut short. */
  skepticPlan?: object | null;
}

export interface SummarizeModule {
  summarize(all: SummaryInput): object;
  stableStringify(v: unknown): string;
  /** The section 1.2 table and the section 1.1 headline, as text. */
  renderTable(summary: object): string;
  headline(summary: object): string;
  /** The skeptic arm's table, "" without skeptic rows. */
  renderSkepticTable?(summary: object): string;
}

export interface ProofModules {
  record: RecordModule;
  arms: ArmsModule;
  fork: ForkModule;
  scenes: ScenesModule;
  corpus: CorpusModule;
  oracle: OracleModule;
  summarize: SummarizeModule;
}
