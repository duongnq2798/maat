import { formatInt } from "@/content/format";
import { askedLabel, LOOK_DAYS, LOOKS_AXIS, type LookDay, pct } from "@/content/looks";
import { recordedSigilSvg } from "@/lib/sigil/record";

/**
 * Chart C1's rows and its table's rows as HTML strings (Night Hall amendment 1, section 5, C1). The chart is static, so
 * it is markup only: as one string each, it weighs far less in the page's React payload than as elements, where every
 * tick, ring and cell would be written twice over (as /gap-index's tables do, components/gap/GapChart.tsx). Every word
 * and number is computed in content/looks.ts; nothing here is outside text, and `esc` guards it anyway.
 */

/** A mark's side and the gap between two marks of one look, in px (amendment 1, section 2.2: paper marks ≥ 28 px). */
export const LOOK_MARK = 28;
const GAP = 4;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

/**
 * A row's waited looks as one path of 10-unit ticks in a 1440-unit day, each move relative to the last: the session's
 * 15-minute rhythm repeats, so the path is short and compresses well.
 */
export function tickPath(minutes: readonly number[]): string {
  let d = "";
  let x = 0;
  for (const m of minutes) {
    d += d === "" ? `M${m} 0v10` : `m${m - x}-10v10`;
    x = m;
  }
  return d;
}

/** One New York day: the market's hours, a tick per look, a ring per closed-market wait, the marks a proposal became. */
function dayHtml(day: LookDay): string {
  const marks = day.proposals.filter((p) => p.decisions.length > 0);
  const lane = marks.length
    ? `<span class="lk-lane">${marks
        .map((p) => {
          const w = p.decisions.length * LOOK_MARK + (p.decisions.length - 1) * GAP;
          const asked = askedLabel(p);
          return `<span data-looks-mark="" class="lk-marks" style="--x:${pct(p.minute)};--w:${w}px">${asked ? `<span class="lk-asked">${esc(asked)}</span>` : ""}${p.decisions
            .map((d) => recordedSigilSvg(d.sigil, "paper", LOOK_MARK))
            .join("")}</span>`;
        })
        .join("")}</span>`
    : "";
  const open = day.session ? `<span class="lk-open" style="left:${pct(day.session.openMin)};right:${pct(1440 - day.session.closeMin)}"></span>` : "";
  const later = day.to < 1440 ? `<span class="lk-later" style="left:${pct(day.to)}"></span>` : "";
  const ticks = `<svg viewBox="0 0 1440 10" preserveAspectRatio="none" class="lk-ticks"><path d="${tickPath(day.ticks)}"/></svg>`;
  const rings = day.rings.map((m) => `<i class="lk-ring" style="left:${pct(m)}"></i>`).join("");
  const stems = day.proposals.map((p) => `<i class="lk-pt" style="left:${pct(p.minute)}"></i>`).join("");
  const hol = day.holiday ? ` <span class="lk-hol">${esc(day.holiday)}</span>` : "";
  const edge = day.edge ? ` <span class="lk-edge">${esc(day.edge)}</span>` : "";
  return `<li data-looks-day="${day.iso}" class="lk-row"><span class="lk-day">${esc(day.label)}${hol}</span><span class="lk-n"><b>${formatInt(day.looks)}</b> looks${edge}</span>${lane}<span class="lk-strip">${open}${later}${ticks}${rings}${stems}</span></li>`;
}

/** The chart's rows, then its time axis: midnight to midnight, a quarter-day apart. */
export function looksChartHtml(): string {
  const axis = LOOKS_AXIS.map(
    (a) => `<span data-at="${a.minute}" style="left:${pct(a.minute)}"><span class="sm:hidden">${a.narrow}</span><span class="max-sm:hidden">${a.wide}</span></span>`,
  ).join("");
  return `<ol class="lk-rows">${LOOK_DAYS.map(dayHtml).join("")}</ol><span class="lk-axis">${axis}</span>`;
}

/** The table's rows: each day's looks, the looks Claude chose not to trade on, and of those, the closed-market waits. */
export function looksTableHtml(): string {
  return LOOK_DAYS.map(
    (d) =>
      `<tr><th scope="row">${d.edge ? `<span class="lk-t-d">${esc(d.label)},</span> <span class="lk-t-d">${esc(d.edge)}</span>` : `<span class="lk-t-d">${esc(d.label)}</span>`}</th><td>${formatInt(d.looks)}</td><td>${formatInt(d.holds)}</td><td>${formatInt(d.rings.length)}</td></tr>`,
  ).join("");
}
