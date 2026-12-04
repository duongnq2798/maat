"use client";

import { useEffect, useRef } from "react";
import { lightBar } from "@/lib/motion/check-bar";
import { SEEN_ROOT_MARGIN } from "@/lib/motion/once-in-view";
import { prefersReducedMotion } from "@/lib/motion/reduced-motion";

/**
 * The check bar's one-shot motion (chart C6b, amendment 1, section 6), and nothing else: HowItWorks renders both
 * worked trades on the server, and CSS alone switches between them. A bar that sits wholly below the screen at
 * hydration is armed (dark) and lights once when it is seen; a bar already on screen stays on its final frame. Choosing
 * the other trade lights its bar again. Under reduced motion nothing is armed and nothing moves.
 */
export function HowItWorksMotion() {
  const mark = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const root = mark.current?.closest<HTMLElement>("[data-hw]");
    if (!root || prefersReducedMotion()) return;
    // The bar on show: the other trade's is display: none, so it has no box.
    const shown = () => [...root.querySelectorAll<HTMLElement>("[data-hw-bar]")].find((b) => b.getClientRects().length > 0);
    const play = () => {
      root.removeAttribute("data-armed");
      root.setAttribute("data-seen", "");
      const bar = shown();
      if (bar) lightBar(bar);
    };
    root.addEventListener("change", play);
    const bar = shown();
    let io: IntersectionObserver | undefined;
    if (bar && typeof IntersectionObserver !== "undefined" && bar.getBoundingClientRect().top >= innerHeight) {
      root.setAttribute("data-armed", "");
      io = new IntersectionObserver(
        (entries) => {
          if (!entries.some((e) => e.isIntersecting)) return;
          io?.disconnect();
          play();
        },
        { rootMargin: SEEN_ROOT_MARGIN },
      );
      io.observe(bar);
    }
    return () => {
      root.removeEventListener("change", play);
      io?.disconnect();
      root.removeAttribute("data-armed");
    };
  }, []);
  return <span ref={mark} hidden />;
}
