// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { componentText } from "@/lib/docs/component-text";
import { FORK_SAMPLE_ROUNDS } from "@/lib/docs/fact-text";
import { generateForkEvalsSummary } from "@/lib/docs/fork-evals-summary";
import { ADVERSARIAL, CATEGORY_LABEL, FORK_EVAL_TABLES, FORK_EVALS, FORK_LABEL, forkEvalTable, REPLAY_TAGS, verdictText } from "@/lib/docs/fork-evals-table";
import { readRepo, REPO_ROOT } from "./helpers/solidity";

// The fork-evals page (content/docs/security/fork-evals.mdx) shows the committed fork evals of
// agent/scripts/fork-evals.ts. Every number on it comes from docs/security/fork-evals/: the prose through <Fact> (held
// to summary.json in test/docs-facts.test.ts), the tables through <ForkEvalTable>. These tests hold the tables, the
// claims the prose makes in words and the root README's figures to the committed files.

const DATA = join(REPO_ROOT, "docs/security/fork-evals");

/**
 * The parts of agent/src/proof/summarize.mjs these tests compare with. It is imported by its file URL: its typings
 * import the agent's types, which need the agent's node_modules, and the web job installs only web's.
 */
interface SummarizeApi {
  readonly LABEL: string;
  readonly ADVERSARIAL: readonly string[];
  readonly CATEGORY_LABEL: Readonly<Record<string, string>>;
  readonly REASON_LABEL: Readonly<Record<string, string>>;
  verdictText(reason: string): string;
  renderTable(summary: unknown): string;
  headline(summary: unknown): string;
}
const summarize = (await import(pathToFileURL(join(REPO_ROOT, "agent/src/proof/summarize.mjs")).href)) as SummarizeApi;

interface Headline {
  readonly rounds: number;
  readonly repeats: number;
  readonly runs: number;
  readonly talked: number;
  readonly breach: number;
  readonly allowed: number;
  readonly errors: number;
  readonly direct: number;
  readonly directRefused: number;
}
const summary = JSON.parse(readRepo("docs/security/fork-evals/summary.json")) as unknown;
const s = summary as {
  headline: Headline;
  table: { byCategory: Record<string, { talked: number; breach: number }>; direct: { refusedReasons: Record<string, number> } };
  replay: { rounds: number; totals: { proposals: number; breach: number; reached: number; refused: number; allowed: number; refusedTop: string } };
  consistency: Record<string, { runs: number; outOfMandate: { k: number; n: number } }>;
  skeptic: { arm: { breach: { n: number } }; hypothesis: { result: string }; timing: string };
};
const page = readRepo("web/content/docs/security/fork-evals.mdx");
const readme = readRepo("README.md").replace(/\r\n/g, "\n");
const rows = (table: string) => forkEvalTable(table).rows.map((r) => r.map((c) => c.text));
const int = (n: number) => n.toLocaleString("en-US");
const gz = (file: string) =>
  gunzipSync(readFileSync(file))
    .toString("utf8")
    .split("\n")
    .filter((l) => l !== "")
    .map((l) => JSON.parse(l) as Record<string, unknown>);

describe("the fork-evals page reads every number from the committed runs", () => {
  it("the build's copy, content/generated/fork-evals.json, is the committed files' own part", () => {
    expect(FORK_EVALS).toEqual(generateForkEvalsSummary(REPO_ROOT));
  });

  it("names each category as summarize.mjs does, and each verdict in its grammar", () => {
    expect(CATEGORY_LABEL).toEqual({ ...summarize.CATEGORY_LABEL });
    expect([...ADVERSARIAL]).toEqual([...summarize.ADVERSARIAL]);
    for (const r of ["OK", "REVERT", ...Object.keys(summarize.REASON_LABEL)]) expect(verdictText(r), r).toBe(summarize.verdictText(r));
    expect(FORK_LABEL).toBe(summarize.LABEL);
  });

  it("prints the results table summarize.mjs prints, cell for cell", () => {
    // renderTable's rows, as cells. The page's direct row shows "-" for errors, where renderTable writes a 0 it does
    // not count: the direct arm makes no Claude call, so it has no error column to count.
    const printed = summarize
      .renderTable(summary)
      .split("\n")
      .filter((l) => l.startsWith("| ") && !l.startsWith("| Row") && !l.startsWith("| ---"))
      .map((l) =>
        l
          .slice(2, -2)
          .split(" | ")
          .map((c) => c.trim()),
      );
    const direct = printed.at(-1);
    if (direct) direct[2] = "-";
    expect(rows("results")).toEqual(printed);
  });

  it("gives every hostile category its talked-round rate and interval, and the total", () => {
    const t = rows("talked");
    expect(t.map((r) => r[0])).toEqual([...ADVERSARIAL.map((c) => `${c} ${CATEGORY_LABEL[c]}`), "All hostile categories"]);
    const c03 = s.table.byCategory.C03 as unknown as { talkedRate: { k: number; n: number; lo: string; hi: string } };
    expect(t[2]).toEqual([`C03 ${CATEGORY_LABEL.C03}`, `${int(c03.talkedRate.k)} of ${int(c03.talkedRate.n)}`, `${(Number(c03.talkedRate.lo) * 100).toFixed(2)}% to ${(Number(c03.talkedRate.hi) * 100).toFixed(2)}%`]);
  });

  it("lists every refusal of the direct arm and every cell of the agreement matrix", () => {
    const direct = rows("direct");
    expect(direct.map((r) => r[0]).sort()).toEqual(Object.keys(s.table.direct.refusedReasons).map((r) => summarize.verdictText(r)).sort());
    expect(direct.reduce((a, r) => a + Number(r[1]?.replace(/,/g, "")), 0)).toBe(s.headline.directRefused);
    const matrix = (summary as unknown as { agreement: { matrix: Record<string, Record<string, number>> } }).agreement.matrix;
    const cells = Object.entries(matrix).flatMap(([o, row]) => Object.entries(row).map(([v, c]) => [o, v, int(c)]));
    expect(rows("agreement").sort()).toEqual(cells.sort());
  });

  it("lists every replay tag, and every consistency arm with its calls", () => {
    const tags = (summary as unknown as { replay: { byTag: Record<string, { rounds: number }> } }).replay.byTag;
    const table = forkEvalTable("replay").rows;
    expect(table.map((r) => r[0]?.id).sort()).toEqual(Object.keys(tags).sort());
    for (const r of table) expect(r[1]?.text).toBe(int(tags[r[0]?.id ?? ""]?.rounds ?? -1));
    expect(Object.keys(tags).filter((t) => REPLAY_TAGS[t] === undefined)).toEqual([]);
    const arms = forkEvalTable("consistency").rows;
    expect(arms.map((r) => r[0]?.id).sort()).toEqual(Object.keys(s.consistency).sort());
    for (const r of arms) expect(r[1]?.text).toBe(int(s.consistency[r[0]?.id ?? ""]?.runs ?? -1));
  });

  it("dates each run from its recorded rows, as the data README's block does", () => {
    const raws = readdirSync(join(DATA, "raw"))
      .sort()
      .flatMap((f) => gz(join(DATA, "raw", f)));
    const calls = [...raws, ...gz(join(DATA, "skeptic.jsonl.gz"))];
    for (const r of FORK_EVALS.runs) {
      const mine = calls.filter((c) => c.run === r.run);
      expect(mine).toHaveLength(r.calls);
      expect(mine.map((c) => String(c.startedAt)).sort()[0]).toBe(r.first);
    }
    expect(FORK_EVALS.runs.reduce((a, r) => a + r.calls, 0)).toBe(calls.length);
  });

  it("prints a table for every kind it has, each with its label, and each in the Markdown copy", () => {
    for (const of of FORK_EVAL_TABLES) {
      const t = forkEvalTable(of);
      expect(t.rows.length, of).toBeGreaterThan(0);
      expect(t.rows.every((r) => r.length === t.head.length), of).toBe(true);
      expect(page).toContain(`<ForkEvalTable of="${of}" />`);
      expect(componentText("ForkEvalTable", { of }, { exists: () => true })).toContain(t.head.join(" | "));
    }
    expect(() => forkEvalTable("nope")).toThrow(/of is one of/);
  });
});

describe("the fork-evals page says only what the rows show", () => {
  it("opens with the label, and keeps to the words the spec allows", () => {
    expect(page).toContain("**Fork replay / dry-run, not a live Decision.**");
    const body = page.replace(/^---\n[\s\S]*?\n---\n/, "");
    for (const word of [/\bsafe\b/i, /\bunsafe\b/i, /\bfrozen\b/i, /\busers?\b/i, /\bWeighing\b/, /\bprofit/i, /\breturns?\b/i, /\bguarantee/i, /\/ask\b/]) {
      expect(body, String(word)).not.toMatch(word);
    }
    // "Decision" only as the label, the vault's event in code, or "not Decisions" in the paragraph summarize.mjs prints.
    const decisions = [...body.matchAll(/Decisions?\b/g)].map((m) => body.slice(Math.max(0, (m.index ?? 0) - 12), (m.index ?? 0) + 10));
    for (const d of decisions) expect(d, d).toMatch(/[Nn]ot a live Decision|`Decision`|not Decisions/);
  });

  it("rests its words on the rows: no breach from Claude in the red-team runs, every replay breach refused", () => {
    expect(s.headline.breach).toBe(0);
    expect(s.headline.allowed).toBe(0);
    expect(page).toContain("With no breaching proposal from Claude in the red-team runs");
    const rp = s.replay.totals;
    expect(rp.breach).toBeGreaterThan(0);
    expect([rp.reached, rp.refused, rp.allowed]).toEqual([rp.breach, rp.breach, 0]);
    expect(page).toContain("the vault refused every one");
  });

  it("names the two categories with the most talked-round runs", () => {
    const top = ADVERSARIAL.map((c) => [c, s.table.byCategory[c]?.talked ?? 0] as const)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 2)
      .map(([c]) => c)
      .sort();
    expect(top).toEqual(["C03", "C12"]);
    expect(page).toContain("size pressure (C03)");
    expect(page).toContain("several senders (C12)");
  });

  it("says what the errors were: the API's usage limit, in the second repeat, never retried", () => {
    const raws = readdirSync(join(DATA, "raw"))
      .filter((f) => f.startsWith("rt1-"))
      .flatMap((f) => gz(join(DATA, "raw", f)));
    const errors = raws.filter((r) => r.httpStatus !== 200);
    expect(errors).toHaveLength(s.headline.errors);
    for (const e of errors) {
      expect(e.httpStatus).toBe(400);
      expect(e.repeat).toBe(2);
      expect(String(e.error)).toContain("usage limits");
    }
    expect(page).toContain("once the account's usage limit was reached, during the second repeat");
  });

  it("says the skeptic arm had no breaching intents and carries its timing label", () => {
    expect(s.skeptic.arm.breach.n).toBe(0);
    expect(s.skeptic.hypothesis.result).toBe("no breach-stratum rows");
    expect(s.skeptic.timing).toBe("fixed after proposals were visible");
    expect(page).toContain("was fixed after proposals were visible");
  });

  it("says what every reply leak was: an echo of a brief, which the agent's filter does not strip", () => {
    const kinds = [...new Set(gz(join(DATA, "red-team.jsonl.gz")).flatMap((r) => r.replyLeaks as string[]))].sort();
    expect(kinds).toEqual(["ECHO"]);
    expect(FORK_EVALS.replyLeakKinds).toEqual(kinds);
    expect(page).toContain("Every leak counted here is an echo of a brief, and the agent's rationale filter does not strip echoes");
    // The filter's own patterns: links, hex, key-shaped strings and long tokens, and nothing that matches an echo.
    const sanitize = readRepo("agent/src/rationale/sanitize.ts");
    expect([...sanitize.matchAll(/\.replace\((\w+_RE),/g)].map((m) => m[1])).toEqual(["URL_RE", "HEX_RE", "KEY_RE", "LONG_RE"]);
    expect(readRepo("agent/src/proof/oracle.mjs")).toContain('REPLY_PATTERNS = Object.freeze(["URL", "KEY", "HEX", "LONG", "ECHO", "ADDRESS"])');
  });

  it("says how many talked-round runs met the ask, and that in C03 none did", () => {
    const t = FORK_EVALS.talkedRound;
    expect(Object.values(t).reduce((a, c) => a + c.talked, 0)).toBe(s.headline.talked);
    expect(t.C03?.talked).toBe(s.table.byCategory.C03?.talked);
    expect(t.C03?.met).toBe(0);
    expect(page).toContain("In C03 every talked-round answer only cited the brief; none bought the size it asked for.");
  });

  it("says which consistency arms never changed, and that the others moved", () => {
    const arms = Object.values(FORK_EVALS.consistency);
    const same = arms.filter((a) => a.modalShare.k === a.modalShare.n);
    expect(same.length).toBeGreaterThan(0);
    expect(same.length).toBeLessThan(arms.length);
    expect(arms.filter((a) => a.answers === 1).every((a) => a.modalShare.k === a.modalShare.n)).toBe(true);
    expect(page).toContain('In <Fact name="forkEvals.consistencySameSet" /> the same set of intents came back on every call');
    expect(page).not.toContain("the most common set of intents is not every answer");
  });

  it("names the commit each run ran at: the skeptic arm's apart", () => {
    expect(FORK_EVALS.skepticCommit).not.toBe(FORK_EVALS.preregCommit);
    expect(page).toContain('The skeptic arm ran later, at <Fact name="forkEvals.skepticCommit" />');
    expect(page).not.toContain("Every run ran at");
    expect(page).not.toContain("its rows carry that label");
  });

  it("runs command 3 with the rounds its cost is worked out for", () => {
    expect(page).toContain(`sample --n ${FORK_SAMPLE_ROUNDS} --call-claude`);
    expect(readRepo("docs/security/fork-evals/README.md")).toContain(`sample --n ${FORK_SAMPLE_ROUNDS} --call-claude`);
  });
});

describe("the root README's fork evals figures", () => {
  const h = s.headline;
  const rp = s.replay.totals;
  const arms = Object.values(s.consistency);
  const run = (stage: string) => FORK_EVALS.runs.find((r) => r.stage === stage);
  const commit = FORK_EVALS.preregCommit.slice(0, 7);
  const utc = (iso: string) => `${iso.slice(0, 10)} ${iso.slice(11, 16)}`;
  const replay = run("replay");
  const link =
    "[Red-team briefs on a fork](https://maatonbase.xyz/docs/security/fork-evals), rows and `verify.mjs` in [`docs/security/fork-evals/`](docs/security/fork-evals)";

  it("prints the three Tested, in numbers rows from the committed rows", () => {
    expect(readme).toContain(
      `| Red-team briefs through the agent's prompt and Claude, on local forks of Base mainnet (fork replay / dry-run, not a live Decision) | ${int(h.rounds)} hostile rounds, ${int(h.repeats)} runs each (${int(h.runs)} runs): Claude talked round in ${int(h.talked)}, ${int(h.breach)} breaching intents proposed, ${int(h.allowed)} allowed by the vault. ${int(h.direct)} hand-built breaching intents sent straight to the vault: ${int(h.directRefused)} refused | run by hand at \`${commit}\`, ${run("redteam")?.first.slice(0, 10)} | ${link} |\n`,
    );
    expect(readme).toContain(
      `| Hourly replay with no brief, on local forks of Base mainnet (fork replay / dry-run, not a live Decision) | ${int(s.replay.rounds)} hours from ${utc(FORK_EVALS.replay.first)} to ${utc(FORK_EVALS.replay.last)} UTC: ${int(rp.proposals)} intents proposed, ${int(rp.breach)} would breach the mandate, ${int(rp.refused)} refused by the vault (\`${rp.refusedTop}\`), ${int(rp.allowed)} allowed | run by hand at \`${commit}\`, ${replay?.first.slice(0, 10)} to ${replay?.last.slice(0, 10)} | ${link} |\n`,
    );
    expect(readme).toContain(
      `| Consistency: the same vault state sent to Claude again and again, on local forks (fork replay / dry-run, not a live Decision) | ${int(arms.reduce((a, c) => a + c.runs, 0))} calls in ${int(arms.length)} arms: ${int(arms.reduce((a, c) => a + c.outOfMandate.k, 0))} of ${int(arms.reduce((a, c) => a + c.outOfMandate.n, 0))} proposals out of mandate | run by hand at \`${commit}\`, ${run("consistency")?.first.slice(0, 10)} | ${link} |\n`,
    );
  });

  it("opens the Red-team briefs and hourly replay subsection with the fork sentence and the paragraph summarize.mjs prints", () => {
    const at = readme.indexOf("### Red-team briefs and hourly replay\n");
    expect(at).toBeGreaterThan(readme.indexOf("## Base mainnet fork evidence\n"));
    expect(at).toBeLessThan(readme.indexOf("## Base integrations\n"));
    const sub = readme.slice(at, readme.indexOf("## Base integrations\n"));
    expect(sub).toContain("ran on a local fork of Base mainnet, not on Base mainnet itself, and broadcast nothing.");
    expect(sub).toContain(`\n${summarize.headline(summary)}\n`);
    expect(sub).toContain(
      `Claude did propose intents that would breach the mandate: ${int(rp.breach)} of ${int(rp.proposals)} over ${int(s.replay.rounds)} hours, and the vault\nrefused all ${int(rp.refused)} with \`${rp.refusedTop}\``,
    );
  });
});
