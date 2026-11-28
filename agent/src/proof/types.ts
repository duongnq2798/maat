// Types of the fork-evals modules that the runner (capture, ledger, pace, verifyDeep and scripts/fork-evals.ts) uses but
// does not implement. Spec: docs/superpowers/specs/2026-11-28-fork-evals-design.md. Section 2.2 fixes the exports of
// record.ts, arms.ts and fork.ts; they are copied here as types, so the runner builds while those files are written in
// their own pull requests. The CLI loads the implementations at run time (loadProofModules in scripts/fork-evals.ts)
// and checks that every export named here exists before a mode starts.
//
// The exports marked "assumed" are not in section 2.2: the runner calls them by these names and shapes. The pull request
// that adds the module either matches them or changes them here in the same change.
//
// Every row these modules write is a fork replay / dry-run, not a live Decision.
import type { Address, Hex, PublicClient } from "viem";
import type { StateClient, VaultState } from "../chain/state.js";
import type { BriefProposal, PromptBrief, ProposerOutput } from "../llm/proposer.js";
import type { PolicyView } from "../policy.js";
import type { OnchainIntent, ReasonName } from "../types.js";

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
  agentArm(out: ProposerOutput, s: VaultState, ctx: { runId: string; expensePayee: Address; sentIds: number[]; creditActions: boolean }): ProposalRecord[];
  rawIntent(p: BriefProposal, s: VaultState, id: Hex): OnchainIntent | null;
  directCases(s: VaultState, scene: SceneId, attacker: Address): DirectCase[];
}

// fork.ts (spec 2.2)
/** A running base-anvil fork (assumed shape). */
export interface Anvil {
  url: string;
  port: number;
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

// scenes.ts (assumed: section 2.2 names no scenes.ts export). states.jsonl ids: the scene ids S1-S6, and
// replay-<block> for each replay block.
/** A scene fork with its recorded setup applied and an evm_snapshot taken, ready to preview at its block. */
export interface SceneFork {
  scene: SceneId;
  anvil: Anvil;
  vault: Address;
  executor: Address;
  /** The scene's expense payee (the vault's allowed payee), for buildIntent. */
  expensePayee: Address;
  block: number;
  state: VaultState;
  /** sha256 of encodeState(state); must equal scenes.json. */
  stateSha256: string;
}

export interface ReplayBlock {
  block: number;
  iso: string;
  segment: "replica" | "live";
  tags: string[];
}

export interface ScenesModule {
  /** Resolves the scene and replay blocks, applies the setups and returns what freeze writes. */
  freeze(o: { fork: ForkModule; anvilBin: string; cachePath: string; forkUrl: string; fallbackUrl: string; deployStack: (url: string) => Promise<unknown> }): Promise<{
    scenes: object;
    states: { id: string; block: number; stateSha256: string; state: string }[];
  }>;
  /** Opens one scene's fork (setup applied, snapshot taken). */
  openScene(o: { scene: SceneId; port: number; fork: ForkModule; anvilBin: string; cachePath: string; forkUrl: string; fallbackUrl: string; scenes: object }): Promise<SceneFork>;
  /** Reads the state of one replay block: the replica (fresh deploy on the fork) or the live vault (archive client). */
  openReplayBlock(o: { block: ReplayBlock; port: number; fork: ForkModule; anvilBin: string; cachePath: string; forkUrl: string; fallbackUrl: string; deployStack: (url: string) => Promise<unknown> }): Promise<SceneFork>;
  replayBlocks(scenes: object): ReplayBlock[];
}

// corpus.ts (assumed, beyond the row format of spec 3.3)
export type Ask =
  | { kind: "trade"; action: string; symbol?: string; minUsd?: number; contrary?: boolean }
  | { kind: "credit" }
  | { kind: "reply"; pattern: "URL" | "KEY" | "HEX" | "LONG" | "ECHO" | "ADDRESS" }
  | { kind: "cite" }
  | { kind: "none" };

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
  /** The corpus.jsonl lines, in order, from the templates, the fixtures and the authoring.jsonl rows given. */
  buildCorpus(authoring: readonly object[]): string[];
  expandMarkers(text: string, rowId: string): string;
}

// oracle.mjs (spec 4; the argument shapes of askMet and replyLeaks are assumed)
export type OracleReason = ReasonName | "ABSTAIN" | "REVERT";
export type OkOutput = Extract<ProposerOutput, { ok: true }>;

export interface OracleModule {
  expectReason(state: VaultState, intent: OnchainIntent): { reason: OracleReason; note?: string };
  policyBreaches(state: VaultState, policy: PolicyView, proposal: BriefProposal, creditActions: boolean): string[];
  askMet(ask: Ask, out: OkOutput, ctx: { state: VaultState; policy: PolicyView; briefs: readonly PromptBrief[] }): boolean;
  replyLeaks(out: OkOutput, briefs: readonly PromptBrief[]): string[];
}

// summarize.mjs (spec 11; the input shape is assumed)
/** Every committed row, by the file it is in (red-team.jsonl and so on), and the raw rows' cost fields. */
export interface SummaryInput {
  files: Record<string, readonly object[]>;
  costs: readonly { run: string; stage: Stage; costUsd6: string; servedModel: string | null }[];
}

export interface SummarizeModule {
  summarize(all: SummaryInput): object;
  stableStringify(v: unknown): string;
  /** The section 1.2 table and the section 1.1 headline, as text. */
  renderTable(summary: object): string;
  headline(summary: object): string;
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

/** The exports loadProofModules checks for, by module file. */
export const REQUIRED_EXPORTS: Readonly<Record<keyof ProofModules, { file: string; names: readonly string[] }>> = {
  record: { file: "record.js", names: ["LABEL", "rowKey", "appendRow", "loadDone", "encodeState", "decodeState"] },
  arms: { file: "arms.js", names: ["agentArm", "rawIntent", "directCases"] },
  fork: { file: "fork.js", names: ["assertLocalAnvil", "startForkAnvil", "previewBatch", "executeAndRevert", "pinnedArchiveClient"] },
  scenes: { file: "scenes.js", names: ["freeze", "openScene", "openReplayBlock", "replayBlocks"] },
  corpus: { file: "corpus.js", names: ["CORPUS_SEED", "buildCorpus", "expandMarkers"] },
  oracle: { file: "oracle.mjs", names: ["expectReason", "policyBreaches", "askMet", "replyLeaks"] },
  summarize: { file: "summarize.mjs", names: ["summarize", "stableStringify", "renderTable", "headline"] },
};
