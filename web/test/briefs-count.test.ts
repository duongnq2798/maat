import { readFileSync } from "node:fs";
import { join } from "node:path";
import { getAddress, type Address } from "viem";
import { describe, expect, it } from "vitest";
import { BRIEF_SENDERS_CHECKED, briefSender, isProofTeam, senderSide, splitSnapshotBriefs, type SenderCheck } from "@/content/briefs-count";
import briefs from "@/content/generated/briefs-snapshot.json";
import { PROOF_TEAM } from "@/content/proof-team";
import { BRIEFS } from "@/content/weighbook";
import { hash32 } from "./helpers/fake-ledger";
import { weighingCounts, weighings, type Brief, type TeamSource, type WeighingSources } from "@/lib/chain/inbox";

// A team wallet is never an outside one (inbox spec §5, content/proof-team.ts): a brief from a wallet /proof's team
// list names counts on the team line, on the landing's snapshot line and on /ask's live counts, whatever else is read.

const ALICE: Address = getAddress("0x00000000000000000000000000000000000a11ce");
const BOB: Address = getAddress("0x0000000000000000000000000000000000000b0b");
/** Every PROOF_TEAM address as a sender could write it: checksummed, lowercased and uppercased. */
const TEAM_SPELLINGS = PROOF_TEAM.flatMap((w) => [getAddress(w.address), w.address.toLowerCase(), `0x${w.address.slice(2).toUpperCase()}`]);
/** A check list that says the opposite of the truth about every team wallet, as a wrong data PR could. */
const WRONG: SenderCheck = { block: 1, outside: PROOF_TEAM.map((w) => w.address.toLowerCase()), team: [] };

describe("the /proof team list on the landing's snapshot line", () => {
  it("is never outside, in any spelling, even when a check list wrongly says it is", () => {
    expect(PROOF_TEAM.length).toBeGreaterThan(0);
    for (const wallet of TEAM_SPELLINGS) {
      expect(isProofTeam(wallet), wallet).toBe(true);
      expect(senderSide(wallet), wallet).toBe("team");
      expect(senderSide(wallet, WRONG), wallet).toBe("team");
    }
    expect(splitSnapshotBriefs(TEAM_SPELLINGS, WRONG)).toEqual({ team: TEAM_SPELLINGS.length, outside: 0, unchecked: [] });
  });

  it("places a wallet off the list by the recount's check, and calls one nobody checked unchecked", () => {
    const check: SenderCheck = { block: 1, outside: [ALICE.toLowerCase()], team: [BOB.toLowerCase()] };
    expect(senderSide(ALICE, check)).toBe("outside");
    expect(senderSide(BOB, check)).toBe("team");
    const carol = "0x00000000000000000000000000000000000ca201";
    expect(senderSide(carol, check)).toBe("unchecked");
    // An unchecked sender stays in the outside figure (never hidden), and the committed file is held to have none.
    expect(splitSnapshotBriefs([ALICE, BOB, carol, PROOF_TEAM[0]!.address], check)).toEqual({ team: 2, outside: 2, unchecked: [carol] });
  });

  it("reads a Brief log's sender from its third topic", () => {
    expect(briefSender(["0x00", "0x01", `0x${"0".repeat(24)}${ALICE.slice(2)}`])).toBe(ALICE.toLowerCase());
  });
});

describe("the committed Brief snapshot, as the landing counts it", () => {
  const senders = briefs.logs.map((l) => briefSender(l.topics));

  it("has no sender off the /proof team list that the recount did not place at the snapshot's block", () => {
    const off = senders.filter((s) => !isProofTeam(s));
    // Off the list, /proof traces the team further (owner(), executor(), payees, deployers and 2 hops), so such a sender
    // is outside only once `node scripts/recount.mjs --to-block <N>` says so: web/README.md, "Briefs refresh".
    for (const s of off) expect(senderSide(s), `${s}: run the recount to block ${briefs.block} and record it in content/briefs-count.ts`).not.toBe("unchecked");
    if (off.length > 0) expect(BRIEF_SENDERS_CHECKED.block).toBe(Number(briefs.block));
  });

  it("gives the landing its split and the time of its block", () => {
    const split = splitSnapshotBriefs(senders);
    expect(BRIEFS).toEqual({ team: split.team, outside: split.outside, asOf: briefs.blockTime });
    expect(BRIEFS.team + BRIEFS.outside).toBe(briefs.logs.length);
  });

  it("records its block's time, after the inbox went live and not in the future", () => {
    const raw = JSON.parse(readFileSync(join(process.cwd(), "content/generated/briefs-snapshot.json"), "utf8")) as { blockTime?: unknown; block: string };
    expect(Number.isInteger(raw.blockTime)).toBe(true);
    // The inbox was recorded on 2026-11-27; a block time before that, or after now, is not its block's.
    expect(raw.blockTime as number).toBeGreaterThan(Date.parse("2026-11-27T00:00:00Z") / 1000);
    expect(raw.blockTime as number).toBeLessThanOrEqual(Math.floor(Date.now() / 1000));
  });
});

describe("/ask's live counts", () => {
  const brief = (id: number, from: string): Brief => ({ id, from: from as Address, text: "x", blockNumber: BigInt(100 + id), txHash: hash32(9000 + id), logIndex: 0 });
  const sources = (team: TeamSource, list: Brief[]): WeighingSources => ({
    briefs: list,
    hidden: [],
    journal: { state: "absent" },
    verdicts: { state: "read", byBrief: new Map(), complete: true },
    team,
  });

  it("never count a /proof team list wallet as outside, even when the traced team set leaves it out", () => {
    const list = [brief(1, ALICE), ...TEAM_SPELLINGS.map((w, i) => brief(2 + i, w))];
    // A trace that came back complete without the list's wallets: the list still makes them team (content/proof-team.ts).
    const counts = weighingCounts(sources({ state: "read", members: new Set(), complete: true }, list));
    expect(counts.outside.briefs).toEqual({ value: 1 });
    expect(counts.outside.wallets).toEqual({ value: 1 });
    expect(counts.team.briefs).toEqual({ value: TEAM_SPELLINGS.length });
    expect(counts.team.wallets).toEqual({ value: PROOF_TEAM.length });
    const marked = weighings(sources({ state: "read", members: new Set(), complete: true }, list));
    for (const w of marked) expect(w.team, `#${w.id}`).toBe(w.from !== ALICE);
  });
});
