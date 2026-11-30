#!/usr/bin/env node
// Turns a promo capture (film/promo/capture.mjs) and its sound (film/promo/voice.mjs) into the cuts: each shot's
// frames encoded alone with its push-in, the shots joined by a dissolve centred on each cut (xfade), the no-slideshow
// gate on that picture (freezedetect, lib/freeze.mjs), the voice's own words burned in as karaoke captions (libass,
// timed by the voice's character timings), and the voice over the music bed, ducked and normalised (loudnorm, two
// passes). Local only: it needs ffmpeg and ffprobe, and costs nothing.
// Usage: node film/promo/assemble.mjs --work <capture dir> --audio <voice dir> --out <dir> [--formats tall,wide] [--final]
// It writes <out>/maat-promo-9x16.mp4 and maat-promo-16x9.mp4, a contact sheet and a few key frames per cut, and
// <out>/report.json. It exits 1 when a cut fails the gate; with --final it stops before encoding such a cut, and stops on
// any PLACEHOLDER slate. Nothing it writes belongs in git (it holds audio).

import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { FORMATS } from "../lib/formats.mjs";
import { freezeLine, frozenByShot } from "../lib/freeze.mjs";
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
import { durationOf, run, videoInfo } from "./tools.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const FONTS = Object.freeze({ caption: KARAOKE_STYLE.fontFile, mono: "geist-mono/GeistMono-Regular.ttf" });
/** A segment or the picture may differ from the plan by up to a frame. */
const LENGTH_SLACK = 1 / 30 + 1e-3;
const ff = (args, cwd) => run("ffmpeg", args, { cwd });
const posix = (p) => p.replace(/\\/g, "/");
const round = (n, places = 3) => Math.round(n * 10 ** places) / 10 ** places;

/** The voice: each line's words and sound span, from its alignment, which must spell the line in film/promo.json. */
function readVoice(audio, words) {
  /** @type {Record<string, { words: { word: string, start: number, end: number }[], span: { start: number, end: number }, file: string }>} */
  const voice = {};
  for (const [id, text] of Object.entries(words.lines)) {
    const alignmentFile = join(audio, "voice", `${id}.alignment.json`);
    const file = join(audio, "voice", `${id}.mp3`);
    if (!existsSync(alignmentFile) || !existsSync(file)) continue;
    const saved = JSON.parse(readFileSync(alignmentFile, "utf8"));
    if (saved.text !== text) throw new Error(`voice/${id}: it was voiced from "${saved.text}", and film/promo.json now says "${text}"; voice it again`);
    const w = wordTimes(text, saved.alignment);
    voice[id] = { words: w, span: lineSpan(w), file };
  }
  return voice;
}

/** One format's picture: a segment per shot, then the dissolves. Returns the picture's file and its shots. */
function buildPicture({ format, shots, total, dir }) {
  const segments = [];
  shots.forEach((shot, i) => {
    const out = join(dir, `seg-${String(i + 1).padStart(2, "0")}-${shot.id}.mp4`);
    const padStart = i > 0;
    const padEnd = i < shots.length - 1;
    if (shot.kind === "frames") {
      ff(promoSegmentArgs({ list: shot.list, format, seconds: shot.seconds, push: shot.push ?? undefined, padStart, padEnd, out }));
    } else if (shot.kind === "video") {
      const source = videoInfo(shot.file);
      ff(promoClipArgs({ file: shot.file, format, source, seconds: shot.seconds, padStart, padEnd, out }));
    } else throw new Error(`[${format}] ${shot.id}: unknown shot kind ${shot.kind}`);
    const want = shot.seconds + (padStart ? XFADE_SECONDS / 2 : 0) + (padEnd ? XFADE_SECONDS / 2 : 0);
    const got = durationOf(out);
    if (Math.abs(got - want) > LENGTH_SLACK) throw new Error(`[${format}] ${shot.id}: its segment lasts ${got} s, not ${want} s`);
    segments.push(out);
  });
  const picture = join(dir, "picture.mp4");
  ff(pictureArgs({ segments, cuts: shots.slice(1).map((s) => s.start), out: picture }));
  const length = durationOf(picture);
  if (Math.abs(length - total) > LENGTH_SLACK) throw new Error(`[${format}] the picture lasts ${length} s, not ${total} s`);
  return { picture, segments };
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
function buildSound({ audio, voice, shots, total, dir }) {
  const bed = join(audio, "music", "bed.mp3");
  if (!existsSync(bed)) throw new Error(`no music bed at ${bed}: run film/promo/voice.mjs first`);
  const bedSeconds = durationOf(bed);
  if (bedSeconds + LENGTH_SLACK < total) throw new Error(`the bed lasts ${bedSeconds} s and the cut ${total} s: make the music again for this plan`);
  const lines = shots.filter((s) => voice[s.line]).map((s) => ({ file: voice[s.line].file, at: s.start + VOICE_LEAD }));
  const mix = join(dir, "mix.wav");
  ff(mixArgs({ bed, lines, total, out: mix }));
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

export async function assemblePromo({ work, audio, out, formats, final = false }) {
  const manifest = JSON.parse(readFileSync(join(work, "manifest.json"), "utf8"));
  const words = JSON.parse(readFileSync(join(ROOT, "film/promo.json"), "utf8"));
  if (final && (!manifest.final || manifest.placeholders.length > 0)) throw new Error("--final assembles only a capture made with --final, which has no PLACEHOLDER slate");
  const voice = readVoice(audio, words);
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
  if (misfits.length > 0) throw new Error(`a line does not fit its shot:\n${misfits.map((f) => `${f.id}: ${f.why}`).join("\n")}`);
  const sound = buildSound({ audio, voice, shots: first.shots, total: manifest.total, dir: build });
  const credits = existsSync(join(audio, "credits.json")) ? JSON.parse(readFileSync(join(audio, "credits.json"), "utf8")) : null;

  const report = {
    at: new Date().toISOString(),
    final,
    site: manifest.site,
    fakeRpc: manifest.fakeRpc,
    total: manifest.total,
    placeholders: manifest.placeholders,
    warnings: [...manifest.warnings],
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
    const { picture } = buildPicture({ format, shots: cut.shots, total: manifest.total, dir });
    // The gate reads the picture before the captions: a karaoke line filling in word by word would hide a still frame.
    const pictureGate = gate(picture, cut.shots);
    process.stdout.write(`[${format}] picture: ${pictureGate.line}\n`);
    const entry = { file: null, picture: relative(out, picture), gate: { picture: pictureGate } };
    report.cuts[format] = entry;
    if (!pictureGate.pass) failed = true;
    if (final && !pictureGate.pass) continue;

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
    entry.gate.final = finalGate;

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
  const { values } = parseArgs({ options: { work: { type: "string" }, audio: { type: "string" }, out: { type: "string" }, formats: { type: "string" }, final: { type: "boolean" } } });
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
