"use client";

import { type ReactNode, useState } from "react";

/**
 * A placeholder for a value Base has not given yet, in the font of the value it stands for: `ch` no-break spaces in
 * `font` ("digits" for a number Digits draws, "font-mono" for a clock), so it is exactly as wide as the value and its
 * line exactly as tall; a block number is 10 ("64,047,396"), a clock 11 ("10:31:05 ET"). A bar over it pulses where
 * motion is allowed (the reduced-motion rule in app/globals.css stops it). It is aria-hidden: no text, never a number.
 */
export function Shim({ ch, font = "font-mono" }: { ch: number; font?: "digits" | "font-mono" }) {
  return (
    <span aria-hidden="true" data-shim="" className={`relative ${font}`}>
      {"\u00a0".repeat(ch)}
      <span className="absolute inset-x-0 top-1/2 h-3 -translate-y-1/2 animate-pulse rounded bg-grid" />
    </span>
  );
}

/**
 * A line of placeholder at a line box's height: `lineClass` is the type it stands for ("text-sm" is 20 px), so a block
 * of these is as tall as the text it holds the place of. `width` is a share of the line.
 */
export function ShimLine({ lineClass, width }: { lineClass: string; width: string }) {
  return (
    <span aria-hidden="true" className={`flex items-center ${lineClass}`}>
      &#8203;
      <span className="h-3 animate-pulse rounded bg-grid" style={{ width }} />
    </span>
  );
}

/**
 * What Base gave, in the place its placeholder held: it prints in once, with the Tape's print (`.tape-row[data-fresh]`
 * in app/globals.css: a clip-path, so nothing moves), and keeps no mark after. Under reduced motion it is simply there.
 * The wrapper draws nothing of its own: border-l-0 and p-0 take back the tape row's rule and inset.
 */
export function Arrival({ children, className }: { children: ReactNode; className?: string }) {
  const [fresh, setFresh] = useState(true);
  return (
    <div
      ref={(el) => {
        if (!el || !fresh) return;
        // A DOM listener, as Tape.tsx's TapeRow has it: an animation inside the content does not end the print.
        const end = (e: Event) => {
          if (e.target === el) setFresh(false);
        };
        el.addEventListener("animationend", end);
        return () => el.removeEventListener("animationend", end);
      }}
      data-arrival=""
      data-fresh={fresh ? "" : undefined}
      className={`tape-row border-l-0 p-0 ${className ?? ""}`}
    >
      {children}
    </div>
  );
}
