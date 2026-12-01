// @vitest-environment node
import { describe, expect, it } from "vitest";
import { REASONS } from "@/content/reasons";
import { componentText } from "@/lib/docs/component-text";
import { factFor } from "@/lib/docs/fact-text";
import { generateFuzzSummary } from "@/lib/docs/fuzz-summary";
import { FUZZ, FUZZ_TABLES, fuzzTable } from "@/lib/docs/fuzz-table";
import { readRepo, REPO_ROOT } from "./helpers/solidity";

// The differential-fuzz page (content/docs/security/differential-fuzz.mdx) shows the committed run of
// agent/scripts/fuzz.ts. Every number on it comes from docs/security/fuzz/results.json: the prose through <Fact>, the
// tables through <FuzzTable>. These tests read the results file and hold the page to it.

interface ResultsCounts {
  intents: number;
  agree: number;
  disagree: number;
  abstain: number;
  errors: number;
}
interface ResultsFile {
  seed: number;
  totals: ResultsCounts & { decided: number; contexts: number };
  interval: { lo: number; hi: number; upper: number };
  vaultReasons: Record<string, number>;
  byAction: Record<string, ResultsCounts>;
  contexts: (ResultsCounts & { id: string; label: string; timestamp: number })[];
  groups: { signature: string; count: number; class: string }[];
  disagreements: { signature: string; reproduce: string }[];
}

const results = JSON.parse(readRepo("docs/security/fuzz/results.json")) as ResultsFile;
const page = readRepo("web/content/docs/security/differential-fuzz.mdx");
const text = (table: string) => fuzzTable(table).rows.map((r) => r.map((c) => c.text));
const int = (n: number) => n.toLocaleString("en-US");

describe("the differential-fuzz page reads every number from the committed run", () => {
  it("the build's copy, content/generated/fuzz.json, is the results file's own part", () => {
    expect(FUZZ).toEqual(generateFuzzSummary(REPO_ROOT));
  });

  it("the counts add up: decided is agree plus disagree, and every intent is decided, abstained on or an error", () => {
    const t = results.totals;
    expect(t.decided).toBe(t.agree + t.disagree);
    expect(t.intents).toBe(t.decided + t.abstain + t.errors);
    expect(Object.values(results.vaultReasons).reduce((a, b) => a + b, 0)).toBe(t.intents - t.errors);
  });

  it("each vault state row is a context of the results file, in its order, with its counts", () => {
    expect(text("contexts")).toEqual(
      results.contexts.map((c) => [c.label, expect.stringContaining("UTC"), int(c.intents), int(c.agree), int(c.disagree), int(c.abstain)]),
    );
    expect(fuzzTable("contexts").rows.map((r) => r[0]?.id)).toEqual(results.contexts.map((c) => c.id));
    expect(results.contexts).toHaveLength(results.totals.contexts);
  });

  it("each action row is the results file's count for that action", () => {
    const rows = text("actions");
    expect(rows).toHaveLength(Object.keys(results.byAction).length);
    for (const [a, c] of Object.entries(results.byAction)) {
      expect(rows).toContainEqual([a, int(c.intents), int(c.agree), int(c.disagree), int(c.abstain)]);
    }
    expect(rows[0]?.[0]).toBe("BUY");
  });

  it("the vault answers table holds every answer the vault gave with its count, and 0 for every reason it never gave", () => {
    const rows: Record<string, number> = Object.fromEntries(text("reasons").map(([r, n]) => [r, Number(String(n).replace(/,/g, ""))]));
    expect(Object.fromEntries(Object.entries(rows).filter(([, c]) => c > 0))).toEqual(results.vaultReasons);
    expect(Object.keys(rows)).toEqual(expect.arrayContaining(["OK", ...REASONS, "REVERT"]));
  });

  it("the codes the prose names as never reached are exactly the codes with no intents in the run", () => {
    const section = page.split("## What the vault answered")[1]?.split(/\n## /)[0] ?? "";
    const named = section
      .split("\n")
      .filter((l) => l.startsWith("- "))
      .flatMap((l) => [...l.matchAll(/`([A-Z_]+)`/g)].map((m) => m[1]));
    const never = ["OK", ...REASONS].filter((r) => (results.vaultReasons[r] ?? 0) === 0);
    expect([...named].sort()).toEqual([...never].sort());
  });

  it("each disagreement group is a row with its count, its class and a reproduce command; none is unclassified", () => {
    expect(text("groups")).toEqual(
      results.groups.map((g) => [g.signature, int(g.count), g.class, expect.any(String), results.disagreements.find((d) => d.signature === g.signature)?.reproduce]),
    );
    expect(results.groups.filter((g) => g.class === "unclassified")).toEqual([]);
    expect(results.groups.reduce((n, g) => n + g.count, 0)).toBe(results.totals.disagree);
  });

  it("the run table shows the seed and the fork block of the results file", () => {
    const run = Object.fromEntries(text("run").map(([k, v]) => [k, v]));
    expect(run.Seed).toBe(String(results.seed));
    expect(run.Fork).toContain(int(FUZZ.fork.block));
  });

  it("the facts the prose cites print the results file's values", () => {
    expect(factFor("fuzz.intents").text).toBe(`${int(results.totals.intents)} intents`);
    expect(factFor("fuzz.disagree").text).toBe(int(results.totals.disagree));
    expect(factFor("fuzz.decided").text).toBe(int(results.totals.decided));
    expect(factFor("fuzz.contexts").text).toBe(int(results.totals.contexts));
  });

  it("types no digit in its prose: every number is a <Fact> or a <FuzzTable> read from the run", () => {
    const prose = page
      .replace(/^---\r?\n[\s\S]*?\r?\n---/, "")
      .replace(/```[\s\S]*?```/g, "")
      .replace(/`[^`]*`/g, "")
      .replace(/<[^>]+>/g, "")
      .replace(/\]\([^)]*\)/g, "]");
    expect(prose.match(/.{0,20}\d.{0,20}/g) ?? []).toEqual([]);
  });

  it("uses every table, and the Markdown copy prints each one", () => {
    for (const of of FUZZ_TABLES) {
      expect(page).toContain(`<FuzzTable of="${of}" />`);
      expect(fuzzTable(of).numeric).toHaveLength(fuzzTable(of).head.length);
      expect(componentText("FuzzTable", { of }, { exists: () => true }).length).toBeGreaterThan(0);
    }
    expect(() => fuzzTable("nope")).toThrow(/of is one of/);
  });
});
