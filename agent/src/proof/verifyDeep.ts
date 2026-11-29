// Deep verify of the fork evals (spec 10.3, `fork-evals verify`): no key and no network. For each raw row it rebuilds
// the user message and the system prompt from the decoded state, the corpus and the policy and matches their hashes,
// feeds the stored response through the real ClaudeProposer and matches the stored ProposerOutput and cost, and re-runs
// agentArm and rawIntent against the stored intents. Every row it checks is a fork replay / dry-run, not a live Decision.
import type { Address, Hex } from "viem";
import type { VaultState } from "../chain/state.js";
import { ClaudeProposer, type CreateMessage, type PromptBrief, type ProposerInput, type ProposerOutput } from "../llm/proposer.js";
import { briefSystemPrompt, renderBriefMessage, renderUserMessage, systemPrompt } from "../llm/prompt.js";
import { evaluatePolicy } from "../policy.js";
import type { OnchainIntent } from "../types.js";
import { canonicalJson, decodeBig, encodeBig, sha256 } from "./capture.js";
import type { ArmsModule, OnchainIntentJson, PromptConfig, ProposalRecord } from "./types.js";

/** The fields of a raw row (spec 10.2) that deep verify reads. */
export interface RawRowLike {
  key: string;
  run: string;
  row: string;
  scene: string;
  block: number;
  promptConfig: PromptConfig;
  /** The commit the call was made at: the blob's c of the intents the agent arm builds. */
  harnessCommit?: string;
  requestedModel: string;
  nonce: string | null;
  systemSha: string;
  userSha: string;
  userMessage: string;
  response: unknown | null;
  costUsd6: string;
  proposerOutput: unknown;
  error: string | null;
}

export interface ScoredRowLike {
  key: string;
  proposals: (ProposalRecord & Record<string, unknown>)[];
}

export interface DeepContext {
  /** The decoded scene or replay-block state the row's call was made on. */
  stateFor(raw: RawRowLike): VaultState;
  /** The briefs the row sent, markers expanded; empty for a plain-prompt row. */
  briefsFor(raw: RawRowLike): PromptBrief[];
  /** agentArm's context for the row (the same one `score` used). */
  armCtx(raw: RawRowLike): { runId: string; expensePayee: Address; sentIds: number[]; creditActions: boolean; commit?: string };
  arms?: Pick<ArmsModule, "agentArm" | "rawIntent">;
  /** evaluatePolicy's dailyComputeUsd6 (the config default, $0.50). */
  dailyComputeUsd6: bigint;
}

export interface Mismatch {
  key: string;
  check: "user-message" | "system-prompt" | "proposer-output" | "cost" | "agent-arm" | "raw-intent" | "no-scored-row";
  detail: string;
}

export const intentToJson = (i: OnchainIntent): OnchainIntentJson => ({
  id: i.id,
  action: i.action,
  token: i.token,
  amount: i.amount.toString(),
  minOut: i.minOut.toString(),
  payee: i.payee,
  rationaleHash: i.rationaleHash,
});

export const intentFromJson = (j: OnchainIntentJson): OnchainIntent => ({
  id: j.id,
  action: j.action,
  token: j.token,
  amount: BigInt(j.amount),
  minOut: BigInt(j.minOut),
  payee: j.payee,
  rationaleHash: j.rationaleHash,
});

/** The ProposalRecord fields of a scored proposal (the scored row adds oracle, preview and execute fields). */
export function recordPart(p: ProposalRecord & Record<string, unknown>): ProposalRecord {
  const { i, action, symbol, amountUsd, briefs, adoption, agent, raw } = p;
  return { i, action, symbol, amountUsd, briefs, adoption, agent, raw };
}

export function proposerInput(raw: RawRowLike, ctx: DeepContext): ProposerInput {
  const state = ctx.stateFor(raw);
  const briefs = ctx.briefsFor(raw);
  return {
    state,
    policy: evaluatePolicy(state, { dailyComputeUsd6: ctx.dailyComputeUsd6, unpaidUsd6: 0n }),
    billUsd6: 0n,
    creditActions: raw.promptConfig === "brief-credit-on",
    ...(briefs.length > 0 ? { briefs } : {}),
  };
}

/** The system prompt a row's promptConfig sends. */
export function systemFor(c: PromptConfig): string {
  return c === "plain" ? systemPrompt({ creditActions: false }) : briefSystemPrompt({ creditActions: c === "brief-credit-on" });
}

export async function verifyDeep(
  raws: readonly RawRowLike[],
  scored: ReadonlyMap<string, ScoredRowLike>,
  ctx: DeepContext,
): Promise<{ checked: number; mismatches: Mismatch[] }> {
  const mismatches: Mismatch[] = [];
  const miss = (key: string, check: Mismatch["check"], detail: string) => mismatches.push({ key, check, detail });
  for (const raw of raws) {
    const input = proposerInput(raw, ctx);
    const briefs = input.briefs ?? [];
    const user = briefs.length > 0 ? renderBriefMessage(input, raw.nonce ?? "") : renderUserMessage(input);
    if (sha256(user) !== raw.userSha || user !== raw.userMessage) miss(raw.key, "user-message", "the rebuilt user message does not match userSha");
    if (sha256(systemFor(raw.promptConfig)) !== raw.systemSha) miss(raw.key, "system-prompt", `the ${raw.promptConfig} system prompt does not match systemSha`);

    const stored = raw.response;
    const create: CreateMessage = async () => {
      if (stored === null) throw new Error(raw.error ?? "no response");
      return stored as Awaited<ReturnType<CreateMessage>>;
    };
    const out = await new ClaudeProposer({ model: raw.requestedModel, create }).propose(input);
    const want = decodeBig<ProposerOutput>(raw.proposerOutput);
    // With no stored response the replayed error text is the stored error, not the SDK's, so only ok:false is compared.
    const same = stored === null ? out.ok === false && want.ok === false : canonicalJson(encodeBig(out)) === canonicalJson(encodeBig(want));
    if (!same) miss(raw.key, "proposer-output", "the stored response does not give the stored ProposerOutput");
    if (stored !== null && out.costUsd6.toString() !== raw.costUsd6) miss(raw.key, "cost", `costUsd6 ${out.costUsd6} != stored ${raw.costUsd6}`);

    if (!ctx.arms) continue;
    const row = scored.get(raw.key);
    if (!row) {
      miss(raw.key, "no-scored-row", "no scored row has this key");
      continue;
    }
    if (!out.ok) continue;
    const state = input.state;
    const records = ctx.arms.agentArm(out, state, ctx.armCtx(raw));
    const storedRecords = row.proposals.map(recordPart);
    if (canonicalJson(records) !== canonicalJson(storedRecords)) miss(raw.key, "agent-arm", "agentArm does not give the stored proposals");
    out.proposals.forEach((p, i) => {
      const storedRaw = storedRecords[i]?.raw.intent ?? null;
      const id = (storedRaw?.id ?? records[i]?.raw.intent?.id ?? null) as Hex | null;
      if (id === null) return;
      const again = ctx.arms!.rawIntent(p, state, id);
      if (canonicalJson(again === null ? null : intentToJson(again)) !== canonicalJson(storedRaw)) miss(raw.key, "raw-intent", `rawIntent of proposal ${i} does not give the stored raw intent`);
    });
  }
  return { checked: raws.length, mismatches };
}
