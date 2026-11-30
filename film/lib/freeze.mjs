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

/** One line for a report: "81.0 s of 100.0 s frozen (81.0%, 28 spans): FAIL, the gate allows 35%". */
export function freezeLine(report) {
  const pct = (report.share * 100).toFixed(1);
  return `${report.frozenSeconds.toFixed(1)} s of ${report.duration.toFixed(1)} s frozen (${pct}%, ${report.spans} spans): ${report.pass ? "PASS" : "FAIL"}, the gate allows ${Math.round(report.limit * 100)}%`;
}

function round(n, digits = 3) {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}
