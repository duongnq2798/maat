// The no-slideshow gate: how much of a cut is a still picture, read with ffmpeg's freezedetect. Pure functions: the
// promo's render runs ffmpeg with these arguments on the owner's PC, and the web unit tests check them in CI.

/**
 * freezedetect's settings: a frame counts as frozen when it differs from the frame that opened the span by less than
 * NOISE (a ratio of the frame's range), for at least MIN_SECONDS in a row. The redesign audit of 30 Nov 2026 measured
 * the 100 s film with the same two values (stack-video/freeze.txt: n=0.001, d=0.5 s).
 */
export const FREEZE = Object.freeze({ noise: 0.001, minSeconds: 0.5 });

/** The most of a promo cut that may be frozen: 35% (redesign proposal of 30 Nov 2026, section 5). */
export const MAX_FROZEN_SHARE = 0.35;

/** ffmpeg's arguments to measure `file`'s frozen spans; freezedetect prints them to stderr at the info level. */
export function freezeArgs(file, { noise = FREEZE.noise, minSeconds = FREEZE.minSeconds } = {}) {
  return ["-hide_banner", "-nostats", "-loglevel", "info", "-i", file, "-map", "0:v:0", "-vf", `freezedetect=n=${noise}:d=${minSeconds}`, "-an", "-f", "null", "-"];
}

/**
 * The frozen spans in freezedetect's log, in seconds. A span that is still open when the file ends (no freeze_end,
 * as when a cut closes on a held card) runs to `duration`, so it is counted too.
 * @param {string} log ffmpeg's stderr @param {number} duration the file's length in seconds
 * @returns {{ start: number, end: number }[]}
 */
export function frozenSpans(log, duration) {
  const spans = [];
  /** @type {number | null} */
  let open = null;
  for (const m of String(log).matchAll(/freeze_(start|end):\s*([\d.]+)/g)) {
    const t = Number(m[2]);
    if (m[1] === "start") open = t;
    else if (open !== null) {
      spans.push({ start: open, end: t });
      open = null;
    }
  }
  if (open !== null && duration > open) spans.push({ start: open, end: duration });
  return spans;
}

/** The gate's verdict on a cut of `duration` seconds with these frozen spans. */
export function freezeReport(spans, duration, limit = MAX_FROZEN_SHARE) {
  const frozen = spans.reduce((s, x) => s + (x.end - x.start), 0);
  const share = duration > 0 ? frozen / duration : 0;
  return {
    duration: round(duration),
    frozenSeconds: round(frozen),
    spans: spans.length,
    share: round(share, 4),
    limit,
    pass: share <= limit,
  };
}

/** Each shot's frozen seconds: the part of every frozen span that falls inside it. `shots` are { id, start, end }. */
export function frozenByShot(spans, shots) {
  return shots.map((s) => {
    const frozen = spans.reduce((sum, x) => sum + Math.max(0, Math.min(x.end, s.end) - Math.max(x.start, s.start)), 0);
    return { id: s.id, start: round(s.start), end: round(s.end), frozenSeconds: round(frozen) };
  });
}

/** One line for a report: "<frozen> s of <length> s frozen (<share>%, <spans> spans): PASS or FAIL, the gate allows 35%". */
export function freezeLine(report) {
  const pct = (report.share * 100).toFixed(1);
  return `${report.frozenSeconds.toFixed(1)} s of ${report.duration.toFixed(1)} s frozen (${pct}%, ${report.spans} spans): ${report.pass ? "PASS" : "FAIL"}, the gate allows ${Math.round(report.limit * 100)}%`;
}

/**
 * The held frames of a cut. A shot films until its animations end, then holds its last frame for the rest of the shot
 * (film/promo/capture.mjs), and an owner recording shorter than its shot holds its last frame too. A push-in moves a
 * held frame enough that freezedetect on the pushed picture sees no freeze, yet nothing on the screen moves, so the gate
 * counts the held frames from the capture itself. A hold shorter than freezedetect's span (FREEZE.minSeconds) is not
 * counted, as freezedetect would not count it either. `shots` are the manifest's entries: { id, seconds, kind,
 * filmedFrames } for filmed frames, { id, seconds, kind: "video", recorded } for a recording (`recorded`: the seconds of
 * it the shot shows before it runs out), each with `placeholder`.
 * @param {{ id: string, seconds: number, kind: string, filmedFrames?: number, recorded?: number, placeholder?: boolean }[]} shots
 * @param {number} fps
 */
export function heldFrames(shots, fps, { limit = MAX_FROZEN_SHARE, minSeconds = FREEZE.minSeconds } = {}) {
  const byShot = shots.map((s) => {
    const frames = Math.round(s.seconds * fps);
    const shown = s.kind === "frames" ? (s.filmedFrames ?? frames) : Math.round((s.recorded ?? s.seconds) * fps);
    const hold = Math.max(0, frames - Math.max(1, Math.min(frames, shown)));
    return { id: s.id, frames, held: hold / fps >= minSeconds - 1e-9 ? hold : 0, placeholder: Boolean(s.placeholder) };
  });
  const sum = (/** @type {typeof byShot} */ list, /** @type {"frames" | "held"} */ k) => list.reduce((n, s) => n + s[k], 0);
  const frames = sum(byShot, "frames");
  const held = sum(byShot, "held");
  const ready = byShot.filter((s) => !s.placeholder);
  const readyFrames = sum(ready, "frames");
  const share = frames > 0 ? held / frames : 0;
  return {
    frames,
    held,
    share: round(share, 4),
    limit,
    pass: share <= limit,
    byShot: byShot.map((s) => ({ ...s, share: s.frames > 0 ? round(s.held / s.frames, 4) : 0 })),
    readyShotsOnly: readyFrames > 0 ? { frames: readyFrames, held: sum(ready, "held"), share: round(sum(ready, "held") / readyFrames, 4) } : null,
  };
}

/** One line for a report: "<held> of <frames> frames held (<share>%): PASS or FAIL, the gate allows 35%". */
export function heldLine(h) {
  return `${h.held} of ${h.frames} frames held (${(h.share * 100).toFixed(1)}%): ${h.pass ? "PASS" : "FAIL"}, the gate allows ${Math.round(h.limit * 100)}%`;
}

/**
 * The opening frame must show something: many players and X use a video's first frame as its poster. ffmpeg's
 * signalstats reads frame 0's darkest and brightest luma; a frame whose spread is under OPENING_MIN_RANGE is a plain
 * page with nothing printed on it yet.
 */
export const OPENING_MIN_RANGE = 40;

/** ffmpeg's arguments to read frame 0's luma statistics; the metadata filter logs them at the info level. */
export function openingArgs(file) {
  return ["-hide_banner", "-nostats", "-loglevel", "info", "-i", file, "-map", "0:v:0", "-frames:v", "1", "-vf", "signalstats,metadata=mode=print", "-an", "-f", "null", "-"];
}

/** The verdict on frame 0, from openingArgs' log. */
export function openingReport(log) {
  /** @type {Record<string, number>} */
  const y = {};
  for (const m of String(log).matchAll(/lavfi\.signalstats\.(YMIN|YMAX|YAVG)=([\d.]+)/g)) if (!(m[1] in y)) y[m[1]] = Number(m[2]);
  if (!("YMIN" in y && "YMAX" in y)) throw new Error("signalstats printed no luma for frame 0");
  const range = y.YMAX - y.YMIN;
  return { ymin: y.YMIN, ymax: y.YMAX, range, min: OPENING_MIN_RANGE, pass: range >= OPENING_MIN_RANGE };
}

/**
 * The no-slideshow gate's verdict on a cut. freezedetect reads the picture twice: as encoded, with its push-ins, and
 * encoded without them, since a held still under a push is still a still. The cut passes when the picture without its
 * push-ins and the held frames are each within the limit and frame 0 shows something; the pushed reading is reported
 * beside them, never on its own.
 * @param {{ pushed: { pass: boolean, line: string }, still: { pass: boolean, line: string }, held: { pass: boolean, held: number, frames: number, share: number, limit: number }, opening: { pass: boolean, range: number, min: number } }} o
 */
export function slideshowVerdict({ pushed, still, held, opening }) {
  const why = [];
  if (!still.pass) why.push(`without its push-ins the picture is ${still.line}`);
  if (!held.pass) why.push(heldLine(held));
  if (!opening.pass) why.push(`frame 0 is a plain page (luma spread ${opening.range}, at least ${opening.min} needed)`);
  return { pass: why.length === 0, why, pushed: pushed.line };
}

function round(n, digits = 3) {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}
