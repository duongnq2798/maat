import { PROOF_TEAM } from "./proof-team";

/**
 * How the landing's Weighbook splits the committed Brief snapshot (content/generated/briefs-snapshot.json) into team and
 * outside briefs, by the /proof counting rule (inbox spec §5), at build time and with no read of Base.
 *
 * A wallet on /proof's team list (content/proof-team.ts) is always team. /proof also traces the team from Base: the
 * vault's owner(), executor() and payees(), every deployer and every wallet those funded within 2 hops. That trace needs
 * Base, so a sender off the list is placed here by hand, from `node scripts/recount.mjs --to-block <N>` at the
 * snapshot's block N, in the data PR that commits the snapshot (web/README.md, "Briefs refresh").
 * test/briefs-count.test.ts fails while the committed snapshot holds a sender off the list that is not placed here.
 */

const TEAM = new Set(PROOF_TEAM.map((w) => w.address.toLowerCase()));

/** True for a wallet on /proof's team list, in any spelling. */
export const isProofTeam = (wallet: string): boolean => TEAM.has(wallet.toLowerCase());

/** A Brief log's sender, lowercased: its third topic. */
export const briefSender = (topics: readonly string[]): string => `0x${(topics[2] ?? "").slice(26)}`.toLowerCase();

/** The recount's word on the snapshot's senders that are not on /proof's team list. */
export interface SenderCheck {
  /** The block the recount counted to: the committed Brief snapshot's block. */
  block: number;
  /** Senders the recount lists as outside wallets at that block, lowercased. */
  outside: readonly string[];
  /** Senders the recount's traced team set holds at that block, lowercased. */
  team: readonly string[];
}

/**
 * Every sender of the committed Brief snapshot that is not on /proof's team list, as `node scripts/recount.mjs
 * --to-block <block>` placed it. Empty while every brief came from a wallet on the list.
 */
export const BRIEF_SENDERS_CHECKED: SenderCheck = {
  block: 64_939_215,
  outside: [],
  team: [],
};

/**
 * Where a sender's briefs count: "team" for a wallet on /proof's team list, whatever `check` says, or one the recount
 * traced to the team; "outside" for one the recount listed as outside; "unchecked" for one nobody has placed yet.
 */
export function senderSide(wallet: string, check: SenderCheck = BRIEF_SENDERS_CHECKED): "team" | "outside" | "unchecked" {
  const w = wallet.toLowerCase();
  if (isProofTeam(w) || check.team.some((t) => t.toLowerCase() === w)) return "team";
  if (check.outside.some((o) => o.toLowerCase() === w)) return "outside";
  return "unchecked";
}

/**
 * The snapshot's briefs, one sender each: team and outside counts, never added together. A sender nobody placed counts
 * as outside, so no brief drops out of the line, and is listed in `unchecked` (the committed file is held to have none).
 */
export function splitSnapshotBriefs(senders: readonly string[], check: SenderCheck = BRIEF_SENDERS_CHECKED): { team: number; outside: number; unchecked: string[] } {
  const sides = senders.map((s) => senderSide(s, check));
  const unchecked = [...new Set(senders.filter((_, i) => sides[i] === "unchecked").map((s) => s.toLowerCase()))];
  const team = sides.filter((s) => s === "team").length;
  return { team, outside: senders.length - team, unchecked };
}
