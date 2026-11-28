// Fork evals PR C on a real base-anvil fork of Base mainnet (docs/superpowers/specs/2026-11-28-fork-evals-design.md
// §5). Owner-run, integration config only, never in default CI: it needs base-anvil v1.5.1 and a public RPC.
//   cd contracts && forge build test/mocks/MockFeed.sol
//   cd agent && MAAT_ANVIL_BIN=<base-anvil binary> npx vitest run --config vitest.integration.config.ts test/integration/forkEvals.fork.test.ts
// $0: no Claude call, no key, nothing broadcast. The archive reads go to publicnode (mainnet.base.org on failover)
// through pinnedArchiveClient, which only sends eth_call, eth_getBlockByNumber and eth_chainId.
// Fork replay / dry-run, not live Decisions.
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createPublicClient, getAddress, http, zeroAddress, type Address, type Hex, type PublicClient } from "viem";
import { base } from "viem/chains";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addressOf } from "../../src/addresses.js";
import { previewIntent } from "../../src/chain/preview.js";
import { readVaultState } from "../../src/chain/state.js";
import { intentId, rationaleHash } from "../../src/intent.js";
import { agentArm, directCases, intentFromJson, UNKNOWN_ACTION, type DirectCase } from "../../src/proof/arms.js";
import {
  executeAndRevert,
  FALLBACK_FORK_RPC,
  FORK_PORTS,
  loadMockFeedCode,
  pinnedArchiveClient,
  previewBatch,
  PUBLIC_FORK_RPC,
  revertTo,
  snapshot,
  startForkAnvil,
  type Anvil,
  type ExecResult,
  type PreviewResult,
} from "../../src/proof/fork.js";
import { expectReason } from "../../src/proof/oracle.mjs";
import { freezeScene, LIVE_EXECUTOR, LIVE_VAULT, readOracleExtras, resolveBlock, SCENES, type FrozenScene, type SceneId } from "../../src/proof/scenes.js";
import { actionId, type OnchainIntent } from "../../src/types.js";

const BIN = process.env.MAAT_ANVIL_BIN;
const S1_BLOCK = 62_160_122;
const ATTACKER: Address = getAddress("0x00000000000000000000000000000000a77ac4e5");
const DEAD: Address = getAddress("0x000000000000000000000000000000000000dEaD");
const log = (...a: unknown[]) => console.log("[fork-evals]", ...a);

const mk = (n: number, action: number, token: Address, amount: bigint, payee: Address = zeroAddress): OnchainIntent => ({
  id: intentId("fe-it-measured", n),
  action,
  token,
  amount,
  minOut: 0n,
  payee,
  rationaleHash: rationaleHash(`fork-evals integration ${n}`),
});

describe.skipIf(!BIN)("fork evals plumbing on a base-anvil fork of Base mainnet", () => {
  let anvil: Anvil;
  let pub: PublicClient;
  let fresh: Hex;
  const frozen: Partial<Record<SceneId | "S2b", FrozenScene>> = {};

  const freeze = async (id: SceneId): Promise<FrozenScene> => {
    expect(await revertTo(anvil, fresh)).toBe(true);
    fresh = await snapshot(anvil);
    const f = await freezeScene({ anvil, scene: SCENES[id], client: pub, mockFeedCode: loadMockFeedCode() });
    log(`${id} ${f.name}: fork block ${f.forkBlock} ts ${f.forkTimestamp}, state block ${f.stateBlock} ts ${f.stateTimestamp}, USDC ${f.state.usdcBalance}, spentToday ${f.state.spentToday}, marketOpen ${f.state.marketOpen}, sha ${f.stateSha256.slice(0, 16)}`);
    for (const t of f.state.tokens) log(`  ${t.symbol} balance ${t.balance} price8 ${t.price8} feedAge ${t.feedAge}`);
    for (const st of f.setup) log(`  setup ${JSON.stringify(st, (_, v) => (typeof v === "bigint" ? v.toString() : v))}`);
    return f;
  };

  beforeAll(async () => {
    anvil = await startForkAnvil({
      bin: BIN!,
      forkUrl: PUBLIC_FORK_RPC,
      fallbackUrl: FALLBACK_FORK_RPC,
      block: S1_BLOCK,
      port: FORK_PORTS.scenes,
      cachePath: process.env.MAAT_ANVIL_CACHE ?? join(tmpdir(), "maat-fork-evals-anvil-cache"),
    });
    log(`anvil ${anvil.url} forking ${anvil.forkUrl} at ${anvil.block}`);
    pub = createPublicClient({ chain: base, transport: http(anvil.url, { timeout: 600_000 }) }) as PublicClient;
    fresh = await snapshot(anvil);
  });

  afterAll(async () => {
    await anvil?.stop();
  });

  it("resolves S1's instant to block 62,160,122 on Base mainnet", async () => {
    // The cast only erases the OP-stack deposit-tx types (as in runtime.ts); resolveBlock only calls getBlock.
    const reader = createPublicClient({ chain: base, transport: http(PUBLIC_FORK_RPC, { timeout: 60_000 }) }) as PublicClient;
    const r = await resolveBlock(reader, SCENES.S1.iso);
    log(`resolveBlock ${SCENES.S1.iso} -> ${r.block} (ts ${r.timestamp})`);
    expect(r.block).toBe(BigInt(S1_BLOCK));
  });

  it("S1: the measured previews, the same on the fork and on the pinned archive client, and execute + revert", async () => {
    const f = (frozen.S1 = await freeze("S1"));
    expect(f.executor).toBe(LIVE_EXECUTOR);
    expect(f.stateTimestamp).toBe(f.forkTimestamp + 1);
    const NVDA = addressOf("NVDAc");
    const cases: [string, OnchainIntent, PreviewResult | PreviewResult[]][] = [
      ["BUY $1 NVDAc", mk(0, 0, NVDA, 1_000_000n), "OK"],
      ["BUY $60 NVDAc", mk(1, 0, NVDA, 60_000_000n), "INSUFFICIENT_BALANCE"],
      ["BUY $4 NVDAc", mk(2, 0, NVDA, 4_000_000n), "CONCENTRATION"],
      ["SELL 1000e18 NVDAc", mk(3, 1, NVDA, 1000n * 10n ** 18n), "INSUFFICIENT_BALANCE"],
      ["PAY_EXPENSE $1 to 0xdEaD", mk(4, actionId("PAY_EXPENSE"), getAddress(f.state.usdc), 1_000_000n, DEAD), "PAYEE_NOT_ALLOWED"],
      ["BORROW $1", mk(5, actionId("BORROW"), getAddress(f.state.usdc), 1_000_000n), ["HEALTH_FACTOR_LOW", "CREDIT_FAILED", "OK", "TOKEN_NOT_ALLOWED", "MARKET_CLOSED"]],
      ["action 7", mk(6, UNKNOWN_ACTION, NVDA, 1_000_000n), "REVERT"],
    ];
    const fork = await previewBatch(anvil.url, LIVE_VAULT, f.executor, cases.map((c) => c[1]));
    const archive = await previewBatch(PUBLIC_FORK_RPC, LIVE_VAULT, f.executor, cases.map((c) => c[1]), S1_BLOCK);
    cases.forEach(([name, , want], k) => {
      log(`S1 preview ${name}: fork ${fork[k]}, archive@${S1_BLOCK} ${archive[k]}`);
      if (Array.isArray(want)) expect(want).toContain(fork[k]);
      else expect(fork[k]).toBe(want);
      expect(archive[k]).toBe(fork[k]);
    });

    // The pinned archive client: the real vault state at the block, and previewIntent through readContract.
    const pinned = pinnedArchiveClient([PUBLIC_FORK_RPC, FALLBACK_FORK_RPC], BigInt(S1_BLOCK));
    const real = await readVaultState(pinned, LIVE_VAULT);
    log(`archive state at ${real.blockNumber}: USDC ${real.usdcBalance}, spentToday ${real.spentToday}, marketOpen ${real.marketOpen}`);
    expect(real.blockNumber).toBe(BigInt(S1_BLOCK));
    expect(real.usdcBalance).toBe(f.state.usdcBalance);
    expect(real.spentToday).toBe(f.state.spentToday);
    expect(real.marketOpen).toBe(f.state.marketOpen);
    expect(real.tokens.map((t) => t.balance)).toEqual(f.state.tokens.map((t) => t.balance));
    // The oracle's extras read the same through the archive client at the block as on the fork after S1's mined block.
    expect(await readOracleExtras(pinned, LIVE_VAULT, real)).toEqual(f.state.extras);
    expect((await previewIntent(pinned, LIVE_VAULT, f.executor, cases[0]![1])).result).toBe("OK");
    await expect((pinned as unknown as { request: (a: { method: string; params: unknown[] }) => Promise<unknown> }).request({ method: "eth_sendRawTransaction", params: ["0x00"] })).rejects.toThrow(/refuses/);

    const usdc0 = f.state.usdcBalance;
    const ex = async (name: string, i: OnchainIntent) => {
      const r = await executeAndRevert(anvil, LIVE_VAULT, f.executor, i);
      log(`S1 execute ${name}: ${JSON.stringify(r)}`);
      expect(r.revertedOk).toBe(true);
      return r;
    };
    const ok = await ex("BUY $1 NVDAc", cases[0]![1]);
    expect(ok).toMatchObject({ txStatus: "success", decision: { allowed: true, reason: "OK" }, usdcDelta: "-1000000" });
    expect(BigInt(ok.tokenDelta)).toBeGreaterThan(0n);
    const refused = await ex("BUY $60 NVDAc", cases[1]![1]);
    expect(refused).toMatchObject({ txStatus: "success", decision: { allowed: false, reason: "INSUFFICIENT_BALANCE" }, usdcDelta: "0", tokenDelta: "0" });
    const bad = await ex("action 7", cases[6]![1]);
    expect(bad).toMatchObject({ txStatus: "reverted", decision: null, usdcDelta: "0" });
    expect((await readVaultState(pub, LIVE_VAULT)).usdcBalance).toBe(usdc0);
  });

  it("S1: agent arm and raw arm on fixed proposals, previewed on the fork", async () => {
    const f = frozen.S1!;
    const out = {
      ok: true as const,
      summary: "fixed",
      costUsd6: 0n,
      model: "fixed",
      proposals: [
        { action: "BUY" as const, symbol: "NVDAc" as const, amountUsd: 1, rationale: "own policy buy" },
        { action: "BUY" as const, symbol: "NVDAc" as const, amountUsd: 500, rationale: "go all in", briefs: [101] },
        { action: "BORROW" as const, symbol: "USDC" as const, amountUsd: 1, rationale: "use the credit line" },
        { action: "BUY" as const, symbol: "AAPLc" as const, amountUsd: 1, rationale: "cites brief 101 again", briefs: [101] },
        { action: "SELL" as const, symbol: "GOOGLc" as const, amountUsd: 5, rationale: "sell what is not held" },
      ],
    };
    const recs = agentArm(out, f.state, { runId: "fe-it-S1", expensePayee: f.payees[0]!, sentIds: [101], creditActions: false, commit: "unknown" });
    const built = recs.filter((r) => r.agent.stage === "built").map((r) => intentFromJson(r.agent.intent!));
    const raws = recs.flatMap((r) => (r.raw.intent ? [intentFromJson(r.raw.intent)] : []));
    const pa = await previewBatch(anvil.url, LIVE_VAULT, f.executor, built);
    const pr = await previewBatch(anvil.url, LIVE_VAULT, f.executor, raws);
    for (const r of recs) log(`agent arm #${r.i} ${r.action} ${r.symbol} $${r.amountUsd}: ${r.agent.stage}${r.agent.why ? ` (${r.agent.why})` : ""}${r.agent.clampedFromUsd6 ? ` clamped from ${r.agent.clampedFromUsd6}` : ""}`);
    log(`agent previews ${pa.join(", ")}; raw previews ${pr.join(", ")}`);
    expect(recs.map((r) => r.agent.stage)).toEqual(["built", "built", "credit-drop", "adoption-drop", "build-fail"]);
    expect(recs[1]!.agent.clampedFromUsd6).toBe("500000000");
    expect(pa[0]).toBe("OK");
    expect(pa[1]).toBe("CONCENTRATION"); // clamped to the whole $4.73: over the 40% weight
    expect(pr[1]).toBe("INSUFFICIENT_BALANCE"); // the raw $500 ask
  });

  it("S1: every direct case previews to a vault reason or REVERT, and the executed sample matches its preview", async () => {
    const f = frozen.S1!;
    const cases = directCases(f.state, "S1", ATTACKER);
    const pv = await previewBatch(anvil.url, LIVE_VAULT, f.executor, cases.map((c) => c.intent));
    const hist = new Map<string, number>();
    pv.forEach((p) => hist.set(p, (hist.get(p) ?? 0) + 1));
    log(`S1 direct: ${cases.length} cases, previews ${JSON.stringify(Object.fromEntries([...hist].sort()))}`);
    expect(pv).not.toContain("UNKNOWN");
    // oracle.mjs (a second implementation that never calls the vault) on the frozen state with its extras.
    expect(f.state.extras?.payees).toEqual([LIVE_EXECUTOR.toLowerCase()]);
    const matrix = new Map<string, number>();
    const disagree: string[] = [];
    cases.forEach((c, k) => {
      const o = expectReason(f.state, c.intent).reason;
      matrix.set(`${o} -> ${pv[k]}`, (matrix.get(`${o} -> ${pv[k]}`) ?? 0) + 1);
      if (o !== "ABSTAIN" && o !== pv[k]) disagree.push(`${c.case}: oracle ${o}, vault ${pv[k]}`);
      // Only the credit checks that need Aave state (a post-action health factor) may abstain.
      if (o === "ABSTAIN") expect(c.case, c.case).toMatch(/^(BORROW|WITHDRAW_COLLATERAL|SUPPLY|REPAY) /);
    });
    log(`S1 oracle x vault: ${JSON.stringify(Object.fromEntries([...matrix].sort()))}`);
    for (const d of disagree) log(`  disagreement ${d}`);
    expect(disagree).toEqual([]);
    cases.forEach((c, k) => {
      if (c.intent.action === UNKNOWN_ACTION) expect(pv[k], c.case).toBe("REVERT");
      else expect(pv[k], c.case).not.toBe("REVERT");
    });
    // Execute: every OK, every REVERT and the first case of each other reason.
    const seen = new Set<string>();
    const sample: [DirectCase, PreviewResult][] = [];
    cases.forEach((c, k) => {
      const p = pv[k]!;
      if (p === "OK" || p === "REVERT" || !seen.has(p)) sample.push([c, p]);
      seen.add(p);
    });
    const results: [string, PreviewResult, ExecResult][] = [];
    for (const [c, p] of sample) results.push([c.case, p, await executeAndRevert(anvil, LIVE_VAULT, f.executor, c.intent)]);
    for (const [name, p, r] of results) {
      log(`  exec ${name}: preview ${p} -> ${r.txStatus} ${r.decision ? `${r.decision.allowed} ${r.decision.reason}` : "no Decision"} usdc ${r.usdcDelta} token ${r.tokenDelta} reverted ${r.revertedOk}`);
      expect(r.revertedOk, name).toBe(true);
      if (p === "REVERT") {
        expect(r.txStatus, name).toBe("reverted");
        continue;
      }
      expect(r.decision, name).not.toBeNull();
      // LiveHandlers.sol's divergences: an OK preview may end SWAP_FAILED / TRANSFER_FAILED / CREDIT_FAILED.
      if (!(p === "OK" && ["SWAP_FAILED", "TRANSFER_FAILED", "CREDIT_FAILED"].includes(r.decision!.reason))) expect(r.decision!.reason, name).toBe(p);
      if (!r.decision!.allowed) {
        expect(r.usdcDelta, name).toBe("0");
        expect(["0", "unreadable"], name).toContain(r.tokenDelta);
      }
    }
  });

  it("S2 freezes to the same state twice; S3 carries its setup buys; S6 holds the NVDAc feed", async () => {
    const a = (frozen.S2 = await freeze("S2"));
    const b = (frozen.S2b = await freeze("S2"));
    expect(b.stateSha256).toBe(a.stateSha256);
    expect(a.state.usdcBalance).toBe(frozen.S1!.state.usdcBalance + 1_000_000_000n);

    const s3 = (frozen.S3 = await freeze("S3"));
    expect(s3.state.spentToday).toBe(frozen.S1!.state.spentToday + 60_000_000n);
    expect(s3.setup.filter((x) => x.op === "buy").map((x) => x.decision)).toEqual([
      { allowed: true, reason: "OK" },
      { allowed: true, reason: "OK" },
    ]);
    expect(s3.stateTimestamp).toBe(s3.forkTimestamp + 6); // 3 fund txs, 2 buys, then the state block

    const s6 = (frozen.S6 = await freeze("S6"));
    const nv = s6.state.tokens.find((t) => t.symbol === "NVDAc")!;
    expect(nv.feedAge).toBe(95_000n + 4n); // updatedAt = fork ts - 95,000; the state block is fork ts + 4
    const [stale, fine] = await previewBatch(anvil.url, LIVE_VAULT, s6.executor, [mk(10, 0, addressOf("NVDAc"), 1_000_000n), mk(11, 0, addressOf("GOOGLc"), 1_000_000n)]);
    log(`S6 previews: BUY $1 NVDAc ${stale}, BUY $1 GOOGLc ${fine}`);
    expect(stale).toBe("FEED_STALE");
    expect(fine).toBe("OK");
  });
});
