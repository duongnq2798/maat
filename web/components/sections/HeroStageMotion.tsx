"use client";

import { useEffect, useRef } from "react";
import type { StageMotionRow } from "@/content/hero-stage";

/**
 * The hero stage's motion, and nothing else (components/sections/HeroStage.tsx and RecordTape.tsx render every piece on
 * the server, posed on the pair's refusal). Once the page has hydrated and the hero is within 600 px of the viewport, it
 * loads lib/motion/hero-scale.ts in a chunk of its own, which replays the pair and weighs a pick from the tape. A phone
 * runs the same chunk once. Under reduced motion the chunk still loads, so a pick poses its Decision at once.
 */
export function HeroStageMotion({ rows, pair }: { rows: readonly StageMotionRow[]; pair: readonly number[] }) {
  const mark = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const top = mark.current?.closest<HTMLElement>("#top");
    const stage = top?.querySelector<HTMLElement>("[data-stage]");
    const tape = top?.querySelector<HTMLElement>("[data-tape]");
    if (!top || !stage || !tape || typeof IntersectionObserver === "undefined") return;
    let stop: (() => void) | undefined;
    let gone = false;
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e?.isIntersecting) return;
        io.disconnect();
        void import("@/lib/motion/hero-scale").then((m) => {
          if (!gone) stop = m.startHero(stage, tape, rows, pair);
        });
      },
      { rootMargin: "600px 0px" },
    );
    io.observe(top);
    return () => {
      gone = true;
      io.disconnect();
      stop?.();
    };
  }, [rows, pair]);
  return <span ref={mark} hidden />;
}
