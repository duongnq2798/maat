/**
 * The docked readout's unlit frame, for the pages that read no chain (spec 2026-11-23 section 7.5, amendment A6):
 * "Live on /now", linked to /now (the landing reads no chain since the paper redesign, PLAN section 3). It holds no
 * live value and makes no RPC request, so it is server-safe.
 * `className` holds its display classes, "inline-flex" unless the caller hides it below a breakpoint.
 *
 * Until the landing's second pass it led with an unlit lamp, a grey dot: a status light that never lights reads as
 * broken (redesign "One balance", same pass). It is a way to the live readings, so it ends on an arrow, as the site's
 * other links do, in the lamp's room: the /gap-index nav keeps one row at 960 px (e2e/nav.spec.ts).
 */
export function DockedPlate({
  className = "inline-flex",
}: {
  className?: string;
}) {
  return (
    <a
      href="/now"
      data-docked-plate="unlit"
      className={`min-h-11 items-center gap-2 rounded-full border border-line px-3 font-mono text-[11px] text-label ${className}`}
    >
      Live on /now
      <span aria-hidden="true">→</span>
    </a>
  );
}
