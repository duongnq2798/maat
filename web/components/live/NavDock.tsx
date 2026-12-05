"use client";

import { type ReactNode, useEffect, useRef } from "react";

/**
 * The nav's bar (spec 2026-11-23 sections 6.1 and 7.5): white and, from lg, pinned to the top of the screen, with a
 * hairline under it once the page has scrolled. Below lg the nav can wrap to two rows, so it scrolls away with the
 * page. One passive scroll listener sets data-scrolled; nothing else runs on scroll.
 */
export function NavBar({ children }: { children: ReactNode }) {
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = bar.current;
    if (el === null) return;
    const update = () => el.toggleAttribute("data-scrolled", window.scrollY > 0);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);
  return (
    <div ref={bar} data-nav-bar="" className="nav-bar relative z-30 bg-white lg:sticky lg:top-0">
      {children}
    </div>
  );
}

// The docked mini readout (NavDock) that repeated the landing's live reading here once the hero had scrolled away left
// with that reading: the landing reads nothing from Base since the paper redesign (PLAN section 3), so it could never
// show, and PLAN PR 8 removed it with the live code it brought into the landing's JavaScript.
