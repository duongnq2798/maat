"use client";

import { useLayoutEffect, useRef } from "react";
import { rollDigits } from "@/lib/motion/roll-digits";

/** What a count shows while its source is read. */
export const READING = "…";

/**
 * A count as Digits draws a number (one mono tabular cell per character, the .digits clip), for /ask's and /proof's
 * counters (redesign 2026-11-30, M4). While the count is read it shows READING; the first number after it rolls in
 * every character with rollDigits, left to right, since a placeholder has no digits of its own to keep. Any later
 * change rolls as Digits rolls it: only the characters that changed, only between two readings of the same length.
 * Under reduced motion rollDigits only writes the text. Apart from Digits, which the landing loads, so the landing's
 * script keeps its size for a page it never shows.
 */
export function CountDigits({ value, className }: { value: string; className?: string }) {
  const root = useRef<HTMLSpanElement>(null);
  const shown = useRef(value);
  useLayoutEffect(() => {
    const from = shown.current;
    shown.current = value;
    const el = root.current;
    if (from === value || el === null) return;
    rollDigits([...el.children] as HTMLElement[], from === READING ? READING.repeat([...value].length) : from, value);
  }, [value]);
  return (
    <span ref={root} data-digits="" className={className ? `digits ${className}` : "digits"}>
      {[...value].map((ch, i) => (
        // One cell per position: a cell keeps its place when its character changes, which is what rolls.
        <span key={i}>{ch}</span>
      ))}
    </span>
  );
}
