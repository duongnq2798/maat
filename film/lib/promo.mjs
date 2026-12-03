// The promo: a 22-30 s cut in 9:16 first, then 16:9, built from the film's own tools (redesign proposal of 30 Nov
// 2026, section 5, "VIDEO: extend film/, not Remotion"). Pure data and arithmetic, no I/O, so the web unit tests check
// it in CI without ffmpeg, a browser or the network. film/promo/*.mjs run it on the owner's PC.

import { layoutFilter, layoutPlan } from "./ffmpeg.mjs";
import { FORMATS } from "./formats.mjs";

/** The promo's frame rate, the film's. */
export const PROMO_FPS = 30;
/** The promo's length must land in this window, in seconds. */
export const PROMO_SECONDS = Object.freeze({ min: 22, max: 30 });
/** The cuts, 9:16 first (it is the one people watch on a phone), then 16:9. */
export const PROMO_FORMATS = Object.freeze(["tall", "wide"]);
/**
 * The pixel ratio each cut is captured at: twice the format's CSS size in both, so a push-in reads its frames from
 * twice the pixels it shows, and the 16:9 cut is downscaled from 3840x2160 rather than filmed at 1920x1080.
 */
export const PROMO_DPR = Object.freeze({ tall: 2, wide: 2 });
/** The music's tempo: at 96 BPM a bar lasts 2.5 s, so every shot below is a whole number of bars. */
export const PROMO_BPM = 96;
export const BAR_SECONDS = (60 / PROMO_BPM) * 4;
/** The dissolve at each cut, centred on it, in seconds. */
export const XFADE_SECONDS = 0.4;
/** Where a shot's voice line starts, after the shot's cut, in seconds. */
export const VOICE_LEAD = 0.25;
/** How long a caption stays after its line's last sound, in seconds, never past its shot. */
export const CAPTION_HOLD = 0.35;

/**
 * The shots, in order. Each names its voice line in film/promo.json and the screens that can fill it, best first. A
 * screen is one of:
 * - page: the live site at `path`, ready once the page has `needs`; `frame` says where to scroll per format (an
 *   element and its distance from the top, in CSS px), `arm` whether the animations on the page restart when the shot
 *   starts, `openAt` how far into them, in ms, the shot's first frame is (so it opens on a page already printing in,
 *   not a blank one), and `push` a slow push-in toward the centre of `focus`, from `from` to `to` seconds, to
 *   `zoom` in each format. The page must end above the caption panel (lib/karaoke.mjs KARAOKE_STYLE) all through the
 *   push, and a push stays small, so no text reaches the frame's edge. `viewport` films a format at a smaller CSS
 *   viewport of the same shape, so the page lays itself out at that size and every line of it is larger in the frame
 *   (screenScale; a viewport two thirds of the format's CSS width is a 1.5x close-up), at a pixel ratio that keeps the
 *   screenshot as sharp (screenDpr). `reads` is the selector of the words the shot is about: each of their lines must
 *   be at least MIN_READ_PX tall in the frame, or the capture stops;
 * - clip: an owner recording in film/input/ under the base name `clip`, ready once the file is there; `crop` cuts a
 *   region out of it per format, as fractions of the recording's width and height, before it is fitted to the format;
 * - card: a type card that lib/kinetic.mjs draws from film/promo.json, with a `push` like a page's.
 * A screen with `waitsFor` and no `path` is a hook for a page that is not on the site yet: it is never ready until a
 * later PR fills in its path, needs and frame. When no screen is ready, a dry run shows a slate labelled PLACEHOLDER
 * and --final stops, so a posted cut never shows one.
 * @typedef {{ x: number, y: number, width: number, height: number }} Crop
 * @typedef {{ id: string, kind: "page" | "clip" | "card", path?: string | null, needs?: string, waitsFor?: string, label?: string, frame?: Record<string, { scrollTo: string, top: number }>, viewport?: Record<string, { width: number, height: number }>, reads?: string, openAt?: number, arm?: "restart" | "keep", push?: { from: number, to: number, zoom: Record<string, number>, focus: string }, clip?: string, crop?: Record<string, Crop>, card?: string }} Screen
 * A shot's line is burned in as a karaoke caption unless `caption` is false.
 * @typedef {{ id: string, seconds: number, line: string, title: string, caption?: boolean, screens: readonly Screen[] }} PromoShot
 */
/** @type {readonly PromoShot[]} */
export const PROMO_SHOTS = Object.freeze([
  {
    id: "thanksgiving",
    // Three bars: its line, said word for word, lasts about six seconds.
    seconds: 3 * BAR_SECONDS,
    line: "thanksgiving",
    title: "The recorded Thanksgiving Decision weighs",
    screens: [
      {
        id: "decision-page",
        kind: "page",
        path: null,
        waitsFor: "the Decision's own page, its Balance lighting the checks in order, tipping at the market session and stamping MARKET_CLOSED (feat/ledger-decision-pages with feat/ledger-replay)",
      },
      {
        id: "record",
        kind: "page",
        path: "/",
        label: "the landing's On the record, Thanksgiving: Decision 3's featured line under the wall of marks, from the committed record",
        needs: '#record-featured-holiday [data-record-verdict="refused"]',
        // Since the wall of marks (spec 2026-12-03 section 4.2) the shot opens on Decision 3's featured line, which is
        // drawn at once, and pushes toward Decision 3's outlined tile. 16:9 films the desktop layout at 1024x576 CSS px,
        // a 1.875x close-up of the 1920 px page, so the verdict's words read at X's desktop timeline size. The posted
        // film is not re-cut by this change; a new cut re-checks the framing.
        frame: { tall: { scrollTo: "#record-featured-holiday", top: 14 }, wide: { scrollTo: "#record-featured-holiday", top: 16 } },
        viewport: { wide: { width: 1024, height: 576 } },
        reads: '#record-featured-holiday [data-record-verdict="refused"] .font-semibold, #record-featured-holiday [data-record-verdict="refused"] .font-medium',
        arm: "restart",
        openAt: 160,
        push: { from: 0.3, to: 3 * BAR_SECONDS, zoom: { tall: 1.04, wide: 1.04 }, focus: '#record [data-feature="holiday"]' },
      },
    ],
  },
  {
    id: "replay",
    seconds: 3 * BAR_SECONDS,
    line: "replay",
    title: "The Decision replayed from its raw bytes",
    screens: [
      {
        id: "v2-replay",
        kind: "page",
        path: null,
        waitsFor: "the replay of the Thanksgiving Decision from its raw bytes, labelled REPLAY and cropped in close (feat/ledger-replay)",
      },
    ],
  },
  {
    id: "basescan",
    seconds: 2 * BAR_SECONDS,
    line: "basescan",
    title: "Basescan reads Success, with the note",
    screens: [
      {
        id: "basescan-clip",
        kind: "clip",
        clip: "basescan-success-note",
        waitsFor: "an owner recording of Basescan's Success beside the site's note, once fix/basescan-success-note is live",
      },
    ],
  },
  {
    id: "ask",
    seconds: 2 * BAR_SECONDS,
    line: "ask",
    title: "A brief weighed on /ask",
    screens: [
      {
        id: "ask-weigh",
        kind: "page",
        path: null,
        waitsFor: "a brief weighed on /ask, the owner's brief labelled team (feat/ask-weigh)",
      },
    ],
  },
  {
    id: "end",
    seconds: 2 * BAR_SECONDS,
    line: "end",
    // The card sets the sign-off in its own type, word for word the line said over it, so no caption repeats it.
    caption: false,
    title: "End card",
    // It keeps moving after its words print in: a slow push toward the sign-off, to the last frame.
    screens: [{ id: "end-card", kind: "card", card: "end", push: { from: 0.3, to: 2 * BAR_SECONDS, zoom: { tall: 1.04, wide: 1.04 }, focus: "h1" } }],
  },
]);

/** The owner recordings the promo can use, by the base name they drop into film/input/. */
export const PROMO_CLIPS = Object.freeze(PROMO_SHOTS.flatMap((s) => s.screens.filter((x) => x.kind === "clip").map((x) => /** @type {string} */ (x.clip))));

/** Every shot with its start and end in the cut, in seconds: each starts where the one before ends. */
export function promoTimeline(shots = PROMO_SHOTS) {
  let start = 0;
  const out = shots.map((shot) => {
    const s = { ...shot, start, end: round(start + shot.seconds) };
    start = s.end;
    return s;
  });
  return { shots: out, total: start };
}

/**
 * Whether each voiced line fits its shot: placed VOICE_LEAD after the shot's cut, its last sound must come before the
 * dissolve into the next shot begins (half a dissolve before the cut), so no line is said over the wrong picture.
 * `spans` maps a line's id to its sound's { start, end } in its own clip (lib/karaoke.mjs lineSpan).
 * @param {{ id: string, line: string, start: number, end: number }[]} shots
 * @param {Record<string, { start: number, end: number } | undefined>} spans
 */
export function lineFit(shots, spans) {
  // A shot with no line (a v2 end card said over by the line before it) has nothing to fit. A line may run through a
  // later shot (lib/plans.mjs lineThrough): its room then ends before that shot's dissolve, `lineEnd`.
  return shots.filter((s) => s.line !== null).map((s) => {
    const span = spans[s.line];
    const room = round((s.lineEnd ?? s.end) - s.start - VOICE_LEAD - XFADE_SECONDS / 2);
    if (!span) return { id: s.id, line: s.line, sound: null, room, fits: false, why: "no voice for this line" };
    const sound = round(span.end);
    const fits = sound <= room;
    return { id: s.id, line: s.line, sound, room, fits, why: fits ? null : `the line lasts ${sound} s and the shot has ${room} s before its dissolve` };
  });
}

/**
 * The screen a shot shows: its first ready one (`ready(screen)`), or null when none is, and the screens it passed
 * over with what each waits for, so the render can say why.
 * @param {PromoShot} shot @param {(screen: Screen) => boolean} ready
 */
export function chooseScreen(shot, ready) {
  const skipped = [];
  for (const screen of shot.screens) {
    if (screen.kind === "page" && !screen.path) {
      skipped.push({ id: screen.id, why: `waits for ${screen.waitsFor}` });
      continue;
    }
    if (ready(screen)) return { screen, skipped };
    skipped.push({ id: screen.id, why: screen.waitsFor ? `waits for ${screen.waitsFor}` : "not ready" });
  }
  return { screen: null, skipped };
}

/**
 * The lines of text a page shot's framing cuts: a line that the frame's top edge or the caption panel's top edge
 * crosses at any moment of the shot. A push moves each line steadily from where it starts (zoom 1) to where it ends
 * (the push's zoom, about the focus), so a line is cut when the span it sweeps holds an edge. `lines` are each line's
 * { top, bottom } on the unzoomed frame, in the format's pixels; `push` has its zoom and focus in the same pixels.
 * @param {{ lines: { top: number, bottom: number }[], panelTop: number | null, push: { zoom: number, focus: { y: number } } | null }} o
 */
export function framingProblems({ lines, panelTop, push }) {
  const z = push ? push.zoom : 1;
  const fy = push ? push.focus.y : 0;
  const end = (/** @type {number} */ y) => fy + (y - fy) * z;
  const edges = [{ y: 0, what: "the frame's top edge" }, ...(panelTop === null ? [] : [{ y: panelTop, what: `the caption panel's top at ${panelTop} px` }])];
  const out = [];
  for (const l of lines) {
    const top = Math.min(l.top, end(l.top));
    const bottom = Math.max(l.bottom, end(l.bottom));
    for (const e of edges) if (top < e.y && bottom > e.y) out.push(`a line of text at ${Math.round(l.top)} to ${Math.round(l.bottom)} px is cut by ${e.what}`);
  }
  return out;
}

/** The most a push may close in: past it, the phone layout's text, 16 CSS px from the edge, would leave the frame. */
export const MAX_PUSH = 1.06;

/**
 * The smallest a line of the words a shot is about may be in the frame, in the format's pixels. Each is 9 px on the
 * screen it is watched on: 9:16 full screen on a phone held upright, 390 CSS px across, and 16:9 in X's desktop
 * timeline, whose player is about 600 px across.
 */
export const MIN_READ_PX = Object.freeze({ tall: 25, wide: 29 });

/** The CSS viewport a page screen is filmed at in a format: its own `viewport`, or the format's. */
export function screenViewport(screen, format) {
  const f = FORMATS[format];
  if (!f) throw new Error(`unknown format ${format}`);
  return screen?.viewport?.[format] ?? f.viewport;
}

/** The format's pixels per CSS px of a page screen: 2 in 9:16 and 1 in 16:9 at the formats' own viewports. */
export function screenScale(screen, format) {
  return FORMATS[format].width / screenViewport(screen, format).width;
}

/** How much closer a screen is than the format's own viewport: 1, or 1.875 for a 1024 px viewport in 16:9. */
export function screenZoom(screen, format) {
  return FORMATS[format].viewport.width / screenViewport(screen, format).width;
}

/** The pixel ratio a page screen is filmed at: PROMO_DPR scaled by its close-up, so its screenshot keeps its pixels. */
export function screenDpr(screen, format) {
  return round(PROMO_DPR[format] * screenZoom(screen, format));
}

/**
 * The lines of the words a shot is about that are too small to read in the frame: each line's text and its font size
 * in the format's pixels (CSS px times screenScale), against MIN_READ_PX. A push only makes them larger, so the
 * check reads the unzoomed frame.
 * @param {{ sizes: { text: string, px: number }[], format: string }} o
 */
export function legibilityProblems({ sizes, format }) {
  const min = /** @type {Record<string, number>} */ (MIN_READ_PX)[format];
  if (sizes.length === 0) return ["the words the shot is about (reads) are not on the page"];
  return sizes.filter((x) => x.px < min - 1e-6).map((x) => `"${x.text}" is ${Math.round(x.px * 10) / 10} px tall in the frame, under the ${min} px it needs to read`);
}

/** What is wrong with a page screen's own viewport or a clip's crop, one line each. */
function scaleProblems(at, screen) {
  const problems = [];
  for (const [format, vp] of Object.entries(screen.viewport ?? {})) {
    const f = FORMATS[format];
    if (!f) {
      problems.push(`${at}: a viewport for an unknown format ${format}`);
      continue;
    }
    if (!(vp.width > 0 && vp.height > 0 && vp.width <= f.viewport.width)) problems.push(`${at}: a ${format} viewport is at most the format's ${f.viewport.width} CSS px across`);
    else if (Math.abs(vp.height - (vp.width * f.height) / f.width) > 1) problems.push(`${at}: a ${format} viewport keeps the format's shape, ${f.label}`);
  }
  for (const [format, c] of Object.entries(screen.crop ?? {})) {
    const ok = [c.x, c.y, c.width, c.height].every((v) => typeof v === "number" && v >= 0 && v <= 1) && c.width > 0 && c.height > 0 && c.x + c.width <= 1 + 1e-9 && c.y + c.height <= 1 + 1e-9;
    if (!FORMATS[format] || !ok) problems.push(`${at}: a ${format} crop is a region inside the recording, as fractions of its width and height`);
  }
  return problems;
}

/** What is wrong with a push, one line each. */
function pushProblems(at, p, seconds) {
  const problems = [];
  for (const f of PROMO_FORMATS) {
    const z = p.zoom?.[f];
    if (!(typeof z === "number" && z > 1 && z <= MAX_PUSH)) problems.push(`${at}: a push zooms in, by more than 1 and at most ${MAX_PUSH}, in ${f}`);
  }
  if (!(p.from >= 0 && p.to > p.from && p.to <= seconds)) problems.push(`${at}: the push must run inside the shot`);
  if (!p.focus) problems.push(`${at}: a push needs the element it moves toward`);
  return problems;
}

/** What is wrong with the promo's plan, one line each; [] when nothing is. */
export function validatePromo(shots = PROMO_SHOTS, words = { lines: {} }) {
  const problems = [];
  const ids = new Set();
  const onGrid = (x) => Math.abs(x * PROMO_FPS - Math.round(x * PROMO_FPS)) < 1e-9;
  const onBar = (x) => Math.abs(x / BAR_SECONDS - Math.round(x / BAR_SECONDS)) < 1e-9;
  for (const shot of shots) {
    const where = `promo/${shot.id}`;
    if (ids.has(shot.id)) problems.push(`${where}: id used twice`);
    ids.add(shot.id);
    if (!(shot.seconds > 0) || !onGrid(shot.seconds)) problems.push(`${where}: ${shot.seconds} s is not a whole number of frames`);
    if (!onBar(shot.seconds)) problems.push(`${where}: ${shot.seconds} s is not a whole number of bars at ${PROMO_BPM} BPM, so the music's cut would miss it`);
    if (!(shot.seconds > XFADE_SECONDS)) problems.push(`${where}: shorter than its dissolve`);
    if (typeof words.lines?.[shot.line] !== "string") problems.push(`${where}: film/promo.json has no line ${shot.line}`);
    if (!Array.isArray(shot.screens) || shot.screens.length === 0) problems.push(`${where}: no screen`);
    for (const screen of shot.screens ?? []) {
      const at = `${where}/${screen.id}`;
      if (screen.kind === "page") {
        if (screen.path === null || screen.path === undefined) {
          if (!screen.waitsFor) problems.push(`${at}: a page hook with no path must say what it waits for`);
        } else {
          if (!screen.path.startsWith("/")) problems.push(`${at}: a page needs a site path`);
          if (!screen.needs) problems.push(`${at}: a page needs the selector that says it is ready`);
          for (const f of PROMO_FORMATS) if (!screen.frame?.[f]?.scrollTo) problems.push(`${at}: no frame for ${f}`);
          if (!screen.reads) problems.push(`${at}: a page needs the selector of the words it is about, to check they read`);
          if (screen.openAt !== undefined && !(screen.openAt >= 0 && screen.openAt < shot.seconds * 1000)) problems.push(`${at}: openAt is a time inside the shot, in ms`);
          if (screen.crop) problems.push(`${at}: a page is brought closer with a viewport, not cropped`);
          problems.push(...scaleProblems(at, screen));
          if (screen.push) problems.push(...pushProblems(at, screen.push, shot.seconds));
        }
      } else if (screen.kind === "clip") {
        if (!screen.clip) problems.push(`${at}: a clip screen needs the clip's base name`);
        if (screen.viewport) problems.push(`${at}: a recording is brought closer with a crop, not a viewport`);
        problems.push(...scaleProblems(at, screen));
      } else if (screen.kind === "card") {
        if (screen.card !== "end") problems.push(`${at}: unknown card ${screen.card}`);
        if (screen.push) problems.push(...pushProblems(at, screen.push, shot.seconds));
      } else problems.push(`${at}: unknown kind ${screen.kind}`);
    }
  }
  const { total } = promoTimeline(shots);
  if (total < PROMO_SECONDS.min || total > PROMO_SECONDS.max) problems.push(`the promo lasts ${total} s, not ${PROMO_SECONDS.min} to ${PROMO_SECONDS.max} s`);
  const last = shots.at(-1);
  if (last && !last.screens.some((s) => s.kind === "card" && s.card === "end")) problems.push("the promo must end on the end card");
  return problems;
}

/** How many frames a shot lasts. */
export const framesOf = (seconds) => Math.round(seconds * PROMO_FPS);

/**
 * The push-in of a shot as a zoompan filter on a frame `scale` times the format's size (zoompan places its window on
 * whole pixels, so a larger frame keeps the move smooth), back to the format's size. The zoom eases in and out
 * (smoothstep) from 1 at `from` to `zoom` at `to`, and the focus point, in the format's px, stays where it is on screen.
 * @param {{ from: number, to: number, zoom: number, focus: { x: number, y: number } }} push
 * @param {string} format @param {number} [scale]
 */
export function pushFilter(push, format, scale = 2) {
  const f = FORMATS[format];
  if (!f) throw new Error(`unknown format ${format}`);
  const s = `clip((it-${num(push.from)})/${num(push.to - push.from)},0,1)`;
  const z = `1+${num(push.zoom - 1)}*${s}*${s}*(3-2*${s})`;
  const fx = num(push.focus.x * scale);
  const fy = num(push.focus.y * scale);
  return [
    `scale=${f.width * scale}:${f.height * scale}:flags=lanczos`,
    `zoompan=z='${z}':x='${fx}*(1-1/zoom)':y='${fy}*(1-1/zoom)':d=1:s=${f.width}x${f.height}:fps=${PROMO_FPS}`,
  ].join(",");
}

/**
 * One shot's picture, encoded alone: its frames at the format's size, its push when it has one, then padded at each
 * end that meets another shot by half a dissolve of its first or last frame, so the dissolve is centred on the cut.
 * @param {{ list: string, format: string, seconds: number, push?: any, padStart: boolean, padEnd: boolean, out: string }} o
 */
export function promoSegmentArgs({ list, format, seconds, push, padStart, padEnd, out }) {
  const f = FORMATS[format];
  if (!f) throw new Error(`unknown format ${format}`);
  const half = XFADE_SECONDS / 2;
  const chain = [`fps=${PROMO_FPS}`, `scale=${f.width}:${f.height}:flags=lanczos`, "setsar=1"];
  if (push) chain.push(pushFilter(push, format), "setsar=1");
  chain.push(`trim=duration=${num(seconds)}`, "setpts=PTS-STARTPTS");
  if (padStart) chain.push(`tpad=start_mode=clone:start_duration=${num(half)}`);
  if (padEnd) chain.push(`tpad=stop_mode=clone:stop_duration=${num(half)}`);
  // Restamped frame by frame: tpad's clones can share a timestamp with the frame they copy, and the encoder's constant
  // frame rate would then drop them, leaving the segment short of its dissolve.
  chain.push(`setpts=N/(${PROMO_FPS}*TB)`, "format=yuv420p");
  return [
    "-y",
    "-hide_banner",
    "-loglevel",
    "error",
    "-f",
    "concat",
    "-safe",
    "0",
    "-i",
    list,
    "-vf",
    chain.join(","),
    "-r",
    String(PROMO_FPS),
    "-c:v",
    "libx264",
    "-preset",
    "medium",
    "-crf",
    "16",
    "-pix_fmt",
    "yuv420p",
    "-an",
    out,
  ];
}

/**
 * A crop of a recording in its own pixels, from fractions of its width and height: whole, even numbers, as libx264's
 * 4:2:0 frames need, and inside the recording.
 * @param {Crop} crop @param {{ width: number, height: number }} source
 */
export function cropPixels(crop, source) {
  const even = (/** @type {number} */ v) => Math.max(2, 2 * Math.round(v / 2));
  const width = Math.min(even(crop.width * source.width), source.width - (source.width % 2));
  const height = Math.min(even(crop.height * source.height), source.height - (source.height % 2));
  const x = Math.min(source.width - width, Math.max(0, Math.round(crop.x * source.width)));
  const y = Math.min(source.height - height, Math.max(0, Math.round(crop.y * source.height)));
  return { x, y, width, height };
}

/**
 * One shot from an owner recording (a desktop screen capture), encoded alone like promoSegmentArgs: cut to `crop`
 * when it has one (cropPixels), fitted to the format as the film fits its clips (lib/ffmpeg.mjs layoutPlan: padded in
 * 16:9, over a blurred fill of itself in 9:16), from `trim` seconds into the file, and padded at each inner end by half
 * a dissolve.
 * @param {{ file: string, format: string, source: { width: number, height: number }, crop?: Crop, seconds: number, trim?: number, padStart: boolean, padEnd: boolean, out: string }} o
 */
export function promoClipArgs({ file, format, source, crop, seconds, trim = 0, padStart, padEnd, out }) {
  const half = XFADE_SECONDS / 2;
  // A recording shorter than its shot holds its last frame, so the shot keeps its length and the dissolves their place.
  const tail = [`fps=${PROMO_FPS}`, `tpad=stop_mode=clone:stop_duration=${num(seconds)}`, `trim=duration=${num(seconds)}`, "setpts=PTS-STARTPTS"];
  if (padStart) tail.push(`tpad=start_mode=clone:start_duration=${num(half)}`);
  if (padEnd) tail.push(`tpad=stop_mode=clone:stop_duration=${num(half)}`);
  tail.push(`setpts=N/(${PROMO_FPS}*TB)`, "format=yuv420p");
  const cut = crop ? cropPixels(crop, source) : null;
  const layout = layoutFilter(layoutPlan("clip", format, cut ?? source));
  const head = cut ? `[0:v]crop=${cut.width}:${cut.height}:${cut.x}:${cut.y}[src];${layout.replace("[0:v]", "[src]")}` : layout;
  const graph = `${head};[base]${tail.join(",")}[v]`;
  return [
    "-y",
    "-hide_banner",
    "-loglevel",
    "error",
    ...(trim > 0 ? ["-ss", num(trim)] : []),
    "-i",
    file,
    "-filter_complex",
    graph,
    "-map",
    "[v]",
    "-r",
    String(PROMO_FPS),
    "-c:v",
    "libx264",
    "-preset",
    "medium",
    "-crf",
    "16",
    "-pix_fmt",
    "yuv420p",
    "-an",
    out,
  ];
}

/**
 * The picture: the shots' segments joined by a dissolve centred on each cut. The segments carry half a dissolve of
 * padding at each inner end (promoSegmentArgs), so dissolve i starts half a dissolve before cut i and the picture
 * lasts exactly as long as the plan.
 * @param {{ segments: string[], cuts: number[], out: string }} o `cuts` are the shots' starts after the first
 */
export function pictureArgs({ segments, cuts, out }) {
  if (cuts.length !== segments.length - 1) throw new Error("one cut between each two segments");
  const inputs = segments.flatMap((s) => ["-i", s]);
  const graph = [];
  let last = "[0:v]";
  cuts.forEach((cut, i) => {
    const label = i === cuts.length - 1 ? "[v]" : `[x${i + 1}]`;
    graph.push(`${last}[${i + 1}:v]xfade=transition=fade:duration=${num(XFADE_SECONDS)}:offset=${num(cut - XFADE_SECONDS / 2)}${label}`);
    last = label;
  });
  if (segments.length === 1) graph.push("[0:v]null[v]");
  return [
    "-y",
    "-hide_banner",
    "-loglevel",
    "error",
    ...inputs,
    "-filter_complex",
    graph.join(";"),
    "-map",
    "[v]",
    "-r",
    String(PROMO_FPS),
    "-c:v",
    "libx264",
    "-preset",
    "medium",
    "-crf",
    "16",
    "-pix_fmt",
    "yuv420p",
    "-an",
    out,
  ];
}

/**
 * The sound: each voice line at its shot's start plus VOICE_LEAD, over the music bed, which ducks under the voice
 * (sidechaincompress) and fades out over the last bar. Inputs: the bed first, then the lines in `at` order. The mix is
 * normalised afterwards with loudnorm (loudnormArgs). A bed shorter than the cut (`bedSeconds`, the v2 demo reusing the
 * v1 film's 100 s bed) fades out over its own last bar and is padded with silence to the cut's end.
 * @param {{ bed: string, lines: { file: string, at: number }[], total: number, out: string, bedSeconds?: number }} o
 */
export function mixArgs({ bed, lines, total, out, bedSeconds }) {
  const inputs = ["-i", bed, ...lines.flatMap((l) => ["-i", l.file])];
  const short = bedSeconds !== undefined && bedSeconds < total;
  const fadeEnd = short ? /** @type {number} */ (bedSeconds) : total;
  const graph = [`[0:a]aresample=48000,aformat=channel_layouts=stereo,atrim=0:${num(total)},afade=t=out:st=${num(fadeEnd - BAR_SECONDS)}:d=${num(BAR_SECONDS)},volume=0.5${short ? `,apad=whole_dur=${num(total)}` : ""}[bed]`];
  lines.forEach((l, i) => {
    const ms = Math.round(l.at * 1000);
    graph.push(`[${i + 1}:a]aresample=48000,aformat=channel_layouts=stereo,adelay=${ms}|${ms}[l${i}]`);
  });
  if (lines.length > 0) {
    graph.push(`${lines.map((_, i) => `[l${i}]`).join("")}amix=inputs=${lines.length}:normalize=0,apad=whole_dur=${num(total)}[voice]`);
    graph.push("[voice]asplit=2[vkey][vmix]");
    graph.push("[bed][vkey]sidechaincompress=threshold=0.02:ratio=6:attack=20:release=400:knee=2.5[ducked]");
    graph.push(`[vmix][ducked]amix=inputs=2:normalize=0,atrim=0:${num(total)}[mix]`);
  } else graph.push("[bed]anull[mix]");
  return ["-y", "-hide_banner", "-loglevel", "error", ...inputs, "-filter_complex", graph.join(";"), "-map", "[mix]", "-ar", "48000", "-c:a", "pcm_s24le", out];
}

/** The loudness the promo's sound is normalised to: -16 LUFS integrated, -1.5 dBTP, the film's target. */
export const LOUDNESS = Object.freeze({ I: -16, TP: -1.5, LRA: 11 });

/**
 * Two-pass loudnorm: pass 1 (no `measured`) prints its measurement as JSON; pass 2 applies it linearly.
 * @param {{ input: string, out?: string, measured?: { input_i: string, input_tp: string, input_lra: string, input_thresh: string, target_offset: string } }} o
 */
export function loudnormArgs({ input, out, measured }) {
  const base = `loudnorm=I=${LOUDNESS.I}:TP=${LOUDNESS.TP}:LRA=${LOUDNESS.LRA}`;
  if (!measured) return ["-hide_banner", "-nostats", "-i", input, "-af", `${base}:print_format=json`, "-f", "null", "-"];
  const m = measured;
  const af = `${base}:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true:print_format=json`;
  return ["-y", "-hide_banner", "-nostats", "-i", input, "-af", af, "-ar", "48000", "-c:a", "pcm_s24le", /** @type {string} */ (out)];
}

/** loudnorm's JSON block, from the end of its stderr. */
export function loudnormJson(stderr) {
  const at = String(stderr).lastIndexOf("{");
  if (at < 0) throw new Error("loudnorm printed no measurement");
  return JSON.parse(String(stderr).slice(at, String(stderr).indexOf("}", at) + 1));
}

/**
 * The cut: the picture with the karaoke captions burned in by libass (the ASS file and the fonts folder are named
 * relative to the folder ffmpeg runs in, since a drive letter's colon would split the filter's options), and the sound.
 * @param {{ picture: string, audio?: string, ass: string, fontsDir: string, out: string }} o
 */
export function cutArgs({ picture, audio, ass, fontsDir, out }) {
  return [
    "-y",
    "-hide_banner",
    "-loglevel",
    "error",
    "-i",
    picture,
    ...(audio ? ["-i", audio] : ["-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=48000"]),
    "-filter_complex",
    `[0:v]subtitles=filename=${ass}:fontsdir=${fontsDir},format=yuv420p[v]`,
    "-map",
    "[v]",
    "-map",
    "1:a",
    "-c:v",
    "libx264",
    "-preset",
    "slow",
    "-crf",
    "18",
    "-profile:v",
    "high",
    "-pix_fmt",
    "yuv420p",
    "-r",
    String(PROMO_FPS),
    "-c:a",
    "aac",
    "-b:a",
    "192k",
    "-ar",
    "48000",
    "-shortest",
    "-movflags",
    "+faststart",
    out,
  ];
}

/**
 * A contact sheet of the cut: one frame a second, each `width` px wide, in rows of `columns`, with its time printed
 * under it in Geist Mono (`font` names the font file relative to the folder ffmpeg runs in).
 * @param {{ input: string, total: number, format: string, font: string, out: string, columns?: number, width?: number }} o
 */
export function contactSheetArgs({ input, total, format, font, out, columns = 7, width }) {
  const f = FORMATS[format];
  if (!f) throw new Error(`unknown format ${format}`);
  const w = width ?? (format === "tall" ? 270 : 480);
  const count = Math.floor(total) + 1;
  const rows = Math.ceil(count / columns);
  const vf = [
    `select='lt(mod(t+0.0001\\,1)\\,1/${PROMO_FPS})'`,
    `scale=${w}:-2:flags=lanczos`,
    "pad=iw:ih+28:0:0:white",
    `drawtext=fontfile=${font}:text='%{pts\\:hms}':x=8:y=h-22:fontsize=16:fontcolor=0x5A6170`,
    `tile=${columns}x${rows}:padding=6:margin=6:color=white`,
  ].join(",");
  return ["-y", "-hide_banner", "-loglevel", "error", "-i", input, "-vf", vf, "-frames:v", "1", "-fps_mode", "passthrough", out];
}

/**
 * Eleven Music's request body for the promo's bed: a composition plan whose chunks follow the cut, each a whole number
 * of bars at PROMO_BPM, in the film's sound (the v1 score's instruments and negative styles, music-notes.md), so the
 * promo sounds like the film. A quiet intro under the Thanksgiving shot, a light pulse under the middle, and a resolve
 * under the end card.
 * @param {{ total: number, seed?: number }} o
 */
export function compositionPlan({ total, seed = 3011 }) {
  const ms = (bars) => Math.round(bars * BAR_SECONDS * 1000);
  const bars = Math.round(total / BAR_SECONDS);
  const intro = 2;
  const outro = 2;
  const middle = bars - intro - outro;
  if (middle < 1) throw new Error(`a ${total} s promo has no room between its intro and its outro`);
  const negative = ["vocals", "singing", "humming", "choir", "spoken word", "drop", "EDM build-up", "trailer hits", "braams", "cinematic impacts", "heavy drums", "distortion", "aggressive"];
  return {
    model_id: "music_v2_5",
    seed,
    composition_plan: {
      chunks: [
        {
          text: "[Intro]\n{instrumental only: a soft warm analog synth pad, a muted pluck enters in the second bar, no drums}",
          duration_ms: ms(intro),
          positive_styles: ["instrumental", "minimal warm electronic", "modern product demo underscore", "soft analog synth pad", "muted plucked synth", `${PROMO_BPM} BPM`, "D major", "calm but awake", "clean spacious mix that leaves room for a voice-over"],
          negative_styles: negative,
        },
        {
          text: "[Verse]\n{instrumental: a muted plucked synth pulse on eighth notes, a very soft round kick, a light shaker, the warm pad stays, out of the speech range}",
          duration_ms: ms(middle),
          positive_styles: ["instrumental", "steady light groove", "muted pluck arpeggio", "soft round kick", "light shaker", "warm pad", "even dynamics", `${PROMO_BPM} BPM`],
          negative_styles: negative,
        },
        {
          text: "[Outro]\n{instrumental: the drums stop, one sustained warm major pad chord, a pluck echo, a gentle resolve that fades to silence}",
          duration_ms: ms(outro),
          positive_styles: ["instrumental", "gentle resolve", "sustained warm pad chord", "pluck echo", "fade out"],
          negative_styles: negative,
        },
      ],
    },
  };
}

/** Credits Eleven Music took per second of music on this account (v0: 102 s cost 1,275), for the budget guard. */
export const MUSIC_CREDITS_PER_SECOND = 12.5;

/** What the promo's render prints and writes as its report's frame of reference. */
export function seconds(plan) {
  return plan.composition_plan.chunks.reduce((s, c) => s + c.duration_ms, 0) / 1000;
}

const num = (n) => String(Math.round(n * 1e6) / 1e6);
function round(n) {
  return Math.round(n * 1e6) / 1e6;
}
