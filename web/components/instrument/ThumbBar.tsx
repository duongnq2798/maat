"use client";

import { useEffect, useState } from "react";
import { useLiveIfAny } from "@/components/live/LiveSnapshotProvider";
import { andList } from "@/content/format";
import { REASON_LABEL } from "@/content/reasons";
import type { LiveState } from "@/lib/live/freshness";
import { MARKET_CHECKS_PASS, REFUSED } from "@/lib/live/verdict";
import { Lamp, type LampState } from "./Lamp";

/** The bar's lamp: lit only while the page's one reading is live, PASS when the basket passes, else REFUSE. */
export function thumbLamp(state: LiveState | undefined): LampState {
  if (state === undefined || state.status !== "live") return "reading";
  return state.reading.headline.kind === "pass-all" ? "pass" : "refuse";
}

/** The bar's label while the reading is live, before its verdict words (cold read of 2026-11-28, gap 5). */
export const THUMB_LEAD = "A buy right now:";
/** The bar's label while it has no live reading: reading, failed, stale, behind or paused. Its lamp is unlit. */
export const THUMB_NOT_LIVE = "No live reading";

/**
 * The bar's verdict words, in the hero line's grammar (lib/live/verdict.ts): "Market checks pass" when no basket stock
 * is refused; "Refused · Market closed" when every one is refused for one reason, the verdict and its reason's label as
 * the lexicon's grammar has them (the code stays on the hero's line: a lamp never prints one); "Refused for NVDAc" (or
 * "for NVDAc and GOOGLc") when some are and some pass; and "Refused" when every one is, for more than one reason. Null
 * while the reading is not live. Never "Allowed": the bar runs none of the checks that need a vault.
 */
export function thumbWord(state: LiveState | undefined): string | null {
  if (state === undefined || state.status !== "live") return null;
  const h = state.reading.headline;
  if (h.kind === "pass-all") return MARKET_CHECKS_PASS;
  if (h.kind === "refuse-all") return `${REFUSED} · ${REASON_LABEL[h.reason]}`;
  if (h.passed.length > 0)
    return `${REFUSED} for ${andList(h.refused.map((x) => x.symbol))}`;
  return REFUSED;
}

/** What the bar knows of the page. */
export interface ThumbView {
  /** No hero CTA is in the viewport: the page has scrolled past them, or has not reached them yet. */
  ctasAway: boolean;
  tryInView: boolean;
  footerInView: boolean;
}

/**
 * The bar shows while neither hero CTA is on screen, and never over #try or the footer (spec 6.2 and 11 item 12).
 * Since the Night Hall's amendment 1 (ruling A3, section 4 L1) a phone's first screen holds the hero's finding and the
 * CTAs follow it, so the bar carries "Brief the agent" from the first screen on: a way to start is always on screen.
 */
export function thumbShown(v: ThumbView): boolean {
  return v.ctasAway && !v.tryInView && !v.footerInView;
}

type Mode = "none" | "shown" | "hidden";

/**
 * The phone bottom bar (spec 2026-11-23 section 6.2): a lamp from the page's one reading and one link, "Brief the agent"
 * to /ask since spec 2026-11-30 (landing "brief the agent first"; it was "Try to make it say no", to #try). While the
 * owner's switch keeps /ask closed, the landing passes the simulator's link instead.
 * The lamp prints the verdict words of the hero's line, "A buy right now: Refused · Market closed", at the label's 13 px,
 * or says "No live reading" unlit (thumbWord; cold read of 2026-11-28, gap 5). The row is at least 56 px and grows when
 * the words wrap, so "Refused for NVDAc and GOOGLc" stays inside it at 320 px (review of PR #120). It renders nothing
 * until the page has hydrated and its observer has said where the [data-hero-cta] links are, so the static HTML never
 * holds it; then it slides up while neither CTA is on screen (above it, or below it, as in a phone's first screen since
 * amendment 1), and back down (inert) while a CTA, #try or the footer is in view. Two IntersectionObservers of its own
 * watch them on the screen: one for the CTAs and one for #try and the footer. Where there is none, the bar never shows.
 * Below xl only: below xl the finding comes before the hero CTAs, so a tablet's first screen (768x1024, 1024x768) holds
 * no CTA either, and the bar carries one there as on a phone (review of PR #229).
 * Mounted from app/(site)/page.tsx, never from the Hero.
 */
export function ThumbBar({
  href = "/ask",
  label = "Brief the agent",
  arrow,
}: {
  href?: string;
  label?: string;
  arrow?: string;
}) {
  const live = useLiveIfAny();
  const [mode, setMode] = useState<Mode>("none");

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const ctas = [...document.querySelectorAll("[data-hero-cta]")];
    if (ctas.length === 0) return;
    const tryIt = document.getElementById("try");
    const footer = document.querySelector("footer");
    const away = new Map<Element, boolean>(ctas.map((el) => [el, false]));
    const view = { tryInView: false, footerInView: false };
    const onEntries = (entries: IntersectionObserverEntry[]) => {
      for (const e of entries) {
        if (away.has(e.target)) away.set(e.target, !e.isIntersecting);
        else if (e.target === tryIt) view.tryInView = e.isIntersecting;
        else if (e.target === footer) view.footerInView = e.isIntersecting;
      }
      const shown = thumbShown({
        ctasAway: [...away.values()].every(Boolean),
        ...view,
      });
      setMode((m) => (shown ? "shown" : m === "none" ? "none" : "hidden"));
    };
    const ctaIo = new IntersectionObserver(onEntries);
    const io = new IntersectionObserver(onEntries);
    for (const el of ctas) ctaIo.observe(el);
    if (tryIt !== null) io.observe(tryIt);
    if (footer !== null) io.observe(footer);
    return () => {
      ctaIo.disconnect();
      io.disconnect();
    };
  }, []);

  if (mode === "none") return null;
  const shown = mode === "shown";
  // A page with no reading of its own (the landing since the paper redesign, PLAN section 2) gets the bar as one wide
  // button: the hero's first CTA, nothing else.
  if (live === null) {
    return (
      <div
        data-thumb-bar={mode}
        inert={!shown}
        className="thumb-bar fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white/95 xl:hidden"
      >
        <div className="wrap py-2.5 pb-[calc(10px+env(safe-area-inset-bottom))]">
          <a href={href} className="hero-btn hero-btn-primary w-full">
            {label}
            {arrow ? <span aria-hidden="true">{` ${arrow}`}</span> : null}
          </a>
        </div>
      </div>
    );
  }
  // A reading the visitor holds (Pause) is not "right now": the bar says it has no live reading, its lamp unlit.
  const state = live?.hold ? undefined : live?.state;
  const word = thumbWord(state);
  return (
    <div
      data-thumb-bar={mode}
      inert={!shown}
      className="thumb-bar fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white xl:hidden"
    >
      <div className="wrap flex min-h-14 items-center justify-between gap-3 py-1.5">
        {/* Two lines always, the label over the lamp, so nothing moves when the first reading lands: since amendment 1
            the bar is up in a phone's first screen, while that reading is still on its way (e2e/landing-weighing.spec.ts). */}
        <span
          data-thumb-verdict=""
          className="flex min-h-[34px] min-w-0 flex-1 flex-col items-start gap-y-0.5 text-[13px] leading-4 text-label"
        >
          {word === null ? THUMB_NOT_LIVE : THUMB_LEAD}{" "}
          <Lamp
            state={thumbLamp(state)}
            word={word ?? undefined}
            size="label"
            className="min-h-4"
          />
        </span>
        <a
          href={href}
          className="pill-dark min-h-11 shrink-0 px-4 py-2.5 text-sm"
        >
          {label}
          {arrow ? <span aria-hidden="true">{` ${arrow}`}</span> : null}
        </a>
      </div>
    </div>
  );
}
