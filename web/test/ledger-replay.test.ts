import { keccak256, toBytes, toHex, type Address, type Hash, type Hex } from "viem";
import { describe, expect, it } from "vitest";
import { DECISION_PAGES, type DecisionPage } from "@/content/decision-pages";
import deployments from "@/content/generated/deployments.json";
import { deploymentConfig } from "@/lib/chain/config";
import { decodeExecuteInput, EXECUTE_BYTES } from "@/lib/chain/rationale";
import { checkRun, groupsOf, readReplay, replayOf, REPLAY_STEPS, type ReplayClient } from "@/lib/chain/replay";
import { weighMarks } from "@/lib/live/weigh";
import txs from "./fixtures/decision-txs.json";

// "Replay this Decision" (X1) builds every step from the two answers Base gives at view time: the transaction (its input)
// and its receipt (its status and the vault's Decision log). These tests give it the recorded answers of Base mainnet
// (test/fixtures/decision-txs.json, content/decision-pages.ts), and the same answers with one byte of the blob changed.

const VAULT = deploymentConfig(deployments)!.vault;
const TXS = txs.txs as Record<string, { from: string; to: string; input: string }>;

/** What Base answers for a recorded Decision's transaction and receipt, with `input` in place of its own when given. */
function answers(p: DecisionPage, input?: Hex) {
  const hash = p.log.transactionHash as Hash;
  const tx = { input: input ?? (TXS[hash]!.input as Hex), to: VAULT as Address | null, blockNumber: BigInt(p.log.blockNumber) };
  const receipt = {
    status: "success" as const,
    blockNumber: BigInt(p.log.blockNumber),
    logs: [
      // Another contract's log in the same transaction is not the vault's, and is never read as a Decision.
      { address: "0x0000000000000000000000000000000000000001" as Address, topics: [...p.log.topics] as Hex[], data: p.log.data as Hex, logIndex: 0, blockNumber: BigInt(p.log.blockNumber), transactionHash: hash },
      { address: VAULT, topics: [...p.log.topics] as Hex[], data: p.log.data as Hex, logIndex: p.log.logIndex, blockNumber: BigInt(p.log.blockNumber), transactionHash: hash },
    ],
  };
  return { hash, tx, receipt };
}

/** A client that answers as Base would, counting each read, so a test can see the replay asked Base for both. */
function fakeClient(p: DecisionPage, input?: Hex) {
  const { tx, receipt } = answers(p, input);
  const reads: string[] = [];
  const client: ReplayClient = {
    async getTransaction({ hash }) {
      reads.push(`tx ${hash}`);
      return tx;
    },
    async getTransactionReceipt({ hash }) {
      reads.push(`receipt ${hash}`);
      return receipt;
    },
  };
  return { client, reads };
}

/** The input with one character of the blob's sentence swapped for another letter: still a canonical maat:v1 blob. */
function tampered(input: Hex, sentence: string): Hex {
  const at = input.indexOf(toHex(toBytes(sentence)).slice(2));
  expect(at).toBeGreaterThan(0);
  const first = input.slice(at, at + 2);
  const swapped = first === "41" ? "42" : "41";
  return `${input.slice(0, at)}${swapped}${input.slice(at + 2)}` as Hex;
}

const agent = DECISION_PAGES.find((p) => p.claude !== null && p.row.reason === "MARKET_CLOSED")!;
const owner = DECISION_PAGES.find((p) => p.sender === "owner, by hand")!;
const probe = DECISION_PAGES.find((p) => p.probe !== null)!;

describe("a Decision's replay, from Base's answers", () => {
  it("replays the agent's Thanksgiving refusal: the input split, Claude's sentence, a hash match, ticks to check 04", async () => {
    const { client, reads } = fakeClient(agent);
    const r = await readReplay(client, agent.log.transactionHash as Hash, VAULT, agent.log.logIndex);
    expect(reads.sort()).toEqual([`receipt ${agent.log.transactionHash}`, `tx ${agent.log.transactionHash}`]);
    expect(r.status).toBe("success");
    expect(r.block).toBe(BigInt(agent.log.blockNumber));
    expect(r.bytes).toBe((TXS[agent.log.transactionHash]!.input.length - 2) / 2);
    expect(r.split!.intent).toBe(EXECUTE_BYTES);
    expect(r.split!.intent + r.split!.blob + r.split!.suffix).toBe(r.bytes);
    expect(r.split!.blob).toBeGreaterThan(0);
    expect(r.call!.blob.status).toBe("v1");
    expect(r.call!.blob.status === "v1" && r.call!.blob.fields.t).toBe(agent.claude!.text);
    expect(r.decision!.reason).toBe("MARKET_CLOSED");
    expect(r.decision!.allowed).toBe(false);
    expect(r.blobHash).toBe(keccak256(toBytes(r.call!.blob.status === "v1" ? r.call!.blob.text : "")));
    expect(r.blobHash).toBe(r.decision!.rationaleHash);
    expect(r.check).toBe("match");
    expect(r.marks).toEqual(weighMarks("MARKET_CLOSED"));
    expect(r.marks.slice(0, 4)).toEqual(["PASS", "PASS", "PASS", "FAIL"]);
  });

  it("renders a tampered blob as a mismatch: one byte of the sentence changed no longer hashes to the logged rationaleHash", async () => {
    const input = tampered(TXS[agent.log.transactionHash]!.input as Hex, agent.claude!.text.slice(0, 12));
    const { client } = fakeClient(agent, input);
    const r = await readReplay(client, agent.log.transactionHash as Hash, VAULT, agent.log.logIndex);
    expect(r.call!.blob.status).toBe("v1");
    expect(r.call!.blob.status === "v1" && r.call!.blob.fields.t).not.toBe(agent.claude!.text);
    expect(r.blobHash).not.toBe(r.decision!.rationaleHash);
    expect(r.check).toBe("mismatch");
    // The Decision itself is the log's, whatever the calldata says.
    expect(r.decision!.reason).toBe("MARKET_CLOSED");
  });

  it("says a Decision the owner sent by hand carries no blob, so there is nothing to hash", () => {
    const { hash, tx, receipt } = answers(owner);
    const r = replayOf(hash, tx, receipt, VAULT, owner.log.logIndex);
    expect(r.call!.blob.status).toBe("none");
    expect(r.split!.blob).toBe(0);
    expect(r.split!.suffix).toBeGreaterThan(0);
    expect(r.blobHash).toBeNull();
    expect(r.check).toBe("none");
  });

  it("matches a probe's note to its hash, and labels it a probe", () => {
    const { hash, tx, receipt } = answers(probe);
    const r = replayOf(hash, tx, receipt, VAULT, probe.log.logIndex);
    expect(r.call!.blob.status === "v1" && r.call!.blob.fields.k).toBe("probe");
    expect(r.call!.blob.status === "v1" && r.call!.blob.fields.t).toBe(probe.probe);
    expect(r.check).toBe("match");
  });

  it("matches every recorded Decision that carries a blob, and finds each one's Decision by its log index", () => {
    for (const p of DECISION_PAGES) {
      const { hash, tx, receipt } = answers(p);
      const r = replayOf(hash, tx, receipt, VAULT, p.log.logIndex);
      expect(r.decision!.logIndex).toBe(p.log.logIndex);
      expect(r.decision!.reason).toBe(p.row.reason);
      expect(r.check).toBe(decodeExecuteInput(tx.input)!.blob.status === "none" ? "none" : "match");
    }
  });

  it("refuses to replay a transaction whose receipt holds no Decision of the vault", () => {
    const { hash, tx, receipt } = answers(agent);
    expect(() => replayOf(hash, tx, { ...receipt, logs: receipt.logs.slice(0, 1) }, VAULT)).toThrow(/holds no Decision log/);
  });

  it("names the input not a direct execute call when it is not one", () => {
    const { hash, receipt } = answers(agent);
    const r = replayOf(hash, { input: "0xdeadbeef", to: VAULT, blockNumber: 1n }, receipt, VAULT);
    expect(r.call).toBeNull();
    expect(r.split).toBeNull();
    expect(r.check).toBe("none");
  });
});

describe("the replay's steps and labels", () => {
  it("tells six steps, in the sequence the plan names", () => {
    expect(REPLAY_STEPS).toEqual(["input", "blob", "hash", "checks", "stamp", "basescan"]);
  });

  it("numbers check runs with two digits, as the Balance's ticks count them", () => {
    expect(checkRun(1, 3)).toBe("01-03");
    expect(checkRun(4, 4)).toBe("04");
    expect(checkRun(5, 9)).toBe("05-09");
  });

  it("groups a hash in fours after its 0x", () => {
    expect(groupsOf(`0x${"ab12".repeat(16)}`)).toEqual(Array(16).fill("ab12"));
  });
});
