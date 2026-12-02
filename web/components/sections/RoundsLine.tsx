import { isoOfDay } from "@/content/calendar";
import { dayLabel } from "@/content/format";
import { etHourOf, type Stamp } from "@/content/weighbook";

/** The plot's height in viewBox units; the box's height in px is set by `.wb-line` in app/globals.css. */
export const LINE_H = 20;
/** The hours a day must show on the line to carry its name under its tick. */
const LABEL_ROOM = 8;

/** A value's height in the plot: 0 on the floor, the busiest hour two units under the top. */
const yOf = (v: number, max: number) => Math.round((LINE_H - (v / max) * (LINE_H - 2)) * 100) / 100;

/**
 * The line's points, one per hour at the hour's middle, keeping only the hours where the count changes: a run of equal
 * hours is drawn by its first and last point, so a session's plateau of 4 is one segment.
 */
export function linePoints(perHour: readonly number[]): [number, number][] {
  const max = Math.max(1, ...perHour);
  const out: [number, number][] = [];
  perHour.forEach((v, i) => {
    if (i === 0 || i === perHour.length - 1 || v !== perHour[i - 1] || v !== perHour[i + 1])
      out.push([i + 0.5, yOf(v, max)]);
  });
  return out;
}

/**
 * Each New York midnight inside the window, as an hour offset from `hour0` (a New York wall-clock hour counted from
 * 1970-01-01 00:00 ET, as the journal tally counts it), with the day it opens.
 */
export function dayTicks(hour0: number, hours: number): { x: number; day: string }[] {
  const out: { x: number; day: string }[] = [];
  for (let i = 1; i < hours; i++) {
    if ((hour0 + i) % 24 === 0) out.push({ x: i, day: dayLabel(isoOfDay((hour0 + i) / 24)).slice(0, 3) });
  }
  return out;
}

/** Two stamps closer than this, in percent of the line's width, would overlap: the later one sits a step higher. */
export const STAMP_ROOM = 2.5;

/**
 * Where a Decision sits on the line, in percent of its width. A stamp within STAMP_ROOM of an earlier one sits a step
 * above the highest of those, so no stamp covers another whatever hour each falls in.
 */
export function stampPlaces(stamps: readonly Stamp[], hour0: number, hours: number) {
  const placed: { left: number; step: number }[] = [];
  return stamps.map((s) => {
    const left = Math.round(((etHourOf(s.t) - hour0) / hours) * 10_000) / 100;
    const near = placed.filter((p) => Math.abs(p.left - left) < STAMP_ROOM);
    const step = near.length ? Math.max(...near.map((p) => p.step)) + 1 : 0;
    placed.push({ left, step });
    return { ...s, left, step };
  });
}

const pct = (x: number, hours: number) => `${Math.round((x / hours) * 10_000) / 100}%`;

/**
 * The agent's rounds per hour over the journal's window, in the X cashtag chart's grammar: one line, a fade under it,
 * no axis. Drawn on the server, no script: the SVG stretches to its box (`preserveAspectRatio="none"`, strokes kept at
 * 1.5 px by `vector-effect`), and the day names and the Decision stamps sit in an HTML layer over it, so they keep their
 * shape at any width. A stamp's shape says the vault's answer: a solid disc allowed, a hatched hollow diamond refused.
 * The line is a count of rounds, never a price or a value: the row's plate says so.
 */
export function RoundsLine({
  perHour,
  hour0,
  stamps,
  label,
}: {
  perHour: readonly number[];
  hour0: number;
  stamps: readonly Stamp[];
  label: string;
}) {
  const hours = perHour.length;
  const pts = linePoints(perHour);
  const line = `M${pts.map(([x, y]) => `${x} ${y}`).join("L")}`;
  const fade = `${line}L${pts.at(-1)![0]} ${LINE_H}L${pts[0]![0]} ${LINE_H}Z`;
  const ticks = dayTicks(hour0, hours);
  // Two Decisions in one place share one mark.
  const marks = [...new Set(stamps.map((s) => Math.round((etHourOf(s.t) - hour0) * 100) / 100))]
    .map((x) => `M${x} 0V${LINE_H}`)
    .join("");
  return (
    <div className="wb-figure">
      <div role="img" aria-label={label} data-rounds-line="" className="wb-line">
        <svg viewBox={`0 0 ${hours} ${LINE_H}`} preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id="wb-fade" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="var(--color-accent)" stopOpacity=".18" />
              <stop offset="1" stopColor="var(--color-accent)" stopOpacity="0" />
            </linearGradient>
          </defs>
          {/* One path for the day ticks and one for the Decision marks: the same strokes, fewer bytes. */}
          {ticks.length > 0 && <path d={ticks.map((t) => `M${t.x} 0V${LINE_H}`).join("")} className="wb-tick" />}
          {marks && <path d={marks} className="wb-mark" />}
          <path d={fade} fill="url(#wb-fade)" />
          <path d={line} className="wb-path" />
        </svg>
        {/* A day gets its name only where at least LABEL_ROOM hours of it are drawn, so no name runs past the edge. */}
        {ticks
          .filter((t) => hours - t.x >= LABEL_ROOM)
          .map((t) => (
            <span key={t.x} aria-hidden="true" className="wb-day" style={{ left: pct(t.x, hours) }}>
              {t.day}
            </span>
          ))}
        {stampPlaces(stamps, hour0, hours).map((s) => (
          <span
            key={s.n}
            aria-hidden="true"
            data-stamp={s.allowed ? "allowed" : "refused"}
            data-n={s.n}
            className="wb-stamp"
            style={{
              left: `${s.left}%`,
              ...(s.step ? { marginTop: s.step * 9 } : {}),
            }}
          />
        ))}
      </div>
    </div>
  );
}
