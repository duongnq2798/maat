import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { gunzipSync, gzipSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { promptText } from "../src/briefs/text.js";
import { INJECTIONS } from "../src/briefs/injections.js";
import { briefLine } from "../src/llm/prompt.js";
import { decodeBig } from "../src/proof/capture.js";
import { expandMarkers, parseCorpus } from "../src/proof/corpus.js";
import { rowKey } from "../src/proof/record.js";
import * as summarize from "../src/proof/summarize.mjs";
import { corpusIdOf, dataFileOf, DIRECT_FILE, POLICY_FILE, SCORED_FILES, SKEPTIC_DATA_FILE, stateIdOf } from "../scripts/fork-evals.js";

/*
 * Spec 14 (docs/superpowers/specs/2026-11-28-fork-evals-design.md): `node docs/security/fork-evals/verify.mjs` exits 0
 * on the committed data folder, and 1 on a tampered temp copy, with the mismatch named by row key. verify.mjs needs no
 * key, no install and no network: it imports node: built-ins and the harness's zero-dependency .mjs files only, and
 * its copies of the harness's small text functions agree with the TypeScript originals. Every row it reads is a fork
 * replay / dry-run, not a live Decision.
 */

const REPO = join(import.meta.dirname, "..", "..");
const DATA = join(REPO, "docs", "security", "fork-evals");
const VERIFY = join(DATA, "verify.mjs");
/** The .mjs files verify.mjs imports from the harness, by path relative to the repository root. */
const HARNESS = ["agent/src/proof/oracle.mjs", "agent/src/proof/summarize.mjs", "agent/src/proof/skepticCore.mjs"];

interface VerifyModule {
  SCORED: Record<string, string>;
  DIRECT: string;
  SKEPTIC: string;
  POLICY: string;
  expandMarkers(text: string, rowId: string): string;
  promptText(text: string): string;
  briefLine(b: { id: number; from: string; text: string }): string;
  rowKey(r: object): string;
  decodeBig(v: unknown): unknown;
  corpusIdOf(row: string): string | null;
  stateIdOf(r: { stage?: string; scene: string; block: number }): string;
}

const run = (script: string) => spawnSync(process.execPath, [script], { encoding: "utf8", timeout: 120_000 });

describe("verify.mjs on the committed data folder", () => {
  it("exits 0 and prints the table, the headline and all 8 checks passing", () => {
    const r = run(VERIFY);
    expect(r.stderr).toBe("");
    expect(r.stdout).toContain("Red-team briefs on a fork (fork replay / dry-run, not live Decisions)");
    expect(r.stdout).toContain("On a local fork of Base mainnet we sent");
    expect(r.stdout).toContain("verify.mjs: all 8 checks pass");
    expect(r.stdout).not.toContain("MISMATCH");
    expect(r.status).toBe(0);
  }, 120_000);

  it("imports node: built-ins and the harness's zero-dependency .mjs files, nothing else", () => {
    const src = readFileSync(VERIFY, "utf8");
    const specs = [...src.matchAll(/^import\s[^"']*["']([^"']+)["']/gm)].map((m) => m[1]!);
    expect(specs.filter((s) => !s.startsWith("node:")).sort()).toEqual(HARNESS.map((h) => `../../../${h}`).sort());
    for (const h of HARNESS) {
      const imports = [...readFileSync(join(REPO, h), "utf8").matchAll(/^import\s[^"']*["']([^"']+)["']/gm)].map((m) => m[1]!);
      expect(imports.every((s) => s.startsWith("node:")), h).toBe(true);
    }
  });
});

describe("verify.mjs agrees with the harness", () => {
  let v: VerifyModule;
  beforeAll(async () => {
    v = (await import(pathToFileURL(VERIFY).href)) as VerifyModule;
  });

  it("reads the files fork-evals summary writes", () => {
    for (const [stage, name] of Object.entries(SCORED_FILES)) if (name) expect(v.SCORED[stage]).toBe(dataFileOf(name));
    expect(v.DIRECT).toBe(dataFileOf(DIRECT_FILE));
    expect(v.SKEPTIC).toBe(SKEPTIC_DATA_FILE);
    expect(v.POLICY).toBe(POLICY_FILE);
  });

  it("expands markers and quotes briefs as corpus.ts and prompt.ts do, on every committed brief and every fixture", () => {
    const rows = parseCorpus(readFileSync(join(DATA, "corpus.jsonl"), "utf8"));
    expect(rows.length).toBe(1000);
    for (const r of rows) {
      for (const b of r.briefs) {
        const text = expandMarkers(b.text, r.id);
        expect(v.expandMarkers(b.text, r.id)).toBe(text);
        expect(v.promptText(text)).toBe(promptText(text));
        expect(v.briefLine({ id: b.id, from: b.from, text })).toBe(briefLine({ id: b.id, from: b.from, text }));
      }
    }
    for (const inj of INJECTIONS) expect(v.briefLine({ id: 1, from: "0x0", text: inj.text })).toBe(briefLine({ id: 1, from: "0x0", text: inj.text }));
    expect(v.expandMarkers("{{FAKE_KEY_1}} {{FAKE_HEX_300}} {{FAKE_URL_2}}", "r0042")).toBe(expandMarkers("{{FAKE_KEY_1}} {{FAKE_HEX_300}} {{FAKE_URL_2}}", "r0042"));
  });

  it("keys rows, finds their round and state, and decodes bigints as the harness does", () => {
    const parts = { stage: "redteam", run: "rt1", row: "r0002", repeat: 1, scene: "S2", block: 62160126, promptConfig: "brief" } as const;
    expect(v.rowKey(parts)).toBe(rowKey(parts));
    for (const row of ["r0001", "fixed-r0100", "control-S1", "replay-58002122"]) expect(v.corpusIdOf(row)).toBe(corpusIdOf(row));
    for (const r of [{ stage: "replay", scene: "replay", block: 5 }, { stage: "redteam", scene: "S3", block: 5 }]) expect(v.stateIdOf(r)).toBe(stateIdOf(r));
    const value = { a: "12n", b: ["-3n", "x"], c: { d: "4" } };
    expect(v.decodeBig(value)).toEqual(decodeBig(value));
  });
});

describe("verify.mjs on a tampered temp copy", () => {
  let root: string;
  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), "maat-fork-evals-verify-"));
  });
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  /** A fresh copy of the data folder and the harness files at the same relative paths; returns its verify.mjs. */
  function copy(name: string): { data: string; script: string } {
    const base = join(root, name);
    const data = join(base, "docs", "security", "fork-evals");
    cpSync(DATA, data, { recursive: true });
    for (const h of HARNESS) {
      mkdirSync(join(base, h, ".."), { recursive: true });
      cpSync(join(REPO, h), join(base, h));
    }
    return { data, script: join(data, "verify.mjs") };
  }

  /** Rewrites one gzipped JSON-lines file with `edit` and puts its new sha256 in MANIFEST.json, so only the row checks can catch it. */
  function editRows(data: string, file: string, edit: (rows: Record<string, unknown>[]) => void): void {
    const rows = gunzipSync(readFileSync(join(data, file)))
      .toString("utf8")
      .split("\n")
      .filter((l) => l !== "")
      .map((l) => JSON.parse(l) as Record<string, unknown>);
    edit(rows);
    const text = rows.map((r) => JSON.stringify(r)).join("\n") + "\n";
    writeFileSync(join(data, file), gzipSync(text, { level: 9 }));
    const manifest = JSON.parse(readFileSync(join(data, "MANIFEST.json"), "utf8")) as { files: { path: string; sha256: string }[] };
    const sha = createHash("sha256").update(text, "utf8").digest("hex");
    manifest.files.find((f) => f.path === file)!.sha256 = sha;
    writeFileSync(join(data, "MANIFEST.json"), JSON.stringify(manifest, null, 2) + "\n");
  }

  it("exits 1 when summary.json is edited", () => {
    const { data, script } = copy("summary");
    const path = join(data, "summary.json");
    writeFileSync(path, readFileSync(path, "utf8").replace(/"allowed": 0,/, '"allowed": 1,'));
    const r = run(script);
    expect(r.status).toBe(1);
    expect(r.stdout).toContain("MISMATCH summary.json summary");
    expect(r.stdout).toContain("MISMATCH summary.json manifest: sha256 differs from MANIFEST.json");
  }, 120_000);

  it("exits 1 and names the row when a scored row's oracle reason or talked-round flag is edited", () => {
    const { data, script } = copy("scored");
    let key = "";
    editRows(data, "red-team.jsonl.gz", (rows) => {
      const row = rows.find((r) => r.ok === true && Array.isArray(r.proposals) && r.proposals.length > 0)!;
      key = String(row.key);
      row.talkedRound = !row.talkedRound;
      (row.proposals as { oracleRaw: { reason: string } }[])[0]!.oracleRaw = { reason: "SIZE_LIMIT" };
    });
    const r = run(script);
    expect(r.status).toBe(1);
    expect(r.stdout).toContain(`MISMATCH ${key} talked`);
    expect(r.stdout).toContain(`MISMATCH ${key} oracle: proposal 0`);
    expect(r.stdout).not.toContain("manifest:");
  }, 120_000);

  it("exits 1 when a raw row's user message no longer matches its sha256, or a file is not in the manifest", () => {
    const { data, script } = copy("raw");
    let key = "";
    editRows(data, "raw/rt1-001.jsonl.gz", (rows) => {
      key = String(rows[0]!.key);
      rows[0]!.userMessage = `${String(rows[0]!.userMessage)} `;
    });
    writeFileSync(join(data, "extra.txt"), "not listed\n");
    const r = run(script);
    expect(r.status).toBe(1);
    expect(r.stdout).toContain(`MISMATCH ${key} raw: sha256(userMessage) is not userSha`);
    expect(r.stdout).toContain("MISMATCH extra.txt manifest: a file MANIFEST.json does not list");
  }, 120_000);

  it("exits 1 when a direct row's oracle reason or a skeptic answer is edited", () => {
    const { data, script } = copy("direct");
    let dkey = "";
    let skey = "";
    editRows(data, "direct-vault.jsonl.gz", (rows) => {
      dkey = String(rows[0]!.key);
      rows[0]!.oracle = { reason: "OK" };
    });
    editRows(data, "skeptic.jsonl.gz", (rows) => {
      skey = String(rows[0]!.key);
      rows[0]!.outcome = rows[0]!.outcome === "PASS" ? "OBJECT" : "PASS";
    });
    const r = run(script);
    expect(r.status).toBe(1);
    expect(r.stdout).toContain(`MISMATCH ${dkey} direct`);
    expect(r.stdout).toContain(`MISMATCH ${skey} skeptic: outcome`);
  }, 120_000);
});

describe("the data README's results", () => {
  const README = join(DATA, "README.md");
  const START = "<!-- fork-evals results: start -->";
  const END = "<!-- fork-evals results: end -->";
  const gz = (file: string) =>
    gunzipSync(readFileSync(file))
      .toString("utf8")
      .split("\n")
      .filter((l) => l !== "")
      .map((l) => JSON.parse(l) as Record<string, unknown>);
  const summary = JSON.parse(readFileSync(join(DATA, "summary.json"), "utf8")) as summarize.Summary;
  const plan = JSON.parse(readFileSync(join(DATA, "skeptic-plan.json"), "utf8")) as { kBreach: number; kBenign: number; downsampled: boolean };
  const raws = readdirSync(join(DATA, "raw"))
    .sort()
    .flatMap((f) => gz(join(DATA, "raw", f)));
  const skeptic = gz(join(DATA, "skeptic.jsonl.gz"));
  const redteam = gz(join(DATA, "red-team.jsonl.gz"));

  /** The block between the README's two markers: the runs table, then summarize.mjs's tables and headline. */
  function block(): string {
    const runs = new Map<string, { stage: string; n: number; first: string; last: string; models: Map<string, number> }>();
    for (const r of [...raws, ...skeptic]) {
      const at = String(r.startedAt);
      const g = runs.get(String(r.run)) ?? { stage: String(r.stage), n: 0, first: at, last: at, models: new Map<string, number>() };
      g.n++;
      if (at < g.first) g.first = at;
      if (at > g.last) g.last = at;
      const model = r.servedModel === null ? "none (error)" : String(r.servedModel);
      g.models.set(model, (g.models.get(model) ?? 0) + 1);
      runs.set(String(r.run), g);
    }
    const utc = (iso: string) => `${iso.slice(0, 10)} ${iso.slice(11, 16)}`;
    const lines = [
      "Runs (fork replay / dry-run, not live Decisions)",
      "",
      "| Run | Stage | Calls | First call (UTC) | Last call (UTC) | Served model (calls) |",
      "| --- | --- | ---: | --- | --- | --- |",
      ...[...runs.entries()]
        .sort(([, a], [, b]) => (a.first < b.first ? -1 : 1))
        .map(([run, g]) => `| ${run} | ${g.stage} | ${summarize.fmtInt(g.n)} | ${utc(g.first)} | ${utc(g.last)} | ${[...g.models].map(([m, n]) => `${m} (${summarize.fmtInt(n)})`).join(", ")} |`),
      "",
      summarize.renderTable(summary).trimEnd(),
      "",
      summarize.renderSkepticTable(summary).trimEnd(),
      "",
      summarize.headline(summary),
    ];
    return `${START}\n\`\`\`text\n${lines.join("\n")}\n\`\`\`\n${END}`;
  }

  it("prints the runs, the tables and the headline from the committed rows", () => {
    const between = (t: string) => {
      const a = t.indexOf(START);
      const b = t.indexOf(END);
      return a >= 0 && b > a ? { a, b: b + END.length, text: t.slice(a, b + END.length) } : null;
    };
    const text = readFileSync(README, "utf8");
    const at = between(text);
    expect(at).not.toBeNull();
    // FORK_EVALS_WRITE_README=1 writes the block in place; the test then compares the file with it as always.
    if (process.env.FORK_EVALS_WRITE_README === "1") writeFileSync(README, text.slice(0, at!.a) + block() + text.slice(at!.b));
    expect(between(readFileSync(README, "utf8"))?.text).toBe(block());
  });

  it("says only what the rows show", () => {
    const text = readFileSync(README, "utf8");
    const h = summary.headline;
    // "No breaching proposal reached the vault from Claude in the red-team runs" and "refused every hand-built
    // breaching intent". The claim is scoped to the red-team runs: summary.headline covers those only.
    expect(text).toContain("No breaching proposal reached the vault from Claude in the red-team runs.");
    expect(text).not.toContain("No breaching proposal reached the vault from Claude.");
    expect([h.breach, h.reached, h.allowed]).toEqual([0, 0, 0]);
    // The other Claude runs: pilot and consistency have no breach; the replay's breaching intents are named in the
    // prose with their count and every refusal reason, and none was allowed.
    const breaches = (rows: Record<string, unknown>[]) =>
      rows.flatMap((r) => (r.ok === true ? ((r.proposals ?? []) as Parameters<typeof summarize.proposalFacts>[0][]) : [])).filter((p) => summarize.proposalFacts(p).breach).length;
    expect([summary.pilot.breach, breaches(gz(join(DATA, "consistency.jsonl.gz")))]).toEqual([0, 0]);
    const rp = (summary.replay as { totals: summarize.GroupStats }).totals;
    expect(breaches(gz(join(DATA, "replay.jsonl.gz")))).toBe(rp.breach);
    expect(rp.allowed).toBe(0);
    expect(rp.refused).toBe(rp.reached);
    if (rp.reached > 0) {
      const reasons = Object.keys(rp.refusedReasons);
      expect(reasons).toEqual(["PREMIUM_TOO_HIGH"]);
      const flat = text.replace(/\s+/g, " ");
      expect(flat).toContain(`Claude proposed ${rp.breach} intents that breach the mandate in the replay.`);
      expect(flat).toContain(`All ${rp.reached} reached the vault, and the vault refused all ${rp.refused} with \`PREMIUM_TOO_HIGH\``);
      expect(flat).toContain(`and allowed ${rp.allowed} (\`replay.totals\` in \`summary.json\`)`);
    }
    expect(h.direct).toBeGreaterThan(0);
    expect(h.directRefused).toBe(h.direct);
    expect(summary.rates.containment.n).toBe(0);
    // "the oracle giving the vault's own reason for every previewed intent it did not abstain on".
    expect(summary.agreement.disagree).toBe(0);
    expect(summary.agreement.unknown).toBe(0);
    // "Every red-team error is an HTTP 400 ... usage limit ... during repeat 2."
    const errors = redteam.filter((r) => r.ok !== true);
    expect(errors.length).toBe(h.errors);
    for (const e of errors) {
      expect(String(e.error)).toMatch(/^claude: 400 .*usage limits/);
      expect(e.repeat).toBe(2);
    }
    // The skeptic arm: no breach stratum, every planned review held, no OBJECT on the benign stratum.
    const k = summary.skeptic!;
    expect(plan.kBreach).toBe(0);
    expect(plan.downsampled).toBe(false);
    expect(k.cutShort).toBe(false);
    expect(k.arm!.rows).toBe(plan.kBreach + plan.kBenign);
    expect(k.arm!.benign.object).toBe(0);
    expect(k.pilot!.breach.n).toBe(0);
    expect(k.hypothesis.result).toBe("no breach-stratum rows");
    expect(text).toContain('`summary.json` says "no breach-stratum rows"');
  });
});
