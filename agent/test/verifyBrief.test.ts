import { concat, encodeAbiParameters, encodeEventTopics, keccak256, toBytes, toHex, zeroAddress, type Address, type Hex, type Log } from "viem";
import { describe, expect, it } from "vitest";
import { mandateVaultAbi } from "../src/abi/index.js";
import { addressOf } from "../src/addresses.js";
import { encodeExecute } from "../src/exec/calls.js";
import { rowHash } from "../src/ledger/journal.js";
import { encodeBlob, GENESIS } from "../src/rationale/blob.js";
import { canon } from "../src/rationale/canon.js";
import {
  briefProof,
  INBOX,
  journalRowUrl,
  main,
  proofLines,
  VAULT,
  VAULT_DEPLOY_BLOCK,
  verifyDays,
  type BriefClient,
  type BriefRef,
  type DecisionRead,
} from "../scripts/verify-brief.js";

// The proof line of a brief (traction plan T7), checked the way /ask checks it: a Decision seals the brief's journal
// row only when its maat:v1 blob hashes to its rationaleHash and its `j` is that row or a later one.

const BRIEF_TX: Hex = `0x${"b1".repeat(32)}`;
const COMMIT = "0123456789abcdef0123456789abcdef01234567";
const BRIEF: BriefRef = { id: 1, txHash: BRIEF_TX, logIndex: 30, blockNumber: 1000n };
const tx = (n: number): Hex => `0x${n.toString(16).padStart(64, "0")}`;

/** Published day files for `days`, each row chained to the one before it, across files (§3.1). */
function publish(days: Record<string, Record<string, unknown>[]>): { name: string; text: string }[] {
  let prev: Hex = GENESIS;
  return Object.entries(days).map(([name, rows]) => ({
    name,
    text: rows
      .map((r) => {
        const hash = rowHash(r, prev);
        const line = canon({ ...r, prev, hash });
        prev = hash;
        return `${line}\n`;
      })
      .join(""),
  }));
}

const run = (runId: string) => ({ kind: "run", ts: "2026-11-29T01:56:00.000Z", runId, commit: COMMIT, mode: "live" });
const briefRow = { kind: "brief", ts: "2026-11-29T01:56:51.000Z", runId: "1795917407567-75c642c4", commit: COMMIT, briefId: 1, txHash: BRIEF_TX, logIndex: 30, outcome: "replied", reply: "Not adopted.", adopted: false };
const DAYS = publish({ "2026-11-29.jsonl": [run("1795917407567-75c642c4"), run("r2"), briefRow], "2026-11-30.jsonl": [run("r3"), run("r4")] });
const CHAIN = verifyDays(DAYS);
const hashAt = (file: string, line: number) => CHAIN.rows.find((r) => r.file === file && r.line === line)!.hash;

/** An execute call to the vault whose blob carries journal head `j`, and the Decision it made (number n). */
function decision(n: number, j: Hex, over: Partial<DecisionRead> & { blockNumber?: bigint } = {}): DecisionRead {
  const blob = encodeBlob({ b: 1, c: COMMIT, j, m: "claude-opus-4-5", r: `r-${n}`, s: [], text: `Decision ${n}.` }).blob;
  const hash = keccak256(toBytes(blob));
  const input = concat([encodeExecute({ id: keccak256(toBytes(`i${n}`)), action: 0, token: addressOf("NVDAc"), amount: 1n, minOut: 0n, payee: zeroAddress, rationaleHash: hash }), toHex(blob)]);
  return { n, txHash: tx(n), blockNumber: 1000n + BigInt(n), logIndex: 0, rationaleHash: hash, tx: { to: VAULT, input }, ...over };
}

describe("verifyDays re-hashes the published journal", () => {
  it("keeps every row with its file, line and hash, chained across day files", () => {
    expect(CHAIN.failure).toBeNull();
    expect(CHAIN.rows.map((r) => `${r.file}:${r.line}`)).toEqual(["2026-11-29.jsonl:1", "2026-11-29.jsonl:2", "2026-11-29.jsonl:3", "2026-11-30.jsonl:1", "2026-11-30.jsonl:2"]);
  });

  it("stops at a line whose hash does not cover it, and reads nothing after it", () => {
    const edited = [{ ...DAYS[0]!, text: DAYS[0]!.text.replace("Not adopted.", "Adopted.") }, DAYS[1]!];
    const c = verifyDays(edited);
    expect(c.failure).toEqual({ file: "2026-11-29.jsonl", line: 3, problem: "hash is not keccak256 of the line's other fields" });
    expect(c.rows).toHaveLength(2);
  });
});

describe("briefProof: the seal of the brief's journal row", () => {
  it("is sealed by the oldest Decision whose checked blob names the brief's row or a later one", () => {
    const p = briefProof(BRIEF, CHAIN, [decision(9, hashAt("2026-11-30.jsonl", 2)), decision(8, hashAt("2026-11-30.jsonl", 1))]);
    expect(p.row).toMatchObject({ file: "2026-11-29.jsonl", line: 3 });
    expect(p.seal).toMatchObject({ state: "sealed", by: { n: 8 }, names: { file: "2026-11-30.jsonl", line: 1 } });
    expect(briefProof(BRIEF, CHAIN, [decision(8, hashAt("2026-11-29.jsonl", 3))]).seal).toMatchObject({ state: "sealed", by: { n: 8 } });
  });

  it("is not sealed by a Decision whose j is a row before the brief's, or GENESIS", () => {
    const p = briefProof(BRIEF, CHAIN, [decision(7, hashAt("2026-11-29.jsonl", 2)), decision(8, GENESIS)]);
    expect(p.seal).toEqual({ state: "unsealed", reason: "Not sealed yet: no Decision since this reply." });
  });

  it("is never sealed by a blob that does not hash to the Decision's rationaleHash, nor by a call to another contract", () => {
    const named = hashAt("2026-11-30.jsonl", 1);
    const wrongHash = decision(8, named, { rationaleHash: tx(66) });
    const elsewhere = decision(9, named);
    elsewhere.tx = { ...elsewhere.tx!, to: "0x000000000000000000000000000000000000dEaD" as Address };
    expect(briefProof(BRIEF, CHAIN, [wrongHash, elsewhere]).seal).toEqual({
      state: "unsealed",
      reason: "Not sealed yet: no Decision since this reply carries a blob that checks against its rationaleHash.",
    });
  });

  it("passes over a Decision older than the brief, and says so when a newer one names a row it has not verified", () => {
    const old = decision(3, hashAt("2026-11-30.jsonl", 1), { blockNumber: 900n });
    expect(briefProof(BRIEF, CHAIN, [old]).seal).toMatchObject({ state: "unsealed", reason: "Not sealed yet: no Decision since this reply." });
    expect(briefProof(BRIEF, CHAIN, [decision(8, tx(77))]).seal).toMatchObject({ reason: "Not sealed yet: a newer Decision names a journal row this check has not verified yet." });
  });

  it("is not sealed by a Decision whose own sent row carries another blob", () => {
    const d = decision(8, hashAt("2026-11-30.jsonl", 1));
    const days = publish({
      "2026-11-29.jsonl": [run("1795917407567-75c642c4"), run("r2"), briefRow],
      "2026-11-30.jsonl": [run("r3"), run("r4"), { kind: "sent", ts: "2026-11-30T17:44:00.000Z", runId: "r-8", commit: COMMIT, txHash: d.txHash, blob: "maat:v1:{}" }],
    });
    expect(briefProof(BRIEF, verifyDays(days), [d]).seal).toMatchObject({ state: "unsealed" });
  });

  it("finds no row for a brief the journal does not answer, under its id, transaction and log index", () => {
    for (const b of [{ ...BRIEF, id: 2 }, { ...BRIEF, txHash: tx(5) }, { ...BRIEF, logIndex: 0 }]) expect(briefProof(b, CHAIN, []).row).toBeNull();
  });
});

describe("proofLines words it as /ask does", () => {
  it("names the row, its round, hash and agent commit, links the line, then the Decision that seals it", () => {
    const row = hashAt("2026-11-29.jsonl", 3);
    expect(proofLines(briefProof(BRIEF, CHAIN, [decision(8, hashAt("2026-11-30.jsonl", 1))]))).toEqual([
      `Journal 2026-11-29 line 3 · round 1795917407567-75c642c4 · row ${row.slice(0, 6)}…${row.slice(-4)} · agent commit 0123456`,
      `  ${journalRowUrl("2026-11-29.jsonl", 3)}`,
      `  row hash ${row}`,
      "Sealed onchain by Decision 8 · its blob checks against its rationaleHash and names journal 2026-11-30 line 1",
      "  https://maatonbase.xyz/ledger/8",
      `  https://basescan.org/tx/${tx(8)}`,
    ]);
    expect(journalRowUrl("2026-11-29.jsonl", 3)).toBe("https://github.com/duongnq2798/maat/blob/agent-journal/journal/2026-11-29.jsonl#L3");
  });
});

describe("main", () => {
  const BRIEF_EVENT = { type: "event", name: "Brief", inputs: [{ name: "id", type: "uint256", indexed: true }, { name: "from", type: "address", indexed: true }, { name: "text", type: "string", indexed: false }] } as const;
  const briefLog = {
    address: INBOX,
    topics: encodeEventTopics({ abi: [BRIEF_EVENT], eventName: "Brief", args: { id: 1n, from: "0x3c3a66f713DAE7e4A03Bbd81dB79FF65F42C1D6a" } }),
    data: encodeAbiParameters([{ type: "string" }], ["Hold more cash."]),
    logIndex: 30,
    blockNumber: 1000n,
    transactionHash: BRIEF_TX,
  } as unknown as Log;
  const decisionLog = (d: DecisionRead) =>
    ({
      address: VAULT,
      topics: encodeEventTopics({ abi: mandateVaultAbi, eventName: "Decision", args: { intentId: keccak256(toBytes(`i${d.n}`)), token: addressOf("NVDAc") } }),
      data: encodeAbiParameters(
        [{ type: "uint8" }, { type: "uint256" }, { type: "bool" }, { type: "uint8" }, { type: "bytes32" }],
        [0, 1n, true, 0, d.rationaleHash],
      ),
      logIndex: d.logIndex,
      blockNumber: d.blockNumber,
      transactionHash: d.txHash,
    }) as unknown as Log;
  const fake = (decisions: DecisionRead[]): BriefClient & { windows: [bigint, bigint][] } => {
    const windows: [bigint, bigint][] = [];
    return {
      windows,
      getBlockNumber: async () => VAULT_DEPLOY_BLOCK + 120_000n,
      getTransactionReceipt: async () => ({ status: "success", blockNumber: 1000n, logs: [briefLog] }),
      getTransaction: async ({ hash }) => decisions.find((d) => d.txHash === hash)!.tx!,
      getLogs: async ({ fromBlock, toBlock }) => {
        windows.push([fromBlock, toBlock]);
        return fromBlock === VAULT_DEPLOY_BLOCK ? decisions.map(decisionLog) : [];
      },
    };
  };
  const files = (days: { name: string; text: string }[]): typeof fetch =>
    (async (url: string) => {
      const name = String(url).split("/").pop()!;
      if (name === "index.json") return new Response(JSON.stringify({ v: 1, days: days.map((d) => d.name.replace(".jsonl", "")) }));
      const f = days.find((d) => d.name === name);
      return f ? new Response(f.text) : new Response("", { status: 404 });
    }) as typeof fetch;

  it("reads the brief, every Decision log from the vault's deploy block and the published journal, and exits 0 once sealed", async () => {
    const d = decision(1, hashAt("2026-11-30.jsonl", 1));
    const out: string[] = [];
    const client = fake([d]);
    const code = await main(["--tx", BRIEF_TX], { out: (s) => out.push(s), client: () => client, fetch: files(DAYS) });
    expect(out[0]).toBe(`Brief #1, block 1000, tx ${BRIEF_TX}`);
    expect(out).toContain("Sealed onchain by Decision 1 · its blob checks against its rationaleHash and names journal 2026-11-30 line 1");
    expect(code).toBe(0);
    expect(client.windows).toEqual([
      [VAULT_DEPLOY_BLOCK, VAULT_DEPLOY_BLOCK + 49_999n],
      [VAULT_DEPLOY_BLOCK + 50_000n, VAULT_DEPLOY_BLOCK + 99_999n],
      [VAULT_DEPLOY_BLOCK + 100_000n, VAULT_DEPLOY_BLOCK + 120_000n],
    ]);
  });

  it("exits 2 while no Decision seals the row, and 3 on a bad hash", async () => {
    const out: string[] = [];
    expect(await main(["--tx", BRIEF_TX], { out: (s) => out.push(s), client: () => fake([]), fetch: files(DAYS) })).toBe(2);
    expect(out.at(-1)).toBe("Not sealed yet: no Decision since this reply.");
    const err: string[] = [];
    expect(await main(["--tx", "0x12"], { err: (s) => err.push(s) })).toBe(3);
    expect(err).toEqual(["verify-brief: --tx is not a 32-byte hash"]);
  });
});
