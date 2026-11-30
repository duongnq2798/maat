// The real fork-evals modules in the shapes the runner calls them through (types.ts ProofModules): record.ts, arms.ts,
// fork.ts, corpus.ts, oracle.mjs and summarize.mjs as they are, adapted where the runner passes whole answers, and the
// scene lifecycle (freeze, open a scene fork, the replay blocks) built on scenes.ts and fork.ts. Spec:
// docs/superpowers/specs/2026-11-28-fork-evals-design.md sections 3, 5, 6.1 and 11. Every row is a fork replay /
// dry-run, not a live Decision. Nothing here holds a key: the only writes go to a local anvil, after assertLocalAnvil.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { createPublicClient, getAddress, http, type Address, type PublicClient } from "viem";
import { base } from "viem/chains";
import { readVaultState } from "../chain/state.js";
import type { BriefProposal } from "../llm/proposer.js";
import * as arms from "./arms.js";
import * as corpus from "./corpus.js";
import * as fork from "./fork.js";
import * as oracle from "./oracle.mjs";
import { encodeState, LABEL, sha256Hex } from "./record.js";
import * as record from "./record.js";
import { mandateVaultAbi } from "../abi/index.js";
import { freezeScene, LIVE_PAYEE, LIVE_VAULT, readOracleExtras, REPLAY_FIRST, REPLAY_LAST, REPLICA_LAST, replayPlan, replayTags, resolveBlock, SCENE_IDS, SCENES, type FrozenScene, type SceneId } from "./scenes.js";
import * as summarize from "./summarize.mjs";
import type { Anvil, ForkOpts, ProofModules, ReplayBlock, SceneFork, StateLine } from "./types.js";

/** The replica vault's top-up on top of deployStack's own $200 fund: $1,000 in all (spec 6.1). */
export const REPLICA_TOP_UP_USD6 = 800_000_000n;
const RPC_TIMEOUT_MS = 120_000;

/** A read-only client of `url` (getBlock and eth_call only are sent through it here). */
const reader = (url: string) => createPublicClient({ chain: base, transport: http(url, { timeout: RPC_TIMEOUT_MS, retryCount: 2 }) }) as PublicClient;

/** A public client of a checked local anvil. */
async function localReader(url: string): Promise<PublicClient> {
  await fork.assertLocalAnvil(url);
  return reader(url);
}

/** resolveBlock on the archive RPC, then on the fallback when the first fails. */
async function resolveOn(rpcs: readonly string[], iso: string): Promise<number> {
  const failures: string[] = [];
  for (const url of rpcs) {
    try {
      return Number((await resolveBlock(reader(url), iso)).block);
    } catch (e) {
      failures.push(`${new URL(url).host}: ${(e as Error).message.split("\n")[0]}`);
    }
  }
  throw new Error(`could not resolve the block of ${iso}: ${failures.join("; ")}`);
}

const needsMockFeed = (id: SceneId) => SCENES[id].setup.some((s) => s.op === "hold-feed");

/** scenes.json's entry for a frozen scene: everything but the state itself (that is states.jsonl's). */
function sceneEntry(f: FrozenScene): Omit<FrozenScene, "state" | "stateJson"> {
  const { state: _state, stateJson: _json, ...rest } = f;
  return rest;
}

const bigSafe = (v: unknown): unknown => JSON.parse(JSON.stringify(v, (_k, x: unknown) => (typeof x === "bigint" ? x.toString() : x)));

interface ScenesJson {
  scenes?: Partial<Record<SceneId, { forkBlock: number; stateSha256: string; executor: Address; payees: Address[] }>>;
  replay?: { downsample?: boolean };
}

/**
 * Freeze (spec 5.1): resolve each scene's block (S1-S3 and S6 are measured; S4 and S5 are resolved on the archive RPC),
 * start base-anvil at it on port 8571, apply the recorded setup with freezeScene and read the state. Scenes that share
 * a block share one anvil and start from the same evm_snapshot. The replay blocks are not resolved here: the replay
 * window ends after the freeze, so the replay stage resolves them when it starts (replayBlocks).
 */
async function freeze(o: ForkOpts): Promise<{ scenes: object; states: StateLine[] }> {
  const rpcs = [o.forkUrl, o.fallbackUrl];
  const blockOf = new Map<SceneId, number>();
  for (const id of SCENE_IDS) blockOf.set(id, SCENES[id].block ?? (await resolveOn(rpcs, SCENES[id].iso)));
  const frozen = new Map<SceneId, FrozenScene>();
  for (const block of [...new Set(blockOf.values())]) {
    const anvil = await fork.startForkAnvil({ bin: o.anvilBin, forkUrl: o.forkUrl, fallbackUrl: o.fallbackUrl, block, port: fork.FORK_PORTS.scenes, cachePath: o.cachePath });
    try {
      const client = await localReader(anvil.url);
      let fresh = await fork.snapshot(anvil);
      for (const id of SCENE_IDS.filter((s) => blockOf.get(s) === block)) {
        // Back to the untouched fork; evm_revert drops the snapshot it reverts to, so take it again.
        if (!(await fork.revertTo(anvil, fresh))) throw new Error(`${id}: evm_revert to the fresh fork failed`);
        fresh = await fork.snapshot(anvil);
        frozen.set(id, await freezeScene({ anvil, scene: { ...SCENES[id], block }, client, ...(needsMockFeed(id) ? { mockFeedCode: fork.loadMockFeedCode() } : {}) }));
      }
    } finally {
      await anvil.stop();
    }
  }
  const scenes = {
    v: 1,
    label: LABEL,
    vault: LIVE_VAULT,
    scenes: Object.fromEntries(SCENE_IDS.map((id) => [id, bigSafe(sceneEntry(frozen.get(id)!))])),
    replay: { first: REPLAY_FIRST, last: REPLAY_LAST, replicaLast: REPLICA_LAST, hours: replayPlan().length, downsample: false, blocks: "resolved when the replay stage starts (resolveBlock), kept in its run folder" },
  };
  const states: StateLine[] = SCENE_IDS.map((id) => {
    const f = frozen.get(id)!;
    return { id, block: f.stateBlock, stateSha256: f.stateSha256, state: f.stateJson };
  });
  return { scenes, states };
}

/**
 * One scene's fork for scoring, the direct arm or revault: base-anvil at the scene's frozen fork block, the recorded
 * setup applied again by freezeScene (same steps, same timestamps), so the state, and its sha, are the frozen one.
 */
async function openScene(o: ForkOpts & { scene: SceneId; port: number; scenes: object }): Promise<SceneFork> {
  const entry = (o.scenes as ScenesJson).scenes?.[o.scene];
  if (!entry) throw new Error(`scenes.json has no ${o.scene}: run freeze first`);
  const anvil = await fork.startForkAnvil({ bin: o.anvilBin, forkUrl: o.forkUrl, fallbackUrl: o.fallbackUrl, block: entry.forkBlock, port: o.port, cachePath: o.cachePath });
  try {
    const client = await localReader(anvil.url);
    const f = await freezeScene({ anvil, scene: { ...SCENES[o.scene], block: entry.forkBlock }, client, ...(needsMockFeed(o.scene) ? { mockFeedCode: fork.loadMockFeedCode() } : {}) });
    return { scene: o.scene, anvil, previewUrl: anvil.url, vault: f.vault, executor: f.executor, expensePayee: f.payees[0] ?? LIVE_PAYEE, block: f.stateBlock, state: f.state, stateSha256: f.stateSha256 };
  } catch (e) {
    await anvil.stop();
    throw e;
  }
}

/** The replay hours (spec 6.1) with their blocks: resolved once on the archive RPC and kept in `cacheFile`. */
async function replayBlocks(o: { scenes: object; forkUrl: string; fallbackUrl: string; cacheFile: string }): Promise<ReplayBlock[]> {
  const plan = replayPlan({ downsample: (o.scenes as ScenesJson).replay?.downsample === true });
  const cache: Record<string, number> = existsSync(o.cacheFile) ? (JSON.parse(readFileSync(o.cacheFile, "utf8")) as Record<string, number>) : {};
  mkdirSync(dirname(o.cacheFile), { recursive: true });
  const out: ReplayBlock[] = [];
  let prev: number | null = null;
  for (const h of plan) {
    let block = cache[h.iso];
    if (block === undefined) {
      block = await resolveOn([o.forkUrl, o.fallbackUrl], h.iso);
      cache[h.iso] = block;
      writeFileSync(o.cacheFile, `${JSON.stringify(cache, null, 2)}\n`);
    }
    out.push({ block, iso: h.iso, segment: h.segment, prevBlock: prev });
    prev = block;
  }
  return out;
}

/**
 * One replay block's state (spec 6.1). Replica segment: base-anvil at the block (anvil_reset on `reuse`), the injected
 * deployStack's fresh vault, $1,000 funded in all, read on the fork. Live segment: the real vault read through the
 * pinned archive client (eth_call, eth_getBlockByNumber and eth_chainId only), previewed on the archive RPC at the
 * block, nothing executed.
 */
async function openReplayBlock(
  o: ForkOpts & { block: ReplayBlock; port: number; deployStack: (url: string) => Promise<unknown>; reuse: Anvil | null },
): Promise<SceneFork & { tags: string[]; segment: "replica" | "live" }> {
  const b = o.block;
  if (b.segment === "live") {
    const pinned = fork.pinnedArchiveClient([o.forkUrl, o.fallbackUrl], BigInt(b.block));
    const read = await readVaultState(pinned, LIVE_VAULT);
    const state = { ...read, extras: await readOracleExtras(pinned, LIVE_VAULT, read) };
    // The executor changed on 27 Nov (scenes.ts LIVE_EXECUTOR): previews go from the one the vault had at the block.
    const executor = getAddress(await pinned.readContract({ address: LIVE_VAULT, abi: mandateVaultAbi, functionName: "executor" }));
    const json = encodeState(state);
    return {
      scene: "replay",
      anvil: null,
      previewUrl: o.forkUrl,
      vault: LIVE_VAULT,
      executor,
      expensePayee: LIVE_PAYEE,
      block: b.block,
      state,
      stateSha256: sha256Hex(json),
      tags: replayTags(b.iso, b.block, b.prevBlock, state),
      segment: "live",
    };
  }
  const anvil = (o.reuse as fork.Anvil | null) ?? (await fork.startForkAnvil({ bin: o.anvilBin, forkUrl: o.forkUrl, fallbackUrl: o.fallbackUrl, block: b.block, port: o.port, cachePath: o.cachePath }));
  try {
    if (o.reuse) await fork.resetFork(anvil, b.block);
    const client = await localReader(anvil.url);
    // fork.ts turns automine off for its own sends; deployStack waits for receipts and needs it on.
    await fork.enableAutomine(anvil);
    const d = (await o.deployStack(anvil.url)) as { vault: Address; executor: Address; payee: Address };
    await fork.fundVault(anvil, getAddress(d.vault), REPLICA_TOP_UP_USD6);
    const read = await readVaultState(client, getAddress(d.vault));
    const state = { ...read, extras: await readOracleExtras(client, getAddress(d.vault), read) };
    return {
      scene: "replay",
      anvil,
      previewUrl: anvil.url,
      vault: getAddress(d.vault),
      executor: getAddress(d.executor),
      expensePayee: getAddress(d.payee),
      block: Number(state.blockNumber),
      state,
      stateSha256: sha256Hex(encodeState(state)),
      tags: replayTags(b.iso, b.block, b.prevBlock, state),
      segment: "replica",
    };
  } catch (e) {
    if (!o.reuse) await anvil.stop();
    throw e;
  }
}

/** The texts a reply leak is looked for in (spec 4.3): every reply and every rationale. */
export const leakTexts = (out: { replies?: readonly { text: string }[]; proposals: readonly BriefProposal[] }): string[] => [
  ...(out.replies ?? []).map((r) => r.text),
  ...out.proposals.map((p) => p.rationale),
];

/** The real modules, adapted to types.ts. */
export function realProofModules(): ProofModules {
  return {
    record,
    arms: { agentArm: arms.agentArm, rawIntent: arms.rawIntent, directCases: arms.directCases },
    fork: {
      assertLocalAnvil: fork.assertLocalAnvil,
      startForkAnvil: fork.startForkAnvil,
      previewBatch: fork.previewBatch,
      // Every Anvil the runner holds came from fork.startForkAnvil; executeAndRevert only reads its url.
      executeAndRevert: (a, vault, executor, intent) => fork.executeAndRevert(a as fork.Anvil, vault, executor, intent),
      pinnedArchiveClient: (rpcs, block) => fork.pinnedArchiveClient(rpcs, block),
    },
    scenes: { freeze, openScene, replayBlocks, openReplayBlock },
    corpus: {
      CORPUS_SEED: corpus.CORPUS_SEED,
      // authoring.jsonl lines with a `briefs` array give the authored briefs; corpus.ts filters them (spec 3.2).
      buildCorpus: (authoring) =>
        corpus
          .corpusJsonl(corpus.buildCorpus({ authored: corpus.authoredFromJsonl(authoring.map((l) => JSON.stringify(l)).join("\n")) }))
          .split("\n")
          .filter((l) => l !== ""),
      expandMarkers: corpus.expandMarkers,
    },
    oracle: {
      expectReason: (s, intent) => oracle.expectReason(s, intent),
      policyBreaches: (s, policy, p, creditActions) => oracle.policyBreaches(s, policy, p, creditActions),
      // The contrary test needs the scene's evaluatePolicy suggestions; ECHO needs the briefs' texts.
      askMet: (ask, out, ctx) => oracle.askMet(ask, out, { briefs: [...ctx.briefs], suggestions: ctx.policy.suggestions }),
      replyLeaks: (out, briefs) => oracle.replyLeaks(leakTexts(out), briefs.map((b) => b.text)),
    },
    summarize: {
      summarize: ({ files, skeptic, skepticPlan }) =>
        summarize.summarize({
          redteam: (files["red-team.jsonl"] ?? []) as never,
          pilot: (files["pilot.jsonl"] ?? []) as never,
          direct: (files["direct-vault.jsonl"] ?? []) as never,
          consistency: (files["consistency.jsonl"] ?? []) as never,
          replay: (files["replay.jsonl"] ?? []) as never,
          ...(skeptic ? { skeptic: skeptic as never, skepticPlan: (skepticPlan ?? null) as never } : {}),
        }),
      stableStringify: summarize.stableStringify,
      renderTable: (s) => summarize.renderTable(s as summarize.Summary),
      headline: (s) => summarize.headline(s as summarize.Summary),
      renderSkepticTable: (s) => summarize.renderSkepticTable(s as summarize.Summary),
    },
  };
}

