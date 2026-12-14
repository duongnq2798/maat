import { formatInt } from "@/content/format";
import { CLOCK, type Clock, type ClockDot, dialPoint, LOOK_DAYS, type RoundKind } from "@/content/looks";

/**
 * 03 #looks's sky clock and its table, as HTML strings (paper redesign, PLAN section 2, "03 #looks"). The clock is
 * drawn on the server in its final frame, so it is markup only, written once as a string rather than as elements.
 *
 * Each day's dots are not one element a dot: they are zero-length dashes with round caps on that day's ring, a circle of
 * `pathLength` 1440, so a dash pattern's units are minutes of the day. A ring starts at 3 o'clock, which is 6 am on the
 * dial, and runs clockwise, so a round at minute m sits m − 360 (mod 1440) along it, and the gaps between dots are the
 * minutes between rounds: 15 in session, 60 off it, numbers that repeat and compress to almost nothing, where 268
 * circles with their own coordinates weighed about 5 KB of gzip in the page (twice over, with the React payload). The
 * session band is one dash on its ring the same way. Every word and number is computed in content/looks.ts; nothing
 * here is outside text, and `esc` guards it anyway.
 */

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
/** A coordinate to a tenth, with no trailing ".0": the clock's numbers ship twice in the landing (HTML and React payload). */
const f = (x: number) => String(Number(x.toFixed(1)));

/** A ring's length in its own units: a minute each. */
export const RING_MINUTES = 1440;
/** Where a ring starts, as a minute of the day: 3 o'clock on a dial with midnight at the top. */
const RING_START = 360;
/** A minute of the day as a distance along its ring. */
export const along = (minute: number) => (minute - RING_START + RING_MINUTES) % RING_MINUTES;

/** The session band's widest, and its share of the gap between two rings once the journal holds many days. */
const BAND = { max: 15, share: 0.72 } as const;

/**
 * The strokes that draw a kind of dot, outermost first, each a class (section-css.ts gives its colour and width): a
 * held round is an ink-3 cap under a paper one, a hollow ring; a wait is one ember cap; a proposal is a Base Blue cap
 * on a paper one, which keeps it clear of its neighbours.
 */
export const DOT_STROKES: Readonly<Record<RoundKind, readonly string[]>> = { hold: ["ho", "hi"], wait: ["w"], ask: ["ao", "ai"] };

/** The dial's labels: a quarter-day apart, set just outside the last ring. */
const LABELS = [
  [0, "midnight", 30],
  [360, "6 am", 32],
  [720, "noon", 28],
  [1080, "6 pm", 32],
] as const;

/**
 * A ring of radius r as a circle, `pathLength` a minute a unit. A circle's path starts at 3 o'clock and runs clockwise
 * (SVG 2, the circle element), so it needs no path data: the four numbers of two arcs cost the landing about 600 B of
 * gzip, twice over.
 */
const ringPath = (r: number) => `cx="${CLOCK.c}" cy="${CLOCK.c}" r="${f(r)}" pathLength="${RING_MINUTES}"`;

/**
 * The dash pattern that puts one zero-length dash at each of the given minutes on a ring, and its offset: the pattern
 * starts at the first dot, each gap runs to the next, and the last runs back round to the first, so it never repeats.
 */
export function dotDashes(minutes: readonly number[]): { array: string; offset: number } {
  const at = [...minutes].map(along).sort((a, b) => a - b);
  if (at.length === 0) throw new Error("components/sections/looks-clock.ts: a dash pattern needs a dot");
  const gaps = at.map((p, i) => (i + 1 < at.length ? at[i + 1]! - p : RING_MINUTES - p + at[0]!));
  return { array: gaps.map((g) => `0 ${g}`).join(" "), offset: -at[0]! };
}

/**
 * The sky clock as one SVG: the hour rays (every sixth stronger), one hairline ring per New York day, NYSE's session as
 * a pale Base Blue band on each trading day, the four labels, then the rounds, one group a day from the centre out, its
 * dots as dashes on its ring, the proposals drawn last. The first and last day are named at the centre.
 */
export function skyClockSvg(clock: Clock): string {
  const { c, r0, r1 } = CLOCK;
  let grid = "";
  for (let h = 0; h < 24; h++) {
    const [x0, y0] = dialPoint(r0 - 14, h * 60);
    const [x1, y1] = dialPoint(r1 + (h % 6 ? 6 : 14), h * 60);
    grid += `<line${h % 6 ? "" : ' class="mj"'} x1="${f(x0)}" y1="${f(y0)}" x2="${f(x1)}" y2="${f(y1)}"/>`;
  }
  for (const ring of clock.rings) grid += `<circle class="lc-ring" cx="${c}" cy="${c}" r="${f(ring.r)}"/>`;
  let sess = "";
  for (const ring of clock.rings) {
    if (ring.session === null) continue;
    const len = ring.session.closeMin - ring.session.openMin;
    sess += `<circle data-day="${ring.iso}" ${ringPath(ring.r)} stroke-dasharray="${len} ${RING_MINUTES - len}" stroke-dashoffset="${-along(ring.session.openMin)}"/>`;
  }
  const band = f(Math.min(BAND.max, clock.step * BAND.share));
  const labels = LABELS.map(([m, t, out]) => {
    const [x, y] = dialPoint(r1 + out, m);
    return `<text x="${f(x)}" y="${f(y)}">${t}</text>`;
  }).join("");
  let rounds = "";
  clock.rings.forEach((ring, k) => {
    const mine = clock.dots.filter((d) => d.ring === k);
    if (mine.length === 0) return;
    let g = "";
    for (const kind of ["hold", "wait", "ask"] as const) {
      const of: ClockDot[] = mine.filter((d) => d.kind === kind);
      if (of.length === 0) continue;
      const { array, offset } = dotDashes(of.map((d) => d.minute));
      for (const cls of DOT_STROKES[kind])
        g += `<circle class="${cls}" ${ringPath(ring.r)} stroke-dasharray="${array}" stroke-dashoffset="${offset}"/>`;
    }
    rounds += `<g data-day="${ring.iso}">${g}</g>`;
  });
  const first = esc(clock.rings[0]!.label);
  const last = esc(clock.rings.at(-1)!.label);
  return `<svg class="lc-svg" viewBox="${CLOCK.viewBox}" focusable="false" aria-hidden="true"><g class="lc-grid">${grid}</g><g class="lc-sess" stroke-width="${band}">${sess}</g><g class="lc-lab">${labels}</g><g class="lc-r">${rounds}</g><text class="lc-day" x="${c}" y="${c - 6}">${first}</text><text class="lc-day" x="${c}" y="${c + 12}">to ${last}</text></svg>`;
}

/** The table's rows: each day's rounds, the ones it held for no closed market, the closed-market waits, the proposals. */
export function looksTableHtml(): string {
  return LOOK_DAYS.map(
    (d) =>
      `<tr><th scope="row">${esc(d.label)}${d.holiday ? ` (${esc(d.holiday)})` : ""}${d.edge ? `, ${esc(d.edge)}` : ""}</th><td>${formatInt(d.looks)}</td><td>${formatInt(d.holds - d.waits)}</td><td>${formatInt(d.waits)}</td><td>${formatInt(d.proposing)}</td></tr>`,
  ).join("");
}
