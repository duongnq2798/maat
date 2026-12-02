#!/usr/bin/env node
// Turns a promo capture (film/promo/capture.mjs) and its sound (film/promo/voice.mjs) into the cuts: each shot's
// frames encoded alone with its push-in, the shots joined by a dissolve centred on each cut (xfade), the no-slideshow
// gate on that picture (lib/freeze.mjs: freezedetect on the picture with and without its push-ins, the share of held
// frames from the capture, and a frame 0 that shows something), the voice's own words burned in as karaoke captions (libass,
// timed by the voice's character timings), and the voice over the music bed, ducked and normalised (loudnorm, two
// passes). Local only: it needs ffmpeg and ffprobe, and costs nothing.
// Usage: node film/promo/assemble.mjs [--plan <x30|demo100>] --work <capture dir> --audio <voice dir> --out <dir> [--formats tall,wide] [--final]
// A capture of a v2 plan (lib/plans.mjs) assembles with its lines filled from its sources (lib/fill.mjs): each take's
// text must equal its filled line, exactly as film/promo/lines.mjs exported it for the voice.
// It writes <out>/maat-promo-9x16.mp4 and maat-promo-16x9.mp4, a contact sheet and a few key frames per cut, and
// <out>/report.json. It exits 1 when a cut fails the gate; with --final it stops before encoding such a cut, and stops on
// any PLACEHOLDER slate. Nothing it writes belongs in git (it holds audio).

import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { FORMATS } from "../lib/formats.mjs";
import { freezeLine, frozenByShot, heldFrames, heldLine, openingArgs, openingReport, slideshowVerdict } from "../lib/freeze.mjs";
import { KARAOKE_STYLE, assFile, fontMetrics, lineSpan, textWidth, wordTimes } from "../lib/karaoke.mjs";
import {
  CAPTION_HOLD,
  PROMO_FORMATS,
  VOICE_LEAD,
  XFADE_SECONDS,
  contactSheetArgs,
  cutArgs,
  lineFit,
  loudnormArgs,
  loudnormJson,
  mixArgs,
  pictureArgs,
  promoClipArgs,
  promoSegmentArgs,
} from "../lib/promo.mjs";
import { measureFreeze } from "./freeze.mjs";
import { planOf, resolvePlan } from "../lib/plans.mjs";
import { planFileSources } from "../lib/sources.mjs";
import { durationOf, run, videoInfo } from "./tools.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const FONTS = Object.freeze({ caption: KARAOKE_STYLE.fontFile, mono: "geist-mono/GeistMono-Regular.ttf" });
/** A segment or the picture may differ from the plan by up to a frame. */
const LENGTH_SLACK = 1 / 30 + 1e-3;
const ff = (args, cwd) => run("ffmpeg", args, { cwd });
const posix = (p) => p.replace(/\\/g, "/");
const round = (n, places = 3) => Math.round(n * 10 ** places) / 10 ** places;

/**
 * The voice: each line's words and sound span, from its alignment, which must spell the line: film/promo.json's, or a
 * v2 plan's line filled from its sources (lib/fill.mjs), the very text film/promo/lines.mjs exported for the voice.
 * `lines` maps a line's id to its text.
 */
export function readVoice(audio, lines, from = "film/promo.json") {
  /** @type {Record<string, { words: { word: string, start: number, end: number }[], span: { start: number, end: number }, file: string }>} */
  const voice = {};
  for (const [id, text] of Object.entries(lines)) {
    const alignmentFile = join(audio, "voice", `${id}.alignment.json`);
    const file = join(audio, "voice", `${id}.mp3`);
    if (!existsSync(alignmentFile) || !existsSync(file)) continue;
    const saved = JSON.parse(readFileSync(alignmentFile, "utf8"));
    if (saved.text !== text) throw new Error(`voice/${id}: it was voiced from "${saved.text}", and ${from} now says "${text}"; voice it again`);
    const w = wordTimes(text, saved.alignment);
    voice[id] = { words: w, span: lineSpan(w), file };
  }
  return voice;
}

/**
 * One format's picture: a segment per shot, then the dissolves. It is made twice: as cut, and with every push-in left
 * out (`still.mp4`), since a push keeps a held frame moving enough that freezedetect sees no freeze on it. Returns both
 * files, and each recording's seconds that its shot shows before it runs out.
 */
function buildPicture({ format, shots, total, dir }) {
  const segments = [];
  const stills = [];
  /** @type {Record<string, number>} */
  const recorded = {};
  const checkLength = (/** @type {string} */ out, /** @type {number} */ want, /** @type {string} */ id) => {
    const got = durationOf(out);
    if (Math.abs(got - want) > LENGTH_SLACK) throw new Error(`[${format}] ${id}: its segment lasts ${got} s, not ${want} s`);
  };
  shots.forEach((shot, i) => {
    const name = `seg-${String(i + 1).padStart(2, "0")}-${shot.id}`;
    const out = join(dir, `${name}.mp4`);
    const padStart = i > 0;
    const padEnd = i < shots.length - 1;
    const want = shot.seconds + (padStart ? XFADE_SECONDS / 2 : 0) + (padEnd ? XFADE_SECONDS / 2 : 0);
    if (shot.kind === "frames") {
      ff(promoSegmentArgs({ list: shot.list, format, seconds: shot.seconds, push: shot.push ?? undefined, padStart, padEnd, out }));
      if (shot.push) {
        const still = join(dir, `${name}.still.mp4`);
        ff(promoSegmentArgs({ list: shot.list, format, seconds: shot.seconds, padStart, padEnd, out: still }));
        checkLength(still, want, `${shot.id} without its push`);
        stills.push(still);
      } else stills.push(out);
    } else if (shot.kind === "video") {
      const source = videoInfo(shot.file);
      recorded[shot.id] = Math.max(0, Math.min(shot.seconds, source.duration));
      ff(promoClipArgs({ file: shot.file, format, source, crop: shot.crop ?? undefined, seconds: shot.seconds, padStart, padEnd, out }));
      stills.push(out);
    } else throw new Error(`[${format}] ${shot.id}: unknown shot kind ${shot.kind}`);
    checkLength(out, want, shot.id);
    segments.push(out);
  });
  const cuts = shots.slice(1).map((s) => s.start);
  const picture = join(dir, "picture.mp4");
  ff(pictureArgs({ segments, cuts, out: picture }));
  const length = durationOf(picture);
  if (Math.abs(length - total) > LENGTH_SLACK) throw new Error(`[${format}] the picture lasts ${length} s, not ${total} s`);
  const still = join(dir, "still.mp4");
  ff(pictureArgs({ segments: stills, cuts, out: still }));
  return { picture, still, segments, recorded };
}

/**
 * The no-slideshow gate on one format's picture (lib/freeze.mjs slideshowVerdict): freezedetect on the picture as cut
 * and without its push-ins, the held frames the capture counted, and frame 0.
 */
function slideshowGate({ picture, still, shots, recorded, fps }) {
  const pushed = gate(picture, shots);
  const stillGate = gate(still, shots);
  const held = heldFrames(
    shots.map((s) => ({ id: s.id, seconds: s.seconds, kind: s.kind, filmedFrames: s.filmedFrames, recorded: recorded[s.id], placeholder: s.placeholder })),
    fps,
  );
  const opening = openingReport(run("ffmpeg", openingArgs(picture)).stderr);
  const verdict = slideshowVerdict({ pushed, still: stillGate, held, opening });
  return { pass: verdict.pass, why: verdict.why, picture: pushed, still: stillGate, held: { ...held, line: heldLine(held) }, opening };
}

/** The gate on a file, with each shot's share and the share of the shots that are not PLACEHOLDER slates. */
function gate(file, shots) {
  const { report, spans } = measureFreeze(file);
  const byShot = frozenByShot(spans, shots);
  const ready = shots.filter((s) => !s.placeholder);
  const readySeconds = ready.reduce((sum, s) => sum + (s.end - s.start), 0);
  const readyFrozen = byShot.filter((b) => ready.some((s) => s.id === b.id)).reduce((sum, b) => sum + b.frozenSeconds, 0);
  return {
    ...report,
    line: freezeLine(report),
    byShot: byShot.map((b) => ({ ...b, placeholder: shots.find((s) => s.id === b.id)?.placeholder ?? false })),
    // What the gate would read if the slates were left out: the shots that show a real screen, for a dry run.
    readyShotsOnly: readySeconds > 0 ? { seconds: round(readySeconds), frozenSeconds: round(readyFrozen), share: round(readyFrozen / readySeconds, 4), pass: readyFrozen / readySeconds <= report.limit } : null,
    frozenSpans: spans,
  };
}

/** The sound, once for both cuts: the voice over the ducked bed, normalised in two passes. */
function buildSound({ audio, voice, shots, total, dir, shortBed = 0 }) {
  const bed = join(audio, "music", "bed.mp3");
  if (!existsSync(bed)) throw new Error(`no music bed at ${bed}: run film/promo/voice.mjs first`);
  const bedSeconds = durationOf(bed);
  // A v2 plan may reuse a bed up to `shortBed` s shorter than its cut: it fades over its own last bar, then silence.
  if (bedSeconds + LENGTH_SLACK + shortBed < total) throw new Error(`the bed lasts ${bedSeconds} s and the cut ${total} s: make the music again for this plan`);
  const lines = shots.filter((s) => voice[s.line]).map((s) => ({ file: voice[s.line].file, at: s.start + VOICE_LEAD }));
  const mix = join(dir, "mix.wav");
  ff(mixArgs({ bed, lines, total, out: mix, ...(bedSeconds + LENGTH_SLACK < total ? { bedSeconds } : {}) }));
  const measured = loudnormJson(run("ffmpeg", loudnormArgs({ input: mix })).stderr);
  const sound = join(dir, "sound.wav");
  const applied = loudnormJson(run("ffmpeg", loudnormArgs({ input: mix, out: sound, measured })).stderr);
  const check = loudnormJson(run("ffmpeg", loudnormArgs({ input: sound })).stderr);
  return { sound, bedSeconds, lines, loudness: { measured, applied: { output_i: applied.output_i, output_tp: applied.output_tp, output_lra: applied.output_lra, normalization_type: applied.normalization_type }, result: { input_i: check.input_i, input_tp: check.input_tp, input_lra: check.input_lra } } };
}

/** The captions of one format: one karaoke line per voiced shot, from its first sound, never into the next shot's dissolve. */
function captionCues(shots, voice) {
  return shots
    .filter((s) => s.caption && voice[s.line])
    .map((s) => ({ words: voice[s.line].words, at: s.start + VOICE_LEAD, until: s.end - (s.end < shots.at(-1).end ? XFADE_SECONDS / 2 : 0) }));
}

/** How much shorter than a v2 cut its reused music bed may be, in s (the v1 film's 100 s bed under the ~104 s demo). */
const MAX_SHORT_BED = 6;

/**
 * A v2 plan's lines, filled again from the files in this checkout and the CHAIN values the capture read, which must
 * equal the lines the capture filled: a results file that changed after the capture would put other numbers in the
 * voice than on the screen.
 */
export function planLines(manifest) {
  const plan = planOf(manifest.plan);
  const words = JSON.parse(readFileSync(join(ROOT, plan.words), "utf8"));
  const files = planFileSources(ROOT, existsSync);
  const { shots } = resolvePlan(plan, words, { EVALS: files.EVALS, FUZZ: files.FUZZ, CHAIN: manifest.sources.CHAIN });
  const lines = Object.fromEntries(shots.filter((s) => s.line !== null).map((s) => [s.line, s.text]));
  if (JSON.stringify(lines) !== JSON.stringify(manifest.lines)) throw new Error(`the ${manifest.plan} lines filled now differ from the capture's (a results file changed?): capture again\nnow: ${JSON.stringify(lines)}\ncapture: ${JSON.stringify(manifest.lines)}`);
  return lines;
}

export async function assemblePromo({ work, audio, out, formats, final = false }) {
  const manifest = JSON.parse(readFileSync(join(work, "manifest.json"), "utf8"));
  const lines = manifest.plan ? planLines(manifest) : JSON.parse(readFileSync(join(ROOT, "film/promo.json"), "utf8")).lines;
  if (final && (!manifest.final || manifest.placeholders.length > 0)) throw new Error("--final assembles only a capture made with --final, which has no PLACEHOLDER slate");
  const hasClip = Object.values(manifest.formats).some((/** @type {any} */ c) => c.shots.some((/** @type {any} */ s) => s.kind === "video"));
  if (final && hasClip && !manifest.clipReviewed) throw new Error("--final assembles an owner recording only from a capture made with --clip-reviewed");
  const voice = readVoice(audio, lines, manifest.plan ? `the ${manifest.plan} plan, filled` : undefined);
  const build = join(out, "build");
  rmSync(build, { recursive: true, force: true });
  const fonts = join(build, "fonts");
  mkdirSync(fonts, { recursive: true });
  const fontsSource = join(ROOT, "web/node_modules/geist/dist/fonts");
  for (const rel of Object.values(FONTS)) copyFileSync(join(fontsSource, rel), join(fonts, rel.split("/").pop()));
  // The caption lines are broken and placed from the very font file libass draws them with.
  const captionFont = fontMetrics(readFileSync(join(fontsSource, KARAOKE_STYLE.fontFile)));

  const first = manifest.formats[formats[0]];
  if (!first) throw new Error(`the capture has no ${formats[0]} cut`);
  const fit = lineFit(first.shots, Object.fromEntries(Object.entries(voice).map(([id, v]) => [id, v.span])));
  const misfits = fit.filter((f) => !f.fits);
  // A v2 plan's capture-only dry run assembles with the takes that exist: a line with no take yet is silence there,
  // and the report says so. --final, and the 30 Nov promo, stop on it.
  const untaken = manifest.plan && !final ? misfits.filter((f) => f.sound === null) : [];
  const stopping = misfits.filter((f) => !untaken.includes(f));
  if (stopping.length > 0) throw new Error(`a line does not fit its shot:\n${stopping.map((f) => `${f.id}: ${f.why}`).join("\n")}`);
  const dryWarnings = untaken.map((f) => `${f.id}: no take of its line yet, so it is silent in this dry cut`);
  const sound = buildSound({ audio, voice, shots: first.shots, total: manifest.total, dir: build, shortBed: manifest.plan ? MAX_SHORT_BED : 0 });
  const credits = existsSync(join(audio, "credits.json")) ? JSON.parse(readFileSync(join(audio, "credits.json"), "utf8")) : null;

  const report = {
    at: new Date().toISOString(),
    final,
    site: manifest.site,
    fakeRpc: manifest.fakeRpc,
    total: manifest.total,
    placeholders: manifest.placeholders,
    warnings: [...manifest.warnings, ...dryWarnings],
    lineFit: fit,
    sound: { bedSeconds: sound.bedSeconds, lines: sound.lines.map((l) => ({ line: relative(audio, l.file), at: l.at })), loudness: sound.loudness },
    credits: credits && { cap: credits.cap, before: credits.before, later: credits.later, counterDelta: credits.counterDelta, estimated: credits.estimated },
    cuts: {},
  };
  let failed = false;
  for (const format of formats) {
    const cut = manifest.formats[format];
    if (!cut) throw new Error(`the capture has no ${format} cut`);
    const f = FORMATS[format];
    const dir = join(build, format);
    mkdirSync(dir, { recursive: true });
    const { picture, still, recorded } = buildPicture({ format, shots: cut.shots, total: manifest.total, dir });
    // The gate reads the picture before the captions: a karaoke line filling in word by word would hide a still frame.
    const slideshow = slideshowGate({ picture, still, shots: cut.shots, recorded, fps: manifest.fps });
    process.stdout.write(`[${format}] picture as cut: ${slideshow.picture.line}\n`);
    process.stdout.write(`[${format}] picture without its push-ins: ${slideshow.still.line}\n`);
    process.stdout.write(`[${format}] held frames: ${slideshow.held.line}\n`);
    process.stdout.write(`[${format}] frame 0: luma spread ${slideshow.opening.range} (${slideshow.opening.pass ? "PASS" : "FAIL"}, at least ${slideshow.opening.min})\n`);
    process.stdout.write(`[${format}] no-slideshow gate: ${slideshow.pass ? "PASS" : `FAIL: ${slideshow.why.join("; ")}`}\n`);
    const entry = { file: null, picture: relative(out, picture), still: relative(out, still), gate: slideshow };
    report.cuts[format] = entry;
    if (!slideshow.pass) failed = true;
    if (final && !slideshow.pass) continue;

    // The caption panel runs from the first captioned shot's start to the last one's end, and fades with its dissolve.
    const captioned = cut.shots.filter((s) => s.caption);
    const lastEnd = captioned.at(-1)?.end ?? 0;
    const panel = { from: captioned[0]?.start ?? 0, to: lastEnd + (lastEnd < manifest.total ? XFADE_SECONDS / 2 : 0), fadeOut: lastEnd < manifest.total ? XFADE_SECONDS : 0 };
    const size = /** @type {any} */ (KARAOKE_STYLE)[format].size;
    writeFileSync(join(dir, "captions.ass"), assFile(format, captionCues(cut.shots, voice), CAPTION_HOLD, (line) => textWidth(captionFont, line, size), panel));
    const file = join(out, `maat-promo-${f.file}.mp4`);
    ff(cutArgs({ picture: "picture.mp4", audio: sound.sound, ass: "captions.ass", fontsDir: "../fonts", out: file }), dir);
    const info = videoInfo(file);
    if (info.width !== f.width || info.height !== f.height) throw new Error(`[${format}] the cut is ${info.width}x${info.height}, not ${f.width}x${f.height}`);
    if (Math.abs(info.duration - manifest.total) > 0.1) throw new Error(`[${format}] the cut lasts ${info.duration} s, not ${manifest.total} s`);
    const finalGate = gate(file, cut.shots);
    process.stdout.write(`[${format}] with captions: ${finalGate.line}\n`);
    entry.file = relative(out, file);
    entry.info = info;
    /** @type {any} */ (entry.gate).final = finalGate;

    const sheet = join(out, `contact-${f.file}.png`);
    ff(contactSheetArgs({ input: posix(relative(build, file)), total: manifest.total, format, font: "fonts/GeistMono-Regular.ttf", out: posix(relative(build, sheet)) }), build);
    entry.contactSheet = relative(out, sheet);
    const frames = join(out, "frames", f.file);
    mkdirSync(frames, { recursive: true });
    entry.keyFrames = [];
    for (const shot of cut.shots) {
      for (const at of [shot.start + Math.min(1, shot.seconds / 4), shot.start + shot.seconds * 0.75]) {
        const png = join(frames, `${shot.id}-${at.toFixed(2)}s.png`);
        ff(["-y", "-hide_banner", "-loglevel", "error", "-ss", at.toFixed(3), "-i", file, "-frames:v", "1", png]);
        entry.keyFrames.push(relative(out, png));
      }
    }
  }
  report.pass = !failed;
  writeFileSync(join(out, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
  return report;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { plan: { type: "string" }, work: { type: "string" }, audio: { type: "string" }, out: { type: "string" }, formats: { type: "string" }, final: { type: "boolean" } } });
  // --plan names the v2 plan the capture was made with; the manifest says it too, and the two must agree.
  if (values.plan && values.work) {
    const made = JSON.parse(readFileSync(join(resolve(values.work), "manifest.json"), "utf8")).plan ?? "the 30 Nov promo";
    if (made !== values.plan) throw new Error(`--plan ${values.plan}, but the capture in ${values.work} is of ${made}`);
  }
  if (!values.work || !values.audio || !values.out) throw new Error("usage: node film/promo/assemble.mjs --work <capture dir> --audio <voice dir> --out <dir> [--formats tall,wide] [--final]");
  const report = await assemblePromo({
    work: resolve(values.work),
    audio: resolve(values.audio),
    out: resolve(values.out),
    formats: (values.formats ?? PROMO_FORMATS.join(",")).split(","),
    final: values.final === true,
  });
  process.stdout.write(`report: ${join(resolve(values.out), "report.json")}\n`);
  if (!report.pass) {
    process.stdout.write("the no-slideshow gate failed: this cut is not for posting\n");
    process.exitCode = 1;
  }
}
