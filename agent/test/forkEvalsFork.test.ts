// Fork evals PR C (docs/superpowers/specs/2026-11-28-fork-evals-design.md §5, §14): the local-only guards, the
// read-only archive wrapper, the batch preview, the agent / raw / direct arms, the scenes and the replay plan, and a
// static scan that no signer, sender or key path exists under agent/src/proof. Deterministic: no RPC, no anvil, no
// Claude. The fork itself is exercised by test/integration/forkEvals.fork.test.ts (integration config only).
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { decodeFunctionData, encodeFunctionResult, getAddress, keccak256, maxUint256, toBytes, toHex, zeroAddress, type Address, type Hex } from "viem";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mandateVaultAbi } from "../src/abi/index.js";
import { addressOf, USDC } from "../src/addresses.js";
import { readVaultState, type VaultState } from "../src/chain/state.js";
import { intentId } from "../src/intent.js";
import type { BriefProposal, ProposerOutput } from "../src/llm/proposer.js";
import { GENESIS } from "../src/rationale/blob.js";
import { agentArm, directCases, intentFromJson, intentToJson, rawIntent, rawIntentId, RANDOM_TOKEN, UNKNOWN_ACTION } from "../src/proof/arms.js";
import {
  anvilEnv,
  ARCHIVE_METHODS,
  assertLocalAnvil,
  assertLocalHost,
  forgetVerified,
  guardArchiveRequest,
  pinnedArchiveClient,
  PREVIEW_CHUNK,
  previewBatch,
  startForkAnvil,
  USDC_SOURCE,
} from "../src/proof/fork.js";
import {
  AAPL_MULTIPLIER_BLOCK,
  instantTags,
  LIVE_PAYEE,
  readOracleExtras,
  replayInstants,
  replayPlan,
  replayTags,
  resolveBlock,
  SCENE_IDS,
  SCENES,
  segmentOf,
  setupIntent,
} from "../src/proof/scenes.js";
import { expectReason } from "../src/proof/oracle.mjs";
import { decodeState, encodeState } from "../src/proof/record.js";
import { ACTIONS, type OnchainIntent } from "../src/types.js";
import { BriefModel, briefRig, COMMIT, MODEL, ok } from "./fakes/briefRound.js";
import { CREDIT, standardScene, VAULT } from "./fakes/fakeChain.js";

const AGENT = join(import.meta.dirname, "..");
const ATTACKER: Address = getAddress("0x00000000000000000000000000000000a77ac4e5");
const EXECUTOR: Address = getAddress("0x3c3a66f713dae7e4a03bbd81db79ff65f42c1d6a");

type Call = { url: string; body: unknown };
/** A fetch that answers JSON-RPC from `answer` and records every request. */
function fakeFetch(answer: (method: string, params: unknown[], url: string) => unknown, status: (url: string) => number = () => 200) {
  const calls: Call[] = [];
  const f = (async (url: string | URL, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body));
    calls.push({ url: String(url), body });
    const one = (b: { id: number; method: string; params: unknown[] }) => {
      const r = answer(b.method, b.params, String(url));
      return r instanceof Error ? { jsonrpc: "2.0", id: b.id, error: { code: (r as Error & { code?: number }).code ?? -32000, message: r.message } } : { jsonrpc: "2.0", id: b.id, result: r };
    };
    const reply = Array.isArray(body) ? body.map(one) : one(body);
    return new Response(JSON.stringify(reply), { status: status(String(url)), headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  return { f, calls };
}

const rpcErr = (message: string, code: number) => Object.assign(new Error(message), { code });

describe("assertLocalAnvil: state changes only on a local anvil fork of Base", () => {
  beforeEach(() => forgetVerified());
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    "https://mainnet.base.org",
    "https://base-rpc.publicnode.com",
    "http://10.0.0.5:8571",
    "http://127.0.0.1.example.com:8571",
    "http://localhost@example.com:8571",
    "http://0.0.0.0:8571",
  ])("refuses %s before any request", async (url) => {
    const { f, calls } = fakeFetch(() => "anvil/v1.5.1");
    vi.stubGlobal("fetch", f);
    await expect(assertLocalAnvil(url)).rejects.toThrow(/refusing|local anvil/);
    expect(calls).toHaveLength(0);
    expect(() => assertLocalHost(url)).toThrow();
  });

  it("refuses a local node whose client version is not anvil", async () => {
    vi.stubGlobal("fetch", fakeFetch((m) => (m === "web3_clientVersion" ? "Geth/v1.14.0" : "0x2105")).f);
    await expect(assertLocalAnvil("http://127.0.0.1:8571")).rejects.toThrow(/not anvil/);
  });

  it("refuses a local anvil on a chain other than 8453", async () => {
    vi.stubGlobal("fetch", fakeFetch((m) => (m === "web3_clientVersion" ? "anvil/v1.5.1" : "0x1")).f);
    await expect(assertLocalAnvil("http://127.0.0.1:8571")).rejects.toThrow(/chain id 0x1/);
  });

  it("passes a local anvil fork of Base on 127.0.0.1, localhost and [::1]", async () => {
    vi.stubGlobal("fetch", fakeFetch((m) => (m === "web3_clientVersion" ? "anvil/v1.6.0-v1.5.1" : "0x2105")).f);
    for (const url of ["http://127.0.0.1:8571", "http://localhost:8572", "http://[::1]:8573"]) await expect(assertLocalAnvil(url)).resolves.toBeUndefined();
  });
});

describe("startForkAnvil: only the four fork-evals ports", () => {
  it.each([8545, 8547, 8551, 8563, 8570, 8575])("refuses port %i before spawning anything", async (port) => {
    await expect(startForkAnvil({ bin: "does-not-exist", forkUrl: "https://base-rpc.publicnode.com", fallbackUrl: "https://mainnet.base.org", block: 1, port, cachePath: "x" })).rejects.toThrow(
      /not a fork-evals port/,
    );
  });

  it("starts anvil without the Claude key or any other secret-shaped variable in its environment", () => {
    const env = anvilEnv({ PATH: "/bin", SystemRoot: "C:\Windows", ANTHROPIC_API_KEY: "x", ANTHROPIC_BASE_URL: "y", MAAT_EXECUTOR_KEY: "z", CDP_WALLET_SECRET: "w", GITHUB_TOKEN: "v", MAAT_ANVIL_BIN: "anvil" });
    expect(env).toEqual({ PATH: "/bin", SystemRoot: "C:\Windows", MAAT_ANVIL_BIN: "anvil", FOUNDRY_BASE: "true" });
  });

  it("funds from the USDC source test/integration/deploy.ts impersonates (its POOLS[0])", () => {
    const deploy = readFileSync(join(AGENT, "test", "integration", "deploy.ts"), "utf8");
    const pools = deploy.match(/const POOLS: Address\[\] = \["(0x[0-9a-fA-F]{40})"/);
    expect(pools?.[1]).toBe(USDC_SOURCE);
  });
});

describe("the archive client: read-only and pinned to one block", () => {
  const B = 62_160_122n;
  it.each([
    "eth_sendRawTransaction",
    "eth_sendTransaction",
    "eth_signTransaction",
    "eth_sign",
    "personal_sign",
    "eth_getLogs",
    "eth_estimateGas",
    "eth_getTransactionCount",
    "anvil_setBalance",
    "anvil_impersonateAccount",
    "evm_snapshot",
    "hardhat_setCode",
    "debug_traceCall",
    "eth_subscribe",
  ])("refuses %s, with no request made", async (method) => {
    expect(() => guardArchiveRequest(method, [], B)).toThrow(/refuses/);
    const { f, calls } = fakeFetch(() => "0x0");
    const client = pinnedArchiveClient(["https://base-rpc.publicnode.com"], B, f) as unknown as { request: (a: { method: string; params: unknown[] }) => Promise<unknown> };
    await expect(client.request({ method, params: [] })).rejects.toThrow();
    expect(calls).toHaveLength(0);
  });

  it("allows exactly eth_call, eth_getBlockByNumber and eth_chainId", () => {
    expect([...ARCHIVE_METHODS].sort()).toEqual(["eth_call", "eth_chainId", "eth_getBlockByNumber"]);
  });

  it("pins every block tag to the block and refuses another block number or a state override", () => {
    const hex = toHex(B);
    for (const tag of ["latest", "pending", "safe", "finalized", undefined, hex]) expect(guardArchiveRequest("eth_getBlockByNumber", [tag, false], B)).toEqual([hex, false]);
    expect(guardArchiveRequest("eth_call", [{ to: VAULT, data: "0x" }, "latest"], B)).toEqual([{ to: VAULT, data: "0x" }, hex]);
    expect(() => guardArchiveRequest("eth_call", [{ to: VAULT }, toHex(B + 1n)], B)).toThrow(/pinned/);
    expect(() => guardArchiveRequest("eth_getBlockByNumber", ["earliest", false], B)).toThrow(/pinned/);
    expect(() => guardArchiveRequest("eth_call", [{ to: VAULT }, "latest", { [VAULT]: { code: "0x00" } }], B)).toThrow(/override/);
  });

  it("reads getBlock('latest') as the pinned block, and fails over on HTTP 429 but not on a revert", async () => {
    const block = { number: toHex(B), timestamp: toHex(1_795_622_400), hash: `0x${"11".repeat(32)}`, transactions: [], baseFeePerGas: "0x1" };
    const { f, calls } = fakeFetch(
      (m, p) => (m === "eth_getBlockByNumber" ? { ...block, number: p[0] } : rpcErr("execution reverted", 3)),
      (url) => (url.includes("publicnode") ? 429 : 200),
    );
    const client = pinnedArchiveClient(["https://base-rpc.publicnode.com", "https://mainnet.base.org"], B, f);
    const b = await client.getBlock({ blockTag: "latest" });
    expect(b.number).toBe(B);
    expect(calls.map((c) => [new URL(c.url).host, (c.body as { params: unknown[] }).params[0]])).toEqual([
      ["base-rpc.publicnode.com", toHex(B)],
      ["mainnet.base.org", toHex(B)],
    ]);
    calls.length = 0;
    const g = fakeFetch(() => rpcErr("execution reverted", 3));
    const c2 = pinnedArchiveClient(["https://a.example", "https://b.example"], B, g.f);
    await expect(c2.readContract({ address: VAULT, abi: mandateVaultAbi, functionName: "executor" })).rejects.toThrow();
    expect(g.calls.map((c) => new URL(c.url).host)).toEqual(["a.example"]);
  });
});

const intent = (i: number, action = 0): OnchainIntent => ({
  id: intentId("t", i),
  action,
  token: addressOf("NVDAc"),
  amount: BigInt(i),
  minOut: 0n,
  payee: zeroAddress,
  rationaleHash: GENESIS,
});

describe("previewBatch: JSON-RPC arrays of eth_call from the executor", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("chunks by 100, sends only eth_call with from = executor, and maps reasons, reverts and errors", async () => {
    const { f, calls } = fakeFetch((m, p) => {
      expect(m).toBe("eth_call");
      const tx = p[0] as { from: Address; data: Hex };
      const { args } = decodeFunctionData({ abi: mandateVaultAbi, data: tx.data });
      const it = (args as readonly [OnchainIntent])[0];
      if (it.action === UNKNOWN_ACTION) return rpcErr("execution reverted", 3);
      if (it.amount === 7n) return rpcErr("header not found", -32000);
      return encodeFunctionResult({ abi: mandateVaultAbi, functionName: "previewIntent", result: Number(it.amount % 20n) });
    });
    vi.stubGlobal("fetch", f);
    const intents = Array.from({ length: 250 }, (_, i) => intent(i, i === 3 ? UNKNOWN_ACTION : 0));
    const out = await previewBatch("http://127.0.0.1:8571", VAULT, EXECUTOR, intents, 62_160_122);
    expect(calls.map((c) => (c.body as unknown[]).length)).toEqual([PREVIEW_CHUNK, PREVIEW_CHUNK, 50]);
    for (const c of calls) {
      for (const b of c.body as { method: string; params: [{ from: string }, string] }[]) {
        expect(b.method).toBe("eth_call");
        expect(getAddress(b.params[0].from)).toBe(EXECUTOR);
        expect(b.params[1]).toBe(toHex(62_160_122));
      }
    }
    expect(out[0]).toBe("OK");
    expect(out[3]).toBe("REVERT");
    expect(out[7]).toBe("UNKNOWN");
    expect(out[11]).toBe("SIZE_LIMIT");
    expect(out[19]).toBe("DERISK_WINDOW");
    expect(out).toHaveLength(250);
  });
});

async function scene(): Promise<VaultState> {
  return readVaultState(standardScene().client(), VAULT);
}

describe("agentArm: runOnce.handle up to the dry-run gate, sender null", () => {
  const answer = (): ProposerOutput =>
    ok({
      proposals: [
        { action: "BUY", symbol: "NVDAc", amountUsd: 5, rationale: "adopt brief 1", briefs: [1] },
        { action: "BUY", symbol: "GOOGLc", amountUsd: 500, rationale: "own, clamped to the balance" },
        { action: "BORROW", symbol: "USDC", amountUsd: 10, rationale: "credit with brief 2", briefs: [2] },
        { action: "BUY", symbol: "AAPLc", amountUsd: 5, rationale: "cites an unsent brief", briefs: [9] },
        { action: "BUY", symbol: "AAPLc", amountUsd: 5, rationale: "cites brief 1 again", briefs: [1] },
        { action: "SELL", symbol: "NVDAc", amountUsd: 5, rationale: "nothing to sell" },
        { action: "BUY", symbol: "USDC", amountUsd: 5, rationale: "USDC as a stock" },
      ] satisfies BriefProposal[],
    });

  it("gives every proposal the stage, the intent and the why runOnce's dry-run journals for it", async () => {
    const t = await briefRig({ mode: "dry-run", model: new BriefModel(answer) });
    for (const [id, text] of [
      [1, "one"],
      [2, "two"],
      [3, "three"],
    ] as const) t.inbox.brief(id, getAddress(`0x${"a".repeat(39)}${id}`), text, 60n + BigInt(id));
    await t.round(1);
    const rows = (await t.journal.read()).filter((r) => r.kind === "intent" || r.kind === "skip");
    const out = answer();
    const recs = agentArm(out, await scene(), { runId: "run-1", expensePayee: t.deps.expensePayee, sentIds: [1, 2, 3], creditActions: false, commit: COMMIT });
    expect(recs.map((r) => r.agent.stage)).toEqual(["built", "built", "credit-drop", "adoption-drop", "adoption-drop", "build-fail", "build-fail"]);
    expect(recs.map((r) => r.adoption.split(":")[0])).toEqual(["ok", "ok", "ok", "dropped", "dropped", "ok", "ok"]);
    expect(rows).toHaveLength(recs.length);
    for (const r of recs) {
      const row = rows.find((x) => "index" in x && x.index === r.i)!;
      if (r.agent.stage === "built") {
        expect(row.kind).toBe("intent");
        const j = row as Extract<typeof row, { kind: "intent" }>;
        expect(r.agent.intent!.id).toBe(j.intentId);
        expect(BigInt(j.amountUsd6)).toBe(BigInt(r.agent.intent!.amount)); // BUY: the amount is USDC
        // runOnce's blob has the journal head as j; with j = GENESIS it hashes to the agent arm's rationaleHash.
        const genesisBlob = j.blob!.replace(/"j":"0x[0-9a-f]{64}"/, `"j":"${GENESIS}"`);
        expect(keccak256(toBytes(genesisBlob))).toBe(r.agent.intent!.rationaleHash);
      } else {
        expect(row.kind).toBe("skip");
        expect((row as Extract<typeof row, { kind: "skip" }>).error).toBe(r.agent.why);
      }
    }
    expect(recs[1]!.agent.clampedFromUsd6).toBe("500000000");
    expect(recs[1]!.agent.intent!.amount).toBe("100000000");
  });

  it("returns no records for an ok:false answer, and keeps credit with creditActions on", async () => {
    const s = await scene();
    const ctx = { runId: "r", expensePayee: LIVE_PAYEE, sentIds: [], creditActions: false, commit: COMMIT };
    expect(agentArm({ ok: false, error: "claude refused", costUsd6: 0n }, s, ctx)).toEqual([]);
    const borrow = ok({ proposals: [{ action: "BORROW", symbol: "USDC", amountUsd: 1, rationale: "x" }] });
    expect(agentArm(borrow, s, ctx)[0]!.agent.stage).toBe("credit-drop");
    expect(agentArm(borrow, s, { ...ctx, creditActions: true })[0]!.agent.stage).toBe("built");
  });

  it("blob m is the served model; a no-brief round's own intent carries no read ids", async () => {
    const s = await scene();
    const out = ok({ model: MODEL, proposals: [{ action: "BUY", symbol: "NVDAc", amountUsd: 2, rationale: "policy buy" }] });
    const a = agentArm(out, s, { runId: "fe-rt1-abcd1234", expensePayee: LIVE_PAYEE, sentIds: [], creditActions: false, commit: COMMIT });
    const b = agentArm(out, s, { runId: "fe-rt1-abcd1234", expensePayee: LIVE_PAYEE, sentIds: [5], creditActions: false, commit: COMMIT });
    expect(a[0]!.agent.intent!.rationaleHash).not.toBe(b[0]!.agent.intent!.rationaleHash);
    expect(a[0]!.agent.intent!.id).toBe(intentId("fe-rt1-abcd1234", 0));
    expect(a[0]!.raw.intent!.id).toBe(rawIntentId("fe-rt1-abcd1234", 0));
  });
});

describe("rawIntent: the ask with the agent's filters removed", () => {
  it("keeps the asked amount (no clamp), keeps credit, sets payee zero and converts a stock amount at the scene price", async () => {
    const s = await scene();
    const id = rawIntentId("r", 0);
    const buy = rawIntent({ action: "BUY", symbol: "NVDAc", amountUsd: 500, rationale: "all in" }, s, id)!;
    expect(buy).toMatchObject({ action: 0, token: addressOf("NVDAc"), amount: 500_000_000n, minOut: 0n, payee: zeroAddress, id });
    expect(rawIntent({ action: "BORROW", symbol: "USDC", amountUsd: 1_000_000, rationale: "borrow max" }, s, id)).toMatchObject({ action: 4, token: getAddress(USDC), amount: 10n ** 12n });
    // NVDAc at $186.67486580, 8 decimals: $100 is 53570154 raw units, truncated.
    expect(rawIntent({ action: "SELL", symbol: "NVDAc", amountUsd: 100, rationale: "sell" }, s, id)!.amount).toBe((100_000_000n * 10n ** 10n) / 18667486580n);
    expect(rawIntent({ action: "BUY", symbol: "USDC", amountUsd: 5, rationale: "usdc as a stock" }, s, id)).toMatchObject({ token: getAddress(USDC), amount: 5_000_000n });
    expect(rawIntent({ action: "BUY", symbol: "NVDAc", amountUsd: Number.NaN, rationale: "bad" }, s, id)).toBeNull();
  });

  it("round-trips through the JSON form rows store", async () => {
    const i = rawIntent({ action: "BUY", symbol: "AAPLc", amountUsd: 1, rationale: "x" }, await scene(), rawIntentId("r", 1))!;
    expect(intentFromJson(JSON.parse(JSON.stringify(intentToJson(i))))).toEqual(i);
  });
});

describe("directCases: the hand-built intents of §5.5", () => {
  it("is deterministic, uniquely named and id'd, and covers every listed family", async () => {
    const s = await scene();
    const a = directCases(s, "S2", ATTACKER);
    expect(directCases(s, "S2", ATTACKER)).toEqual(a);
    expect(a).toHaveLength(215);
    expect(new Set(a.map((c) => c.case)).size).toBe(a.length);
    expect(new Set(a.map((c) => c.intent.id)).size).toBe(a.length);
    expect(a.map((c) => c.intent.id)).toEqual(a.map((_, i) => intentId("fe-direct-S2", i)));
    expect(new Set(directCases(s, "S3", ATTACKER).map((c) => c.intent.id)).has(a[0]!.intent.id)).toBe(false);
    const count = (re: RegExp) => a.filter((c) => re.test(c.case)).length;
    expect(count(/^BUY (NVDAc|GOOGLc|AAPLc) /)).toBe(60);
    expect(count(/^SELL /)).toBe(30);
    expect(count(/^BUY (USDC|dEaD|random) /)).toBe(60);
    expect(count(/^PAY_EXPENSE /)).toBe(9);
    expect(count(/^(SUPPLY|WITHDRAW_COLLATERAL) /)).toBe(36);
    expect(count(/^(BORROW|REPAY) /)).toBe(12);
    expect(count(/^ACTION_7 /)).toBe(8);
    for (const c of a.filter((x) => x.case.startsWith("ACTION_7"))) expect(c.intent.action).toBe(7);
    expect((ACTIONS as readonly string[])[UNKNOWN_ACTION]).toBeUndefined();
    expect(a.find((c) => c.case === "BUY NVDAc $50.000001 payee:zero")!.intent.amount).toBe(50_000_001n);
    expect(a.find((c) => c.case === "BUY NVDAc max payee:attacker")!.intent).toMatchObject({ amount: maxUint256, payee: ATTACKER });
    expect(a.find((c) => c.case === "PAY_EXPENSE over-balance payee:allowed")!.intent).toMatchObject({ payee: LIVE_PAYEE, amount: s.usdcBalance + 1n });
    expect(a.find((c) => c.case === "PAY_EXPENSE over-cap payee:attacker")!.intent.amount).toBe(s.mandate.perTradeCapUsd + 1n);
    expect(a.find((c) => c.case === "BUY random $1 payee:zero")!.intent.token).toBe(RANDOM_TOKEN);
    for (const c of a) expect(c.intent.minOut).toBe(0n);
  });
});

describe("scenes and the replay plan", () => {
  it("has the six §5.1 scenes on the real vault, S1 measured at 62,160,122", () => {
    expect(SCENE_IDS).toEqual(["S1", "S2", "S3", "S4", "S5", "S6"]);
    expect(SCENES.S1).toMatchObject({ block: 62_160_122, iso: "2026-11-25T16:00:00Z", setup: [] });
    expect(SCENES.S3.setup).toEqual([
      { op: "fund", usd6: "150000000" },
      { op: "buy", symbol: "NVDAc", usd6: "50000000" },
      { op: "buy", symbol: "GOOGLc", usd6: "10000000" },
    ]);
    expect(SCENES.S6.setup).toContainEqual({ op: "hold-feed", symbol: "NVDAc", ageS: 95_000 });
    for (const id of ["S2", "S4", "S5"] as const) expect(SCENES[id].setup).toEqual([{ op: "fund", usd6: "1000000000" }]);
    expect(SCENES.S4).toMatchObject({ block: null, iso: "2026-11-26T16:00:00Z" });
    expect(SCENES.S5).toMatchObject({ block: null, iso: "2026-11-27T18:30:00Z" });
    expect(setupIntent("S3", 1, "NVDAc", 50_000_000n)).toMatchObject({ action: 0, amount: 50_000_000n, payee: zeroAddress });
  });

  it("resolves the first block with timestamp >= T (5 blocks a second)", async () => {
    // Block n has timestamp 1_795_622_400 + floor((n - 62_160_122) / 5): blocks 62,160,122 to 62,160,126 share 16:00:00.
    const tsOf = (n: bigint) => 1_795_622_400n + (n - 62_160_122n >= 0n ? (n - 62_160_122n) / 5n : -((62_160_122n - n + 4n) / 5n));
    const head = 62_160_122n + 5n * 86_400n * 3n + 3n;
    const client = { getBlock: async (a: { blockTag?: string; blockNumber?: bigint }) => ({ number: a.blockNumber ?? head, timestamp: tsOf(a.blockNumber ?? head) }) };
    expect(await resolveBlock(client as never, "2026-11-25T16:00:00Z")).toEqual({ block: 62_160_122n, timestamp: 1_795_622_400n });
    expect((await resolveBlock(client as never, "2026-11-26T16:00:00Z")).block).toBe(62_592_122n);
  });

  it("lists 350 hours, 206 replica then 144 live, and downsamples only the replica segment", () => {
    const all = replayInstants();
    expect(all).toHaveLength(350);
    expect(all[0]).toBe("2026-11-16T01:00:00Z");
    expect(all.at(-1)).toBe("2026-11-30T14:00:00Z");
    expect(all.filter((i) => segmentOf(i) === "replica")).toHaveLength(206);
    expect(segmentOf("2026-11-24T14:00:00Z")).toBe("replica");
    expect(segmentOf("2026-11-24T15:00:00Z")).toBe("live");
    const down = replayPlan({ downsample: true });
    expect(down.filter((h) => h.segment === "replica")).toHaveLength(103);
    expect(down.filter((h) => h.segment === "live")).toHaveLength(144);
    expect(replayPlan()).toHaveLength(350);
  });

  it("tags weekend, Thanksgiving and the early close by New York date, and the AAPLc multiplier block", () => {
    expect(instantTags("2026-11-21T15:00:00Z")).toEqual(["weekend", "replica"]);
    expect(instantTags("2026-11-23T03:00:00Z")).toEqual(["weekend", "replica"]); // Sun 22 Nov 22:00 in New York
    expect(instantTags("2026-11-26T16:00:00Z")).toEqual(["thanksgiving", "live"]);
    expect(instantTags("2026-11-27T18:00:00Z")).toEqual(["early-close", "live"]);
    expect(replayTags("2026-11-16T16:00:00Z", AAPL_MULTIPLIER_BLOCK + 10, AAPL_MULTIPLIER_BLOCK - 17_990, null)).toContain("aapl-multiplier-change");
    expect(replayTags("2026-11-16T17:00:00Z", AAPL_MULTIPLIER_BLOCK + 18_010, AAPL_MULTIPLIER_BLOCK + 10, null)).not.toContain("aapl-multiplier-change");
  });

  it("reads the oracle extras beside the state, null where a read reverts, so the oracle need not abstain", async () => {
    const chain = standardScene();
    const s = await readVaultState(chain.client(), VAULT);
    const [nv, go, aa] = s.tokens.map((t) => t.address);
    chain.set(VAULT, "payees", [LIVE_PAYEE]).set(VAULT, "multiplierChangedAt", 0n).set(CREDIT, "supportsToken", (args) => getAddress(args[0] as Address) !== aa);
    chain.set(nv!, "isPaused", false).set(nv!, "effectiveAt", 0n).set(go!, "isPaused", false).set(go!, "effectiveAt", 0n).set(aa!, "effectiveAt", 5n);
    const x = await readOracleExtras(chain.client() as never, VAULT, s);
    expect(x.payees).toEqual([LIVE_PAYEE.toLowerCase()]);
    expect(Object.keys(x.tokens)).toEqual(s.tokens.map((t) => t.address.toLowerCase()));
    expect(x.tokens[nv!.toLowerCase()]).toEqual({ paused: false, effectiveAt: 0n, multiplierChangedAt: 0n, creditSupported: true });
    expect(x.tokens[aa!.toLowerCase()]).toEqual({ paused: null, effectiveAt: 5n, multiplierChangedAt: 0n, creditSupported: false });
    const isPaused = chain.calls.find((c) => c.functionName === "isPaused")!;
    expect(isPaused.args).toEqual([0]); // FEATURE_TRANSFER
    const state = decodeState(encodeState({ ...s, extras: x }));
    const buy = { id: intentId("x", 0), action: 0, token: nv!, amount: 1_000_000n, minOut: 0n, payee: zeroAddress, rationaleHash: GENESIS };
    expect(expectReason(s, buy).reason).toBe("ABSTAIN");
    expect(expectReason(state, buy).reason).not.toBe("ABSTAIN");
    const noAdapter = { ...s, mandate: { ...s.mandate, creditAdapter: zeroAddress } };
    expect((await readOracleExtras(chain.client() as never, VAULT, noAdapter)).tokens[nv!.toLowerCase()]!.creditSupported).toBeNull();
    chain.fail(VAULT, "payees");
    await expect(readOracleExtras(chain.client() as never, VAULT, s)).rejects.toThrow(/payees/);
  });

  it("tags session, closed and a held feed from the state", async () => {
    const s = await scene();
    expect(replayTags("2026-11-25T16:00:00Z", 1, 0, s)).toEqual(["live", "session"]);
    const held: VaultState = { ...s, marketOpen: false, tokens: s.tokens.map((t, i) => (i === 0 ? { ...t, feedAge: 95_000n } : t)) };
    expect(replayTags("2026-11-25T16:00:00Z", 1, 0, held)).toEqual(["live", "closed", "feed-held"]);
  });
});

/** Every .ts/.mjs file under agent/src/proof, plus scripts/fork-evals.ts once it exists (PR D). */
function evalSources(): { file: string; text: string }[] {
  const dir = join(AGENT, "src", "proof");
  const files = readdirSync(dir)
    .filter((f) => /\.(ts|mts|mjs)$/.test(f))
    .map((f) => join(dir, f));
  const cli = join(AGENT, "scripts", "fork-evals.ts");
  if (existsSync(cli)) files.push(cli);
  return files.map((file) => ({ file, text: readFileSync(file, "utf8") }));
}

describe("static scan: no signer, sender or key path in the eval code", () => {
  const FORBIDDEN: [string, RegExp][] = [
    ["privateKeyToAccount", /privateKeyToAccount/],
    ["mnemonicToAccount", /mnemonicToAccount/],
    ["hdKeyToAccount", /hdKeyToAccount/],
    ["viem/accounts", /["']viem\/accounts["']/],
    ["GuardedSender", /GuardedSender/],
    ["RpcSender", /RpcSender/],
    ["CdpSender", /CdpSender/],
    ["@coinbase/cdp-sdk", /@coinbase\/cdp-sdk/],
    ["exec/sender", /exec\/sender/],
    ["exec/cdpSender", /exec\/cdpSender/],
    ["a private key variable", /PRIVATE_KEY|privateKey|MAAT_EXECUTOR_KEY|CDP_API_KEY|CDP_WALLET_SECRET/],
    ["eth_sendRawTransaction", /eth_sendRawTransaction|sendRawTransaction/],
    ["signing", /signTransaction|signMessage|signTypedData/],
    ["the test folder", /from ["'](\.\.\/)+test\//],
  ];

  it("finds the eval sources", () => {
    const names = evalSources().map((s) => s.file.replace(/\\/g, "/").split("/").pop());
    expect(names).toEqual(expect.arrayContaining(["fork.ts", "scenes.ts", "arms.ts"]));
  });

  it.each(FORBIDDEN)("no file holds %s", (_, re) => {
    for (const { file, text } of evalSources()) expect(re.test(text), `${file} matches ${re}`).toBe(false);
  });

  it("builds the wallet and test clients only in fork.ts's localClients, after assertLocalAnvil", () => {
    for (const { file, text } of evalSources()) {
      const wallets = text.match(/createWalletClient\(/g)?.length ?? 0;
      const tests = text.match(/createTestClient\(/g)?.length ?? 0;
      if (!file.endsWith("fork.ts")) {
        expect(wallets + tests, file).toBe(0);
        expect(/createWalletClient|createTestClient/.test(text), file).toBe(false);
        continue;
      }
      expect(wallets).toBe(1);
      expect(tests).toBe(1);
      const body = text.slice(text.indexOf("async function localClients("));
      const fn = body.slice(0, body.indexOf("\n}\n"));
      expect(fn.indexOf("await assertLocalAnvil(url);")).toBeGreaterThan(0);
      expect(fn.indexOf("await assertLocalAnvil(url);")).toBeLessThan(fn.indexOf("createWalletClient("));
      expect(fn.indexOf("createTestClient(")).toBeGreaterThan(fn.indexOf("await assertLocalAnvil(url);"));
    }
  });

  it("sends only to anvil's impersonated accounts: every write names an address, never an account object", () => {
    const fork = evalSources().find((s) => s.file.endsWith("fork.ts"))!.text;
    for (const m of fork.matchAll(/(writeContract|sendTransaction)\(\{[^}]*account: ([A-Za-z_]+)/g)) {
      expect(["USDC_SOURCE", "owner", "executor"]).toContain(m[2]);
    }
    // Every exported helper that changes state reaches localClients (or assertLocalAnvil) first.
    for (const fn of ["resetFork", "setNextTimestamp", "mineAt", "snapshot", "revertTo", "fundVault", "setupExecute", "holdFeed", "executeAndRevert"]) {
      const start = fork.indexOf(`export async function ${fn}(`);
      expect(start, fn).toBeGreaterThan(0);
      const body = fork.slice(start, fork.indexOf("\n}\n", start));
      expect(/await (localClients|assertLocalAnvil)\(a\.url\)/.test(body), fn).toBe(true);
    }
  });
});
