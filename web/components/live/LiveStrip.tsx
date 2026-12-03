"use client";

import { type MouseEvent, type RefObject, useRef } from "react";
import { Digits } from "@/components/instrument/Digits";
import { Ghost } from "@/components/instrument/Ghost";
import { HoldKey, KEY_CLASS } from "@/components/instrument/HoldKey";
import { liveAttrs } from "@/components/instrument/Live";
import { Readout, ReadoutKeys } from "@/components/instrument/Readout";
import { useScan } from "@/components/instrument/useScan";
import { NAV_TOKENS } from "@/content/b20-nav";
import type { LiveState } from "@/lib/live/freshness";
import { formatAge, formatBlock, formatEt } from "@/lib/live/format";
import type { LiveReader } from "@/lib/live/rpc";
import { buyLead, buyLineText, lineGloss, OTHER_CHECKS, REFUSED } from "@/lib/live/verdict";
import {
  BlockLink,
  FAILED,
  isFresh,
  LiveAnnouncer,
  LivePill,
  NotLiveWhy,
  READING,
  ReadButton,
  Sep,
  type Sentence,
  type ShownState,
  STRIP_TAP,
  useRetry,
} from "./LiveStatus";
import { LiveSnapshotProvider, type LiveSnapshotValue, useLive, useLiveIfAny } from "./LiveSnapshotProvider";
import { VerdictLine } from "./VerdictLine";
import { Weighing } from "./Weighing";

/** The unlit block number while the first read is in flight: the shape of a block in the 60 millions. */
const GHOST_BLOCK = "88,888,888";

/**
 * The Readout's height per breakpoint (spec 2026-11-23 sections 3.5 and 6.2): the tallest frame of
 * e2e/instrument-states.spec.ts at that breakpoint's narrowest width (360, 640, 1000, and 1280 to 1920 px), plus room
 * for the engines and platforms that lay the same Geist files out wider, rounded up to 4 px. Every state fits, so
 * nothing under the line moves when a reading lands. 62.5rem (1000 px), where the hero's grid takes two columns, is in
 * rem so Tailwind sorts it between sm (40rem) and xl (80rem).
 *
 * Since 2026-11-27 (landing "explain in 10 seconds", section 1) the strip is one labelled line: the verdict a buy would
 * get, the block it was read at, and the bezel keys; the basket's lamps and the session moved to /now. Since 2026-11-30
 * (WOW plan V1) the Weighing opens the window: the Balance and its caption, the vault's own answer for one intent
 * (components/live/Weighing.tsx). Its tallest frame is still the three-refusal one: 398 px at 360, 188 px at 640,
 * 292 px at 1000 and 190 px at 1280 to 1920 (the weekend refusal a visitor sees most: 334, 152, 238 and 158), on
 * Windows in the states spec (each test logs its "readout-height"). Each reserve keeps 8 px over them for the engines
 * no test measures, rounded up to 4 px: 408, 196, 300 and 198. At 1440x900 both CTAs stay in the first screen: the
 * hero's top padding gives back 16 px from xl (components/sections/Hero.tsx). Since the story plan of 2026-12-03 (P0-3)
 * the refusals read in plain words, and "Trading price too far from the official price" takes the three-refusal frame
 * to 213 px at 1280 to 1920 on Windows (401, 192 and 235 at 360, 640 and 1000, inside their reserves), so the xl
 * reserve is 224 by the same rule; the Readout still ends inside a 1440x900 first screen (e2e/instrument.spec.ts).
 *
 * The line and its keys always sit together, never with a blank band between them (judge rehearsal m5). The Weighing
 * comes first, then the keys, then the line, so neither the Balance nor the keys move when a reading lands; the room a
 * shorter frame leaves is at the bottom of the window. Where the window is wide enough, the keys sit beside the
 * Balance, under its caption; elsewhere they span the window under the Weighing, the read age on a row of its own that
 * is kept while nothing is read, so the line under them never moves either (redesign "One balance", H2: CLS 0;
 * app/globals.css, .weigh-grid).
 *
 * Each value is a min-height, never a fixed height: a frame taller than its reserve, on a platform or a width no test
 * measures, grows the window and moves what is under it down instead of running over it.
 */
export const STRIP_RESERVE = "min-h-[408px] sm:min-h-[196px] min-[62.5rem]:min-h-[300px] xl:min-h-[224px]";

/** Below sm the link takes a line of its own, so no separator is left hanging at the end of the line above it. */
function NowLinkAfter() {
  return (
    <>
      <span className="max-sm:hidden">
        <Sep />
      </span>
      <br className="sm:hidden" />
      <NowLink />
    </>
  );
}

function NowLink() {
  return (
    <a href="/now" className={`whitespace-nowrap font-medium text-pass-lit ${STRIP_TAP}`}>
      All {NAV_TOKENS.length} tokenized stocks <span aria-hidden="true">→</span>
    </a>
  );
}

/**
 * The line's sentence, as the live region reads it too: the verdict a buy of each basket token would get. A reading the
 * visitor holds is not "right now": its lead is the last read's.
 */
const buySentence =
  (held: boolean): Sentence =>
  (state) =>
    buyLineText(state.reading.headline, state.reading.verdicts, { live: state.status === "live" && !held });

/**
 * The line's verdict, its words split for VerdictLine: its label, its verb, the first ticker's gloss, and, when nothing
 * is refused, the checks the vault runs on a real trade, linked to the method on /now. Its reasons are running text, so
 * "Refused · Market closed" stays on one line and only the code wraps. A live reading the visitor holds keeps the live
 * line's shape, its lead on a line of its own over the verdict, so Pause moves nothing: only the lead's words and the
 * tone change.
 */
function BuyLine({ state, held = false, className }: { state: ShownState; held?: boolean; className?: string }) {
  const live = state.status === "live" && !held;
  const h = state.reading.headline;
  return (
    <VerdictLine
      headline={h}
      grammar={{ text: buySentence(held)(state), lead: buyLead(h, live), verb: REFUSED, gloss: lineGloss(h), method: OTHER_CHECKS }}
      tone={live ? "ink" : "muted"}
      palette="chassis"
      methodHref="/now#method"
      className={className}
      lead={state.status === "live"}
      tagLayout="text"
    />
  );
}

interface BodyProps {
  state: LiveState;
  refreshing: boolean;
  hold: boolean;
  onRetry: (e: MouseEvent<HTMLButtonElement>) => void;
}

/** The strip's one <p>: its rows are block spans (spec 3.5). */
function Body({ state, refreshing, hold, onRetry }: BodyProps) {
  switch (state.status) {
    case "reading":
      return (
        <p className="m-0">
          <span className="block">
            <Ghost pattern={GHOST_BLOCK} className="readout-figure mr-2" />
            {READING}
          </span>
        </p>
      );
    case "error":
      return (
        <p className="m-0">
          <span className="block">
            {FAILED}{" "}
            <ReadButton
              palette="chassis"
              refreshing={refreshing}
              onClick={onRetry}
              idle="Retry"
              busy="Retrying…"
              className="ml-1 h-6 px-2.5 text-[12px]"
            />
          </span>
        </p>
      );
    case "live": {
      const { snapshot } = state.reading;
      const block = formatBlock(snapshot.block);
      // The label and the verdict lead, the verdict set larger than the block number (culture plan Q5); then the block
      // it was read at, its time in New York, and the way to every token on /now. Held (Pause), the frame stays where it
      // is but is not called live: the lead is the last read's, the verdict muted, and the pill PAUSED.
      return (
        <p className="m-0" {...liveAttrs(snapshot)}>
          <span className="block">
            <BuyLine state={state} held={hold} className="readout-verdict" />
          </span>
          <span className="block">
            <LivePill live fresh={isFresh(state, refreshing, hold)} paused={hold} palette="chassis" />{" "}
            <BlockLink n={snapshot.block} label={`Base block ${block}`} palette="chassis">
              Base block <Digits value={block} className="readout-figure" />
            </BlockLink>
            <Sep />
            <span className="whitespace-nowrap font-mono text-[12px]">{formatEt(snapshot.timestamp)}</span>
            <NowLinkAfter />
          </span>
        </p>
      );
    }
    case "stale":
    case "behind":
      return (
        <p className="m-0" {...liveAttrs(state.reading.snapshot)}>
          <span className="block">
            <LivePill live={false} palette="chassis" /> <NotLiveWhy state={state} palette="chassis" />
          </span>
          <span className="block">
            <BuyLine state={state} />
            <NowLinkAfter />
          </span>
        </p>
      );
  }
}

interface KeysProps {
  state: LiveState;
  refreshing: boolean;
  hold: boolean;
  onRefresh: () => void;
  scanLine: RefObject<HTMLSpanElement | null>;
}

/**
 * The bezel keys, outside the <p> (spec 6.1, amendment A7) and right over it, under the Weighing: the scan line, then
 * the read age and the RPC host once a reading is shown (its place kept until then), then Weigh again once a reading
 * is shown, and Pause in every state, last: the keys sit at the window's right edge (app/globals.css, .weigh-grid),
 * so Pause never moves when Weigh again appears before it. While held, the age line says only "paused": the frame
 * stands still, so an age would go stale in it, and the line already gives the block's own time, the frame's one clock
 * (a time from the visitor's device beside it could disagree with it). Weigh again reads
 * Base at the new head at once: the market line and the vault's preview, which the Weighing draws again from its first
 * frame (WOW plan V1). While that read is in flight it says "Weighing…" and waits, at the width of "Weigh again"
 * (app/globals.css, .weigh-grid).
 */
function Keys({ state, refreshing, hold, onRefresh, scanLine }: KeysProps) {
  const shown = state.status === "reading" || state.status === "error" ? null : state;
  return (
    <ReadoutKeys>
      <span ref={scanLine} aria-hidden="true" data-scan="" className="readout-scan" />
      <span data-read-age="">
        {shown === null
          ? null
          : hold
            ? "paused"
            : `read ${formatAge(shown.ageMs / 1000)} ago · ${new URL(shown.reading.snapshot.endpoint).host}`}
      </span>
      {shown === null ? null : (
        <button
          type="button"
          data-refresh-key=""
          aria-disabled={refreshing || undefined}
          onClick={() => {
            if (!refreshing) onRefresh();
          }}
          className={KEY_CLASS}
        >
          {refreshing ? "Weighing…" : "Weigh again"}
        </button>
      )}
      <HoldKey />
    </ReadoutKeys>
  );
}

/**
 * The strip itself, on the page's one snapshot, in its chassis window. On the night landing the window's ground is
 * transparent (spec 2026-12-03 section 2.3, the Night Hall plan's window ruling): chassis-2 is 1.09:1 on night, so the
 * bezel keeps the window and the hall's glow reads through it behind the Balance.
 */
function Strip({ live }: { live: LiveSnapshotValue }) {
  const { state, refresh, refreshing, hold } = live;
  const { box, onRetry } = useRetry(state, refreshing, refresh);
  const scanLine = useRef<HTMLSpanElement>(null);
  const shown = state.status === "reading" || state.status === "error" ? null : state;
  useScan(box, scanLine, shown === null ? null : shown.reading.readAtMs, hold);

  return (
    <Readout
      ref={box}
      tabIndex={-1}
      data-live-strip={hold && state.status === "live" ? "paused" : state.status}
      reserve={STRIP_RESERVE}
      className="weigh-grid relative pt-2 pb-2 text-[13px] leading-5 night:bg-transparent"
    >
      <Weighing state={state} refreshing={refreshing} />
      <LiveAnnouncer state={state} sentence={buySentence(hold)} held={hold} />
      <Keys state={state} refreshing={refreshing} hold={hold} onRefresh={refresh} scanLine={scanLine} />
      <Body state={state} refreshing={refreshing} hold={hold} onRetry={onRetry} />
      <noscript>
        <p className="m-0">
          The live line needs JavaScript.{" "}
          <a href="/now" className="text-pass-lit">
            Right now on Base
          </a>{" "}
          explains what it reads.
        </p>
      </noscript>
    </Readout>
  );
}

/** A strip that made its own provider: it reads the snapshot from there. */
function SharedStrip() {
  return <Strip live={useLive()} />;
}

/**
 * The live line in the landing hero (spec 2026-11-27, landing "explain in 10 seconds", section 1): what the vault's
 * default mandate would answer, right now, to a buy of each basket token, the Base block this browser read it at, and
 * the bezel keys, Pause and Weigh again, under the Weighing (WOW plan V1). The static HTML holds the reading state only;
 * no chain value and no answer of the vault is ever baked in.
 * Under a LiveSnapshotProvider it reads the page's snapshot, and `reader` is not used; with none above it (a test that
 * renders the Hero alone), it runs a provider of its own with `reader`.
 */
export function LiveStrip({ reader }: { reader?: LiveReader }) {
  const live = useLiveIfAny();
  if (live !== null) return <Strip live={live} />;
  return (
    <LiveSnapshotProvider reader={reader}>
      <SharedStrip />
    </LiveSnapshotProvider>
  );
}
