import { DECISION_PAGES, decisionPath } from "@/content/decision-pages";
import { formatInt } from "@/content/format";
import snapshot from "@/content/generated/decisions-snapshot.json" with { type: "json" };
import { RECORD_MOMENTS, type RecordMoment, recordWhen } from "@/content/record";
import { DECISIONS, type SenderKind } from "@/content/weighbook";
import { type RecordedSigil, sigilOf } from "./record";

/**
 * The wall of marks (spec 2026-12-03, the Night Hall, section 4.2): one tile per recorded Decision, mapped over
 * DECISION_PAGES and never a typed count. Each tile's words come from its sigil (lib/sigil/record.ts), so the mark, its
 * accessible name and the tile never disagree. The record that ships is the committed snapshot. Since the paper
 * redesign's PR 4 the landing draws its record from content/record-section.ts; /ledger's hall band and countWords
 * still read this file, and PR 8 removes what no page uses.
 */

/** Who sent a Decision, in the tile's word or two: the weighbook's sender kinds. */
export const TILE_SENDER: Readonly<Record<SenderKind, string>> = {
  claude: "Claude",
  owner: "Owner, by hand",
  probe: "Probe",
  bill: "Compute bill",
  code: "Agent's code",
};

/** A verdict in the site's grammar, cut where the tile breaks it: "Refused", "Market closed", "(MARKET_CLOSED)". */
export interface VerdictParts {
  word: "Refused" | "Allowed" | "Paid";
  reason: string;
  /** The reason's code with its brackets, as the tile prints it. */
  code: string;
}

/** Splits "Refused · Market closed (MARKET_CLOSED)" (or a bill's "Paid · All checks passed (OK)"); throws outside the grammar. */
export function splitVerdict(verdict: string): VerdictParts {
  const m = /^(Refused|Allowed|Paid) · (.+) \(([A-Z_]+)\)$/.exec(verdict);
  if (m === null) throw new Error(`lib/sigil/wall.ts: "${verdict}" is not in the verdict grammar`);
  return { word: m[1] as VerdictParts["word"], reason: m[2]!, code: `(${m[3]!})` };
}

const WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"] as const;

/** A count as the lexicon writes it: in words while it is 12 or less, in figures after. */
export function countWords(n: number): string {
  return Number.isInteger(n) && n >= 0 && n < WORDS.length ? WORDS[n]! : formatInt(n);
}

/** One tile of the wall. */
export interface WallTile {
  n: number;
  /** The Decision's own page, /ledger/<n>. */
  href: string;
  /**
   * The link's accessible name: "Decision n", the verdict, the tile's own sender word and the date in New York (spec 3.4
   * and 4.2). It carries the tile's sender word, not the mark's longer phrase ("Owner, by hand", not "sent by the owner,
   * by hand"), so every word the tile shows runs unbroken inside its name, the way a voice user reads it (WCAG 2.5.3,
   * axe's label-content-name-mismatch).
   */
  name: string;
  kind: RecordedSigil["kind"];
  word: VerdictParts["word"];
  reason: string;
  code: string;
  sender: string;
  /** The record moment this Decision is, when it is one: the featured line can tell its story. */
  feature: RecordMoment["id"] | null;
  sigil: RecordedSigil;
}

export const WALL_TILES: readonly WallTile[] = DECISION_PAGES.map((p) => {
  const sigil = sigilOf(p);
  const { word, reason, code } = splitVerdict(sigil.verdict);
  const moment = RECORD_MOMENTS.find((m) => m.txHash.toLowerCase() === p.log.transactionHash.toLowerCase());
  return {
    n: p.n,
    href: decisionPath(p.n),
    name: `Decision ${p.n} · ${sigil.verdict} · ${TILE_SENDER[sigil.sender]} · ${recordWhen(p.log.blockTime)}`,
    kind: sigil.kind,
    word,
    reason,
    code,
    sender: TILE_SENDER[sigil.sender],
    feature: moment?.id ?? null,
    sigil,
  };
});

/** The record's moments in their order, each with its Decision's number; the first is the featured line's default. */
export const FEATURED: readonly { moment: RecordMoment; n: number }[] = RECORD_MOMENTS.map((moment) => {
  const tile = WALL_TILES.find((t) => t.feature === moment.id);
  if (tile === undefined) throw new Error(`lib/sigil/wall.ts: the record's moment "${moment.id}" is not a recorded Decision`);
  return { moment, n: tile.n };
});

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The lead's two counts, in words while 12 or less: every recorded Decision, and how many the vault refused. */
export const WALL_LEAD = {
  decisions: capital(countWords(DECISION_PAGES.length)),
  refused: countWords(DECISIONS.refused),
} as const;

/** The reserved row's line while no newer Decision is read: the block the record was taken at. */
export const RECORD_BLOCK_LABEL = `Recorded at block ${formatInt(Number(snapshot.block))}`;
