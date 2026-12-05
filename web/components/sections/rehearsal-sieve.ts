import { DIRECT, SIEVE_GRID } from "@/content/rehearsal";

/** The sieve's size in its own units: the rows of ticks, then the vault's line under them. */
export function sieveBox(total: number = DIRECT.sent) {
  const { cols, dx, dy, top, tick, gap } = SIEVE_GRID;
  const rows = Math.ceil(total / cols);
  const lastY = top + (rows - 1) * dy;
  const line = lastY + tick + gap;
  return { width: cols * dx + 4, height: line + 12, rows, line };
}

/** One path's data: a 5-unit tick for each slot from `from` to `to` (exclusive), row by row, left to right. */
function ticks(from: number, to: number): string {
  const { cols, dx, dy, top, tick } = SIEVE_GRID;
  let d = "";
  for (let i = from; i < to; i++) d += `M${4 + (i % cols) * dx} ${top + Math.floor(i / cols) * dy}v${tick}`;
  return d;
}

/**
 * 05 #rehearsal's sieve (paper redesign, PLAN section 2) as one SVG string, drawn on the server: one tick per bad trade
 * sent straight to the vault, row by row, the ones refused with a reason first in ember, then the ones a revert stopped
 * in grey, closing the bottom row, all over the 4-unit Base Blue line of the vault, which let none through. Two paths and
 * a line, so the payload holds no element per tick. aria-hidden: the readout above says every figure in words.
 */
export function sieveSvg(direct: { reasoned: number; reverted: number } = DIRECT): string {
  const total = direct.reasoned + direct.reverted;
  const { width, height, line } = sieveBox(total);
  return (
    `<svg class="rh-sieve" viewBox="0 0 ${width} ${height}" focusable="false" aria-hidden="true">` +
    `<g class="rh-marks"><path class="rh-e" d="${ticks(0, direct.reasoned)}"/><path class="rh-g" d="${ticks(direct.reasoned, total)}"/></g>` +
    `<line class="rh-line" x1="0" y1="${line}" x2="${width}" y2="${line}"/></svg>`
  );
}
