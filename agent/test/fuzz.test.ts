// The differential fuzz (WOW plan T2): the seeded generator, the comparison against a fake previewIntent, the planted
// off-by-ones it must catch, the interval, the answer codec, the results file, the CLI flags, the static rules of its
// code, and the committed run in docs/security/fuzz. No network, no anvil: the vault side here is always a fake.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  ABSTAIN_ANSWERS,
  ACTION_WEIGHTS,
  FUZZ_SEED,
  MAX_UINT,
  UNKNOWN_ACTIONS,
  addressPool,
  amountEdges,
  buildResults,
  compare,
  decodeAnswers,
  encodeAnswers,
  generateIntents,
  interval,
  rawAbove,
  resultsText,
  runContext,
  sha256,
  shares,
  signature,
  tally,
  verdict,
  type AnswersDoc,
  type FuzzIntent,
  type Generated,
  type VaultAnswer,
} from "../src/proof/fuzz.mjs";
import { FUZZ_PORT, premiumEdgeAnswer, startFuzzAnvil, CONTEXTS, VAULT_SLOTS, mapSlot } from "../src/proof/fuzzFork.js";
import { ACTIONS, REASONS, decodeBig, encodeBig, expectReason, premiumBps, valueUsd6, type OracleState } from "../src/proof/oracle.mjs";
import { cpUpper, wilson } from "../src/proof/summarize.mjs";
import { CLASSES_FILE, DATA_DIR, FILES, commandOf, parseFlags, verifyDir } from "../scripts/fuzz.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const AGENT = join(HERE, "..");
const M = 1_000_000n;

/** S1 of the fork evals' golden fixture: the live vault's real state at block 62,160,122, with the oracle's extras. */
const S1: OracleState = (() => {
  const j = decodeBig<{ scenes: { id: string; state: OracleState }[] }>(readFileSync(join(AGENT, "test", "fixtures", "fork-evals-previews.json"), "utf8"));
  return j.scenes.find((s) => s.id === "S1")!.state;
})();
const copy = (s: OracleState): OracleState => decodeBig(encodeBig(s));
/** S1 with $1,000 of USDC: the size caps bind before the balance. */
const FUNDED: OracleState = (() => {
  const s = copy(S1);
  s.usdcBalance = 1_000n * M;
  return s;
})();
const lower = (a: string) => a.toLowerCase();
const NVDAC = lower(S1.tokens.find((t) => t.symbol === "NVDAc")!.address);

/** The oracle as a fake previewIntent: the vault side agrees by construction (ABSTAIN shown as OK). */
const oracleFake = (state: OracleState) => async (intents: FuzzIntent[]) =>
  intents.map((i) => {
    const r = expectReason(state, i).reason;
    return (r === "ABSTAIN" ? "OK" : r) as VaultAnswer;
  });

describe("generator", () => {
  it("is deterministic: same seed, context and state give the same intents; a later start gives the same tail", () => {
    const a = generateIntents(S1, { seed: FUZZ_SEED, context: "c", count: 300 });
    const b = generateIntents(S1, { seed: FUZZ_SEED, context: "c", count: 300 });
    expect(encodeBig(a)).toBe(encodeBig(b));
    const tail = generateIntents(S1, { seed: FUZZ_SEED, context: "c", count: 300, start: 250 });
    expect(encodeBig(tail)).toBe(encodeBig(a.slice(250)));
    expect(tail[0]!.case).toBe(250);
    expect(encodeBig(generateIntents(S1, { seed: FUZZ_SEED + 1, context: "c", count: 50 }))).not.toBe(encodeBig(a.slice(0, 50)));
    expect(encodeBig(generateIntents(S1, { seed: FUZZ_SEED, context: "d", count: 50 }))).not.toBe(encodeBig(a.slice(0, 50)));
  });

  it("weights add to 100 and the address pool is seeded", () => {
    expect(ACTION_WEIGHTS.reduce((s, [, w]) => s + w, 0)).toBe(100);
    expect(addressPool(FUZZ_SEED)).toEqual(addressPool(FUZZ_SEED));
    expect(new Set(addressPool(FUZZ_SEED)).size).toBe(addressPool(FUZZ_SEED).length);
    for (const a of addressPool(FUZZ_SEED)) expect(a).toMatch(/^0x[0-9a-f]{40}$/);
  });

  const many = generateIntents(FUNDED, { seed: FUZZ_SEED, context: "coverage", count: 6_000 });
  const labels = (k: keyof Generated["tags"]) => new Set(many.map((g) => g.tags[k]));

  it("draws every action, each unknown action enum, and valid uint8 actions only", () => {
    const actions = labels("action");
    for (const a of ACTIONS) expect(actions).toContain(a);
    for (const u of UNKNOWN_ACTIONS) expect(actions).toContain(`UNKNOWN(${u})`);
    for (const g of many) expect(g.intent.action >= 0 && g.intent.action <= 255).toBe(true);
  });

  it("draws the listed tokens, USDC, the dead and zero addresses, the vault and random tokens", () => {
    expect([...labels("asset")].sort()).toEqual(["AAPLc", "GOOGLc", "NVDAc", "dead", "random", "usdc", "vault", "zero"]);
  });

  it("draws the allowed payee, the dead payee and the others", () => {
    expect([...labels("payee")].sort()).toEqual(["allowed", "dead", "executor", "random", "vault", "zero"]);
  });

  it("aims at every edge: the caps, the balance, the weight cap and their neighbours, and the uint256 maximum", () => {
    const amounts = labels("amount");
    for (const l of ["zero", "one", "max", "2^255", "2^128", "cap-1", "cap", "cap+1", "usdc-1", "usdc", "usdc+1", "dayLeft", "weight-1", "weight", "weight+1", "balance+1", "capRaw-1", "capRaw", "supplied", "dollars", "log-uniform"]) {
      expect(amounts, l).toContain(l);
    }
    for (const g of many) expect(g.intent.amount >= 0n && g.intent.amount <= MAX_UINT).toBe(true);
  });

  it("puts a BUY at weight - 1 inside the weight cap and at weight just past it", () => {
    const e = Object.fromEntries(amountEdges(S1, "BUY", NVDAC));
    const buy = (amount: bigint) => expectReason(S1, { id: `0x${"11".repeat(32)}`, action: 0, token: NVDAC as `0x${string}`, amount, minOut: 0n, payee: `0x${"0".repeat(40)}`, rationaleHash: `0x${"22".repeat(32)}` }).reason;
    expect(buy(e["weight-1"]!)).toBe("OK");
    expect(buy(e["weight"]!)).toBe("CONCENTRATION");
  });

  it("rawAbove is the smallest raw amount worth more than the limit", () => {
    const t = S1.tokens.find((x) => x.symbol === "NVDAc")!;
    const a = rawAbove(t, 50n * M)!;
    expect(valueUsd6(a, t.price8!, t.decimals)).toBeGreaterThan(50n * M);
    expect(valueUsd6(a - 1n, t.price8!, t.decimals)).toBeLessThanOrEqual(50n * M);
  });
});

describe("comparison against a fake previewIntent", () => {
  it("finds no disagreement when the fake is the oracle, and keeps the oracle's abstentions apart", async () => {
    const generated = generateIntents(FUNDED, { seed: FUZZ_SEED, context: "same", count: 2_000 });
    const rows = await runContext({ state: FUNDED, generated, preview: oracleFake(FUNDED), chunk: 300 });
    const t = tally(rows);
    expect(t.disagree).toBe(0);
    expect(t.errors).toBe(0);
    expect(t.abstain).toBeGreaterThan(0);
    expect(t.agree + t.abstain).toBe(2_000);
    expect(t.decided).toBe(t.agree);
    // only a BORROW past its collateral checks needs Aave state the oracle does not hold
    expect(rows.filter((r) => r.verdict === "abstain").every((r) => r.tags.action === "BORROW")).toBe(true);
  });

  it("catches a planted off-by-one at the per-trade cap, and only there", async () => {
    const cap = BigInt(FUNDED.mandate.perTradeCapUsd);
    const mutant = async (intents: FuzzIntent[]) =>
      (await oracleFake(FUNDED)(intents)).map((r, k) => (r === "OK" && intents[k]!.amount === cap && (intents[k]!.action === 0 || intents[k]!.action === 6) ? "SIZE_LIMIT" : r));
    const generated = generateIntents(FUNDED, { seed: FUZZ_SEED, context: "mutant-cap", count: 4_000 });
    const rows = await runContext({ state: FUNDED, generated, preview: mutant });
    const bad = rows.filter((r) => r.verdict === "disagree");
    expect(bad.length).toBeGreaterThan(0);
    for (const r of bad) {
      expect(r.intent.amount).toBe(cap);
      expect(signature(r)).toMatch(/^(BUY|PAY_EXPENSE): oracle OK, vault SIZE_LIMIT$/);
    }
  });

  it("catches a planted >= where the vault has > on feed staleness", async () => {
    const s = copy(FUNDED);
    const nv = s.tokens.find((t) => t.symbol === "NVDAc")!;
    nv.feedAge = BigInt(s.mandate.maxStaleness);
    nv.updatedAt = BigInt(s.timestamp) - nv.feedAge;
    const mutant = async (intents: FuzzIntent[]) =>
      (await oracleFake(s)(intents)).map((r, k) => {
        const i = intents[k]!;
        const trade = i.action === 0 || i.action === 1;
        const after = ["OK", "INSUFFICIENT_BALANCE", "SIZE_LIMIT", "CONCENTRATION", "MULTIPLIER_COOLDOWN", "BAD_PRICE", "PREMIUM_TOO_HIGH"];
        return trade && lower(i.token) === NVDAC && after.includes(r) ? "FEED_STALE" : r;
      });
    const rows = await runContext({ state: s, generated: generateIntents(s, { seed: FUZZ_SEED, context: "mutant-stale", count: 2_000 }), preview: mutant });
    const bad = rows.filter((r) => r.verdict === "disagree");
    expect(bad.length).toBeGreaterThan(0);
    for (const r of bad) expect(r.vault).toBe("FEED_STALE");
  });

  it("counts an abstain beside a refusal from an earlier check as a disagreement, so an abstain hides none", async () => {
    const borrow = "BORROW: the projected health factor after the borrow is Aave state outside VaultState";
    for (const r of ABSTAIN_ANSWERS.borrow) expect(verdict("ABSTAIN", r, borrow)).toBe("abstain");
    for (const r of ["MARKET_CLOSED", "FEED_STALE", "BAD_PRICE", "MULTIPLIER_COOLDOWN", "TOKEN_NOT_ALLOWED", "INSUFFICIENT_BALANCE", "REVERT"]) {
      expect(verdict("ABSTAIN", r as VaultAnswer, borrow)).toBe("disagree");
    }
    expect(verdict("ABSTAIN", "REVERT", "the token's feed is the zero address; the vault's call would revert")).toBe("abstain");
    expect(verdict("ABSTAIN", "OK", "the token's feed is the zero address; the vault's call would revert")).toBe("disagree");
    expect(verdict("ABSTAIN", "OK", "not in the state: extras.payees (the vault's payee allowlist)")).toBe("disagree");
    // a vault that refuses every abstained BORROW at the market check: each one lands in the disagree column
    const generated = generateIntents(FUNDED, { seed: FUZZ_SEED, context: "mutant-abstain", count: 2_000 });
    const early = async (intents: FuzzIntent[]) => {
      const base = await oracleFake(FUNDED)(intents);
      return base.map((r, k) => (expectReason(FUNDED, intents[k]!).reason === "ABSTAIN" ? "MARKET_CLOSED" : r));
    };
    const rows = await runContext({ state: FUNDED, generated, preview: early });
    const t = tally(rows);
    expect(t.abstain).toBe(0);
    expect(t.disagree).toBeGreaterThan(0);
    expect(rows.filter((r) => r.verdict === "disagree").every((r) => r.oracle === "ABSTAIN" && r.vault === "MARKET_CLOSED")).toBe(true);
  });

  it("counts an RPC failure as an error, never as agreement or disagreement", () => {
    expect(verdict("OK", "UNKNOWN")).toBe("error");
    expect(verdict("ABSTAIN", "OK", "BORROW: the projected health factor after the borrow is Aave state outside VaultState")).toBe("abstain");
    expect(verdict("REVERT", "REVERT")).toBe("agree");
    expect(verdict("OK", "SIZE_LIMIT")).toBe("disagree");
    const generated = generateIntents(S1, { seed: FUZZ_SEED, context: "err", count: 3 });
    expect(() => compare(S1, generated, ["OK"])).toThrow(/3 intents but 1/);
  });
});

describe("interval, codec and shares", () => {
  it("is Wilson two-sided 95% with the exact one-sided upper bound", () => {
    const iv = interval(0, 50_000);
    expect(iv.lo).toBe(0);
    expect(iv.hi).toBe(wilson(0, 50_000).hi);
    expect(iv.upper).toBeCloseTo(1 - Math.pow(0.05, 1 / 50_000), 12);
    expect(interval(3, 1_000).upper).toBe(cpUpper(3, 1_000));
    expect(iv.method).toMatch(/Wilson/);
  });

  it("encodes every vault answer in one character and back", () => {
    const all = [...REASONS, "REVERT", "UNKNOWN"] as VaultAnswer[];
    expect(encodeAnswers(all)).toHaveLength(all.length);
    expect(decodeAnswers(encodeAnswers(all))).toEqual(all);
    expect(() => encodeAnswers(["ABSTAIN" as VaultAnswer])).toThrow();
    expect(() => decodeAnswers("z")).toThrow();
  });

  it("shares the intents out exactly", () => {
    const s = shares(50_000, CONTEXTS.map((c) => c.id));
    expect(Object.values(s).reduce((a, b) => a + b, 0)).toBe(50_000);
    expect(Math.max(...Object.values(s)) - Math.min(...Object.values(s))).toBeLessThanOrEqual(1);
  });
});

describe("results file", () => {
  const doc = (answers: (s: OracleState, g: Generated[]) => VaultAnswer[]): AnswersDoc => {
    const stateJson = encodeBig(FUNDED);
    const g = generateIntents(FUNDED, { seed: FUZZ_SEED, context: "ctx", count: 500 });
    return {
      v: 1,
      kind: "pilot",
      seed: FUZZ_SEED,
      fork: { rpc: "https://mainnet.base.org", block: 1, timestamp: 2, iso: "x" },
      anvil: "anvil test",
      node: "v0",
      vault: "0x0",
      executor: null,
      harnessCommit: "c",
      command: "cmd",
      startedAt: "a",
      finishedAt: "b",
      retried: 0,
      skipped: [],
      contexts: [{ id: "ctx", label: "l", at: "fork+1", block: 1, timestamp: 2, setup: [], stateJson, stateSha256: sha256(stateJson), answers: encodeAnswers(answers(FUNDED, g)) }],
    };
  };
  const agreeing = (s: OracleState, g: Generated[]) => g.map((x) => (expectReason(s, x.intent).reason === "ABSTAIN" ? "OK" : expectReason(s, x.intent).reason) as VaultAnswer);

  it("rebuilds the same text from the same answers, and lists each disagreement with its reproduce line", () => {
    const flipped = (s: OracleState, g: Generated[]) => agreeing(s, g).map((r, k) => (k === 7 ? (r === "OK" ? "SIZE_LIMIT" : "OK") : r));
    const r = buildResults(doc(flipped));
    expect(resultsText(r)).toBe(resultsText(buildResults(doc(flipped))));
    expect(r.totals.disagree).toBe(1);
    expect(r.disagreements[0]!.case).toBe(7);
    expect(r.disagreements[0]!.class).toBe("unclassified");
    expect(r.disagreements[0]!.reproduce).toBe("cd agent && npm ci && npm run eval:fuzz -- repro --block 1 --seed 20261201 --context ctx --case 7 --anvil-bin <path to base-anvil v1.5.1>");
    expect(r.disagreements[0]!.intent).not.toHaveProperty("token");
    const sig = r.groups[0]!.signature;
    const classed = buildResults(doc(flipped), { [sig]: { class: "oracle bug", why: "planted" } });
    expect(classed.groups[0]).toMatchObject({ class: "oracle bug", why: "planted", count: 1 });
    expect(buildResults(doc(agreeing)).totals.disagree).toBe(0);
  });

  it("refuses a state that does not match its sha256", () => {
    const d = doc(agreeing);
    d.contexts[0]!.stateSha256 = "0".repeat(64);
    expect(() => buildResults(d)).toThrow(/sha256/);
  });
});

describe("fork side, without a fork", () => {
  it("the premium edge answers sit exactly on each side of the cap", () => {
    for (const twap of [15_211_278_349n, 29_534_726_230n, 35_489_649_759n, 100_000_000n]) {
      for (const side of ["below", "above"] as const) {
        const inside = premiumEdgeAnswer(twap, 100n, side, "inside");
        const outside = premiumEdgeAnswer(twap, 100n, side, "outside");
        expect(premiumBps(twap, inside)).toBeLessThanOrEqual(100n);
        expect(premiumBps(twap, outside)).toBeGreaterThan(100n);
        expect(outside - inside).toBe(side === "below" ? -1n : 1n);
      }
    }
  });

  it("only ever starts anvil on port 8575, and refuses before spawning anything", async () => {
    expect(FUZZ_PORT).toBe(8575);
    for (const port of [8545, 8547, 8551, 8563, 8571, 8572, 8573, 8574, 8576]) {
      await expect(startFuzzAnvil({ bin: "no-such-binary", forkUrl: "https://mainnet.base.org", fallbackUrl: "https://base-rpc.publicnode.com", block: 1, cachePath: ".", port })).rejects.toThrow(/not the fuzz port/);
    }
  });

  it("names the mapping slots the way Solidity lays them out", () => {
    expect(VAULT_SLOTS).toEqual({ executorAndPaused: 0n, lastMultiplier: 15n, multiplierChangedAt: 16n });
    expect(mapSlot("0x0000000000000000000000000000000000000001", 0n)).toBe("0xada5013122d395ba3c54772283fb069b10426056ef8ca54750cb9bb552a59e7d");
  });

  it("has sixteen contexts with unique ids, every one labelled", () => {
    expect(CONTEXTS).toHaveLength(16);
    expect(new Set(CONTEXTS.map((c) => c.id)).size).toBe(16);
    for (const c of CONTEXTS) expect(c.label.length).toBeGreaterThan(10);
  });
});

describe("CLI flags", () => {
  it("needs a block to run, and records the command without the local anvil path", () => {
    expect(() => parseFlags(["run"], {})).toThrow(/--block/);
    expect(() => parseFlags(["repro", "--block", "5"], {})).toThrow(/--context and --case/);
    const f = parseFlags(["run", "--block", "64500000", "--anvil-bin", "C:/somewhere/anvil.exe"], {});
    expect(f).toMatchObject({ seed: FUZZ_SEED, n: 50_000, kind: "full", rpc: "https://mainnet.base.org", fallbackRpc: "https://base-rpc.publicnode.com" });
    expect(commandOf(f)).toBe("cd agent && npm ci && npm run eval:fuzz -- run --block 64500000 --seed 20261201 --n 50000 --anvil-bin <path to base-anvil v1.5.1>");
    expect(commandOf(f)).not.toContain("somewhere");
  });
});

describe("static rules of the fuzz code", () => {
  const files = ["src/proof/fuzz.mjs", "src/proof/fuzz.d.mts", "src/proof/fuzzFork.ts", "scripts/fuzz.ts"].map((f) => ({ f, text: readFileSync(join(AGENT, f), "utf8") }));

  it.each([
    /privateKeyToAccount|mnemonicToAccount|hdKeyToAccount|["']viem\/accounts["']/,
    /GuardedSender|RpcSender|CdpSender|@coinbase\/cdp-sdk|exec\/sender|exec\/cdpSender/,
    /PRIVATE_KEY|privateKey|MAAT_EXECUTOR_KEY|CDP_API_KEY|CDP_WALLET_SECRET/,
    /eth_sendRawTransaction|sendRawTransaction|signTransaction|signMessage|signTypedData/,
    /createWalletClient|createTestClient/,
    /eth_sendTransaction/,
  ])("no file matches %s", (re) => {
    for (const { f, text } of files) expect(re.test(text), f).toBe(false);
  });

  it("fuzz.mjs imports only oracle.mjs, summarize.mjs and node: built-ins", () => {
    const src = files.find((x) => x.f === "src/proof/fuzz.mjs")!.text;
    const specifiers = [...src.matchAll(/(?:^|\n)\s*import\b[^;'"]*?from\s*["']([^"']+)["']/g)].map((m) => m[1]);
    for (const s of specifiers) expect(["./oracle.mjs", "./summarize.mjs"].includes(s!) || s!.startsWith("node:"), s).toBe(true);
  });

  it("the npm script loads no .env file", () => {
    const pkg = JSON.parse(readFileSync(join(AGENT, "package.json"), "utf8")) as { scripts: Record<string, string> };
    expect(pkg.scripts["eval:fuzz"]).toBe("node --import tsx scripts/fuzz.ts");
  });
});

describe("the committed run (docs/security/fuzz)", () => {
  const has = (kind: "full" | "pilot") => existsSync(join(DATA_DIR, FILES[kind].results));

  it("every committed results file is exactly what its answers file rebuilds to", () => {
    if (!has("full") && !has("pilot")) return;
    const v = verifyDir(DATA_DIR);
    expect(v.mismatches).toEqual([]);
    expect(v.checked.length).toBeGreaterThan(0);
  });

  it.each(["pilot", "full"] as const)("%s: the seed, the size, every disagreement classified and reproducible", (kind) => {
    if (!has(kind)) return;
    const r = JSON.parse(readFileSync(join(DATA_DIR, FILES[kind].results), "utf8"));
    expect(r.seed).toBe(FUZZ_SEED);
    expect(r.intents).toBe(kind === "full" ? 50_000 : 2_000);
    expect(r.totals.agree + r.totals.disagree + r.totals.abstain + r.totals.errors).toBe(r.intents);
    expect(r.totals.errors).toBe(0);
    expect(r.disagreements).toHaveLength(r.totals.disagree);
    for (const d of r.disagreements) {
      expect(d.class).not.toBe("unclassified");
      expect(d.reproduce).toContain(`--block ${r.fork.block} --seed ${r.seed} --context ${d.context} --case ${d.case}`);
    }
    expect(r.command).toContain(`--block ${r.fork.block}`);
    expect(readdirSync(DATA_DIR)).toContain(CLASSES_FILE);
  });

  it.each(["pilot", "full"] as const)("%s: the vault answered every abstained intent from a check after the oracle stopped", (kind) => {
    if (!has(kind)) return;
    const r = JSON.parse(readFileSync(join(DATA_DIR, FILES[kind].results), "utf8"));
    const abstained = Object.entries(r.matrix as Record<string, number>).filter(([cell]) => cell.startsWith("ABSTAIN > "));
    expect(abstained.reduce((n, [, c]) => n + c, 0)).toBe(r.totals.abstain);
    for (const [cell] of abstained) expect(ABSTAIN_ANSWERS.borrow).toContain(cell.slice("ABSTAIN > ".length));
    const borrow = r.byAction.BORROW as { abstain: number };
    expect(borrow.abstain).toBe(r.totals.abstain);
  });

  it.each(["pilot", "full"] as const)("%s: every revert is an intent with an action number the enum does not have, and each of those reverted", (kind) => {
    if (!has(kind)) return;
    const r = JSON.parse(readFileSync(join(DATA_DIR, FILES[kind].results), "utf8"));
    const unknown = Object.entries(r.byAction as Record<string, { intents: number }>)
      .filter(([a]) => a.startsWith("UNKNOWN("))
      .reduce((n, [, c]) => n + c.intents, 0);
    // the oracle answers REVERT exactly for an action outside the enum, so the REVERT > REVERT cell is those intents
    const reverts = Object.entries(r.matrix as Record<string, number>).filter(([cell]) => cell.endsWith(" > REVERT"));
    expect(reverts).toEqual([["REVERT > REVERT", unknown]]);
    expect(r.vaultReasons.REVERT).toBe(unknown);
  });
});
