import { render, screen } from "@testing-library/react";
import { getAddress, keccak256, toBytes, type Address, type Hash } from "viem";
import { describe, expect, it } from "vitest";
import { BriefFeed } from "@/app/(site)/ask/BriefFeed";
import { DECISION_ORDER } from "@/content/decision-numbers";
import type { CachedLog } from "@/lib/chain/cache";
import { briefAnswers, NOT_SEALED, readBriefVerdicts, weighings, type Brief, type VerdictSource, type WeighingSources } from "@/lib/chain/inbox";
import { journalRowUrl, sealOf, verifyJournal, type JournalRow, type SealCandidate, type TxInput } from "@/lib/chain/ledger";
import { canon, checkedBlob, decodeExecuteInput, GENESIS } from "@/lib/chain/rationale";
import * as script from "../../scripts/brief.mjs";
import { decisionLog, FAKE_VAULT, fakeLedgerClient, hash32 } from "./helpers/fake-ledger";
import { txInput, VECTORS } from "./helpers/maat-v1";

// The proof line of a journaled reply on /ask (traction plan T7, S5): the journal row, linked to its line on the
// agent-journal branch, with its round and row hash; then "Sealed onchain by Decision N" only once a Decision's blob was
// checked against its onchain rationaleHash and names that row or a later one, else "Not sealed yet".

const s = script as unknown as {
  VAULT: string;
  briefProof(
    brief: { id: number; txHash: string; logIndex: number; blockNumber: bigint },
    chain: { rows: JournalRow[]; failure: unknown },
    decisions: { n: number; txHash: string; blockNumber: bigint; logIndex: number; rationaleHash: string; tx: { to: string; input: string } | null }[],
  ): { row: JournalRow | null; seal: { state: string; by?: { txHash: string }; names?: JournalRow; reason?: string } | null };
  verifyDays(files: { name: string; text: string }[]): { rows: JournalRow[]; failure: unknown };
};

const OWNER: Address = getAddress("0x3c3a66f713DAE7e4A03Bbd81dB79FF65F42C1D6a");
const COMMIT = "0123456789abcdef0123456789abcdef01234567";
const BRIEF: Brief = { id: 1, from: OWNER, text: "Would you buy more AAPLc right now?", blockNumber: 100n, txHash: hash32(9001), logIndex: 30 };

/** Published day files, each row chained to the one before it across files (spec §3.1). */
function publish(days: Record<string, Record<string, unknown>[]>): { name: string; text: string }[] {
  let prev: Hash = GENESIS;
  return Object.entries(days).map(([name, rows]) => ({
    name,
    text: rows
      .map((r) => {
        const hash = keccak256(toBytes(canon({ ...r, prev })));
        const line = canon({ ...r, prev, hash });
        prev = hash;
        return `${line}\n`;
      })
      .join(""),
  }));
}
const run = (runId: string) => ({ kind: "run", ts: "2026-11-29T01:56:00.000Z", runId, commit: COMMIT });
const BRIEF_ROW = { kind: "brief", ts: "2026-11-29T01:56:51.000Z", runId: "1795917407567-75c642c4", commit: COMMIT, briefId: 1, txHash: BRIEF.txHash, logIndex: 30, outcome: "replied", reply: "Not adopted: cash holds.", adopted: false };
const DAYS = publish({ "2026-11-29.jsonl": [run("r1"), run("r2"), BRIEF_ROW], "2026-11-30.jsonl": [run("r3"), run("r4")] });
const ROWS = verifyJournal(DAYS).rows;
const at = (file: string, line: number) => ROWS.find((r) => r.file === file && r.line === line)!.hash;
const BRIEF_HASH = at("2026-11-29.jsonl", 3);

/** The spec's V1 blob with its journal head set to `j`: still canonical, since only the value changes. */
const blobWith = (j: Hash) => VECTORS.V1.blob.replace(/"j":"0x[0-9a-f]{64}"/, `"j":"${j}"`);
/** Decision 8 on mainnet, which this build records: the seal links its page. */
const DECISION_8 = DECISION_ORDER[7]!.transactionHash as Hash;
const candidate = (txHash: Hash, j: Hash, blockNumber = 200n): SealCandidate => ({ txHash, blockNumber, logIndex: 0, blob: { text: blobWith(j), j } });

describe("checkedBlob: a blob counts only once it hashes to the Decision's rationaleHash", () => {
  it("returns the blob and its j for a match, in any case, and null for another hash, no blob or no call", () => {
    const blob = blobWith(BRIEF_HASH);
    const call = decodeExecuteInput(txInput(blob));
    expect(checkedBlob(call, keccak256(toBytes(blob)))).toMatchObject({ text: blob, fields: { j: BRIEF_HASH } });
    expect(checkedBlob(call, keccak256(toBytes(blob)).toUpperCase().replace("0X", "0x") as Hash)).not.toBeNull();
    expect(checkedBlob(call, hash32(66))).toBeNull();
    expect(checkedBlob(decodeExecuteInput(txInput(blob, { rationaleHash: hash32(66) })), hash32(66))).toBeNull();
    expect(checkedBlob(null, keccak256(toBytes(blob)))).toBeNull();
  });
});

describe("sealOf: whether a verified journal row is sealed onchain", () => {
  it("is sealed by the oldest checked blob whose j is that row or a later one", () => {
    const later = candidate(hash32(9), at("2026-11-30.jsonl", 2), 300n);
    const first = candidate(DECISION_8, at("2026-11-30.jsonl", 1), 250n);
    expect(sealOf(BRIEF_HASH, [later, first], ROWS)).toMatchObject({ state: "sealed", by: { txHash: DECISION_8 }, names: { file: "2026-11-30.jsonl", line: 1 } });
    expect(sealOf(BRIEF_HASH, [candidate(DECISION_8, BRIEF_HASH)], ROWS)).toMatchObject({ state: "sealed", names: { line: 3 } });
  });

  it("is not sealed by a j before the row, nor by GENESIS, and counts a j it has not verified", () => {
    expect(sealOf(BRIEF_HASH, [candidate(hash32(7), at("2026-11-29.jsonl", 2)), candidate(hash32(8), GENESIS)], ROWS)).toEqual({ state: "unsealed", unknown: 0 });
    expect(sealOf(BRIEF_HASH, [candidate(hash32(8), hash32(77))], ROWS)).toEqual({ state: "unsealed", unknown: 1 });
  });

  it("is not sealed by a Decision whose own sent row carries another blob", () => {
    const j = at("2026-11-30.jsonl", 1);
    const days = publish({
      "2026-11-29.jsonl": [run("r1"), run("r2"), BRIEF_ROW],
      "2026-11-30.jsonl": [run("r3"), run("r4"), { kind: "sent", ts: "2026-11-30T17:44:00.000Z", runId: "r5", commit: COMMIT, txHash: DECISION_8, blob: VECTORS.V2.blob }],
    });
    expect(sealOf(BRIEF_HASH, [candidate(DECISION_8, j)], verifyJournal(days).rows)).toMatchObject({ state: "unsealed" });
  });

  it("says nothing of a row outside the verified journal", () => {
    expect(sealOf(hash32(5), [candidate(DECISION_8, BRIEF_HASH)], ROWS)).toEqual({ state: "unverified" });
  });
});

describe("readBriefVerdicts keeps every Decision whose blob checks, to seal journal rows", () => {
  const EXECUTOR: Address = getAddress("0x9bC6E49d42e0659f3ef667B09B67506B348e115A");
  it("lists the checked blobs, with any sender, and the blocks of the Decisions that carry none that checks", async () => {
    const good = blobWith(BRIEF_HASH);
    const logs: CachedLog[] = [decisionLog(1, 201n, { rationaleHash: keccak256(toBytes(good)) }), decisionLog(2, 202n, { rationaleHash: hash32(66) })];
    const txs: Record<string, TxInput> = {
      [hash32(1)]: { from: EXECUTOR, to: FAKE_VAULT, input: txInput(good) },
      [hash32(2)]: { from: EXECUTOR, to: FAKE_VAULT, input: txInput(good, { rationaleHash: hash32(66) }) },
    };
    const fake = fakeLedgerClient({ head: 300n, logs, txs });
    const client = { ...fake, readContract: async () => OWNER } as unknown as Parameters<typeof readBriefVerdicts>[0];
    const r = await readBriefVerdicts(client, { vault: FAKE_VAULT, from: 150n, head: 300n });
    expect(r.seals).toEqual([{ txHash: hash32(1), blockNumber: 201n, logIndex: 0, blob: { text: good, j: BRIEF_HASH } }]);
    expect(r.unchecked).toEqual([202n]);
  });
});

/** The feed of brief #1 with the verified journal and `verdicts`. */
const sources = (verdicts: VerdictSource): WeighingSources => ({
  briefs: [BRIEF],
  hidden: [],
  journal: { state: "read", answers: briefAnswers(ROWS, [BRIEF]), complete: true, chain: ROWS },
  verdicts,
  team: { state: "reading" },
});
const read = (seals: SealCandidate[], over: Partial<{ unchecked: bigint[]; complete: boolean }> = {}): VerdictSource => ({
  state: "read",
  byBrief: new Map(),
  seals,
  unchecked: over.unchecked ?? [],
  complete: over.complete ?? true,
});
const seal = (v: VerdictSource) => weighings(sources(v))[0]!.seal;

describe("each weighing's seal line", () => {
  it("names the Decision and the row its blob names, only once sealed", () => {
    expect(seal(read([candidate(DECISION_8, at("2026-11-30.jsonl", 1))]))).toEqual({
      state: "sealed",
      decision: { txHash: DECISION_8, blockNumber: 200n },
      names: { file: "2026-11-30.jsonl", line: 1 },
    });
  });

  it("says why it is not sealed, or why the page cannot tell yet", () => {
    expect(seal(read([]))).toEqual({ state: "unsealed", text: NOT_SEALED });
    expect(NOT_SEALED).toBe("Not sealed yet: no Decision since this reply.");
    expect(seal(read([], { unchecked: [150n] }))).toMatchObject({ state: "unsealed", text: "Not sealed yet: no Decision since this reply carries a blob that checks against its rationaleHash." });
    expect(seal(read([], { unchecked: [50n] }))).toEqual({ state: "unsealed", text: NOT_SEALED });
    expect(seal(read([candidate(hash32(8), hash32(77))]))).toMatchObject({ text: "Not sealed yet: a newer Decision names a journal row this page has not verified yet." });
    expect(seal(read([], { complete: false }))).toMatchObject({ state: "unsealed", text: "Not sealed yet, as far as read: some of the vault's Decisions could not be read." });
    expect(seal({ state: "reading" })).toEqual({ state: "unknown", text: "Seal: reading the vault's Decisions…" });
    expect(seal({ state: "error", message: "x" })).toEqual({ state: "unknown", text: "Seal not checked: the vault's Decisions could not be read." });
  });

  it("is absent with no verified chain or no seals read, and for a brief with no journal row", () => {
    expect(weighings({ ...sources(read([])), journal: { state: "read", answers: briefAnswers(ROWS, [BRIEF]), complete: true } })[0]!.seal).toBeNull();
    expect(seal({ state: "read", byBrief: new Map(), complete: true })).toBeNull();
    expect(weighings({ ...sources(read([])), briefs: [{ ...BRIEF, id: 2 }] })[0]!.seal).toBeNull();
  });
});

describe("BriefFeed shows the proof line under the reply", () => {
  const feed = (v: VerdictSource) => {
    render(<BriefFeed items={weighings(sources(v))} />);
    return screen.getByRole("list", { name: "Briefs" }).querySelector<HTMLElement>("[data-proof-line]")!;
  };

  it("links the journal line, then names the round, the row hash and the agent commit", () => {
    const line = feed(read([]));
    const row = line.querySelector("[data-journal-row]")!;
    expect(row).toHaveTextContent(`Journal 2026-11-29 line 3 · round 1795917407567-75c642c4 · row ${BRIEF_HASH.slice(0, 6)}…${BRIEF_HASH.slice(-4)} · agent commit 0123456`);
    expect(row).toHaveAttribute("data-row-hash", BRIEF_HASH);
    const link = row.querySelector("a[data-journal-link]")!;
    expect(link).toHaveAttribute("href", journalRowUrl("2026-11-29.jsonl", 3));
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(link).toHaveTextContent(/^Journal 2026-11-29 line 3$/);
  });

  it("says Sealed onchain by Decision 8, linking its page, with a filled mark", () => {
    const line = feed(read([candidate(DECISION_8, at("2026-11-30.jsonl", 1))]));
    const sealed = line.querySelector('[data-seal="sealed"]')!;
    expect(sealed).toHaveTextContent("Sealed onchain by Decision 8 · its blob checks against its rationaleHash and names journal 2026-11-30 line 1");
    expect(sealed).toHaveAttribute("data-seal-tx", DECISION_8);
    expect(sealed.querySelector("a")).toHaveAttribute("href", "/ledger/8");
    expect(sealed.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    expect(line.textContent).not.toMatch(/Not sealed/);
  });

  it("links the row the Decision's blob names, and keeps it and the Decision each on one line", () => {
    const sealed = feed(read([candidate(DECISION_8, at("2026-11-30.jsonl", 1))])).querySelector('[data-seal="sealed"]')!;
    const named = sealed.querySelector("a[data-journal-link]")!;
    expect(named).toHaveAttribute("href", journalRowUrl("2026-11-30.jsonl", 1));
    expect(named).toHaveAttribute("rel", "noopener noreferrer");
    expect(named).toHaveTextContent(/^journal 2026-11-30 line 1$/);
    expect(named).toHaveClass("whitespace-nowrap");
    expect(sealed.querySelector('a[href="/ledger/8"]')!.parentElement).toHaveClass("whitespace-nowrap");
  });

  it("says Not sealed yet with a dashed mark, and never Sealed", () => {
    const line = feed(read([]));
    const unsealed = line.querySelector('[data-seal="unsealed"]')!;
    expect(unsealed).toHaveTextContent(/^Not sealed yet: no Decision since this reply\.$/);
    expect(unsealed.querySelector("svg circle")).toHaveAttribute("stroke-dasharray");
    expect(line.querySelector('[data-seal="sealed"]')).toBeNull();
  });
});

describe("scripts/brief.mjs --status checks the seal by the same rule", () => {
  const decisions = (j: Hash, rationaleHash?: Hash) => {
    const blob = blobWith(j);
    return [{ n: 8, txHash: DECISION_8, blockNumber: 200n, logIndex: 0, rationaleHash: rationaleHash ?? keccak256(toBytes(blob)), tx: { to: s.VAULT, input: txInput(blob, rationaleHash ? { rationaleHash } : {}) } }];
  };
  const brief = { id: 1, txHash: BRIEF.txHash, logIndex: 30, blockNumber: 100n };

  it("re-hashes the journal to the same rows as the site", () => {
    expect(s.verifyDays(DAYS).rows.map((r) => [r.file, r.line, r.hash])).toEqual(ROWS.map((r) => [r.file, r.line, r.hash]));
    expect(s.verifyDays([{ ...DAYS[0]!, text: DAYS[0]!.text.replace("cash holds", "cash sells") }]).failure).toMatchObject({ line: 3 });
  });

  it("agrees with sealOf: sealed by a checked blob that names a later row, not by one whose hash differs", () => {
    const j = at("2026-11-30.jsonl", 1);
    const p = s.briefProof(brief, { rows: ROWS, failure: null }, decisions(j));
    expect(p.row?.hash).toBe(BRIEF_HASH);
    expect(p.seal).toMatchObject({ state: "sealed", by: { txHash: DECISION_8 }, names: { file: "2026-11-30.jsonl", line: 1 } });
    expect(sealOf(BRIEF_HASH, [candidate(DECISION_8, j)], ROWS)).toMatchObject({ state: "sealed", names: { line: 1 } });
    expect(s.briefProof(brief, { rows: ROWS, failure: null }, decisions(j, hash32(66))).seal).toMatchObject({ state: "unsealed" });
    expect(s.briefProof(brief, { rows: ROWS, failure: null }, decisions(at("2026-11-29.jsonl", 2))).seal).toMatchObject({ state: "unsealed", reason: NOT_SEALED });
  });
});
