"use client";

import { useEffect, useRef } from "react";
import { prefersReducedMotion } from "@/lib/motion/reduced-motion";

/** The landing's one easing (PLAN section 5). */
const EASE = "cubic-bezier(0.16, 1, 0.3, 1)";
/** A reveal's stagger, and the observer that counts a part as seen (PLAN section 5, "Second layer"). */
const REVEAL_STAGGER = 80;
const SEEN = { threshold: 0.12, rootMargin: "0px 0px -40px 0px" } as const;
/** The record's marks stamp in: 560 ms each, 70 ms apart, after 160 ms, from scale 1.14 turned −6° (no) or +4°. */
export const STAMP = { duration: 560, delay: 160, stagger: 70, scale: 1.14, no: -6, other: 4 } as const;
/** The journal clock's days fade in from the centre out, oldest first: 560 ms each, 120 ms apart, after 120 ms, from 0.94. */
export const DOTS = { duration: 560, delay: 120, stagger: 120, scale: 0.94 } as const;
/** The rehearsal's sieve drops its ticks in once: 28 px down onto the vault's line over 900 ms (PLAN section 5). */
export const DROP = { duration: 900, delay: 120, rise: 28 } as const;
/** The keyframes the sieve's ticks drop in on: from above, unshown, to their drawn frame. */
export const DROP_FRAMES: Keyframe[] = [{ opacity: 0, transform: `translateY(-${DROP.rise}px)` }, { opacity: 1, transform: "none" }];
/** The keyframes a day of the clock fades in on: from a little smaller about the dial's centre, to its drawn frame. */
export const DAY_FRAMES: Keyframe[] = [{ opacity: 0, transform: `scale(${DOTS.scale})` }, { opacity: 1, transform: "none" }];

/** The keyframes a mark stamps in on: from a little larger and turned, back for a refusal, to its drawn frame. */
export function stampFrames(kind: string | undefined): Keyframe[] {
  const turn = kind === "refused" ? STAMP.no : STAMP.other;
  return [{ opacity: 0, transform: `scale(${STAMP.scale}) rotate(${turn}deg)` }, { opacity: 1, transform: "none" }];
}

/**
 * A second-layer section's one-shot motion (PLAN section 5, "Second layer"), and nothing else: the section is drawn on
 * the server in its final frame. At hydration, each part already reaching into the screen keeps that frame, and the
 * parts wholly below it are armed: each [data-reveal] part rises 18 px and fades in the first time it is seen, 80 ms
 * after the one before, and each tile of a [data-stamps] list stamps its mark in once, the first time that tile is seen
 * (the WAAPI pair stampFrames, transform and opacity only). Tiles seen in the same frame stamp 70 ms apart, so a row
 * stamps as one beat, and a row that scrolls in later (a phone's one column) stamps then, never off screen. A
 * [data-dots] figure (03 #looks's sky clock) fades its days of dots in once, from the centre out, 120 ms apart, and a
 * [data-drop] sieve (05 #rehearsal's) drops its ticks onto the vault's line once. Until its
 * tile is seen an armed mark is unshown (section-css.ts), so it never shows still and then stamps. So a section whose
 * rule and heading peek above the fold still stamps its tiles in. A section wholly on screen, a visitor who asked for
 * reduced motion, or a browser with no IntersectionObserver keeps the final frame. Nothing loops, and nothing runs
 * while the section is off screen.
 */
export function PaperSectionMotion() {
  const mark = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const root = mark.current?.closest<HTMLElement>("[data-paper-section]");
    if (!root || prefersReducedMotion() || typeof IntersectionObserver === "undefined") return;
    const below = (el: Element) => el.getBoundingClientRect().top >= innerHeight;
    const parts = [...root.querySelectorAll<HTMLElement>("[data-reveal], [data-stamps] > li, [data-dots], [data-drop]")];
    const waiting = parts.filter(below);
    if (waiting.length === 0) return;
    // Parts already on screen are shown before the section is armed, so they never fade out and back in.
    for (const el of parts) if (!waiting.includes(el)) el.setAttribute("data-shown", "");
    waiting.filter((el) => el.hasAttribute("data-reveal")).forEach((el, i) => el.style.setProperty("--d", `${i * REVEAL_STAGGER}ms`));
    root.setAttribute("data-armed", "");
    const io = new IntersectionObserver((entries) => {
      let k = 0;
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        io.unobserve(e.target);
        e.target.setAttribute("data-shown", "");
        if (e.target.hasAttribute("data-reveal")) continue;
        if (e.target.hasAttribute("data-drop")) {
          e.target.querySelector(".rh-marks")?.animate(DROP_FRAMES, { duration: DROP.duration, delay: DROP.delay, easing: EASE, fill: "backwards" });
          continue;
        }
        if (e.target.hasAttribute("data-dots")) {
          // One group a day, oldest (the centre) first, so the clock fills out in time order, a day a beat.
          e.target.querySelectorAll<SVGElement>(".lc-r > g").forEach((g, j) =>
            g.animate(DAY_FRAMES, {
              duration: DOTS.duration,
              delay: DOTS.delay + DOTS.stagger * j,
              easing: EASE,
              fill: "backwards",
            }),
          );
          continue;
        }
        const svg = e.target.querySelector<SVGSVGElement>("svg");
        svg?.animate(stampFrames(e.target.querySelector<HTMLElement>("[data-kind]")?.dataset.kind), {
          duration: STAMP.duration,
          delay: STAMP.delay + STAMP.stagger * k++,
          easing: EASE,
          fill: "backwards",
        });
      }
    }, SEEN);
    waiting.forEach((el) => io.observe(el));
    return () => {
      io.disconnect();
      root.removeAttribute("data-armed");
    };
  }, []);
  return <span ref={mark} hidden />;
}
