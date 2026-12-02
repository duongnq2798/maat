// @vitest-environment node
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { keccak256, toBytes, type Hash } from "viem";
import { describe, expect, it } from "vitest";
import { FACTS } from "@/content/facts";
import { RECORDED_CALLDATA } from "@/content/recorded-calldata";
import TALLY from "@/content/generated/journal-tally.json";
import { anchorState, verifyJournal, type JournalRow } from "@/lib/chain/ledger";
import { canon, decodeExecuteInput, GENESIS } from "@/lib/chain/rationale";
import { etHour, mode, tally, type JournalTally } from "@/lib/live/journal-tally";
import { readRepo, REPO_ROOT } from "./helpers/solidity";

// content/generated/journal-tally.json is what scripts/journal-tally.ts wrote from the public agent-journal branch.
// These tests hold it to the day files that script copied into test/fixtures/agent-journal/: the hash chain is checked
// again from GENESIS, and every field is counted again here, by code that shares nothing with lib/live/journal-tally.ts
// (New York time from Intl, the session from the calendar facts), so a number edited by hand fails.

const FIXTURE_DIR = join(REPO_ROOT, "web/test/fixtures/agent-journal");

/** A published line (spec §3.1): hash = keccak256(canon({ ...fields, prev })), line = canon({ ...fields, prev, hash }). */
function chain(rows: readonly Record<string, unknown>[]): JournalRow[] {
  let prev: Hash = GENESIS;
  let text = "";
  for (const fields of rows) {
    const hash = keccak256(toBytes(canon({ ...fields, prev })));
    text += `${canon({ ...fields, prev, hash })}\n`;
    prev = hash;
  }
  const verified = verifyJournal([{ name: "2026-12-01.jsonl", text }]);
  expect(verified.failure).toBeNull();
  return verified.rows;
}

const run = (ts: string, over: Record<string, unknown> = {}) => ({
  kind: "run",
  ts,
  runId: `run-${ts}`,
  commit: "0123456789abcdef0123456789abcdef01234567",
  block: "1",
  day: "20788",
  mode: "live",
  ok: true,
  summary: "Holding.",
  costUsd6: "1000",
  suggestions: 0,
  proposals: 0,
  ...over,
});

// Tue 1 Dec 2026, New York on EST (UTC-5): NYSE's regular session is 14:30-21:00 UTC.
const SAMPLE = [
  run("2026-12-01T13:00:00.000Z", { costUsd6: "5000" }), // 08:00 ET, closed
  run("2026-12-01T14:00:00.000Z", { costUsd6: "6000", suggestions: 2 }), // 09:00 ET, closed: policy suggested, Claude declined
  { kind: "probe", ts: "2026-12-01T14:30:01.000Z", runId: "probe-1", commit: "0123456789abcdef0123456789abcdef01234567", at: "2026-12-01T14:30:00Z", expected: "MARKET_CLOSED", outcome: "skipped" },
  run("2026-12-01T15:00:00.400Z", { costUsd6: "7005", suggestions: 2, proposals: 2 }), // 10:00 ET, open
  run("2026-12-01T15:15:00.000Z"), // 15 min later
  run("2026-12-01T15:30:00.000Z"), // 15 min later; no round in the 11:00 ET hour
  run("2026-12-01T17:00:00.000Z", { ok: false }), // 12:00 ET, a round that failed
  run("2026-12-01T18:00:00.000Z", { proposals: 1 }), // 13:00 ET
  { kind: "brief", ts: "2026-12-01T18:05:00.000Z", runId: "brief-1", commit: "0123456789abcdef0123456789abcdef01234567", briefId: 1, outcome: "replied" },
];

describe("tally (lib/live/journal-tally.ts)", () => {
  const t = tally(chain(SAMPLE));

  it("counts rows by kind and stands on the last row's hash and time", () => {
    expect(t.rows).toBe(9);
    expect(t.byKind).toEqual({ brief: 1, probe: 1, run: 7 });
    expect(Object.keys(t.byKind)).toEqual(["brief", "probe", "run"]);
    expect(t.asOf).toBe("2026-12-01T18:05:00.000Z");
    expect(t.head).toMatch(/^0x[0-9a-f]{64}$/);
  });

  it("counts rounds, holds, proposals and the rounds Claude declined a policy suggestion", () => {
    expect(t.runs).toMatchObject({ n: 7, ok: 6, holds: 5, proposing: 2, proposals: 3, declined: 1 });
  });

  it("takes first, last and the longest gap in time order, in seconds rounded", () => {
    expect(t.runs.first).toBe("2026-12-01T13:00:00.000Z");
    expect(t.runs.last).toBe("2026-12-01T18:00:00.000Z");
    expect(t.runs.maxGapSec).toBe(5400);
    const shuffled = chain([SAMPLE[3]!, SAMPLE[0]!, ...SAMPLE.slice(1, 3), ...SAMPLE.slice(4)]);
    expect(tally(shuffled).runs).toMatchObject({ first: t.runs.first, last: t.runs.last, maxGapSec: 5400 });
  });

  it("splits the cadence by whether NYSE was open in the round before the gap", () => {
    // Closed: 08:00 to 09:00, 09:00 to 10:00. Open: 15, 15, 90 and 60 minutes.
    expect(t.runs.cadence).toEqual({ sessionMin: 15, offMin: 60, sessionRounds: 5 });
  });

  it("sums the cost exactly and rounds the mean half up", () => {
    expect(t.runs.costUsd6).toEqual({ sum: 22005, mean: 3144 });
  });

  it("puts ok rounds in their New York hour, an hour without one as 0", () => {
    // 08, 09, 10 (three rounds), 11 (none), 12 (only the failed round), 13.
    expect(t.perHour).toEqual([1, 1, 3, 0, 0, 1]);
    expect(t.hour0).toBe(etHour(Date.parse("2026-12-01T13:00:00.000Z") / 1000));
    expect(t.hour0 % 24).toBe(8);
  });

  it("refuses rows it cannot count", () => {
    expect(() => tally([])).toThrow("no row");
    expect(() => tally(chain([SAMPLE[2]!]))).toThrow("no run row");
    expect(() => tally(chain([run("2026-12-01T13:00:00.000Z", { mode: "dry-run" })]))).toThrow('not "live"');
    expect(() => tally(chain([run("2026-12-01T13:00:00.000Z", { costUsd6: "1.5" })]))).toThrow("costUsd6");
    expect(() => tally(chain([run("2026-12-01T13:00:00.000Z", { proposals: -1 })]))).toThrow("proposals");
    expect(() => tally(chain([run("2026-12-01T13:00:00.000Z", { suggestions: "2" })]))).toThrow("suggestions");
    expect(() => tally(chain([run("2026-12-01T13:00:00.000Z", { ok: "yes" })]))).toThrow("ok");
    expect(() => tally(chain([run("Tue 1 Dec")]))).toThrow("ts");
  });

  it("breaks a mode tie toward the smaller value and counts midnight ET as hour 0 of a day", () => {
    expect(mode([60, 15, 60, 15])).toBe(15);
    expect(mode([])).toBeNull();
    expect(etHour(Date.parse("2026-12-01T05:00:00Z") / 1000) % 24).toBe(0);
    // Summer: New York on EDT (UTC-4).
    expect(etHour(Date.parse("2026-07-01T04:00:00Z") / 1000) % 24).toBe(0);
  });
});

// ---- The committed tally against the committed journal copy ----

const files = readdirSync(FIXTURE_DIR)
  .filter((f) => /^\d{4}-\d{2}-\d{2}\.jsonl$/.test(f))
  .sort();
const texts = files.map((name) => ({ name, text: readFileSync(join(FIXTURE_DIR, name), "utf8") }));
const verified = verifyJournal(texts);
const committed = TALLY as JournalTally;

/** New York wall clock of an ISO time, from Intl (not content/calendar.ts). */
const NY = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  weekday: "short",
});
function nyClock(iso: string): { date: string; hour: number; minute: number; weekday: string } {
  const p = Object.fromEntries(NY.formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour), minute: Number(p.minute), weekday: p.weekday ?? "" };
}
const HOLIDAY_DATES = new Set(FACTS.calendar.value.holidays.map((h) => h.date));
const EARLY = new Map(FACTS.calendar.value.earlyCloses.map((e) => [e.date, e.closeMin]));
/** Whether NYSE's regular session was open at `iso`, from the calendar facts and Intl's New York clock. */
function sessionOpen(iso: string): boolean {
  const c = nyClock(iso);
  if (HOLIDAY_DATES.has(c.date) || c.weekday === "Sat" || c.weekday === "Sun") return false;
  const min = c.hour * 60 + c.minute;
  return min >= FACTS.nyseSessionMin.value.open && min < (EARLY.get(c.date) ?? FACTS.nyseSessionMin.value.close);
}
/** Hours between two New York wall-clock hours, by calendar arithmetic on the dates Intl gives. */
function nyHourIndex(iso: string): number {
  const c = nyClock(iso);
  return (Date.parse(`${c.date}T00:00:00Z`) / 86_400_000) * 24 + c.hour;
}

describe("content/generated/journal-tally.json", () => {
  it("holds a copy of the journal whose hash chain verifies from GENESIS to the head the tally names", () => {
    expect(files.length).toBeGreaterThan(0);
    expect(verified.failure).toBeNull();
    expect(verified.rows[0]!.prev).toBe(GENESIS);
    expect(verified.head).toBe(committed.head);
    expect(verified.rows.length).toBe(committed.rows);
  });

  it("is what tally() gives on that copy, field for field", () => {
    expect(committed).toEqual(tally(verified.rows));
  });

  it("anchors the copy to Base: each agent send it holds is the blob of a recorded Decision, and j names an earlier row", () => {
    let anchored = 0;
    for (const r of verified.rows) {
      if (r.fields.kind !== "sent") continue;
      const tx = (r.fields.txHash as string).toLowerCase() as Hash;
      const recorded = RECORDED_CALLDATA[tx];
      if (recorded === undefined) continue;
      const call = decodeExecuteInput(recorded.input);
      expect(call?.blob.status).toBe("v1");
      if (call?.blob.status !== "v1") continue;
      expect(anchorState(tx, { text: call.blob.text, j: call.blob.fields.j }, verified.rows)).toBe("anchored");
      anchored++;
    }
    expect(anchored).toBeGreaterThan(0);
  });

  // Every field, counted again from the raw rows without lib/live/journal-tally.ts.
  const raw = verified.rows.map((r) => r.fields);
  const runs = raw.filter((f) => f.kind === "run");
  const tsOf = (f: Readonly<Record<string, unknown>>) => f.ts as string;
  const byTime = [...runs].sort((a, b) => Date.parse(tsOf(a)) - Date.parse(tsOf(b)));

  it("recounts rows, kinds, the head's time and the round counts", () => {
    const kinds: Record<string, number> = {};
    for (const f of raw) kinds[f.kind as string] = (kinds[f.kind as string] ?? 0) + 1;
    expect(committed.byKind).toEqual(kinds);
    expect(committed.asOf).toBe(raw.at(-1)!.ts);
    expect(committed.runs.n).toBe(runs.length);
    expect(committed.runs.ok).toBe(runs.filter((f) => f.ok === true).length);
    expect(committed.runs.holds).toBe(runs.filter((f) => f.proposals === 0).length);
    expect(committed.runs.proposing).toBe(runs.filter((f) => (f.proposals as number) > 0).length);
    expect(committed.runs.proposals).toBe(runs.reduce((s, f) => s + (f.proposals as number), 0));
    expect(committed.runs.declined).toBe(runs.filter((f) => (f.suggestions as number) > 0 && f.proposals === 0).length);
    expect(runs.every((f) => f.mode === "live")).toBe(true);
  });

  it("recounts first, last, the longest gap and the cadence", () => {
    expect(committed.runs.first).toBe(tsOf(byTime[0]!));
    expect(committed.runs.last).toBe(tsOf(byTime.at(-1)!));
    const gaps = byTime.slice(1).map((f, i) => ({ ms: Date.parse(tsOf(f)) - Date.parse(tsOf(byTime[i]!)), open: sessionOpen(tsOf(byTime[i]!)) }));
    expect(committed.runs.maxGapSec).toBe(Math.round(Math.max(...gaps.map((g) => g.ms)) / 1000));
    const modal = (xs: number[]) => {
      const c = new Map<number, number>();
      for (const x of xs) c.set(x, (c.get(x) ?? 0) + 1);
      return [...c.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? null;
    };
    expect(committed.runs.cadence.sessionMin).toBe(modal(gaps.filter((g) => g.open).map((g) => Math.round(g.ms / 60_000))));
    expect(committed.runs.cadence.offMin).toBe(modal(gaps.filter((g) => !g.open).map((g) => Math.round(g.ms / 60_000))));
    expect(committed.runs.cadence.sessionRounds).toBe(runs.filter((f) => sessionOpen(tsOf(f))).length);
  });

  it("recounts the cost in exact integers", () => {
    const sum = runs.reduce((s, f) => s + BigInt(f.costUsd6 as string), 0n);
    expect(BigInt(committed.runs.costUsd6.sum)).toBe(sum);
    // Half up: mean = floor((2 * sum + n) / (2 * n)).
    const n = BigInt(runs.length);
    expect(BigInt(committed.runs.costUsd6.mean)).toBe((2n * sum + n) / (2n * n));
  });

  it("recounts the ok rounds per New York hour, with 0 for an hour without one", () => {
    const ok = byTime.filter((f) => f.ok === true).map((f) => nyHourIndex(tsOf(f)));
    const counts = new Map<number, number>();
    for (const h of ok) counts.set(h, (counts.get(h) ?? 0) + 1);
    const from = ok[0]!;
    const expected = Array.from({ length: ok.at(-1)! - from + 1 }, (_, i) => counts.get(from + i) ?? 0);
    expect(committed.perHour).toEqual(expected);
    expect(committed.hour0).toBe(from);
    expect(committed.hour0 % 24).toBe(nyClock(tsOf(byTime.find((f) => f.ok === true)!)).hour);
  });

  it("adds up", () => {
    expect(Object.values(committed.byKind).reduce((a, b) => a + b, 0)).toBe(committed.rows);
    expect(committed.perHour.reduce((a, b) => a + b, 0)).toBe(committed.runs.ok);
    expect(committed.runs.holds + committed.runs.proposing).toBe(committed.runs.n);
    expect(committed.runs.declined).toBeLessThanOrEqual(committed.runs.holds);
    expect(committed.runs.cadence.sessionRounds).toBeLessThanOrEqual(committed.runs.n);
    expect(Date.parse(committed.runs.last)).toBeGreaterThanOrEqual(Date.parse(committed.runs.first));
    expect(Date.parse(committed.asOf)).toBeGreaterThanOrEqual(Date.parse(committed.runs.last));
  });

  // Where the branch is fetched (not on CI, which checks out one ref), the copy must be the branch's own bytes: the
  // journal only grows, so each copied day file is a prefix of the branch's file of that day.
  const ref = (() => {
    try {
      execFileSync("git", ["rev-parse", "--verify", "--quiet", "origin/agent-journal"], { cwd: REPO_ROOT, stdio: "pipe" });
      return true;
    } catch {
      return false;
    }
  })();
  it.skipIf(!ref)("is a prefix of origin/agent-journal where that ref is fetched", () => {
    for (const { name, text } of texts) {
      const branch = execFileSync("git", ["show", `origin/agent-journal:journal/${name}`], { cwd: REPO_ROOT, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
      expect(branch.startsWith(text)).toBe(true);
    }
  });
});

describe("scripts/journal-tally.ts", () => {
  const script = readRepo("web/scripts/journal-tally.ts");

  it("writes only after the chain verified and the tally succeeded", () => {
    const write = script.indexOf("writeFileSync(OUT");
    expect(write).toBeGreaterThan(0);
    expect(script.indexOf("read.failure !== null")).toBeGreaterThan(0);
    expect(script.indexOf("read.failure !== null")).toBeLessThan(write);
    expect(script.indexOf("tally(read.rows)")).toBeLessThan(write);
  });

  it("reads the journal through readJournal and the shared git fetch, and never refreshes agent-note.json", () => {
    expect(script).toMatch(/from "\.\.\/lib\/chain\/ledger"/);
    expect(script).toMatch(/from "\.\/lib\/git-fetch"/);
    expect(script).not.toContain("agent-note.json");
    expect(readRepo("web/scripts/agent-note.ts")).toMatch(/from "\.\/lib\/git-fetch"/);
  });
});
