// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FOOTER } from "../../film/lib/cards.mjs";
import { API, apiKey, budgetProblem, remainingCredits, ttsCredits, ttsRequest } from "../../film/lib/eleven.mjs";
import { forbiddenIn, forbiddenRules, rpcHosts } from "../../film/lib/forbidden.mjs";
import { FORMATS } from "../../film/lib/formats.mjs";
import { FRAME_CSS, PROMO_FRAME_CSS } from "../../film/lib/frame.mjs";
import {
  FREEZE,
  MAX_FROZEN_SHARE,
  OPENING_MIN_RANGE,
  freezeArgs,
  freezeLine,
  freezeReport,
  frozenByShot,
  frozenSpans,
  heldFrames,
  heldLine,
  openingArgs,
  openingReport,
  slideshowVerdict,
} from "../../film/lib/freeze.mjs";
import {
  KARAOKE_STYLE,
  assColour,
  assFile,
  assHeader,
  assTime,
  balancedLines,
  captionLayout,
  dialogue,
  fontMetrics,
  lineSpan,
  panelEvent,
  textWidth,
  wordTimes,
} from "../../film/lib/karaoke.mjs";
import { END_CARD_AT, MOTION_TOKENS, cardWords, placeholderSlateHtml, promoEndCardHtml, risingWords, siteMotion } from "../../film/lib/kinetic.mjs";
import {
  BAR_SECONDS,
  CAPTION_HOLD,
  LOUDNESS,
  MAX_PUSH,
  MIN_READ_PX,
  MUSIC_CREDITS_PER_SECOND,
  PROMO_BPM,
  PROMO_CLIPS,
  PROMO_DPR,
  PROMO_FORMATS,
  PROMO_FPS,
  PROMO_SECONDS,
  PROMO_SHOTS,
  VOICE_LEAD,
  XFADE_SECONDS,
  chooseScreen,
  compositionPlan,
  contactSheetArgs,
  cropPixels,
  cutArgs,
  framesOf,
  framingProblems,
  legibilityProblems,
  lineFit,
  loudnormArgs,
  loudnormJson,
  mixArgs,
  pictureArgs,
  promoClipArgs,
  promoSegmentArgs,
  promoTimeline,
  pushFilter,
  screenDpr,
  screenScale,
  screenViewport,
  seconds,
  validatePromo,
} from "../../film/lib/promo.mjs";
import { STEP_FPS, clockStep, frameMs } from "../../film/lib/stepper.mjs";
import { FILM } from "../content/film";
import { REPO_ROOT, readRepo } from "./helpers/solidity";

// The promo's tools (film/promo/*.mjs and the libs they use), checked in CI where there is no ffmpeg, browser, network
// or ElevenLabs key: the plan and its timing, the no-slideshow gate's arithmetic, the karaoke captions built from the
// voice's character timings, the never-in-frame rules, the music's composition plan, and the ffmpeg argument lists.

const lf = (rel: string) => readRepo(rel).replace(/\r\n/g, "\n");
type Words = { lines: Record<string, string>; voice: Record<string, unknown>; cards: { end: { signOff: string; url: string; disclosure: string }; placeholder: { tag: string; note: string } } };
const WORDS = JSON.parse(lf("film/promo.json")) as Words;
const MARK = lf("web/brand/src/mark.svg").trim();
const MOTION = siteMotion(lf("web/app/globals.css"));
const arg = (args: string[], flag: string) => args[args.indexOf(flag) + 1] ?? "";
/** An alignment as ElevenLabs returns it: one entry per character of `text`, `pace` seconds each, spaces included. */
const alignmentOf = (text: string, pace = 0.05) => {
  const characters = [...text];
  return {
    characters,
    character_start_times_seconds: characters.map((_, i) => Math.round(i * pace * 1000) / 1000),
    character_end_times_seconds: characters.map((_, i) => Math.round((i + 1) * pace * 1000) / 1000),
  };
};
type Shot = (typeof PROMO_SHOTS)[number];
const shot = (over: Partial<Shot> & Record<string, unknown> = {}) => ({ ...(PROMO_SHOTS[0] as Shot), ...over }) as Shot;

describe("the promo's plan", () => {
  it("passes its own checks against the words in film/promo.json", () => {
    expect(validatePromo(PROMO_SHOTS, WORDS)).toEqual([]);
  });

  it(`lasts ${PROMO_SECONDS.min} to ${PROMO_SECONDS.max} s, every shot a whole number of bars at ${PROMO_BPM} BPM`, () => {
    const { shots, total } = promoTimeline();
    expect(total).toBeGreaterThanOrEqual(PROMO_SECONDS.min);
    expect(total).toBeLessThanOrEqual(PROMO_SECONDS.max);
    expect(BAR_SECONDS).toBe(2.5);
    for (const s of shots) {
      expect(Number.isInteger(s.seconds / BAR_SECONDS), s.id).toBe(true);
      expect(framesOf(s.seconds)).toBe(s.seconds * PROMO_FPS);
    }
    // Each shot starts where the one before ends.
    shots.slice(1).forEach((s, i) => expect(s.start).toBe(shots[i]?.end));
  });

  it("cuts 9:16 first, then 16:9, at 1080x1920 and 1920x1080, both captured at twice their CSS size", () => {
    expect(PROMO_FORMATS).toEqual(["tall", "wide"]);
    expect(FORMATS.tall).toMatchObject({ width: 1080, height: 1920 });
    expect(FORMATS.wide).toMatchObject({ width: 1920, height: 1080 });
    expect(PROMO_DPR).toEqual({ tall: 2, wide: 2 });
  });

  it("opens on the recorded Thanksgiving Decision with its line word for word", () => {
    const first = PROMO_SHOTS[0] as Shot;
    expect(first.id).toBe("thanksgiving");
    expect(WORDS.lines[first.line]).toBe("Thanksgiving. Claude proposed a buy, expecting a no. The vault said no.");
    const record = first.screens.find((s) => s.id === "record");
    expect(record).toMatchObject({ kind: "page", path: "/", needs: '#record-featured-holiday [data-record-verdict="refused"]' });
    // The selector names what the landing renders: the holiday moment's featured line and its verdict, and the push
    // ends on Decision 3's tile on the wall (spec 2026-12-03 section 4.2).
    const source = lf("web/components/sections/SigilWall.tsx");
    expect(source).toContain("id={`record-featured-${moment.id}`}");
    expect(source).toContain('data-record-verdict={refused ? "refused" : "allowed"}');
    expect(source).toContain("data-feature={tile.feature ?? undefined}");
    expect(record?.push?.focus).toBe('#record [data-feature="holiday"]');
    expect(lf("web/content/record.ts")).toMatch(/id: "holiday"/);
  });

  it("ends on the end card, which sets the line said over it in type and burns no caption over it", () => {
    const last = PROMO_SHOTS.at(-1) as Shot;
    expect(last.screens).toEqual([{ id: "end-card", kind: "card", card: "end", push: { from: 0.3, to: 5, zoom: { tall: 1.04, wide: 1.04 }, focus: "h1" } }]);
    expect(last.caption).toBe(false);
    expect(WORDS.lines[last.line]).toBe("Every trade is weighed.");
    expect(WORDS.cards.end.signOff).toBe(WORDS.lines[last.line]);
    expect(WORDS.cards.end.url).toBe("maatonbase.xyz/ask");
    expect(WORDS.cards.end.disclosure).toBe(FILM.disclosure);
  });

  it("leaves a hook, never a made-up frame, for each screen that is not on the site yet", () => {
    const hooks = PROMO_SHOTS.flatMap((s) => s.screens.filter((x) => x.kind === "page" && !x.path).map((x) => x.id));
    expect(hooks).toEqual(["decision-page", "v2-replay", "ask-weigh"]);
    for (const s of PROMO_SHOTS) for (const x of s.screens) if (x.kind === "page" && !x.path) expect(x.waitsFor, x.id).toMatch(/\(feat\/[\w-]+/);
    expect(PROMO_CLIPS).toEqual(["basescan-success-note"]);
  });

  it("names what is wrong with a plan", () => {
    const bad = [
      shot({ id: "a", seconds: 3 }),
      shot({ id: "a", line: "missing", screens: [{ id: "hook", kind: "page", path: null }] }),
      shot({ id: "c", screens: [{ id: "p", kind: "page", path: "/", needs: "#x", frame: { tall: { scrollTo: "#x", top: 0 }, wide: { scrollTo: "#x", top: 0 } }, push: { from: 1, to: 99, zoom: { tall: 1.2, wide: 1.04 }, focus: "" } }] }),
    ];
    const problems = validatePromo(bad, WORDS);
    expect(problems).toContain("promo/a: 3 s is not a whole number of bars at 96 BPM, so the music's cut would miss it");
    expect(problems).toContain("promo/a: id used twice");
    expect(problems).toContain("promo/a: film/promo.json has no line missing");
    expect(problems).toContain("promo/a/hook: a page hook with no path must say what it waits for");
    expect(problems).toContain("promo/c/p: a push zooms in, by more than 1 and at most 1.06, in tall");
    expect(problems.filter((p) => p.endsWith("in wide"))).toEqual([]);
    expect(problems).toContain("promo/c/p: the push must run inside the shot");
    expect(problems).toContain("promo/c/p: a push needs the element it moves toward");
    expect(problems).toContain("the promo must end on the end card");
    expect(problems.some((p) => /^the promo lasts .* not 22 to 30 s$/.test(p))).toBe(true);
  });

  it("picks a shot's first ready screen and passes over the hooks, saying what each waits for", () => {
    const first = PROMO_SHOTS[0] as Shot;
    const ready = chooseScreen(first, () => true);
    expect(ready.screen?.id).toBe("record");
    expect(ready.skipped).toEqual([{ id: "decision-page", why: expect.stringMatching(/^waits for the Decision's own page/) }]);
    const none = chooseScreen(PROMO_SHOTS[1] as Shot, () => true);
    expect(none.screen).toBeNull();
    expect(none.skipped[0]?.why).toMatch(/feat\/ledger-replay/);
    expect(chooseScreen(first, () => false).screen).toBeNull();
  });

  it("checks that each line is said inside its shot, before the dissolve into the next", () => {
    const { shots } = promoTimeline();
    const room = (s: { seconds: number }) => s.seconds - VOICE_LEAD - XFADE_SECONDS / 2;
    const fits = lineFit(shots, Object.fromEntries(shots.map((s) => [s.line, { start: 0, end: room(s) }])));
    expect(fits.every((f) => f.fits)).toBe(true);
    const over = lineFit(shots, { thanksgiving: { start: 0, end: 7.2 } });
    expect(over[0]).toMatchObject({ id: "thanksgiving", fits: false, room: 7.05, why: "the line lasts 7.2 s and the shot has 7.05 s before its dissolve" });
    expect(over[1]).toMatchObject({ fits: false, why: "no voice for this line" });
  });
});

describe("the size a shot is filmed at", () => {
  const record = (PROMO_SHOTS[0] as Shot).screens.find((s) => s.id === "record") as Shot["screens"][number];
  /** SigilWall's source from its featured line on: the tiles' smaller captions come before it. */
  const wall = lf("web/components/sections/SigilWall.tsx");
  const source = wall.slice(wall.indexOf("function FeaturedLine"));
  /** The CSS font size of the verdict's word and of its reason, as the featured line sets them below and from `sm`. */
  const px = (cls: string) => Number(new RegExp(String.raw`text-\[(\d+)px\] ${cls}`).exec(source)?.[1]);
  const smPx = Number(/font-semibold tracking-\[-0\.03em\] sm:text-\[(\d+)px\]/.exec(source)?.[1]);

  it("films 16:9's Thanksgiving card at a smaller viewport of the 16:9 shape, at a pixel ratio that keeps its pixels", () => {
    expect(screenViewport(record, "tall")).toEqual(FORMATS.tall.viewport);
    expect(screenScale(record, "tall")).toBe(FORMATS.tall.width / FORMATS.tall.viewport.width);
    expect(screenDpr(record, "tall")).toBe(PROMO_DPR.tall);
    const vp = screenViewport(record, "wide");
    expect(vp.width).toBeLessThan(FORMATS.wide.viewport.width);
    expect(vp.height / vp.width).toBeCloseTo(FORMATS.wide.height / FORMATS.wide.width, 2);
    // The screenshot keeps the format's twice-over pixels: viewport times pixel ratio is the format's size, twice.
    expect(vp.width * screenDpr(record, "wide")).toBe(FORMATS.wide.width * PROMO_DPR.wide);
    expect(screenScale(record, "wide")).toBe(FORMATS.wide.width / vp.width);
  });

  it("reads the verdict's words at the size each cut is watched at, which 16:9 at its own viewport could not", () => {
    expect(record.reads).toContain('[data-record-verdict="refused"] .font-semibold');
    expect(record.reads).toContain('[data-record-verdict="refused"] .font-medium');
    const word = px("font-semibold tracking-\\[-0\\.03em\\]");
    const reason = px("font-medium");
    expect(word > 0 && reason > 0 && smPx > 0).toBe(true);
    // The phone layout (9:16 is 540 CSS px across, under `sm`) and the desktop one (16:9's close-up) both read.
    const tall = [{ text: "Refused", px: word * screenScale(record, "tall") }, { text: "Market closed", px: reason * screenScale(record, "tall") }];
    const wide = [{ text: "Refused", px: smPx * screenScale(record, "wide") }, { text: "Market closed", px: reason * screenScale(record, "wide") }];
    expect(legibilityProblems({ sizes: tall, format: "tall" })).toEqual([]);
    expect(legibilityProblems({ sizes: wide, format: "wide" })).toEqual([]);
    // At 16:9's own 1920 px viewport the reason is too small, and a push, capped at MAX_PUSH, cannot make up for it.
    const own = reason * (FORMATS.wide.width / FORMATS.wide.viewport.width);
    expect(own * MAX_PUSH).toBeLessThan(MIN_READ_PX.wide);
    expect(legibilityProblems({ sizes: [{ text: "Market closed", px: own }], format: "wide" })).toEqual([
      `"Market closed" is ${own} px tall in the frame, under the ${MIN_READ_PX.wide} px it needs to read`,
    ]);
    expect(legibilityProblems({ sizes: [], format: "tall" })).toEqual(["the words the shot is about (reads) are not on the page"]);
  });

  it("opens the Thanksgiving shot already printing in, inside the shot", () => {
    expect(record.openAt).toBeGreaterThan(0);
    expect((record.openAt ?? 0) / 1000).toBeLessThan((PROMO_SHOTS[0] as Shot).seconds);
  });

  it("names a viewport of the wrong shape, a crop on a page or outside its recording, and a page with no words to read", () => {
    const frame = { tall: { scrollTo: "#x", top: 0 }, wide: { scrollTo: "#x", top: 0 } };
    const bad = [
      shot({ id: "p", screens: [{ id: "a", kind: "page", path: "/", needs: "#x", frame, viewport: { wide: { width: 1024, height: 768 } }, crop: { wide: { x: 0, y: 0, width: 1, height: 1 } }, openAt: 99_000 }] }),
      shot({ id: "q", screens: [{ id: "b", kind: "page", path: "/", needs: "#x", frame, reads: "#x", viewport: { wide: { width: 2560, height: 1440 } } }] }),
      shot({ id: "c", screens: [{ id: "clip", kind: "clip", clip: "c", viewport: { wide: { width: 960, height: 540 } }, crop: { tall: { x: 0.6, y: 0, width: 0.5, height: 1 } } }] }),
    ];
    const problems = validatePromo(bad, WORDS);
    expect(problems).toContain("promo/p/a: a page needs the selector of the words it is about, to check they read");
    expect(problems).toContain("promo/p/a: a wide viewport keeps the format's shape, 16:9");
    expect(problems).toContain("promo/p/a: a page is brought closer with a viewport, not cropped");
    expect(problems).toContain("promo/p/a: openAt is a time inside the shot, in ms");
    expect(problems).toContain("promo/q/b: a wide viewport is at most the format's 1920 CSS px across");
    expect(problems).toContain("promo/c/clip: a recording is brought closer with a crop, not a viewport");
    expect(problems).toContain("promo/c/clip: a tall crop is a region inside the recording, as fractions of its width and height");
  });
});

describe("the promo's words", () => {
  it("say Claude or Maat's agent for the AI, never Maat alone", () => {
    for (const [id, text] of Object.entries(WORDS.lines)) expect(text, id).not.toMatch(/\bMaat\b(?!'s agent)/);
  });

  it("send the line itself to the voice, with no tag added", () => {
    const voice = WORDS.voice as { voiceId: string; model: string; settings: unknown; outputFormat: string };
    for (const text of Object.values(WORDS.lines)) {
      const req = ttsRequest(voice, text);
      expect(req.body.text).toBe(text);
      expect(req.body.model_id).toBe("eleven_v3");
      expect(req.path).toBe(`/v1/text-to-speech/${voice.voiceId}/with-timestamps?output_format=mp3_44100_128`);
    }
  });
});

describe("the stepper's clock", () => {
  it("moves the JS clock by whole ms that always add up to the frames' time", () => {
    expect(STEP_FPS).toBe(PROMO_FPS);
    expect(frameMs(30)).toBe(1000);
    let sum = 0;
    for (let k = 1; k <= 300; k++) {
      const step = clockStep(k);
      expect([33, 34]).toContain(step);
      sum += step;
      expect(sum).toBe(Math.round(frameMs(k)));
    }
  });
});

describe("the no-slideshow gate", () => {
  it("fails a cut with more than 35% frozen, read by freezedetect at the audit's settings", () => {
    expect(MAX_FROZEN_SHARE).toBe(0.35);
    expect(FREEZE).toEqual({ noise: 0.001, minSeconds: 0.5 });
    expect(arg(freezeArgs("cut.mp4"), "-vf")).toBe("freezedetect=n=0.001:d=0.5");
    expect(freezeReport([{ start: 0, end: 10.5 }], 30)).toMatchObject({ frozenSeconds: 10.5, share: 0.35, pass: true });
    expect(freezeReport([{ start: 0, end: 10.6 }], 30)).toMatchObject({ share: 0.3533, pass: false });
  });

  it("reads closed spans and counts a span still open at the end of the file", () => {
    const log = [
      "[freezedetect @ 0x1] lavfi.freezedetect.freeze_start: 1.5",
      "[freezedetect @ 0x1] lavfi.freezedetect.freeze_duration: 2",
      "[freezedetect @ 0x1] lavfi.freezedetect.freeze_end: 3.5",
      "[freezedetect @ 0x1] lavfi.freezedetect.freeze_start: 26.2",
    ].join("\n");
    const spans = frozenSpans(log, 30);
    expect(spans).toEqual([
      { start: 1.5, end: 3.5 },
      { start: 26.2, end: 30 },
    ]);
    const report = freezeReport(spans, 30);
    expect(report).toMatchObject({ frozenSeconds: 5.8, spans: 2, pass: true });
    expect(freezeLine(report)).toMatch(/^5\.8 s of 30\.0 s frozen \(19\.3%, 2 spans\): PASS/);
    expect(frozenByShot(spans, [
      { id: "a", start: 0, end: 7.5 },
      { id: "b", start: 25, end: 30 },
    ])).toEqual([
      { id: "a", start: 0, end: 7.5, frozenSeconds: 2 },
      { id: "b", start: 25, end: 30, frozenSeconds: 3.8 },
    ]);
  });

  it("counts a held frame under a push-in as still, from what the capture filmed", () => {
    // A shot films until its animations end and holds its last frame; a push keeps freezedetect from seeing that hold.
    const shots = [
      { id: "card", seconds: 7.5, kind: "frames", filmedFrames: 14, placeholder: false },
      { id: "slate", seconds: 7.5, kind: "frames", filmedFrames: 225, placeholder: true },
      { id: "clip", seconds: 5, kind: "video", recorded: 3, placeholder: false },
      { id: "short-hold", seconds: 5, kind: "frames", filmedFrames: 140, placeholder: false },
      { id: "end", seconds: 5, kind: "frames", filmedFrames: 36, placeholder: false },
    ];
    const h = heldFrames(shots, 30);
    expect(h.byShot.map((s) => [s.id, s.frames, s.held])).toEqual([
      ["card", 225, 211],
      ["slate", 225, 0],
      ["clip", 150, 60],
      // 10 frames is a third of a second, under freezedetect's half-second span, so it is not counted.
      ["short-hold", 150, 0],
      ["end", 150, 114],
    ]);
    expect(h).toMatchObject({ frames: 900, held: 385, share: 0.4278, limit: MAX_FROZEN_SHARE, pass: false });
    expect(h.readyShotsOnly).toEqual({ frames: 675, held: 385, share: 0.5704 });
    expect(heldLine(h)).toBe("385 of 900 frames held (42.8%): FAIL, the gate allows 35%");
    // A shot whose animations run to its last frame holds nothing.
    expect(heldFrames([{ id: "moving", seconds: 5, kind: "frames", filmedFrames: 150 }], 30)).toMatchObject({ held: 0, share: 0, pass: true });
  });

  it("reads frame 0's luma spread, so a cut never opens on a plain page", () => {
    const args = openingArgs("picture.mp4");
    expect(arg(args, "-vf")).toBe("signalstats,metadata=mode=print");
    expect(arg(args, "-frames:v")).toBe("1");
    const log = (min: number, max: number) => `[Parsed_metadata_1 @ 0x1] frame:0 pts:0\n[Parsed_metadata_1 @ 0x1] lavfi.signalstats.YMIN=${min}\n[Parsed_metadata_1 @ 0x1] lavfi.signalstats.YAVG=200.5\n[Parsed_metadata_1 @ 0x1] lavfi.signalstats.YMAX=${max}`;
    expect(openingReport(log(16, 235))).toEqual({ ymin: 16, ymax: 235, range: 219, min: OPENING_MIN_RANGE, pass: true });
    expect(openingReport(log(230, 235))).toMatchObject({ range: 5, pass: false });
    expect(() => openingReport("nothing")).toThrow(/no luma/);
  });

  it("passes a cut only when the picture without its push-ins, the held frames and frame 0 all pass", () => {
    const ok = { pass: true, line: "0.0 s of 30.0 s frozen (0.0%, 0 spans): PASS, the gate allows 35%" };
    const frozen = { pass: false, line: "27.0 s of 30.0 s frozen (90.0%, 2 spans): FAIL, the gate allows 35%" };
    const held = (n: number) => ({ held: n, frames: 900, share: n / 900, limit: 0.35, pass: n / 900 <= 0.35 });
    const opening = { pass: true, range: 219, min: OPENING_MIN_RANGE };
    expect(slideshowVerdict({ pushed: ok, still: ok, held: held(0), opening })).toEqual({ pass: true, why: [], pushed: ok.line });
    // The pushed picture passing never passes the cut on its own.
    const stills = slideshowVerdict({ pushed: ok, still: frozen, held: held(810), opening: { pass: false, range: 5, min: OPENING_MIN_RANGE } });
    expect(stills.pass).toBe(false);
    expect(stills.why).toEqual([
      `without its push-ins the picture is ${frozen.line}`,
      "810 of 900 frames held (90.0%): FAIL, the gate allows 35%",
      `frame 0 is a plain page (luma spread 5, at least ${OPENING_MIN_RANGE} needed)`,
    ]);
    expect(slideshowVerdict({ pushed: ok, still: ok, held: held(400), opening }).pass).toBe(false);
  });
});

describe("the karaoke captions", () => {
  const text = "Thanksgiving. Claude proposed a buy, expecting a no. The vault said no.";

  it("time each word by the voice's own characters, which must spell the line sent", () => {
    const words = wordTimes(text, alignmentOf(text));
    expect(words.map((w) => w.word).join(" ")).toBe(text);
    expect(words[0]).toEqual({ word: "Thanksgiving.", start: 0, end: 0.65 });
    expect(lineSpan(words)).toEqual({ start: 0, end: 3.55 });
    expect(() => wordTimes(text, alignmentOf("Thanksgiving. Claude proposed a sell."))).toThrow(/not the line sent/);
  });

  it("fill each word in as it is said, from the first sound to a short hold after the last, never past the shot", () => {
    const words = wordTimes("Every trade is weighed.", alignmentOf("Every trade is weighed.", 0.1));
    const layout = { lines: [["Every", "trade"], ["is", "weighed."]], text: { x: 540, y: 1474 } };
    expect(dialogue({ words, at: 25.25, until: 30, hold: CAPTION_HOLD, layout })).toBe(
      "Dialogue: 1,0:00:25.25,0:00:27.90,Caption,,0,0,0,,{\\an8\\pos(540,1474)}{\\kf60}Every {\\kf60}trade\\N{\\kf30}is {\\kf80}weighed.",
    );
    expect(dialogue({ words, at: 25.25, until: 27, hold: CAPTION_HOLD, layout })).toMatch(/^Dialogue: 1,0:00:25\.25,0:00:27\.00,/);
    expect(() => dialogue({ words, at: 0, until: 5, hold: 0, layout: { ...layout, lines: [["Every"], ["is", "weighed."]] } })).toThrow(/in order/);
    expect(() => dialogue({ words: [{ word: "{\\b1}x", start: 0, end: 1 }], at: 0, until: 5, hold: 0, layout })).toThrow(/cannot hold/);
  });

  it("measure each line with the caption font's own glyph widths, as libass sizes it", () => {
    const font = fontMetrics(readFileSync(join(REPO_ROOT, "web/node_modules/geist/dist/fonts", KARAOKE_STYLE.fontFile)));
    expect(font).toMatchObject({ unitsPerEm: 1000, winAscent: 1088, winDescent: 262 });
    // Measured on a frame libass drew at size 50: this line ran 595 px.
    expect(Math.round(textWidth(font, "Thanksgiving. Claude proposed a", 50))).toBe(595);
    expect(() => textWidth(font, "\u{1F600}", 50)).toThrow(/no glyph/);
  });

  it("break a line into the fewest even lines that fit, after punctuation where it can", () => {
    const width = (line: string) => line.length * 10;
    expect(balancedLines("one two three".split(" "), width, 200)).toEqual([["one", "two", "three"]]);
    expect(balancedLines("Basescan says Success: a no is recorded, not reverted.".split(" "), width, 330)).toEqual([
      ["Basescan", "says", "Success:"],
      ["a", "no", "is", "recorded,", "not", "reverted."],
    ]);
    expect(() => balancedLines(["unbreakable"], width, 50)).toThrow(/wider than a caption line/);
  });

  it("set every promo line on the panel within its width and above the frame's bottom, in both cuts", () => {
    const font = fontMetrics(readFileSync(join(REPO_ROOT, "web/node_modules/geist/dist/fonts", KARAOKE_STYLE.fontFile)));
    for (const format of PROMO_FORMATS) {
      const s = KARAOKE_STYLE[format as "tall" | "wide"];
      const widthOf = (line: string) => textWidth(font, line, s.size);
      for (const [id, text] of Object.entries(WORDS.lines)) {
        const layout = captionLayout(format, text.split(" "), widthOf);
        expect(layout.lines.flat().join(" "), id).toBe(text);
        for (const line of layout.lines) expect(widthOf(line.join(" ")), `${format} ${id}`).toBeLessThanOrEqual(s.maxWidth);
        expect(layout.text.y).toBeGreaterThan(s.panelTop);
        expect(s.textTop + layout.lines.length * s.size).toBeLessThanOrEqual(FORMATS[format as keyof typeof FORMATS].height - s.appBottom);
      }
    }
  });

  it("set the site's Geist SemiBold on the film's chassis, one panel under every voiced shot", () => {
    expect(assTime(3725.456)).toBe("1:02:05.46");
    expect(assColour("#0B0D12")).toBe("&H00120D0B");
    for (const format of PROMO_FORMATS) {
      const head = assHeader(format);
      const f = FORMATS[format as keyof typeof FORMATS];
      expect(head).toContain(`PlayResX: ${f.width}`);
      expect(head).toContain(`PlayResY: ${f.height}`);
      // No line wraps on its own (WrapStyle 2): the layout breaks them. The ahead colour and the chassis are the film's.
      expect(head).toContain("WrapStyle: 2");
      expect(head).toMatch(new RegExp(`^Style: Caption,Geist SemiBold,${KARAOKE_STYLE[format as "tall" | "wide"].size},&H00FFFFFF,&H00A0908A,&H00120D0B,&H00120D0B,`, "m"));
    }
    expect(panelEvent("tall", { from: 0, to: 25.2, fadeOut: 0.4 })).toBe(
      "Dialogue: 0,0:00:00.00,0:00:25.20,Panel,,0,0,0,,{\\an7\\pos(0,1430)\\fad(0,400)\\p1}m 0 0 l 1080 0 l 1080 490 l 0 490{\\p0}",
    );
    const words = wordTimes("Every trade is weighed.", alignmentOf("Every trade is weighed."));
    const file = assFile("wide", [{ words, at: 1, until: 5 }], CAPTION_HOLD, (line) => line.length * 20, { from: 0, to: 5, fadeOut: 0 });
    expect(file.split("\n").filter((l) => l.startsWith("Dialogue:"))).toHaveLength(2);
  });
});

describe("the framing of a page shot", () => {
  it("names a line of text that the frame's top or the caption panel cuts at any moment of the push", () => {
    const push = { zoom: 1.04, focus: { y: 426 } };
    expect(framingProblems({ lines: [{ top: 40, bottom: 80 }, { top: 1340, bottom: 1376 }, { top: 1440, bottom: 1494 }], panelTop: 1430, push })).toEqual([]);
    // 1390 to 1420 sweeps down to 1429 to 1460 by the end of the push, across the panel's top.
    expect(framingProblems({ lines: [{ top: 1390, bottom: 1420 }], panelTop: 1430, push })).toEqual(["a line of text at 1390 to 1420 px is cut by the caption panel's top at 1430 px"]);
    expect(framingProblems({ lines: [{ top: 10, bottom: 30 }], panelTop: null, push: { zoom: 1.06, focus: { y: 500 } } })).toEqual([
      "a line of text at 10 to 30 px is cut by the frame's top edge",
    ]);
    expect(framingProblems({ lines: [{ top: -20, bottom: 10 }], panelTop: null, push: null })).toHaveLength(1);
  });
});

describe("what never shows in a promo frame", () => {
  const rules = forbiddenRules({ hosts: rpcHosts(lf("web/lib/live/rpc.ts")), users: ["somebody", "ab"] });

  it("reads the site's RPC hosts from web/lib/live/rpc.ts", () => {
    expect(rpcHosts(lf("web/lib/live/rpc.ts"))).toEqual(["base-rpc.publicnode.com", "mainnet.base.org"]);
    expect(() => rpcHosts("export const X = 1;")).toThrow(/LIVE_RPCS/);
  });

  it("catches an RPC host, an ANTc row, a GitHub button, a file path and a username", () => {
    const hit = (text: string) => forbiddenIn(text, rules);
    expect(hit("read from mainnet.base.org")[0]).toMatch(/^an RPC host/);
    expect(hit("via base-rpc.publicnode.com")[0]).toMatch(/^an RPC host/);
    expect(hit("some-rpc.example.com")[0]).toMatch(/^an RPC host/);
    expect(hit("ANTc 0.00")[0]).toMatch(/^an ANTc row/);
    expect(hit("View on GitHub https://github.com/x/y")[0]).toMatch(/^a GitHub button or link/);
    expect(hit("E:\\APP2028\\out")[0]).toMatch(/^a file path/);
    expect(hit("see /home/me/x")[0]).toMatch(/^a file path/);
    expect(hit("file:///c/x.html")[0]).toMatch(/^a file path/);
    expect(hit("signed by Somebody")[0]).toMatch(/^a username/);
    // A name too short to identify anyone is not a rule.
    expect(rules.map((r) => r.id)).toEqual(["rpc-host", "antc", "github", "path", "user"]);
  });

  it("passes every word the promo's cards and slates show", () => {
    for (const s of PROMO_SHOTS) {
      const hook = s.screens.find((x) => x.waitsFor);
      const shown = cardWords({ words: { ...WORDS.cards.end, ...WORDS.cards.placeholder }, title: s.title, waitsFor: hook?.waitsFor ?? "" });
      expect(forbiddenIn(shown.join("\n"), rules), s.id).toEqual([]);
    }
    expect(forbiddenIn(Object.values(WORDS.lines).join("\n"), rules)).toEqual([]);
  });

  it("drops the nav bar and its GitHub button from the promo's frame, keeping the film's own rules", () => {
    expect(PROMO_FRAME_CSS.startsWith(FRAME_CSS)).toBe(true);
    expect(PROMO_FRAME_CSS).toContain("[data-nav-bar]{display:none !important}");
    expect(lf("web/components/live/NavDock.tsx")).toContain('data-nav-bar=""');
    expect(PROMO_FRAME_CSS).toContain('a[href*="github.com"]{visibility:hidden !important}');
  });
});

describe("the type cards", () => {
  it("move on the site's own motion tokens, read from web/app/globals.css", () => {
    expect(Object.keys(MOTION)).toEqual([...MOTION_TOKENS]);
    expect(MOTION["--ease-needle"]).toMatch(/^linear\(/);
    expect(() => siteMotion(":root{}")).toThrow(/--ease-needle/);
    expect(risingWords("Every trade", 120)).toBe('<span class="w" style="--i:0;--at:120ms">Every</span> <span class="w" style="--i:1;--at:120ms">trade</span>');
  });

  it("end on the mark, the sign-off, the address to brief Maat's agent, the footer and the AI disclosure, in that order", () => {
    for (const format of PROMO_FORMATS) {
      const html = promoEndCardHtml({ format, mark: MARK, motion: MOTION, words: WORDS.cards.end });
      const body = html.slice(html.indexOf("<body>")).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
      const at = (s: string) => body.indexOf(s);
      expect(at("maat")).toBeGreaterThanOrEqual(0);
      expect(at("Every trade is weighed.")).toBeGreaterThan(at("maat"));
      expect(at("maatonbase.xyz/ask")).toBeGreaterThan(at("Every trade is weighed."));
      expect(at(FOOTER)).toBeGreaterThan(at("maatonbase.xyz/ask"));
      expect(at(FILM.disclosure)).toBeGreaterThan(at(FOOTER));
      expect(html).toContain(MARK);
      for (const [, stack] of html.matchAll(/font-family:([^;}]+)/g)) expect(stack).toMatch(/^"Geist( Mono)?"/);
      expect(html).not.toMatch(/<audio|<video|<script/);
    }
    expect(END_CARD_AT.signOff).toBeLessThan(END_CARD_AT.url);
    expect(() => promoEndCardHtml({ format: "tall", mark: "", motion: MOTION, words: WORDS.cards.end })).toThrow(/mark/);
  });

  it("label a slot with no screen PLACEHOLDER, for a local dry run only", () => {
    const html = placeholderSlateHtml({ format: "tall", motion: MOTION, title: "A brief weighed on /ask", waitsFor: "a brief (feat/ask-weigh)", words: WORDS.cards.placeholder });
    expect(html).toContain(">PLACEHOLDER<");
    expect(html).toContain("Local dry run only. This slot is never posted.");
    expect(html).toContain("Waits for a brief (feat/ask-weigh).");
  });
});

describe("the music", () => {
  it("is one Eleven Music bed whose chunks follow the cut, bar for bar, in the film's sound", () => {
    const { total } = promoTimeline();
    const plan = compositionPlan({ total });
    expect(plan.model_id).toBe("music_v2_5");
    expect(seconds(plan)).toBe(total);
    const chunks = plan.composition_plan.chunks;
    expect(chunks.map((c) => c.duration_ms / 1000 / BAR_SECONDS)).toEqual([2, total / BAR_SECONDS - 4, 2]);
    for (const c of chunks) {
      expect(c.negative_styles).toEqual(expect.arrayContaining(["vocals", "spoken word", "trailer hits"]));
      expect(c.text).toMatch(/instrumental/);
    }
    expect(chunks[0]?.positive_styles).toContain("96 BPM");
    expect(() => compositionPlan({ total: 10 })).toThrow(/no room/);
    // The bed's budget guard: a 30 s bed is estimated within the run's cap with room for every line.
    expect(Math.ceil(total * MUSIC_CREDITS_PER_SECOND * 1.2)).toBeLessThan(1000);
  });
});

describe("the ElevenLabs calls", () => {
  it("take the key from the environment only, and say how to pass it without printing one", () => {
    expect(API).toBe("https://api.elevenlabs.io");
    expect(apiKey({ ELEVENLABS_API_KEY: " k " })).toBe("k");
    expect(() => apiKey({})).toThrow(/--env-file/);
  });

  it("never spend past the run's cap, and read what is left from the subscription", () => {
    expect(ttsCredits("Every trade is weighed.")).toBe(23);
    expect(budgetProblem({ spent: 5500, estimate: 500, cap: 6000 })).toBeNull();
    expect(budgetProblem({ spent: 5500, estimate: 501, cap: 6000 })).toMatch(/stops here/);
    expect(remainingCredits({ character_count: 19343, character_limit: 40000, tier: "starter" })).toEqual({ used: 19343, limit: 40000, remaining: 20657, tier: "starter" });
    expect(() => remainingCredits({})).toThrow(/character_count/);
  });
});

describe("the promo's ffmpeg arguments", () => {
  it("push in with a smoothstep zoom that keeps the focus point still", () => {
    expect(pushFilter({ from: 1.2, to: 7.5, zoom: 1.12, focus: { x: 540, y: 900 } }, "tall")).toBe(
      "scale=2160:3840:flags=lanczos,zoompan=z='1+0.12*clip((it-1.2)/6.3,0,1)*clip((it-1.2)/6.3,0,1)*(3-2*clip((it-1.2)/6.3,0,1))':x='1080*(1-1/zoom)':y='1800*(1-1/zoom)':d=1:s=1080x1920:fps=30",
    );
  });

  it("pad each inner end of a segment by half a dissolve, so each dissolve is centred on its cut", () => {
    const vf = arg(promoSegmentArgs({ list: "frames.txt", format: "wide", seconds: 5, padStart: true, padEnd: false, out: "s.mp4" }), "-vf");
    expect(vf).toBe("fps=30,scale=1920:1080:flags=lanczos,setsar=1,trim=duration=5,setpts=PTS-STARTPTS,tpad=start_mode=clone:start_duration=0.2,setpts=N/(30*TB),format=yuv420p");
    const args = pictureArgs({ segments: ["a.mp4", "b.mp4", "c.mp4"], cuts: [7.5, 15], out: "p.mp4" });
    expect(arg(args, "-filter_complex")).toBe(
      "[0:v][1:v]xfade=transition=fade:duration=0.4:offset=7.3[x1];[x1][2:v]xfade=transition=fade:duration=0.4:offset=14.8[v]",
    );
    expect(() => pictureArgs({ segments: ["a.mp4"], cuts: [1], out: "p.mp4" })).toThrow(/one cut/);
  });

  it("fit an owner recording as the film does, holding its last frame to the shot's length", () => {
    const graph = arg(promoClipArgs({ file: "clip.mp4", format: "wide", source: { width: 1280, height: 1024 }, seconds: 5, padStart: true, padEnd: true, out: "s.mp4" }), "-filter_complex");
    expect(graph).toBe(
      "[0:v]scale=1350:1080:flags=lanczos,pad=1920:1080:285:0:color=0x0B0D12,setsar=1[base];[base]fps=30,tpad=stop_mode=clone:stop_duration=5,trim=duration=5,setpts=PTS-STARTPTS,tpad=start_mode=clone:start_duration=0.2,tpad=stop_mode=clone:stop_duration=0.2,setpts=N/(30*TB),format=yuv420p[v]",
    );
  });

  it("crop an owner recording to its region, on even pixels inside it, before fitting it to the format", () => {
    expect(cropPixels({ x: 0.1, y: 0.2, width: 0.5, height: 0.5 }, { width: 1920, height: 1080 })).toEqual({ x: 192, y: 216, width: 960, height: 540 });
    // Odd sizes round to even ones, and a region that would run past the edge is moved back inside.
    expect(cropPixels({ x: 0.9, y: 0.9, width: 0.333, height: 0.333 }, { width: 1279, height: 721 })).toEqual({ x: 853, y: 481, width: 426, height: 240 });
    const crop = { x: 0.1, y: 0.2, width: 0.5, height: 0.5 };
    for (const format of ["tall", "wide"]) {
      const graph = arg(promoClipArgs({ file: "clip.mp4", format, source: { width: 1920, height: 1080 }, crop, seconds: 5, padStart: false, padEnd: false, out: "s.mp4" }), "-filter_complex");
      expect(graph.startsWith("[0:v]crop=960:540:192:216[src];[src]"), format).toBe(true);
      expect(graph.match(/\[0:v\]/g), format).toHaveLength(1);
    }
  });

  it("lay each line over the bed, which ducks under the voice and fades over the last bar", () => {
    const graph = arg(mixArgs({ bed: "bed.mp3", lines: [{ file: "a.mp3", at: 0.25 }, { file: "b.mp3", at: 7.75 }], total: 30, out: "mix.wav" }), "-filter_complex");
    expect(graph).toContain("atrim=0:30,afade=t=out:st=27.5:d=2.5,volume=0.5[bed]");
    expect(graph).toContain("[1:a]aresample=48000,aformat=channel_layouts=stereo,adelay=250|250[l0]");
    expect(graph).toContain("adelay=7750|7750[l1]");
    expect(graph).toContain("[bed][vkey]sidechaincompress=");
  });

  it("normalise the sound to the film's loudness in two passes", () => {
    expect(LOUDNESS).toEqual({ I: -16, TP: -1.5, LRA: 11 });
    expect(arg(loudnormArgs({ input: "mix.wav" }), "-af")).toBe("loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json");
    const measured = { input_i: "-20.1", input_tp: "-4.0", input_lra: "5.2", input_thresh: "-30.4", target_offset: "0.3" };
    expect(arg(loudnormArgs({ input: "mix.wav", out: "s.wav", measured }), "-af")).toBe(
      "loudnorm=I=-16:TP=-1.5:LRA=11:measured_I=-20.1:measured_TP=-4.0:measured_LRA=5.2:measured_thresh=-30.4:offset=0.3:linear=true:print_format=json",
    );
    expect(loudnormJson('[Parsed_loudnorm_0 @ 0x1]\n{\n\t"input_i" : "-20.10",\n\t"input_tp" : "-4.00"\n}\n')).toEqual({ input_i: "-20.10", input_tp: "-4.00" });
    expect(() => loudnormJson("no json")).toThrow(/no measurement/);
  });

  it("burn the captions in with libass from files named without a drive letter, and lay out the contact sheet", () => {
    const args = cutArgs({ picture: "picture.mp4", audio: "sound.wav", ass: "captions.ass", fontsDir: "../fonts", out: "cut.mp4" });
    expect(arg(args, "-filter_complex")).toBe("[0:v]subtitles=filename=captions.ass:fontsdir=../fonts,format=yuv420p[v]");
    expect(args).toEqual(expect.arrayContaining(["+faststart", "aac", "libx264"]));
    const sheet = arg(contactSheetArgs({ input: "cut.mp4", total: 30, format: "tall", font: "fonts/GeistMono-Regular.ttf", out: "sheet.png" }), "-vf");
    expect(sheet).toContain("scale=270:-2");
    expect(sheet).toContain("tile=7x5");
    expect(sheet).toContain("drawtext=fontfile=fonts/GeistMono-Regular.ttf");
  });
});
