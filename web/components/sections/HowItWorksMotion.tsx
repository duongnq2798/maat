"use client";

import { useEffect, useRef } from "react";
import { lightChecks } from "@/lib/motion/check-bar";
import { SEEN_ROOT_MARGIN } from "@/lib/motion/once-in-view";
import { prefersReducedMotion } from "@/lib/motion/reduced-motion";

/**
 * The checks' one-shot light (PLAN section 5, "Second layer": the checks light 160 ms apart on first view and on each
 * toggle), and nothing else: HowItWorks renders both worked trades on the server, and CSS alone switches between them.
 * A list of checks that sits wholly below the screen at hydration is armed (its lamps unlit) and lights once when it is
 * seen; a list already on screen stays on its final frame. Choosing the other trade lights its list. Under reduced
 * motion nothing is armed and nothing moves.
 */
export function HowItWorksMotion() {
  const mark = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const root = mark.current?.closest<HTMLElement>("[data-hw]");
    if (!root || prefersReducedMotion()) return;
    // The list on show: the other trade's is display: none, so it has no box.
    const shown = () => [...root.querySelectorAll<HTMLElement>(".hw-checks")].find((l) => l.getClientRects().length > 0);
    const play = () => {
      root.removeAttribute("data-hw-armed");
      root.setAttribute("data-seen", "");
      const list = shown();
      if (list) lightChecks(list);
    };
    root.addEventListener("change", play);
    const list = shown();
    let io: IntersectionObserver | undefined;
    if (list && typeof IntersectionObserver !== "undefined" && list.getBoundingClientRect().top >= innerHeight) {
      root.setAttribute("data-hw-armed", "");
      io = new IntersectionObserver(
        (entries) => {
          if (!entries.some((e) => e.isIntersecting)) return;
          io?.disconnect();
          play();
        },
        { rootMargin: SEEN_ROOT_MARGIN },
      );
      io.observe(list);
    }
    return () => {
      root.removeEventListener("change", play);
      io?.disconnect();
      root.removeAttribute("data-hw-armed");
    };
  }, []);
  return <span ref={mark} hidden />;
}
