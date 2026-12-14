// @vitest-environment node
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { keccak256, toBytes, type Hash } from "viem";
import { describe, expect, it } from "vitest";
import { FACTS } from "@/content/facts";
import { PROOF_TEAM } from "@/content/proof-team";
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

const COMMIT = "0123456789abcdef0123456789abcdef01234567";
/** A `sent` row carrying only what the tally reads of it: the maat:v1 blob whose `k` names who wrote the intent. */
const sent = (ts: string, runId: string, blob: Record<string, unknown>) => ({ kind: "sent", ts, runId, commit: COMMIT, blob: `maat:v1:${canon(blob)}` });
const brief = (ts: string, briefId: number, from: string) => ({ kind: "brief", ts, runId: `brief-${briefId}`, commit: COMMIT, briefId, from, outcome: "replied" });

// Tue 1 Dec 2026, New York on EST (UTC-5): NYSE's regular session is 14:30-21:00 UTC.
const SAMPLE = [
  run("2026-12-01T13:00:00.000Z", { costUsd6: "5000" }), // 08:00 ET, closed
  run("2026-12-01T14:00:00.000Z", { costUsd6: "6000", suggestions: 2 }), // 09:00 ET, closed: policy suggested, Claude declined
  { kind: "probe", ts: "2026-12-01T14:30:01.000Z", runId: "probe-1", commit: "0123456789abcdef0123456789abcdef01234567", at: "2026-12-01T14:30:00Z", expected: "MARKET_CLOSED", outcome: "skipped" },
  run("2026-12-01T15:00:00.400Z", { costUsd6: "7005", suggestions: 2, proposals: 2 }), // 10:00 ET, open
  run("2026-12-01T15:15:00.000Z", { suggestions: 1 }), // 15 min later, open: policy suggested, Claude declined
  run("2026-12-01T15:30:00.000Z"), // 15 min later; no round in the 11:00 ET hour
  run("2026-12-01T17:00:00.000Z", { ok: false, suggestions: 2 }), // 12:00 ET, a round that failed: neither a hold nor a decline
  run("2026-12-01T18:00:00.000Z", { proposals: 1 }), // 13:00 ET
  sent("2026-12-01T18:00:30.000Z", "run-2026-12-01T18:00:00.000Z", { m: "claude", t: "Buy." }),
  sent("2026-12-01T18:01:00.000Z", "probe-2", { k: "probe", t: "PROBE v1, not a Claude proposal" }),
  sent("2026-12-01T18:02:00.000Z", "bill-1", { k: "bill", t: "Compute bill: 1.00 USD" }),
  brief("2026-12-01T18:04:00.000Z", 1, PROOF_TEAM[0]!.address), // the owner: team
  brief("2026-12-01T18:05:00.000Z", 2, `0x${"ab".repeat(20)}`), // a wallet not on the team list
];

describe("tally (lib/live/journal-tally.ts)", () => {
  const t = tally(chain(SAMPLE));

  it("counts rows by kind and stands on the last row's hash and time", () => {
    expect(t.rows).toBe(13);
    expect(t.byKind).toEqual({ brief: 2, probe: 1, run: 7, sent: 3 });
    expect(Object.keys(t.byKind)).toEqual(["brief", "probe", "run", "sent"]);
    expect(t.asOf).toBe("2026-12-01T18:05:00.000Z");
    expect(t.head).toMatch(/^0x[0-9a-f]{64}$/);
  });

  it("counts holds, proposals and declines over the ok rounds only, a failed round apart", () => {
    expect(t.runs).toMatchObject({ n: 7, ok: 6, failed: 1, holds: 4, proposing: 2, proposals: 3 });
    expect(t.runs.holds + t.runs.proposing).toBe(t.runs.ok);
  });

  it("splits the declines by whether NYSE was open at the round, and never sums them", () => {
    expect(t.runs.declined).toEqual({ session: 1, closed: 1 });
  });

  it("names who wrote each send and who sent each brief", () => {
    expect(t.sent).toEqual({ round: 1, probe: 1, bill: 1 });
    expect(t.briefs).toEqual({ team: 1, unlisted: 1 });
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

  it("lists every round in time order as [tsSec, proposed, declinedClosed], a failed round as neither", () => {
    const sec = (iso: string) => Math.floor(Date.parse(iso) / 1000);
    expect(t.rounds).toEqual([
      [sec("2026-12-01T13:00:00.000Z"), 0, 0],
      [sec("2026-12-01T14:00:00.000Z"), 0, 1], // closed: the policy suggested, Claude waited
      [sec("2026-12-01T15:00:00.000Z"), 2, 0], // the .400 s are floored
      [sec("2026-12-01T15:15:00.000Z"), 0, 0], // a decline in session is not a closed decline
      [sec("2026-12-01T15:30:00.000Z"), 0, 0],
      [sec("2026-12-01T17:00:00.000Z"), 0, 0], // failed: its suggestions are not a decline
      [sec("2026-12-01T18:00:00.000Z"), 1, 0],
    ]);
    const shuffled = chain([SAMPLE[3]!, SAMPLE[0]!, ...SAMPLE.slice(1, 3), ...SAMPLE.slice(4)]);
    expect(tally(shuffled).rounds).toEqual(t.rounds);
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
    const r = run("2026-12-01T13:00:00.000Z");
    expect(() => tally(chain([r, { kind: "sent", ts: r.ts, runId: r.runId, commit: COMMIT }]))).toThrow("without a maat:v1 blob");
    expect(() => tally(chain([r, sent(r.ts, r.runId, { k: "gift" })]))).toThrow("blob k");
    expect(() => tally(chain([r, brief(r.ts, 1, "the owner")]))).toThrow("not an address");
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
// JSON imports widen the round tuples to number[][]; the tests below check their shape.
const committed = TALLY as unknown as JournalTally;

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

  // The Base anchor pins the copy up to the `j` of the last send in RECORDED_CALLDATA: at this writing Decision 8
  // (0x62a15360...), whose j is row 122. Rows after it are held to Base only by the prefix test below, which CI runs
  // (the web job fetches origin/agent-journal).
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
    const ok = runs.filter((f) => f.ok === true);
    expect(committed.runs.ok).toBe(ok.length);
    expect(committed.runs.failed).toBe(runs.filter((f) => f.ok === false).length);
    expect(committed.runs.holds).toBe(ok.filter((f) => f.proposals === 0).length);
    expect(committed.runs.proposing).toBe(ok.filter((f) => (f.proposals as number) > 0).length);
    expect(committed.runs.proposals).toBe(ok.reduce((s, f) => s + (f.proposals as number), 0));
    const declined = ok.filter((f) => (f.suggestions as number) > 0 && f.proposals === 0);
    expect(committed.runs.declined).toEqual({
      session: declined.filter((f) => sessionOpen(tsOf(f))).length,
      closed: declined.filter((f) => !sessionOpen(tsOf(f))).length,
    });
    expect(runs.every((f) => f.mode === "live")).toBe(true);
  });

  it("recounts the sends by the k of their blob and the briefs by the team list", () => {
    const k = (f: Readonly<Record<string, unknown>>) => (JSON.parse((f.blob as string).replace(/^maat:v1:/, "")) as { k?: string }).k ?? "round";
    const sends = raw.filter((f) => f.kind === "sent").map(k);
    expect(committed.sent).toEqual({ round: sends.filter((x) => x === "round").length, probe: sends.filter((x) => x === "probe").length, bill: sends.filter((x) => x === "bill").length });
    const team = new Set(PROOF_TEAM.map((w) => w.address.toLowerCase()));
    const briefs = raw.filter((f) => f.kind === "brief");
    const fromTeam = briefs.filter((f) => team.has((f.from as string).toLowerCase())).length;
    expect(committed.briefs).toEqual({ team: fromTeam, unlisted: briefs.length - fromTeam });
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

  it("lists each round once, sorted by tsSec, recounted from the raw rows", () => {
    const rounds = committed.rounds;
    expect(rounds.length).toBe(committed.runs.n);
    for (let i = 1; i < rounds.length; i++) expect(rounds[i]![0]).toBeGreaterThanOrEqual(rounds[i - 1]![0]);
    expect(rounds).toEqual(
      byTime.map((f) => {
        const ok = f.ok === true;
        const proposed = ok ? (f.proposals as number) : 0;
        const closedDecline = ok && (f.suggestions as number) > 0 && f.proposals === 0 && !sessionOpen(tsOf(f));
        return [Math.floor(Date.parse(tsOf(f)) / 1000), proposed, closedDecline ? 1 : 0];
      }),
    );
    expect(rounds.filter((r) => r[1] > 0).length).toBe(committed.runs.proposing);
    expect(rounds.reduce((s, r) => s + r[1], 0)).toBe(committed.runs.proposals);
    expect(rounds.filter((r) => r[1] === 0).length).toBe(committed.runs.holds + committed.runs.failed);
    expect(rounds.reduce((s, r) => s + r[2], 0)).toBe(committed.runs.declined.closed);
    expect(rounds.every((r) => r[2] === 0 || r[1] === 0)).toBe(true);
    expect(rounds[0]![0]).toBe(Math.floor(Date.parse(committed.runs.first) / 1000));
    expect(rounds.at(-1)![0]).toBe(Math.floor(Date.parse(committed.runs.last) / 1000));
  });

  it("sums per New York day to the totals: looks to runs.n, proposing rounds, proposals and closed declines", () => {
    const days = new Map<string, { looks: number; proposing: number; proposals: number; closed: number }>();
    for (const [tsSec, proposed, closed] of committed.rounds) {
      const day = nyClock(new Date(tsSec * 1000).toISOString()).date;
      const d = days.get(day) ?? { looks: 0, proposing: 0, proposals: 0, closed: 0 };
      d.looks += 1;
      d.proposing += proposed > 0 ? 1 : 0;
      d.proposals += proposed;
      d.closed += closed;
      days.set(day, d);
    }
    const sum = (k: "looks" | "proposing" | "proposals" | "closed") => [...days.values()].reduce((s, d) => s + d[k], 0);
    expect(sum("looks")).toBe(committed.runs.n);
    expect(sum("proposing")).toBe(committed.runs.proposing);
    expect(sum("proposals")).toBe(committed.runs.proposals);
    expect(sum("closed")).toBe(committed.runs.declined.closed);
    // C1 draws one row per New York day from the first round's day to the asOf day; no day in between is missing a look.
    const keys = [...days.keys()];
    expect(keys).toEqual([...keys].sort());
    expect(keys[0]).toBe(nyClock(committed.runs.first).date);
    expect(keys.at(-1)).toBe(nyClock(committed.asOf).date);
    const span = (Date.parse(`${keys.at(-1)}T00:00:00Z`) - Date.parse(`${keys[0]}T00:00:00Z`)) / 86_400_000 + 1;
    expect(keys.length).toBe(span);
  });

  // L4 dates its ring note to Thanksgiving night only while this holds; a refresh that breaks it moves L4 to the
  // undated line ("{n} times while the market was closed") and this test with it.
  it("puts every closed decline outside the session, on Thanksgiving night: Thu 26 Nov 20:00 ET to the Fri 27 Nov 09:30 open", () => {
    const closed = committed.rounds.filter((r) => r[2] === 1).map((r) => new Date(r[0] * 1000).toISOString());
    expect(closed.length).toBe(committed.runs.declined.closed);
    for (const iso of closed) {
      expect(sessionOpen(iso)).toBe(false);
      const c = nyClock(iso);
      const min = c.hour * 60 + c.minute;
      const night = (c.date === "2026-11-26" && min >= 20 * 60) || (c.date === "2026-11-27" && min < FACTS.nyseSessionMin.value.open);
      expect(night, iso).toBe(true);
    }
  });

  it("adds up", () => {
    expect(Object.values(committed.byKind).reduce((a, b) => a + b, 0)).toBe(committed.rows);
    expect(committed.perHour.reduce((a, b) => a + b, 0)).toBe(committed.runs.ok);
    expect(committed.runs.holds + committed.runs.proposing).toBe(committed.runs.ok);
    expect(committed.runs.ok + committed.runs.failed).toBe(committed.runs.n);
    expect(committed.runs.declined.session + committed.runs.declined.closed).toBeLessThanOrEqual(committed.runs.holds);
    expect(committed.sent.round + committed.sent.probe + committed.sent.bill).toBe(committed.byKind.sent ?? 0);
    expect(committed.briefs.team + committed.briefs.unlisted).toBe(committed.byKind.brief ?? 0);
    expect(committed.runs.cadence.sessionRounds).toBeLessThanOrEqual(committed.runs.n);
    expect(Date.parse(committed.runs.last)).toBeGreaterThanOrEqual(Date.parse(committed.runs.first));
    expect(Date.parse(committed.asOf)).toBeGreaterThanOrEqual(Date.parse(committed.runs.last));
  });

  // Where the branch is fetched, the copy must be the branch's own bytes: the journal only grows, so each copied day
  // file is a prefix of the branch's file of that day. The web job of CI fetches the branch, so there it must run.
  const ref = (() => {
    try {
      execFileSync("git", ["rev-parse", "--verify", "--quiet", "origin/agent-journal"], { cwd: REPO_ROOT, stdio: "pipe" });
      return true;
    } catch {
      return false;
    }
  })();
  it.skipIf(!ref && process.env.CI !== "true")("is a prefix of origin/agent-journal where that ref is fetched, always on CI", () => {
    expect(ref, "CI must fetch origin/agent-journal before the unit tests").toBe(true);
    for (const { name, text } of texts) {
      const branch = execFileSync("git", ["show", `origin/agent-journal:journal/${name}`], { cwd: REPO_ROOT, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
      expect(branch.startsWith(text)).toBe(true);
    }
    // One git show per day file: past two weeks of files these spawns outlast the default 5 s on a loaded runner.
  }, 30_000);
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

  it("is checked against the branch on CI: the web job fetches origin/agent-journal before the unit tests", () => {
    const ci = readRepo(".github/workflows/ci.yml");
    const fetch = ci.indexOf("refs/heads/agent-journal:refs/remotes/origin/agent-journal");
    expect(fetch).toBeGreaterThan(ci.indexOf("\n  web:"));
    expect(fetch).toBeLessThan(ci.indexOf("web-unit.json"));
  });
});
