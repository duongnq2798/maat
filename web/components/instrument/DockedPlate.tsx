/**
 * The docked readout's unlit frame, for the pages that read no chain (spec 2026-11-23 section 7.5, amendment A6):
 * "Live readings on /now", linked to /now. It holds no live value and makes no RPC request, so it is server-safe.
 * `className` holds its display classes, "inline-flex" unless the caller hides it below a breakpoint.
 *
 * Until the landing's second pass it led with an unlit lamp, a grey dot, and read "Live on / and /now": a status light
 * that never lights reads as broken (redesign "One balance", same pass). It is a way to the live page, so it says where
 * it goes and ends on an arrow, as the site's other links do.
 */
export function DockedPlate({ className = "inline-flex" }: { className?: string }) {
  return (
    <a
      href="/now"
      data-docked-plate="unlit"
      className={`min-h-11 items-center gap-2 rounded-full border border-line px-3 font-mono text-[11px] text-label ${className}`}
    >
      Live readings on /now
      <span aria-hidden="true">→</span>
    </a>
  );
}
