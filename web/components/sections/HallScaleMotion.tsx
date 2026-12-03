"use client";

import { useEffect, useRef } from "react";
import type { ScaleRow } from "@/lib/sigil/scale";

/**
 * The scale's motion, and nothing else (components/sections/HallScale.tsx renders every piece on the server). It loads
 * lib/motion/hall-scale.ts in a chunk of its own when the stage comes within 600 px of the viewport. The stage is not
 * displayed below md, where it never intersects, so a phone loads none of it.
 */
export function HallScaleMotion({ rows }: { rows: readonly ScaleRow[] }) {
  const mark = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const stage = mark.current?.closest<HTMLElement>("[data-hs]");
    if (!stage || typeof IntersectionObserver === "undefined") return;
    let stop: (() => void) | undefined;
    let gone = false;
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e?.isIntersecting) return;
        io.disconnect();
        void import("@/lib/motion/hall-scale").then((m) => {
          if (!gone) stop = m.startHall(stage, rows);
        });
      },
      { rootMargin: "600px 0px" },
    );
    io.observe(stage);
    return () => {
      gone = true;
      io.disconnect();
      stop?.();
    };
  }, [rows]);
  return <span ref={mark} hidden />;
}
