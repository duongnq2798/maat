"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import type { RecordMoment } from "@/content/record";

type MomentId = RecordMoment["id"];

/** md, where the featured line starts to follow the pointer and the focus (app/globals.css uses the same 48rem). */
const WIDE = "(min-width: 48rem)";

/** The moment of the featured tile an event came from, or null for anything else: another tile, the story, a gap. */
export function featureOf(target: EventTarget | null): MomentId | null {
  const tile = target instanceof Element ? target.closest("[data-sigil-tile][data-feature]") : null;
  return (tile?.getAttribute("data-feature") as MomentId | null | undefined) ?? null;
}

/**
 * The featured line's box (spec 2026-12-03 section 4.2, the plan's featured-line ruling). It holds the three stories,
 * server-rendered as its children, and names the one to show in data-shown: the first moment, Decision 3, in the static
 * HTML and with JS off. From md it follows the last featured tile pointed at or focused on the wall, and keeps it until
 * another is, so the pointer can cross the gap between tiles or move down to the story and the story stays (WCAG
 * 1.4.13). Below md it never changes, and app/globals.css only reads data-shown from md.
 */
export function WallFeature({ first, children }: { first: MomentId; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState<MomentId>(first);
  useEffect(() => {
    const wall = box.current?.closest("[data-sigil-wall]");
    if (!wall) return;
    const pick = (e: Event) => {
      if (typeof matchMedia !== "function" || !matchMedia(WIDE).matches) return;
      const id = featureOf(e.target);
      if (id !== null) setShown(id);
    };
    wall.addEventListener("pointerover", pick);
    wall.addEventListener("focusin", pick);
    return () => {
      wall.removeEventListener("pointerover", pick);
      wall.removeEventListener("focusin", pick);
    };
  }, []);
  return (
    <div ref={box} data-featured-line="" data-shown={shown} className="grid max-w-[44rem]">
      {children}
    </div>
  );
}
