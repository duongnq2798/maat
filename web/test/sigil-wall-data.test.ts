import { describe, expect, it } from "vitest";
import { DECISION_PAGES } from "@/content/decision-pages";
import { formatInt } from "@/content/format";
import snapshot from "@/content/generated/decisions-snapshot.json";
import { RECORD_MOMENTS, recordWhen } from "@/content/record";
import { DECISIONS, senderKind } from "@/content/weighbook";
import { sigilOf } from "@/lib/sigil/record";
import { countWords, FEATURED, RECORD_BLOCK_LABEL, splitVerdict, TILE_SENDER, WALL_LEAD, WALL_TILES } from "@/lib/sigil/wall";

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

describe("the wall's data (spec 2026-12-03 section 4.2)", () => {
  it("splits a verdict in the site's grammar into its word, its reason and its code", () => {
    expect(splitVerdict("Refused · Market closed (MARKET_CLOSED)")).toEqual({ word: "Refused", reason: "Market closed", code: "(MARKET_CLOSED)" });
    expect(splitVerdict("Allowed · All checks passed (OK)")).toEqual({ word: "Allowed", reason: "All checks passed", code: "(OK)" });
    expect(splitVerdict("Paid · All checks passed (OK)")).toEqual({ word: "Paid", reason: "All checks passed", code: "(OK)" });
    expect(() => splitVerdict("Refused: market closed")).toThrow(/verdict grammar/);
    expect(() => splitVerdict("Refused · Market closed (market_closed)")).toThrow(/verdict grammar/);
  });

  it("writes a count in words while it is 12 or less, as the lexicon does, and in figures after", () => {
    expect([0, 1, 3, 12].map(countWords)).toEqual(["zero", "one", "three", "twelve"]);
    expect(countWords(13)).toBe("13");
    expect(countWords(1234)).toBe("1,234");
  });

  it("dates every recorded Decision in New York, as the engine card writes it", () => {
    expect(recordWhen(RECORD_MOMENTS[0].ts)).toBe("Thu 26 Nov 21:14 ET");
  });

  it("draws one tile per recorded Decision, in order, each linking its page and named with its verdict, sender and date", () => {
    expect(WALL_TILES).toHaveLength(DECISION_PAGES.length);
    WALL_TILES.forEach((t, i) => {
      const p = DECISION_PAGES[i]!;
      const sigil = sigilOf(p);
      expect(t.n).toBe(p.n);
      expect(t.href).toBe(`/ledger/${p.n}`);
      expect(t.name).toBe(`Decision ${p.n} · ${sigil.verdict} · ${TILE_SENDER[senderKind(p)]} · ${recordWhen(p.log.blockTime)}`);
      expect(t.name).toMatch(/ · [A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2} \d{2}:\d{2} ET$/);
      expect(t.kind).toBe(sigil.kind);
      expect(`${t.word} · ${t.reason} ${t.code}`).toBe(sigil.verdict);
      expect(t.sender).toBe(TILE_SENDER[senderKind(p)]);
      expect(t.sigil).toEqual(sigil);
    });
  });

  it("names each sender in a word or two", () => {
    expect(TILE_SENDER).toEqual({ claude: "Claude", owner: "Owner, by hand", probe: "Probe", bill: "Compute bill", code: "Agent's code" });
  });

  it("features the record's three moments on their own tiles, Thanksgiving first: the oldest refusal in Claude's words", () => {
    expect(FEATURED.map((f) => f.moment.id)).toEqual(RECORD_MOMENTS.map((m) => m.id));
    expect(FEATURED.map((f) => f.n)).toEqual([3, 6, 7]);
    expect(FEATURED[0]!.n).toBe(DECISIONS.refusal);
    expect(WALL_TILES.filter((t) => t.feature !== null).map((t) => [t.n, t.feature])).toEqual([
      [3, "holiday"],
      [6, "before-close"],
      [7, "after-close"],
    ]);
    for (const f of FEATURED) {
      expect(DECISION_PAGES.find((p) => p.n === f.n)!.log.transactionHash.toLowerCase()).toBe(f.moment.txHash.toLowerCase());
    }
  });

  it("counts the lead from the record, never from a typed number", () => {
    expect(WALL_LEAD).toEqual({
      decisions: capital(countWords(DECISION_PAGES.length)),
      refused: countWords(DECISION_PAGES.filter((p) => !p.row.allowed).length),
    });
    expect(RECORD_BLOCK_LABEL).toBe(`Recorded at block ${formatInt(Number(snapshot.block))}`);
  });

  it("stops a refusal reason the tiles have not been fitted for (Review Focus 3)", () => {
    // From md a tile's first line is "word · reason" at 15 px in 208 px. MARKET_CLOSED and OK are measured to fit
    // (e2e/sigil-wall.spec.ts). Before a newer recorded Decision brings another reason, check its tile there, then add it here.
    expect([...new Set(WALL_TILES.map((t) => t.code))].sort()).toEqual(["(MARKET_CLOSED)", "(OK)"]);
  });
});
