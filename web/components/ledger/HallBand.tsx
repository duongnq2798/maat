import type { CSSProperties, ReactNode } from "react";
import { RecordedSigilMark } from "@/components/ui/Sigil";
import { RECORD_EYEBROW, RECORD_LEAD } from "@/content/record";
import type { DecisionPage } from "@/content/decision-pages";
import { BAND_LEGEND, decisionBand, RECORD_BAND_DAYS } from "@/lib/sigil/band";
import { RECORDED_SIGILS, type RecordedSigil } from "@/lib/sigil/record";
import { WALL_LEAD } from "@/lib/sigil/wall";

/**
 * The hall bands of the light pages (spec 2026-12-03, the Night Hall, section 5; amendment 1, section 1.2): a full-width
 * night strip under the Nav of /ledger/<n> and of /ledger, in the night tone and the remap of [data-world="night"]
 * (app/globals.css), with hard 1 px night-line edges into the paper and no gradient, fade or shadow (amendment 1,
 * section 1.4). Server-rendered from the committed record: the marks are in the static HTML and stay drawn, with no
 * script and no motion.
 *
 * Every size and paint only a band uses is an inline style, never a new utility: globals.css is one sheet that every
 * page links, the landing's included, so a class here would weigh on `/` (test/hall-bands.test.tsx). A size that steps
 * at a breakpoint is written as clamp(small, calc(small + (100vw - (bp - 1px)) * 400), large): below the breakpoint the
 * middle term is under `small`, and from it far over `large`, so it is one size or the other, as a media query would be.
 */

/**
 * A length that is `small` below a min-width breakpoint (in px) and `large` from it. With `floorVw`, the small size
 * yields to that share of the viewport where it is the smaller (min(small, floorVw)), so the narrowest phones keep room.
 */
const step = (small: number, large: number, bp: number, floorVw?: number) => {
  const low = floorVw === undefined ? `${small}px` : `min(${small}px, ${floorVw}vw)`;
  return `clamp(${low}, calc(${small}px + (100vw - ${bp - 1}px) * 400), ${large}px)`;
};
/**
 * A length that is `small` below `bp`, `middle` from it and `large` from `bp2`, as step() writes two breakpoints: the
 * outer clamp's ceiling is itself a step from `middle` to `large`.
 */
const step3 = (small: number, middle: number, bp: number, large: number, bp2: number) =>
  `clamp(${small}px, calc(${small}px + (100vw - ${bp - 1}px) * 400), ${step(middle, large, bp2)})`;
/** Tailwind's sm, md and xl, in px. */
const SM = 640;
const MD = 768;
const XL = 1280;

/** The glow behind a recorded mark: the lamp of its verdict. A bill's is silver, never blue. */
const GLOW: Readonly<Record<RecordedSigil["kind"], { colour: string; opacity: number }>> = {
  allowed: { colour: "var(--color-lamp-pass)", opacity: 0.2 },
  refused: { colour: "var(--color-lamp-refuse)", opacity: 0.18 },
  bill: { colour: "var(--color-lcd-2)", opacity: 0.12 },
};

/** The verdict word's lit colour on night, as the night wall's tiles set it; "Paid" stays plain. */
const WORD: Readonly<Record<RecordedSigil["kind"], string>> = {
  refused: "text-refuse-lit",
  allowed: "text-pass-lit",
  bill: "text-lcd",
};

/**
 * The hall behind a band, aria-hidden and absolutely placed behind its content (the band is `isolate`), so it takes no
 * room and moves nothing: the faint 56 px grid of the landing's hall, fading out downward, and a floor of light on the
 * band's last pixel row, lamp-pass at its middle and fading out at both ends, so it reads as the hall's floor and never
 * as one of the page's dividers. The band's own bottom rule stays the seam.
 */
function BandHall() {
  return (
    <svg aria-hidden="true" focusable="false" data-band-hall="" className="pointer-events-none absolute inset-0 -z-10 h-full w-full">
      <defs>
        <pattern id="band-grid" width="56" height="56" patternUnits="userSpaceOnUse">
          <path d="M0.5 0V56M0 0.5H56" fill="none" strokeWidth="1" className="stroke-night-line" />
        </pattern>
        <linearGradient id="band-fade-ramp" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="white" stopOpacity="0.9" />
          <stop offset="1" stopColor="white" stopOpacity="0.15" />
        </linearGradient>
        <mask id="band-fade" maskContentUnits="objectBoundingBox">
          <rect width="1" height="1" fill="url(#band-fade-ramp)" />
        </mask>
        <linearGradient id="band-floor" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="100%" y2="0">
          <stop offset="0.04" stopOpacity="0" style={{ stopColor: "var(--color-lamp-pass)" }} />
          <stop offset="0.5" stopOpacity="0.6" style={{ stopColor: "var(--color-lamp-pass)" }} />
          <stop offset="0.96" stopOpacity="0" style={{ stopColor: "var(--color-lamp-pass)" }} />
        </linearGradient>
      </defs>
      <rect width="100%" height="100%" fill="url(#band-grid)" mask="url(#band-fade)" />
      <line x1="0" x2="100%" y1="100%" y2="100%" transform="translate(0 -0.5)" stroke="url(#band-floor)" strokeWidth="1" />
    </svg>
  );
}

/** The band's ground and edges: full-bleed night, a hard night-line rule at the top and the bottom, its hall behind. */
const BAND = "relative isolate overflow-hidden border-y border-night-line";

/**
 * Decision n's band, first in /ledger/<n>'s main: its mark at 160 px (120 px below sm) in a hall niche that stands on
 * the band's floor, and beside it "Recorded Decision n of N", the verdict as the wall's tile cuts it (the word and the
 * reason, then the code in mono) and who sent it. 200-240 px tall at 1440 and 160-180 px at 390 (spec section 5;
 * e2e/hall-bands.spec.ts measures both). The mark is this page's own, so it is no link; the band is a named region whose
 * words a screen reader meets before the h1, and it has no heading of its own, so the h1 stays the page's first.
 */
export function DecisionBand({ page }: { page: DecisionPage }) {
  const band = decisionBand(page);
  const kind = band.sigil.kind;
  // Below about 353 px (a 320 px phone) the mark and its niche shrink with the viewport, 120 x 152 at most, so the
  // words beside them keep a column wide enough for "Market closed" and "(MARKET_CLOSED)" on one line each.
  const markSize = step(120, 160, SM, 34);
  const niche: CSSProperties = {
    alignSelf: "flex-end",
    flexShrink: 0,
    width: step(152, 216, SM, 42),
    paddingTop: step(28, 40, SM),
    paddingBottom: 8,
  };
  return (
    <section data-hall-band="decision" data-world="night" aria-label={`Decision ${band.n}'s mark`} className={BAND}>
      <BandHall />
      <div className="wrap flex items-end gap-4 sm:gap-8" style={{ paddingTop: step(12, 16, SM) }}>
        <div data-band-niche="" className="hf-niche" style={niche}>
          <svg aria-hidden="true" focusable="false" data-band-glow="" data-kind={kind} viewBox="0 0 100 100" className="pointer-events-none absolute inset-0 -z-10 h-full w-full">
            <defs>
              <radialGradient id="band-glow">
                <stop offset="0" style={{ stopColor: GLOW[kind].colour }} />
                <stop offset="1" stopOpacity="0" style={{ stopColor: GLOW[kind].colour }} />
              </radialGradient>
            </defs>
            <circle cx="50" cy="58" r="50" fill="url(#band-glow)" opacity={GLOW[kind].opacity} />
          </svg>
          <RecordedSigilMark sigil={band.sigil} tone="night" size={160} className="relative" style={{ width: markSize, height: markSize }} />
        </div>
        <p className="m-0 flex min-w-0 flex-col gap-1 pb-4 sm:gap-1.5 sm:pb-6">
          <span data-band-recorded="" className="eyebrow">
            {band.recorded}
          </span>{" "}
          <span
            data-band-verdict=""
            className={`font-semibold ${WORD[kind]}`}
            style={{ fontSize: step(20, 28, SM), lineHeight: 1.15, letterSpacing: "-0.02em", textWrap: "balance" }}
          >
            {/* The word holds the middle dot, so a narrow column never starts a line with it, and the reason is one
                inline block, so it moves to the next line whole ("Paid ·" over "All checks passed"), never split. */}
            <span data-band-word="" className="whitespace-nowrap">
              {`${band.verdict.word} ·`}
            </span>{" "}
            <span data-band-reason="" className="inline-block">
              {band.verdict.reason}
            </span>
          </span>{" "}
          {/* The code breaks only after an underscore, never before its closing bracket. */}
          <span data-band-code="" className="font-mono text-sm text-lcd-2">
            {band.verdict.code.split("_").flatMap((part, i, parts) => (i === parts.length - 1 ? [part] : [`${part}_`, <wbr key={i} />]))}
          </span>{" "}
          <span data-band-sender="" className="text-sm text-lcd-2" style={{ textWrap: "balance" }}>
            {band.sender}
          </span>
        </p>
      </div>
    </section>
  );
}

/**
 * The record's band, first in /ledger's main: every recorded mark, each a link to its own page, grouped under the New
 * York day it was recorded on (the story plan's "first week", P1-11, as dates and marks), with the legend that reads a
 * ring in words. The marks are 60 px from xl, 52 px from md and 44 px, a tap target's least, below it; the days stand
 * 8 px apart below md and 16 px from it, twice the 4 px between a day's own marks: one row from md, two at a phone's
 * width, where a day's label is its date alone. The links are internal, so /ledger's static HTML keeps check:out's ban on Basescan transaction links. Each link is named as spec 3.4 names a
 * mark that shows no verdict of its own, and the number it shows is in that name (WCAG 2.5.3).
 */
export function RecordBand() {
  const markSize = step3(44, 52, MD, 60, XL);
  return (
    <section data-hall-band="record" data-world="night" aria-labelledby="record-band-title" className={BAND}>
      <BandHall />
      <div className="wrap flex flex-col gap-5 py-6 md:py-8 xl:flex-row xl:items-end xl:justify-between xl:gap-12">
        <div className="flex max-w-md flex-col gap-2 xl:max-w-sm">
          {/* A label, not a heading: the page's h1 follows the band, and stays its first heading. */}
          <p id="record-band-title" className="eyebrow m-0">
            {RECORD_EYEBROW}
          </p>
          {/* The wall's lead on `/`, its two counts in words and marked as there (lib/sigil/wall.ts WALL_LEAD). */}
          <p data-band-lead="" className="m-0 text-base text-lcd" style={{ textWrap: "pretty" }}>
            <span data-record="decisions">{WALL_LEAD.decisions}</span>
            {RECORD_LEAD.afterN}
            <span data-record="refused">{WALL_LEAD.refused}</span>
            {RECORD_LEAD.end}
          </p>
          <p className="m-0 text-sm text-lcd-2">{BAND_LEGEND}</p>
        </div>
        <ol
          aria-label="Every recorded Decision, by the day it was recorded"
          className="m-0 flex list-none flex-wrap gap-y-4 p-0"
          style={{ columnGap: step(8, 16, MD) }}
        >
          {RECORD_BAND_DAYS.map((day) => (
            <li key={day.iso} data-band-day={day.iso} className="flex flex-col gap-1.5">
              {/* The weekday from md: below it the label is the date alone, as narrow as one mark, so a phone's two
                  rows hold every day whole. */}
              <span data-band-day-label="" className="font-mono text-xs text-lcd-2">
                <span className="hidden md:inline">{day.label.slice(0, day.label.indexOf(" ") + 1)}</span>
                {day.label.slice(day.label.indexOf(" ") + 1)}
              </span>
              <ul className="m-0 flex list-none gap-1 p-0">
                {day.marks.map((m) => (
                  <li key={m.n}>
                    <a href={m.href} aria-label={m.name} data-band-mark={m.n} className="flex flex-col items-center rounded-lg font-mono text-xs">
                      <RecordedSigilMark sigil={m.sigil} tone="night" size={60} style={{ width: markSize, height: markSize }} />
                      <span>{m.n}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/**
 * The marks of /ledger's timeline rows (spec section 5): each recorded Decision's mark at 28 px, in the paper tone and
 * the reduced grammar (ring, gap and heart), keyed as a row's MainnetDecision.key is, lowercased: "<txHash>:<logIndex>".
 * Drawn here, on the server, and handed to the ledger's client island as elements, so the sigil engine and the record
 * it reads stay out of /ledger's scripts; the rows fill their 28 x 28 slot when they are drawn.
 */
export function timelineMarks(): Readonly<Record<string, ReactNode>> {
  return Object.fromEntries(
    RECORDED_SIGILS.map((s) => [`${s.hash.toLowerCase()}:${s.logIndex}`, <RecordedSigilMark key={s.n} sigil={s} tone="paper" size={28} />]),
  );
}
