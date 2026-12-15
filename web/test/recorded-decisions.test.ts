import { getAddress, type Address, type Hex } from "viem";
import { describe, expect, it } from "vitest";
import { MAINNET_DECISIONS, RECORDED_DECIMALS } from "@/content/recorded-decisions";
import { RECORDED_LATEST, RECORDED_TOTAL } from "@/content/recorded-latest";
import type { CachedLog } from "@/lib/chain/cache";
import snapshot from "@/content/generated/decisions-snapshot.json";
import { decodeVaultLogs } from "@/lib/chain/events";
import { senderLabel } from "@/lib/chain/ledger";
import { decodeExecuteInput } from "@/lib/chain/rationale";
import { intentPayee } from "@/components/sections/vault-live";
import addresses from "@/content/generated/base-addresses.json";
import decisionTxs from "./fixtures/decision-txs.json";

// The Decisions this build records (content/recorded-decisions.ts) are the landing's server HTML, its rows before
// and if the live read fails, and the times and gas /ledger and /now give a snapshot row before Base is read. So the
// build records every Decision the committed snapshot holds: a snapshot refresh that brings a new Decision fails here
// until content/recorded-decisions.ts records it too, and /now's preview never counts a week from rows with no time.

const RECORDED = MAINNET_DECISIONS.value;
const TXS: Readonly<Record<string, { from: string; to: string; blockTime: number; gasUsed: string; input: string }>> = decisionTxs.txs;
const key = (l: { blockNumber: string; logIndex: number }) => `${l.blockNumber}:${l.logIndex}`;
const snapshotDecisions = (snapshot.logs as CachedLog[]).filter((l) => decodeVaultLogs([l]).some((e) => e.name === "Decision"));

describe("the Decisions this build records", () => {
  it("are every Decision log of the committed snapshot, field for field, and no other", () => {
    expect(snapshotDecisions.length).toBeGreaterThan(0);
    expect(RECORDED.map(key).sort()).toEqual(snapshotDecisions.map(key).sort());
    for (const s of snapshotDecisions) {
      const l = RECORDED.find((r) => key(r) === key(s))!;
      expect({ transactionHash: l.transactionHash, topics: [...l.topics], data: l.data }).toEqual({
        transactionHash: s.transactionHash,
        topics: s.topics,
        data: s.data,
      });
      expect(getAddress(l.address)).toBe(getAddress(snapshot.vault));
    }
  });

  it("each carry the block time, gas and sender of its transaction on Base", () => {
    expect(Object.keys(TXS).sort()).toEqual(RECORDED.map((l) => l.transactionHash).sort());
    for (const l of RECORDED) {
      const tx = TXS[l.transactionHash]!;
      expect(getAddress(tx.to)).toBe(getAddress(l.address));
      expect(l.blockTime).toBe(tx.blockTime);
      expect(l.gasUsed).toBe(tx.gasUsed);
      const call = decodeExecuteInput(tx.input as Hex);
      if (!call) throw new Error(`${l.transactionHash} is not a direct execute call to the vault`);
      // The calldata is this Decision's: its intent's rationaleHash, and the blob's keccak256 when it carries one, is the
      // rationaleHash the vault logged (the fifth data word).
      const logged = `0x${l.data.slice(2 + 4 * 64, 2 + 5 * 64)}`;
      expect(call.intentRationaleHash).toBe(logged);
      if (call.blobHash !== null) expect(call.blobHash).toBe(logged);
      expect(l.sender).toBe(senderLabel(tx.from as Address, decisionTxs.owner as Address, call.blob));
    }
  });

  it("name who sent each one: the owner's two smoke tests, the agent's first three Decisions, its two probes, its two sells and its four bills", () => {
    const oldestFirst = [...RECORDED].sort((a, b) => a.blockTime - b.blockTime).map((l) => l.sender);
    expect(oldestFirst.slice(0, 13)).toEqual(["owner, by hand", "owner, by hand", "agent", "agent", "agent", "probe", "probe", "agent", "agent", "agent", "agent", "agent", "agent"]);
  });

  it("carry what a payment's transaction says of its bill, and only on a payment", () => {
    const owner = decisionTxs.owner;
    const payments = RECORDED.filter((l) => BigInt(`0x${l.data.slice(2, 66)}`) === 6n);
    expect(payments).toHaveLength(4);
    for (const l of RECORDED) {
      const tx = TXS[l.transactionHash]!;
      const call = decodeExecuteInput(tx.input as Hex)!;
      if (!payments.includes(l)) {
        expect(l.bill, l.transactionHash).toBeUndefined();
        continue;
      }
      // A compute bill: its blob is the agent's code's, of kind "bill", and its keccak256 is the logged rationaleHash.
      const compute = call.blob.status === "v1" && call.blob.fields.k === "bill" && call.blobHash === `0x${l.data.slice(2 + 4 * 64, 2 + 5 * 64)}`;
      expect(l.bill).toEqual({ compute, payee: intentPayee(tx.input as Hex)!.toLowerCase(), owner });
      expect(compute).toBe(true);
      // The vault paid its owner, the only payee on its allowlist at that block.
      expect(l.bill!.payee).toBe(owner);
      expect(decisionTxs.payees.blocks).toContain(Number(l.blockNumber));
      expect(decisionTxs.payees.list).toEqual([owner]);
    }
  });

  it("print a stock's amount in that stock's decimals on Base, for every stock they name", () => {
    // A trade names a stock (a BUY's or a SELL's token), and the record holds its decimals() as read on Base; a payment
    // names USDC, whose decimals the record does not need.
    const usdc = addresses.find((a) => a.name === "USDC")!.value.toLowerCase();
    const named = [...new Set(RECORDED.map((l) => `0x${l.topics[2]!.slice(26)}`.toLowerCase()))].filter((t) => t !== usdc).sort();
    expect(Object.keys(RECORDED_DECIMALS).sort()).toEqual(named);
    expect(RECORDED_DECIMALS).toEqual(decisionTxs.decimals);
  });

  it("reach the landing's first load as their count and the newest three, and nothing older", () => {
    const byBlock = [...RECORDED].sort((a, b) => Number(BigInt(a.blockNumber) - BigInt(b.blockNumber)) || a.logIndex - b.logIndex);
    expect(RECORDED_TOTAL).toBe(RECORDED.length);
    expect(RECORDED_LATEST.map(key)).toEqual(byBlock.slice(-3).map(key));
  });
});
