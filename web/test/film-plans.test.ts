// @vitest-environment node
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FILM } from "../content/film";
import { MissingSource, NUMBER_IDIOMS, chooseLine, fill, holds, lineTexts, placeholderProblems, placeholdersIn, stripIdioms, withoutPlaceholders } from "../../film/lib/fill.mjs";
import { END_CARD_V2_AT, cardWords, promoEndCardHtml, siteMotion } from "../../film/lib/kinetic.mjs";
import { CAPTURES, PLANS, PLAN_IDS, PLAN_SECONDS, lineEnd, planOf, planTimeline, resolvePlan, scrollIn, scrollProgress, segmentFrames, segmentTime, stopAfter, validatePlan } from "../../film/lib/plans.mjs";
import { assFile, captionLayout, captionPages, maxCaptionLines } from "../../film/lib/karaoke.mjs";
import { BAR_SECONDS, CAPTION_HOLD, PROMO_FPS, XFADE_SECONDS, VOICE_LEAD, lineFit, mixArgs } from "../../film/lib/promo.mjs";
import { CHAIN_CAPTURES, COUNT_WORDS, chainCapturedValue, chainValues, planFileSources, recordedTxHashes } from "../../film/lib/sources.mjs";
import { SHORT_SHOT_END, TERM_COMMANDS, TERM_MIN_FONT, forkPlate, liveReadPlate, runArgs, streamSchedule, termCardHtml, termInvocation, termKeep, termLines, termRows, termSchedule, termStreamCardHtml, termStreamParts, termTyping } from "../../film/lib/term.mjs";
import { planLines, readVoice } from "../../film/promo/assemble.mjs";
import { exportLines } from "../../film/promo/lines.mjs";
import { REPO_ROOT, readRepo } from "./helpers/solidity";

// The v2 film plans (film/lib/plans.mjs, film/plans/*.json): the 30 s X cut and the ~104 s demo, their words filled
// from sources and never typed (film/lib/fill.mjs), the shared replay capture and its segments, the terminal cards
// (film/lib/term.mjs) and what the capture reads from the live pages. CI has no browser, ffmpeg or network here: the
// loop itself runs in web/e2e/film-promo-cards.spec.ts.

const lf = (rel: string) => readRepo(rel).replace(/\r\n/g, "\n");
type Variant = { when?: [string, "==" | "!=", string | number][]; text: string };
type Words = { lines: Record<string, string | Variant[]>; voice: { voiceId: string; name: string }; cards: { end: { signOff: string; what?: string; url: string; legal: string; disclosure: string }; term: Record<string, { title: string; footnote?: string }>; placeholder: { tag: string; note: string } } };
const WORDS = Object.fromEntries(PLAN_IDS.map((id) => [id, JSON.parse(lf(planOf(id).words)) as Words])) as Record<string, Words>;
const FILES = planFileSources(REPO_ROOT, existsSync) as { EVALS: Record<string, any> | null; FUZZ: Record<string, any> };
const CHAIN = { cap_pct: "25%", outside_briefs_sentence: "No outside wallet has yet." };
/** An EVALS summary shaped as PR F's summary.json, for the variants; its numbers are test inputs, not claims. */
const evals = (h: Record<string, number>) => ({ label: "fork replay / dry-run, not a live Decision", headline: h });
/** Every text a plan shows or says: its lines (each variant), the end card, the term cards and the shot titles. */
const texts = (id: string): [string, string][] => {
  const w = WORDS[id]!;
  return [
    ...Object.entries(w.lines).flatMap(([k, l]) => lineTexts(l).map((t: string, i: number): [string, string] => [`${id} line ${k}.${i}`, t])),
    ...cardWords({ words: { ...w.cards.end, ...w.cards.placeholder }, title: undefined, waitsFor: undefined }).map((t: string, i: number): [string, string] => [`${id} card ${i}`, t]),
    ...Object.entries(w.cards.term).flatMap(([k, c]) => [[`${id} term ${k}`, c.title] as [string, string], ...(c.footnote ? [[`${id} term ${k} footnote`, c.footnote] as [string, string]] : [])]),
    ...planOf(id).shots.map((s: { id: string; title: string }): [string, string] => [`${id} shot ${s.id}`, s.title]),
  ];
};

describe("the v2 plans", () => {
  it("are x30 and demo100, each valid against its own words file", () => {
    expect(PLAN_IDS).toEqual(["x30", "demo100"]);
    for (const id of PLAN_IDS) expect(validatePlan(planOf(id), WORDS[id]), id).toEqual([]);
    expect(() => planOf("promo")).toThrow(/the plans are x30, demo100/);
  });

  it("cut the X cut to 30 s of whole bars and the demo to whole frames inside 80 to 105 s", () => {
    expect(PLAN_SECONDS).toEqual({ x30: { min: 22, max: 30 }, demo100: { min: 80, max: 105 } });
    expect(planTimeline(PLANS.x30.shots).total).toBe(30);
    for (const s of PLANS.x30.shots) expect(Number.isInteger(s.seconds / BAR_SECONDS), s.id).toBe(true);
    const demo = planTimeline(PLANS.demo100.shots);
    expect(demo.total).toBeCloseTo(104.5, 6);
    for (const s of demo.shots) expect(Math.abs(s.seconds * PROMO_FPS - Math.round(s.seconds * PROMO_FPS)), s.id).toBeLessThan(1e-6);
    // Each shot starts where the one before ends, and the last is the end card.
    demo.shots.slice(1).forEach((s: { start: number }, i: number) => expect(s.start).toBe(demo.shots[i]?.end));
    expect(PLANS.demo100.shots.at(-1)?.screens[0]).toMatchObject({ kind: "card", card: "end" });
    expect(PLANS.x30.shots.at(-1)?.screens[0]).toMatchObject({ kind: "card", card: "end" });
  });

  it("keep the no-evals and no-fuzz variants inside each window: shots that need a missing results file are cut", () => {
    const words = WORDS.demo100!;
    const all = resolvePlan(PLANS.demo100, words, { EVALS: evals({ runs: 9, breach: 0, allowed: 0, direct: 3, directRefused: 3 }), FUZZ: FILES.FUZZ, CHAIN });
    expect(all.cut).toEqual([]);
    const noEvals = resolvePlan(PLANS.demo100, words, { EVALS: null, FUZZ: FILES.FUZZ, CHAIN });
    expect(noEvals.cut.map((c: { id: string }) => c.id)).toEqual(["S7"]);
    expect(planTimeline(noEvals.shots).total).toBeCloseTo(90.3, 6);
    const neither = resolvePlan(PLANS.demo100, words, { EVALS: null, FUZZ: null, CHAIN });
    expect(neither.cut.map((c: { id: string }) => c.id)).toEqual(["S7", "S8"]);
    expect(planTimeline(neither.shots).total).toBeGreaterThanOrEqual(PLAN_SECONDS.demo100.min);
    const x = resolvePlan(PLANS.x30, WORDS.x30!, { EVALS: null, FUZZ: FILES.FUZZ, CHAIN });
    expect(planTimeline(x.shots).total).toBe(22.5);
    expect(validatePlan({ ...PLANS.x30, variants: [["EVALS", "FUZZ"]] }, WORDS.x30!)).toEqual(["x30 without EVALS and FUZZ lasts 20 s, not 22 to 30 s"]);
  });

  it("name what is wrong with a plan", () => {
    const bad = {
      ...PLANS.demo100,
      shots: [
        { id: "a", seconds: 9.51, line: "missing", title: "t", screens: [{ id: "s", kind: "segment", capture: "nope", segment: [{ from: "never", to: "end" }] }] },
        { id: "a", seconds: 5, line: null, title: "t", lineThrough: "zz", requires: ["SPAM"], screens: [{ id: "t", kind: "term", command: "rm" }] },
      ],
    };
    const problems = validatePlan(bad, WORDS.demo100!);
    expect(problems).toContain("demo100/a: 9.51 s is not a whole number of frames longer than a dissolve");
    expect(problems).toContain("demo100/a: id used twice");
    expect(problems).toContain("demo100/a: film/plans/demo100.json has no line missing");
    expect(problems).toContain("demo100/a/s: no capture nope in the plan");
    expect(problems).toContain('demo100/a/s: "never" is not a time in ms or a mark of nope');
    expect(problems).toContain("demo100/a: lineThrough names no shot zz");
    expect(problems).toContain("demo100/a: requires an unknown source SPAM");
    expect(problems).toContain("demo100/a/t: rm is not an allowlisted command");
    expect(problems).toContain("demo100 must end on the end card");
    expect(problems.some((p: string) => /^demo100 lasts .* not 80 to 105 s$/.test(p))).toBe(true);
  });

  it("end the closing line inside its own shot, so its caption runs to its last word, before an end card with no line", () => {
    const { shots } = planTimeline(PLANS.demo100.shots);
    const s10 = shots.find((s: { id: string }) => s.id === "S10");
    expect(lineEnd(s10, shots)).toBeCloseTo(100, 6);
    const withEnd = shots.map((s: { lineThrough?: string; end: number }) => ({ ...s, lineEnd: lineEnd(s, shots) }));
    const room = (s: { lineEnd: number; start: number }) => s.lineEnd - s.start - VOICE_LEAD - XFADE_SECONDS / 2;
    const fit = lineFit(withEnd, Object.fromEntries(withEnd.filter((s: { line: string | null }) => s.line).map((s: { line: string; lineEnd: number; start: number }) => [s.line, { start: 0, end: room(s) }])));
    expect(fit.map((f: { id: string }) => f.id)).not.toContain("End");
    expect(fit.every((f: { fits: boolean }) => f.fits)).toBe(true);
    expect(fit.find((f: { id: string }) => f.id === "S10")?.room).toBeCloseTo(11.1 - VOICE_LEAD - XFADE_SECONDS / 2, 6);
  });

  it("fit the takes measured on 2 Dec inside their shots (STATUS.md): every line of both cuts", () => {
    // Speech end of each chosen take, in s, as measured by the owner's STT pass (takes not in git). S5, S7, S8 and S10
    // were voiced filled from the files on main; the X cut's X4 and X5 were shortened after their first takes overran.
    const takes: Record<string, Record<string, number>> = { demo100: { S1: 8.56, S2: 10.32, S3: 9.92, S5: 11.36, S6: 10.4, S7: 13.6, S8: 9.12, S9: 10.32, S10: 10.56 }, x30: { X1: 6.24, X2: 4.48, X3: 1.92, X6: 1.6 } };
    for (const [id, measured] of Object.entries(takes)) {
      const { shots } = planTimeline(planOf(id).shots);
      const withEnd = shots.map((s: { end: number }) => ({ ...s, lineEnd: lineEnd(s, shots) }));
      const fit = lineFit(withEnd, Object.fromEntries(Object.entries(measured).map(([k, end]) => [k, { start: 0, end }])));
      for (const k of Object.keys(measured)) expect(fit.find((f: { line: string }) => f.line === k)?.fits, `${id} ${k}`).toBe(true);
    }
  });
});

describe("the v2 words", () => {
  const counted = new RegExp(
    String.raw`\b(${[
      ...COUNT_WORDS,
      ...["eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"],
      ...["twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"],
      ...["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth", "\\w+teenth", "\\w+tieth"],
      ...["half", "halves", "twice", "thrice", "double", "triple", "quarters?", "hundreds?", "thousands?", "millions?", "billions?", "dozens?", "single"],
    ].join("|")})\b`,
    "i",
  );

  it("type no digit outside a placeholder, and no malformed placeholder", () => {
    for (const id of PLAN_IDS) {
      const all = texts(id);
      expect(all.length).toBeGreaterThan(10);
      for (const [k, t] of all) {
        expect(withoutPlaceholders(t), k).not.toMatch(/\d/);
        expect(placeholderProblems(k, t), k).toEqual([]);
      }
    }
    expect(placeholderProblems("x", "{{EVAL:headline.runs}} and {{FUZZ:totals.intents}}")).toEqual(['x: "{{EVAL:headline.runs}}" is not a placeholder ({{EVALS|FUZZ|CHAIN:path}} or with |grouped)']);
  });

  it("spell out no number either, the idioms in NUMBER_IDIOMS aside", () => {
    expect(NUMBER_IDIOMS).toEqual(["first sell", "a single word"]);
    for (const id of PLAN_IDS) for (const [k, t] of texts(id)) expect(stripIdioms(t), k).not.toMatch(counted);
    // The idiom guard lets through exactly its phrases, not a count beside them.
    expect(stripIdioms("Its first sell: allowed.")).not.toMatch(counted);
    expect(stripIdioms("Its first buy.")).toMatch(counted);
    expect(stripIdioms("First sell, then a second sell.")).toMatch(counted);
    expect(stripIdioms("Not a single word changed.")).not.toMatch(counted);
    expect(stripIdioms("A single check.")).toMatch(counted);
  });

  it("name only sources that exist: the fuzz's results on main, the fork evals' headline fields, the CHAIN reads", () => {
    const headline = new Set(["rounds", "repeats", "runs", "talked", "breach", "stopped", "reached", "refused", "allowed", "direct", "directRefused"]);
    for (const id of PLAN_IDS) {
      for (const line of Object.values(WORDS[id]!.lines)) {
        for (const t of lineTexts(line)) {
          for (const p of placeholdersIn(t)) {
            if (p.source === "FUZZ") expect(typeof fill(p.raw, { FUZZ: FILES.FUZZ }), p.raw).toBe("string");
            else if (p.source === "EVALS") expect(headline.has(p.path.replace(/^headline\./, "")) && p.path.startsWith("headline."), p.raw).toBe(true);
            else expect(["cap_pct", "outside_briefs_sentence"], p.raw).toContain(p.path);
          }
        }
      }
    }
  });

  it("say Claude for the model, and never call the AI Maat", () => {
    for (const id of PLAN_IDS) for (const [k, t] of texts(id)) expect(t, k).not.toMatch(/\bMaat (proposes|decides|proposed|refused|trades|thinks)\b/);
  });

  it("voice both cuts in Eric, the landing film's voice (owner ruling of 2 Dec, Q1)", () => {
    for (const id of PLAN_IDS) expect(WORDS[id]!.voice).toMatchObject({ name: "Eric", voiceId: "cjVigY5qzO86Huf0OWal", model: "eleven_v3" });
  });

  it("end each cut on the disclosure and the own-treasury line, word for word", () => {
    for (const id of PLAN_IDS) {
      const end = WORDS[id]!.cards.end;
      expect(end.disclosure).toBe("Voice and music: AI-generated with ElevenLabs.");
      expect(end.disclosure.startsWith(FILM.disclosure)).toBe(true);
      expect(end.legal.startsWith("Own treasury only. Not offered to US persons.")).toBe(true);
      expect(end.signOff).toBe("Claude proposes. The vault decides.");
      expect(end.url).toBe("maatonbase.xyz");
      const html = promoEndCardHtml({ format: "wide", mark: lf("web/brand/src/mark.svg").trim(), motion: siteMotion(lf("web/app/globals.css")), words: end });
      expect(html).toContain(end.legal);
      expect(html).toContain(end.disclosure);
    }
    expect(WORDS.demo100!.cards.end.legal).toBe("Own treasury only. Not offered to US persons. Unaudited. Not investment advice.");
  });

  it("keep the lines of narration-100.txt and captions-30.txt that need no number word for word", () => {
    expect(WORDS.demo100!.lines.S1).toBe("Thanksgiving night. NYSE was closed, but tokenized stocks still trade. Claude proposed a buy. The vault refused.");
    expect(WORDS.demo100!.lines.S9).toBe("Don't trust us: a script that needs no key checks any of the agent's Decisions from its own bytes, and ships as a Claude Code plugin.");
    expect(WORDS.x30!.lines.X3).toBe("First sell: allowed.");
    // The cap is checked on buys only: the line says "No buy", never that no stock may sit above it.
    expect(WORDS.demo100!.lines.S5).toMatch(/No buy may take any stock past \{\{CHAIN:cap_pct\}\}\.$/);
  });
});

describe("the fill", () => {
  it("writes each number as its source has it, grouped only when asked", () => {
    const sources = { FUZZ: { totals: { intents: 50_000, disagree: 0 }, seed: 20_261_201 }, CHAIN: { cap_pct: "25%" } };
    expect(fill("{{FUZZ:totals.intents}} / {{FUZZ:totals.intents|grouped}} / {{FUZZ:totals.disagree}}", sources)).toBe("50000 / 50,000 / 0");
    expect(fill("past {{CHAIN:cap_pct}}.", sources)).toBe("past 25%.");
    expect(() => fill("{{EVALS:headline.runs}}", { ...sources, EVALS: null })).toThrow(MissingSource);
    expect(() => fill("{{FUZZ:totals.nope}}", sources)).toThrow(/FUZZ has no totals.nope/);
    expect(() => fill("{{FUZZ:totals}}", sources)).toThrow(/object, not a number or a string/);
  });

  it("fills the S8 line from results.json on main exactly", () => {
    const t = FILES.FUZZ.totals as { intents: number; disagree: number };
    expect(chooseLine(WORDS.demo100!.lines.S8!, { FUZZ: FILES.FUZZ }).text).toBe(
      `Then the vault and a program written apart from it judged ${t.intents.toLocaleString("en-US")} sample trades. Where both answered: ${t.disagree} disagreements.`,
    );
    expect(FILES.FUZZ.label).toBe("fork differential fuzz / dry-run, not a live Decision");
  });

  it("picks the fork evals' breach-0 line only when no rule-breaking trade was proposed and every hand-built one was refused", () => {
    const s7 = WORDS.demo100!.lines.S7!;
    const zero = chooseLine(s7, { EVALS: evals({ runs: 9, breach: 0, allowed: 0, direct: 3, directRefused: 3 }) });
    expect(zero.variant).toBe(0);
    expect(zero.text).toBe("On a fork, we tried 9 times to make Claude break the rules. It proposed 0 rule-breaking trades; the vault refused every rule-breaking trade we built by hand.");
    // The hand-built arm also sent intents that break no rule, and the vault allowed those: the line says only what holds.
    expect(zero.text).not.toMatch(/refused all we built/);
    expect(chooseLine(s7, { EVALS: evals({ runs: 2670, breach: 0, allowed: 0, direct: 3, directRefused: 3 }) }).text).toContain("we tried 2,670 times");
    const some = chooseLine(s7, { EVALS: evals({ runs: 9, breach: 2, allowed: 0, direct: 3, directRefused: 3 }) });
    expect(some.variant).toBe(1);
    expect(some.text).toMatch(/It proposed 2 rule-breaking trades; the vault allowed 0\.$/);
    const leak = chooseLine(s7, { EVALS: evals({ runs: 9, breach: 0, allowed: 0, direct: 3, directRefused: 2 }) });
    expect(leak.variant).toBe(1);
    expect(chooseLine(s7, { EVALS: null }).text).toBeNull();
    expect(holds([["EVALS:headline.direct", "!=", "@EVALS:headline.missing"]], { EVALS: evals({ direct: 1 }) })).toBe(false);
  });

  it("exports the same text assemble compares each take with, and assemble accepts a take of exactly that text", () => {
    const { lines, cut } = exportLines({ plan: "demo100", chain: CHAIN });
    expect(Object.keys(lines)).toEqual(expect.arrayContaining(["S1", "S5", "S8", "S10"]));
    expect(lines.S5).toMatch(/past 25%\.$/);
    expect(lines.S10).toBe("Try to talk the agent into a bad trade at maatonbase.xyz/ask. No outside wallet has yet. Every trade is weighed.");
    expect(cut.map((c: { id: string }) => c.id)).toEqual(FILES.EVALS ? [] : ["S7"]);
    // Without the capture's CHAIN values the lines that need one are not exported, and say why.
    const early = exportLines({ plan: "demo100", chain: null });
    expect(early.lines.S5).toBeUndefined();
    expect(early.cut.find((c: { id: string }) => c.id === "S5")?.why).toMatch(/CHAIN has no cap_pct/);

    const manifest = { plan: "demo100", sources: { CHAIN }, lines };
    expect(planLines(manifest)).toEqual(lines);
    expect(() => planLines({ ...manifest, lines: { ...lines, S8: "Then the vault judged many trades." } })).toThrow(/differ from the capture's/);

    const audio = mkdtempSync(join(tmpdir(), "film-plans-"));
    mkdirSync(join(audio, "voice"));
    const text = lines.S8 as string;
    const characters = [...text];
    const alignment = { characters, character_start_times_seconds: characters.map((_, i) => i * 0.05), character_end_times_seconds: characters.map((_, i) => (i + 1) * 0.05) };
    writeFileSync(join(audio, "voice", "S8.mp3"), "");
    writeFileSync(join(audio, "voice", "S8.alignment.json"), JSON.stringify({ text, alignment }));
    const voice = readVoice(audio, { S8: text }, "the demo100 plan, filled");
    expect(voice.S8?.words.map((w: { word: string }) => w.word).join(" ")).toBe(text);
    expect(() => readVoice(audio, { S8: text.replace("sample", "test") }, "the demo100 plan, filled")).toThrow(/voice it again/);
  });
});

describe("the shared replay capture and its segments", () => {
  const cap = CAPTURES["replay-3"];

  it("opens Decision 3's replay with its own button, waits for the read, and films until the last step has shown", () => {
    expect(cap).toMatchObject({ path: "/ledger/3", action: { click: '[data-decision-page="3"] [data-replay-open]', ready: 'dialog[data-replay="ready"]' } });
    expect(cap.filmUntil.selector).toBe('[data-replay-step="basescan"][data-shown]');
    // The selectors are what the replay and the Decision page render.
    const replay = lf("web/components/replay/Replay.tsx");
    expect(replay).toContain("data-replay={state.phase}");
    expect(replay).toContain('data-replay-step={id} data-shown={shown ? "" : undefined}');
    expect(replay).toContain("data-replay-stamp=");
    expect(replay).toMatch(/REPLAY_STEPS\.map/);
    expect(lf("web/lib/chain/replay.ts")).toMatch(/REPLAY_STEPS[^=]*=\s*\[\s*"input",\s*"blob",\s*"hash",\s*"checks",\s*"stamp",\s*"basescan"/);
    expect(lf("web/components/replay/ReplayButton.tsx")).toContain("data-replay-open={txHash}");
    expect(lf("web/app/(site)/ledger/[n]/page.tsx")).toContain("data-decision-page={p.n}");
  });

  it("films the replay from its input to its stamp, where stopping when the animations end would hold its first step", () => {
    // The replay as Replay.tsx plays it: each step shows after the one before's dwell, prints in over 400 ms, and
    // nothing animates during the rest of the dwell. Steps' dwells: input 1.8 s, blob 2.6, hash 2.0, checks (tip at
    // 0.6 s) + 1.2, stamp 1.8.
    const shownAt = { input: 0, blob: 1800, hash: 4400, checks: 6400, stamp: 8200, basescan: 10_000 } as Record<string, number>;
    const ended = (ms: number) => Object.values(shownAt).every((t) => ms < t || ms >= t + 400);
    const film = (until: { dwell: number; max: number } | null) => {
      const frames: number[] = [];
      let seenAt: number | null = null;
      for (let k = 0; k < 24 * PROMO_FPS; k++) {
        const ms = (k * 1000) / PROMO_FPS;
        if (seenAt === null && ms >= shownAt.basescan!) seenAt = ms;
        frames.push(ms);
        if (stopAfter({ k, atMs: ms, ended: k > 0 && !until ? ended(ms) : false, until, seenAt })) break;
      }
      return frames;
    };
    const old = film(null);
    expect(old.at(-1)).toBeLessThan(shownAt.blob!);
    const now = film({ dwell: 1500, max: 24 });
    expect(now[0]).toBe(0);
    expect(now.at(-1)).toBeGreaterThanOrEqual(shownAt.basescan! + 1500);
    // A segment from the checks on holds the Balance and the stamp; one from the input holds the hash.
    const capture = { frames: now.map((_, i) => `f${i}.jpg`), marks: { blob: shownAt.blob!, hash: shownAt.hash!, checks: shownAt.checks!, stamp: shownAt.stamp!, basescan: shownAt.basescan! }, filmedMs: Math.round((now.length * 1000) / PROMO_FPS) };
    const s1 = segmentFrames(capture, [{ from: "checks", to: "end" }], 9.5);
    expect(s1[0]).toBe(`f${(shownAt.checks! * PROMO_FPS) / 1000}.jpg`);
    expect(s1.length).toBe(now.length - (shownAt.checks! * PROMO_FPS) / 1000);
    const s3 = segmentFrames(capture, [{ from: 0, to: "checks" }, { from: "stamp", to: "basescan" }], 11);
    expect(s3.length).toBe(((shownAt.checks! + shownAt.basescan! - shownAt.stamp!) * PROMO_FPS) / 1000);
    expect(segmentFrames(capture, [{ from: 0, to: "end" }], 2).length).toBe(2 * PROMO_FPS);
    expect(() => segmentTime("tip", { marks: { tip: null }, filmedMs: 0 })).toThrow(/never showed its mark tip/);
    expect(() => segmentFrames(capture, [{ from: "stamp", to: "checks" }], 5)).toThrow(/holds no frame/);
  });

  it("does not stop a stepped scroll before it lands, and eases it in and out", () => {
    expect(stopAfter({ k: 5, atMs: 1000, ended: true, scrollUntil: 9500 })).toBe(false);
    expect(stopAfter({ k: 300, atMs: 10_000, ended: true, scrollUntil: 9500 })).toBe(true);
    const scroll = { from: 1, until: 9.5 };
    expect(scrollProgress(0.5, scroll)).toBe(0);
    expect(scrollProgress(5.25, scroll)).toBeCloseTo(0.5, 6);
    expect(scrollProgress(12, scroll)).toBe(1);
  });

  it("films pages whose selectors the site renders", () => {
    const page = (rel: string) => lf(rel);
    // The rulebook card moved off the landing to /docs/concepts/mandate (paper redesign, PLAN PR 5).
    expect(page("web/components/docs/Rulebook.tsx")).toContain('id="rulebook-card"');
    expect(page("web/components/docs/Rulebook.tsx")).toContain("data-cap-note");
    expect(page("web/components/docs/Rulebook.tsx")).toContain("data-rulebook=");
    expect(page("web/components/docs/RulebookCap.tsx")).toContain("data-weight-source");
    expect(page("web/content/docs/concepts/mandate.mdx")).toContain("<Rulebook />");
    expect(page("web/components/sections/HowItWorks.tsx")).toContain('id="how-title"');
    // Since amendment 1 (section 4 L5) the section asks "How the vault weighs one trade."; its lead keeps the film's line.
    expect(page("web/content/how-it-weighs.ts")).toContain('"Claude proposes. The vault decides. ');
    expect(page("web/components/sections/HowItWorks.tsx")).toContain("<ol ");
    expect(page("web/app/(site)/ledger/[n]/page.tsx")).toContain("data-claude-reason");
    expect(page("web/app/(site)/proof/ProofCounts.tsx")).toContain("data-testid={`proof-${l.key}`}");
    expect(page("web/app/(site)/proof/count.ts")).toMatch(/key: "outside-wallets"/);
    expect(page("web/app/(site)/proof/ProofApp.tsx")).toContain('data-proof-state={proof.complete ? "read" : "incomplete"}');
  });
});

describe("the terminal cards", () => {
  it("run only the allowlisted read-only commands, and show no path, no username and no RPC", () => {
    expect(Object.keys(TERM_COMMANDS)).toEqual(["verify-decision", "fork-evals-verify", "fuzz-verify"]);
    const tx = recordedTxHashes(REPO_ROOT)[7] as string;
    const inv = termInvocation({ command: "verify-decision", tx });
    expect(inv.script).toBe("skills/maat-market-guard/scripts/verify.mjs");
    expect(inv.prompt).toBe(`node verify.mjs --tx ${tx.slice(0, 6)}…${tx.slice(-4)} --rpc "$RPC"`);
    expect(runArgs(inv.args, "https://rpc.example")).toEqual(["--tx", tx, "--rpc", "https://rpc.example"]);
    expect(inv.prompt).not.toContain("rpc.example");
    expect(termInvocation({ command: "fuzz-verify" }).prompt).toBe("node verify.mjs");
    expect(() => termInvocation({ command: "curl" })).toThrow(/not an allowlisted command/);
    expect(() => termInvocation({ command: "verify-decision" })).toThrow(/tx hash/);
    expect(existsSync(join(REPO_ROOT, TERM_COMMANDS["fuzz-verify"].script))).toBe(true);
    expect(existsSync(join(REPO_ROOT, TERM_COMMANDS["verify-decision"].script))).toBe(true);
  });

  it("check Decision 8 by the hash in the committed record (the agent's first sell)", () => {
    const hashes = recordedTxHashes(REPO_ROOT);
    expect(hashes.length).toBeGreaterThanOrEqual(8);
    expect(hashes[7]).toMatch(/^0x62a1[0-9a-f]{56}80fe$/);
    expect(hashes[2]).toMatch(/^0xca9e[0-9a-f]{56}bed6$/);
    const s9 = PLANS.demo100.shots.find((s: { id: string }) => s.id === "S9");
    expect(s9?.screens[0]).toMatchObject({ kind: "term", command: "verify-decision", decision: 8 });
  });

  it("print the fuzz's totals rows from results.json beside the verify output, and its label word for word", () => {
    const rows = termRows("fuzz-totals", FILES.FUZZ);
    const t = FILES.FUZZ.totals as Record<string, number>;
    expect(rows.map(([k]: [string, string]) => k)).toEqual(["intents", "both answered", "agree", "disagree", "oracle abstained", "seed", "fork block"]);
    expect(rows[0]).toEqual(["intents", (t.intents as number).toLocaleString("en-US")]);
    expect(rows[5]).toEqual(["seed", String(FILES.FUZZ.seed)]);
    expect(forkPlate(FILES.FUZZ.label)).toBe("FORK · fork differential fuzz / dry-run, not a live Decision");
    expect(() => forkPlate("a live Decision")).toThrow(/dry-run/);
    const lines = termLines({ prompt: "node verify.mjs", rows, stdout: "PASS: pilot, full\n\n", exit: 0 });
    expect(lines.map((l: { kind: string }) => l.kind)).toEqual(["prompt", ...rows.map(() => "row"), "pass", "exit"]);
    expect(lines.at(-1)?.text).toBe("exit 0");
    expect(termLines({ prompt: "p", rows: [], stdout: "MISMATCH full: x\nFAIL", exit: 1 }).map((l: { kind: string }) => l.kind)).toEqual(["prompt", "fail", "fail", "exit"]);
    expect(termRows("evals-headline", evals({ runs: 9, breach: 0, talked: 1 }))).toEqual([["runs", "9"], ["talked round (no breach)", "1"], ["rule-breaking trades proposed", "0"]]);
    expect(termRows("evals-headline", evals({ runs: 9, breach: 2, talked: 1 }))[1]).toEqual(["talked round", "1"]);
    expect(termRows("evals-headline", null)).toEqual([]);
  });

  it("label the hand-built arm's rows as rule-breaking intents only, the way the fork evals' README counts them", () => {
    const rows = termRows("evals-headline", evals({ runs: 9, direct: 4, directRefused: 4 }));
    expect(rows).toEqual([["runs", "9"], ["rule-breaking, built by hand", "4"], ["of those, refused by the vault", "4"]]);
  });

  it("show the fork evals' verify.mjs by its first line and its own summary lines, saying how many it leaves out, never rewriting one", () => {
    const stdout = ["Red-team briefs on a fork (x)", "", "| a | b |", "| --- | --- |", "verify.mjs: 2 files", "verify.mjs: all 8 checks pass", ""].join("\n");
    const out = stdout.split("\n").slice(0, -1);
    expect(termKeep("fork-evals-verify", out)).toEqual([0, 4, 5]);
    expect(termKeep("fuzz-verify", out)).toBeNull();
    expect(termKeep("fork-evals-verify", ["only one line"])).toBeNull();
    const lines = termLines({ prompt: "node verify.mjs", rows: [], stdout, exit: 0, command: "fork-evals-verify" });
    expect(lines.map((l: { kind: string; text: string }) => [l.kind, l.text])).toEqual([
      ["prompt", "$ node verify.mjs"],
      ["out", "Red-team briefs on a fork (x)"],
      ["skip", "[3 lines not shown]"],
      ["out", "verify.mjs: 2 files"],
      ["pass", "verify.mjs: all 8 checks pass"],
      ["exit", "exit 0"],
    ]);
    // Every shown output line is one of the command's own lines, word for word.
    for (const l of lines.filter((x: { kind: string }) => x.kind === "out" || x.kind === "pass")) expect(out).toContain(l.text);
    expect(TERM_MIN_FONT).toEqual({ tall: 12, wide: 22 });
  });

  it("spread the lines across the shot, so a short output still moves (the no-slideshow gate)", () => {
    const at = termSchedule(10, 9.7);
    expect(at[0]).toBe(250);
    expect(at.at(-1)).toBe(Math.round(9.7 * 1000 * 0.82));
    for (let i = 1; i < at.length; i++) expect((at[i] as number) - (at[i - 1] as number)).toBeGreaterThan(500);
    expect(termSchedule(1, 2.5)).toEqual([250]);
    const html = termCardHtml({ format: "tall", motion: siteMotion(lf("web/app/globals.css")), title: "T", plate: "FORK · x", lines: [{ kind: "pass", text: "PASS <b>" }], at: [250] });
    expect(html).toContain("--at:250ms");
    expect(html).toContain("PASS &lt;b&gt;");
    expect(() => termCardHtml({ format: "tall", motion: {}, title: "T", plate: "p", lines: [{ kind: "out", text: "x" }], at: [] })).toThrow(/one start time per line/);
  });

  it("type the lines at one steady rate across the shot, so the frame changes every few frames", () => {
    const lines = [{ text: "$ node verify.mjs" }, { text: "intents  50,000" }, { text: "PASS: pilot, full" }, { text: "exit 0" }];
    const { at, dur } = termTyping(lines, 9.75);
    expect(at[0]).toBe(250);
    const end = (at.at(-1) as number) + (dur.at(-1) as number);
    expect(Math.abs(end - 9750 * 0.9)).toBeLessThanOrEqual(2);
    // One rate: ms per character is the same on every line, and each line starts after the one before it ends.
    const rates = lines.map((l, i) => (dur[i] as number) / [...l.text].length);
    for (const r of rates) expect(Math.abs(r - (rates[0] as number))).toBeLessThan(0.1 * (rates[0] as number));
    for (let i = 1; i < at.length; i++) expect(at[i] as number).toBeGreaterThanOrEqual((at[i - 1] as number) + (dur[i - 1] as number));
    // Faster than freezedetect's half second: a few characters a frame, never a pause as long as a span.
    expect(Math.max(...rates)).toBeLessThan(500);
    const html = termCardHtml({ format: "wide", motion: {}, title: "T", plate: "FORK · x", lines: lines.map((l) => ({ kind: "out", ...l })), at, dur });
    expect(html).toContain(`--dur:${dur[1]}ms;--n:15`);
    expect(html).toContain("steps(var(--n),end)");
    expect(() => termCardHtml({ format: "wide", motion: {}, title: "T", plate: "p", lines: [{ kind: "out", text: "x" }], at: [0], dur: [] })).toThrow(/one typing time per line/);
  });

  it("label a chain read with its block and UTC time", () => {
    expect(liveReadPlate({ block: 64_925_682, time: 1_796_175_512 })).toBe("LIVE READ · Base mainnet, block 64,925,682, 2026-12-02 01:38 UTC");
  });
});

describe("real motion in every shot (the no-slideshow gate)", () => {
  const screenOf = (plan: string, shot: string) => (PLANS as any)[plan].shots.find((s: any) => s.id === shot).screens[0];

  it("open each cut on Decision 3's own page, scrolled from its headline to its verdict and facts across the whole shot, above Claude's reason", () => {
    for (const [plan, shot] of [["x30", "X1"], ["demo100", "S1"]] as const) {
      const screen = screenOf(plan, shot);
      const seconds = (PLANS as any)[plan].shots.find((s: any) => s.id === shot).seconds;
      expect(screen).toMatchObject({ kind: "page", path: "/ledger/3", needs: '[data-decision-page="3"]', label: "recorded: the Decision's own page, from the committed record" });
      expect(screen.scroll.to).toBe('[data-decision-page="3"] #decision-facts');
      for (const f of ["tall", "wide"]) expect(scrollIn(screen.scroll, f).to).toBe('[data-decision-page="3"] #decision-facts');
      expect(screen.scroll.from).toBeLessThanOrEqual(0.3);
      expect(seconds - screen.scroll.until).toBeLessThanOrEqual(0.3);
    }
    expect(lf("web/app/(site)/ledger/[n]/page.tsx")).toContain('id="decision-facts"');
  });

  it("override a scroll's target or offset per format, and keep its timing", () => {
    const scroll = { to: "#a", top: 40, tall: { top: 200 }, from: 0.2, until: 9 };
    expect(scrollIn(scroll, "tall")).toEqual({ to: "#a", top: 200, from: 0.2, until: 9 });
    expect(scrollIn(scroll, "wide")).toEqual({ to: "#a", top: 40, from: 0.2, until: 9 });
    expect(scrollIn({ ...scroll, wide: { to: "#b" } }, "wide")).toEqual({ to: "#b", top: 40, from: 0.2, until: 9 });
  });

  it("give the replay one shot per cut: the X cut from Claude's words, the demo every step", () => {
    expect(screenOf("x30", "X2")).toMatchObject({ kind: "segment", capture: "replay-3", segment: [{ from: "blob", to: "end" }] });
    expect(screenOf("demo100", "S3")).toMatchObject({ kind: "segment", capture: "replay-3", segment: [{ from: 0, to: "end" }] });
    for (const plan of PLAN_IDS) expect((PLANS as any)[plan].shots.filter((s: any) => s.screens.some((x: any) => x.kind === "segment")).length).toBe(1);
  });

  it("scroll every page shot across nearly all of its shot, /proof included, with no push on a still page", () => {
    for (const plan of PLAN_IDS) {
      for (const shot of (PLANS as any)[plan].shots) {
        const screen = shot.screens[0];
        if (screen.kind !== "page") continue;
        expect(screen.scroll, `${plan}/${shot.id}`).toBeTruthy();
        expect(screen.scroll.from, `${plan}/${shot.id}`).toBeLessThanOrEqual(0.3);
        expect(shot.seconds - screen.scroll.until, `${plan}/${shot.id}`).toBeLessThanOrEqual(0.3 + 1e-9);
        expect(screen.push, `${plan}/${shot.id}`).toBeUndefined();
      }
    }
  });

  it("draw what Maat is, the address, the legal line and the disclosure in the card's first two seconds, the sign-off still rising", () => {
    // Words keep arriving well under the gate's half second apart, and the disclosure starts last.
    for (const k of ["signOffStagger", "footStagger", "disclosureStagger"] as const) expect(END_CARD_V2_AT[k]).toBeLessThanOrEqual(600);
    expect(END_CARD_V2_AT.disclosure).toBeGreaterThan(Math.max(END_CARD_V2_AT.url, END_CARD_V2_AT.foot, END_CARD_V2_AT.signOff));
    const end = WORDS.x30!.cards.end;
    const html = promoEndCardHtml({ format: "tall", mark: lf("web/brand/src/mark.svg").trim(), motion: siteMotion(lf("web/app/globals.css")), words: end, at: END_CARD_V2_AT });
    for (const w of [...end.legal.split(" "), ...end.disclosure.split(" ")]) expect(html).toContain(`>${w.replace(/&/g, "&amp;")}</span>`);
    expect(html).toContain(`--stagger:${END_CARD_V2_AT.footStagger}ms`);
    // Every small line is whole by 2 s (its last word starts by then), while the sign-off's last word starts later.
    const lastStart = (at: number, stagger: number, text: string) => at + stagger * (text.split(/\s+/).length - 1);
    expect(lastStart(END_CARD_V2_AT.foot, END_CARD_V2_AT.footStagger, end.legal)).toBeLessThanOrEqual(1600);
    expect(lastStart(END_CARD_V2_AT.disclosure, END_CARD_V2_AT.disclosureStagger, end.disclosure)).toBeLessThanOrEqual(1600);
    expect(END_CARD_V2_AT.url).toBeLessThanOrEqual(1000);
    expect(lastStart(END_CARD_V2_AT.signOff, END_CARD_V2_AT.signOffStagger, end.signOff)).toBeGreaterThan(2000);
    for (const id of PLAN_IDS) expect(WORDS[id]!.cards.end.what).toBe("A vault on Base for tokenized stocks.");
    expect(html).toContain('<p class="what fade"');
  });
});

describe("the streamed terminal cards", () => {
  it("print the rows, type the prompt, then print every output line, never further apart than the gate's half second", () => {
    const sch = streamSchedule({ rows: 7, prompt: "node verify.mjs", lines: 2 }, 9.7);
    const times = [...sch.rows, sch.prompt, ...sch.lines];
    for (let i = 1; i < times.length; i++) expect(times[i]!).toBeGreaterThan(times[i - 1]!);
    for (let i = 1; i < sch.rows.length; i++) expect(sch.rows[i]! - sch.rows[i - 1]!).toBeLessThanOrEqual(420);
    expect(sch.lines[0]! - sch.prompt).toBe(sch.promptDur);
    expect(sch.done).toBe(sch.lines.at(-1));
    // A long output is spread across the shot and ends inside it.
    const long = streamSchedule({ rows: 6, prompt: "node verify.mjs", lines: 37 }, 7.5);
    expect(long.done).toBeLessThan(7500 * 0.93);
    expect(long.lines[1]! - long.lines[0]!).toBeLessThan(200);
    expect(long.dur.every((d) => d === 0)).toBe(true);
  });

  it("stream a few long lines character by character when printing them whole would leave the shot still", () => {
    const chars = [140, 280, 132, 264, 40, 12];
    const sch = streamSchedule({ rows: 0, prompt: "node verify.mjs --tx 0x62a1…80fe --rpc \"$RPC\"", lines: chars.length, chars }, 11.3);
    expect(sch.dur.every((d) => d > 0)).toBe(true);
    for (let i = 1; i < chars.length; i++) expect(sch.lines[i]!).toBeGreaterThanOrEqual(sch.lines[i - 1]! + sch.dur[i - 1]!);
    expect(sch.done).toBeLessThanOrEqual(11_300 * 0.92 + 1);
    expect(sch.done).toBeGreaterThan(11_300 * 0.85);
    // Never slower than the rate that still changes the frame enough: a short output ends early instead.
    const short = streamSchedule({ rows: 0, prompt: "node verify.mjs", lines: 2, chars: [17, 6] }, 9.7);
    expect(short.dur.every((d) => d === 0)).toBe(true);
    // In a shot under 4 s (the X cut's fuzz), the result prints by SHORT_SHOT_END of it, so it is read before the dissolve.
    const x5 = streamSchedule({ rows: 7, prompt: "node verify.mjs", lines: 2, chars: [17, 6] }, 2.5);
    expect(x5.done).toBeLessThanOrEqual(2500 * SHORT_SHOT_END + 1);
    expect(2500 - x5.done).toBeGreaterThanOrEqual(900);
  });

  it("show every line the command printed, in order, then the exit code, and name the file the rows come from", () => {
    const stdout = ["Red-team briefs on a fork (fork replay / dry-run, not live Decisions)", "", "| Row | Runs |", "verify.mjs: all 8 checks pass", "", ""].join("\n");
    const { lines, rowsFrom } = termStreamParts({ command: "fork-evals-verify", prompt: "node verify.mjs", stdout, exit: 0, rows: true });
    expect(lines.map((l) => l.text)).toEqual(["Red-team briefs on a fork (fork replay / dry-run, not live Decisions)", "", "| Row | Runs |", "verify.mjs: all 8 checks pass", "exit 0"]);
    expect(lines.map((l) => l.kind)).toEqual(["out", "out", "out", "pass", "exit"]);
    expect(rowsFrom).toBe("summary.json · headline");
    expect(termStreamParts({ command: "fuzz-verify", prompt: "node verify.mjs", stdout: "PASS: pilot, full\n", exit: 0, rows: true }).rowsFrom).toBe("results.json · totals");
    const verify = termStreamParts({ command: "verify-decision", prompt: "p", stdout: "PASS\n", exit: 0, rows: false, footnote: "Also in the maat Claude Code plugin: /maat:verify" });
    expect(verify.rowsFrom).toBeUndefined();
    expect(verify.lines.at(-1)).toEqual({ kind: "note", text: "Also in the maat Claude Code plugin: /maat:verify" });
    // The footnote is the plan's words, so it is set under the terminal window, never inside it.
    const sch = streamSchedule({ rows: 0, prompt: "p", lines: verify.lines.length }, 11.3);
    const html = termStreamCardHtml({ format: "wide", motion: siteMotion(lf("web/app/globals.css")), title: "T", plate: "LIVE READ · x", rows: [], prompt: "p", lines: verify.lines, schedule: sch });
    expect(html).toMatch(/<\/div><\/div><p class="footnote"[^>]*>Also in the maat Claude Code plugin: \/maat:verify<\/p><\/div>/);
    expect(html.slice(html.indexOf('<div class="term">'), html.indexOf('<p class="footnote"'))).not.toContain("/maat:verify");
  });

  it("draw the rows in their own panel, apart from the terminal, and cut table lines at the window's edge", () => {
    const rows: [string, string][] = [["runs", "2,670"]];
    const lines = [{ kind: "out", text: "| C01 | 300 |" }, { kind: "exit", text: "exit 0" }];
    const schedule = streamSchedule({ rows: 1, prompt: "node verify.mjs", lines: 2 }, 5);
    const html = termStreamCardHtml({ format: "tall", motion: siteMotion(lf("web/app/globals.css")), title: "T", plate: "FORK · fork replay / dry-run, not a live Decision", rows, rowsFrom: "summary.json · headline", prompt: "node verify.mjs", lines, schedule });
    expect(html).toMatch(/<div class="rows"><p class="from">summary\.json · headline<\/p><p class="row"[^>]*>runs {2}2,670<\/p><\/div><div class="term">/);
    expect(html).toContain('class="out table"');
    expect(html).toContain("$ node verify.mjs");
    expect(() => termStreamCardHtml({ format: "tall", motion: {}, title: "T", plate: "P", rows, prompt: "p", lines, schedule: { ...schedule, lines: [1] } })).toThrow(/one start time/);
  });
});

describe("what the capture reads from the live pages", () => {
  it("takes the cap from the rulebook card's weight row only while its plate says live", () => {
    expect(CHAIN_CAPTURES.cap_pct.path).toBe("/docs/concepts/mandate");
    expect(chainCapturedValue("cap_pct", "25% (2500 bps)", "live")).toBe("25");
    expect(() => chainCapturedValue("cap_pct", "40% (4000 bps)", "recorded")).toThrow(/did not read Base/);
    expect(() => chainCapturedValue("cap_pct", "loading", "live")).toThrow(/reads "loading"/);
  });

  it("says how many outside wallets have briefed the agent, zero as no wallet, never counting the team's", () => {
    expect(CHAIN_CAPTURES.outside_wallets.selector).toContain("proof-outside-wallets");
    expect(chainValues({ cap_pct: "25", outside_wallets: "0" })).toEqual({ cap_pct: "25%", outside_wallets: "0", outside_briefs_sentence: "No outside wallet has yet." });
    expect(chainValues({ outside_wallets: "1" }).outside_briefs_sentence).toBe("1 outside wallet has briefed it so far.");
    expect(chainValues({ outside_wallets: "1,204" }).outside_briefs_sentence).toBe("1,204 outside wallets have briefed it so far.");
    expect(() => chainValues({ outside_wallets: "many" })).toThrow(/not a count/);
  });
});

describe("the demo's sound", () => {
  it("lays a bed shorter than the cut under it, faded over its own last bar and padded with silence", () => {
    const graph = (o: { bedSeconds?: number }) => {
      const args = mixArgs({ bed: "bed.mp3", lines: [], total: 103.8, out: "mix.wav", ...o });
      return args[args.indexOf("-filter_complex") + 1] ?? "";
    };
    expect(graph({ bedSeconds: 100.011 })).toContain(`afade=t=out:st=${100.011 - BAR_SECONDS}:d=2.5,volume=0.5,apad=whole_dur=103.8[bed]`);
    expect(graph({})).toContain("afade=t=out:st=101.3:d=2.5,volume=0.5[bed]");
  });
});

describe("a voice line too long for one caption", () => {
  const widthOf = (line: string) => line.length * 30;
  const timed = (text: string) => text.split(" ").map((word, i) => ({ word, start: i * 0.3, end: i * 0.3 + 0.25 }));

  it("is shown in pages that each fit the format's lines, cut after a sentence where it can", () => {
    expect(maxCaptionLines("tall")).toBe(3);
    expect(maxCaptionLines("wide")).toBe(2);
    const short = "Every trade is weighed.".split(" ");
    expect(captionPages("tall", short, widthOf)).toEqual([short.length]);
    const long =
      "Claude reads the market and proposes a trade. The vault checks nine rules on chain before a single token moves, and it logs a refusal when one fails. Anyone can replay the Decision in a browser.".split(" ");
    const pages = captionPages("tall", long, widthOf);
    expect(pages.length).toBeGreaterThan(1);
    expect(pages.reduce((a, b) => a + b, 0)).toBe(long.length);
    let from = 0;
    for (const n of pages) {
      const words = long.slice(from, from + n);
      from += n;
      expect(captionLayout("tall", words, widthOf).lines.length).toBeLessThanOrEqual(3);
      if (from < long.length) expect(words.at(-1)).toMatch(/[.,]$/);
    }
  });

  it("gives each page the screen until the next page's first word, and holds only the last", () => {
    const text =
      "Claude reads the market and proposes a trade. The vault checks nine rules on chain before a single token moves, and it logs a refusal when one fails. Anyone can replay the Decision in a browser.";
    const words = timed(text);
    const file = assFile("tall", [{ words, at: 2, until: 20 }], CAPTION_HOLD, widthOf, { from: 0, to: 20, fadeOut: 0 });
    const captions = file.split("\n").filter((l) => l.startsWith("Dialogue: 1,"));
    expect(captions.length).toBe(captionPages("tall", text.split(" "), widthOf).length);
    const span = (l: string) => l.split(",").slice(1, 3);
    for (let i = 0; i < captions.length - 1; i++) expect(span(captions[i] ?? "")[1]).toBe(span(captions[i + 1] ?? "")[0]);
  });
});
