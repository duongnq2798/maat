import type { CSSProperties } from "react";
import { SectionHeading } from "@/components/ui/SectionHeading";
import {
  CHECK_WORD,
  HOW_CLOSING,
  HOW_INTRO,
  HOW_LEAD,
  HOW_STEPS,
  HOW_TRADES,
  type WeighedTrade,
} from "@/content/how-it-weighs";
import { HeroReason } from "./HeroReason";
import { HowItWorksMotion } from "./HowItWorksMotion";

/** The verdict word's colour on paper: ember for no, Base Blue for yes (amendment 1, section 2.1). */
const WORD = { Refused: "text-refuse", Allowed: "text-accent" } as const;

/**
 * Chart C6b, the check bar: nine segments in CHECK_LABELS order, one per check. Blue for a check that passed, ember for
 * the one that failed, a dashed outline for one the vault never reached. Each segment's lit layer shows while
 * `--hw-lit` reaches its place (app/globals.css), so one WAAPI call lights them in turn (lib/motion/check-bar.ts); the
 * base style is the final frame. The list under it says the same in words, so the bar is hidden from screen readers.
 */
function CheckBar({ trade }: { trade: WeighedTrade }) {
  return (
    <div
      data-hw-bar=""
      data-lit={trade.lit}
      aria-hidden="true"
      className="hw-bar"
    >
      {trade.checks.map((c, i) => (
        <span
          key={c.label}
          data-c={c.state}
          className="hw-seg"
          style={{ "--i": i + 1 } as CSSProperties}
        />
      ))}
    </div>
  );
}

/** One worked trade: what Claude asked, the bar, the nine checks in words, and the Decision written down. */
function Trade({ trade, i }: { trade: WeighedTrade; i: number }) {
  return (
    <div
      data-hw-panel={i}
      data-decision={trade.n}
      className="flex flex-col gap-5"
    >
      <p
        data-hw-request=""
        className="m-0 text-balance text-[20px] font-medium leading-[1.3] tracking-[-0.02em] text-ink sm:text-[24px]"
      >
        {trade.request.lead}{" "}
        <span className="font-mono text-[15px] font-normal tracking-normal text-ink-2 sm:text-[17px]">
          {trade.request.symbol}
        </span>{" "}
        {trade.request.tail}
      </p>
      <div className="flex flex-col gap-3">
        <CheckBar trade={trade} />
        <ol className="hw-checks">
          {trade.checks.map((c, k) => (
            <li key={c.label} data-c={c.state}>
              <span
                aria-hidden="true"
                className="font-mono text-[12px] text-ink-2"
              >
                {k + 1}
              </span>
              <span className="hw-label">{c.label}</span>
              <span className="hw-st">
                <span className="sr-only">: </span>
                {CHECK_WORD[c.state]}
              </span>
            </li>
          ))}
        </ol>
      </div>
      {trade.note ? (
        <p data-hw-note="" className="m-0 text-[15px] leading-[1.5] text-ink-2">
          {trade.note}
        </p>
      ) : null}
      <p className="m-0 flex flex-wrap items-baseline gap-x-4 gap-y-1 border-t border-line pt-4 text-[15px] leading-[1.5]">
        <span data-hw-verdict="" className="font-medium text-ink">
          <span
            className={WORD[trade.verdict.word]}
          >{`${trade.verdict.word} · ${trade.verdict.reason}`}</span>{" "}
          <span className="font-mono text-[12px] font-normal text-ink-2">
            {trade.verdict.code}
          </span>
        </span>
        <a href={`${trade.href}#check-it-yourself`} className="tap font-medium">
          See the raw record<span aria-hidden="true"> →</span>
        </a>
      </p>
    </div>
  );
}

/**
 * How the vault weighs one trade (Night Hall amendment 1, section 4 L5), on paper: the four steps in plain words, then
 * the steps worked on the record's own pair, Decision 3 on Thanksgiving night and Decision 4 the next morning. Two
 * radios choose the trade, both are in the static HTML, and CSS alone shows the chosen one (app/globals.css, [data-hw]):
 * the toggle works with no script. Only the check bar's one-shot light hydrates (HowItWorksMotion). The decoded event,
 * its rationale hash and Builder Code live on the Decision's own page, under "Check it yourself" (story P0-9). Its words
 * and numbers come from content/how-it-weighs.ts.
 */
export function HowItWorks() {
  return (
    <section
      id="how"
      aria-labelledby="how-title"
      className="border-y border-line bg-surface-soft"
    >
      <div className="wrap flex flex-col gap-10 py-20 md:gap-14 md:py-32">
        <SectionHeading
          id="how-title"
          layout="split"
          title="How the vault weighs one trade."
          lead={HOW_LEAD}
        />
        {/* Claude's reason for its first allowed trade (cold read of 2026-11-28, gap 6). Since the paper redesign it left the
            hero (PLAN section 3), so this is the one place on the landing that shows it, at every width. Its round line
            follows the attribution, so nothing comes between the verdict and Claude's words (review of PR #120). */}
        <HeroReason className="bg-bg" roundLast />
        <ol className="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(min(100%,250px),1fr))] gap-4 p-0">
          {HOW_STEPS.map((s) => (
            <li
              key={s.n}
              className="card flex flex-col gap-2.5 p-5 sm:gap-3 sm:p-6"
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-semibold text-ink-2">
                  {s.n}
                </span>
                <span className="rounded-md bg-line-soft px-2 py-1 font-mono text-[11px] text-ink-2">
                  {s.code}
                </span>
              </div>
              <h3 className="m-0 text-[20px] font-semibold leading-[1.25] tracking-[-0.02em]">
                {s.title}
              </h3>
              <p className="m-0 text-[15px] leading-[1.55] text-ink-2">
                {s.body}
              </p>
            </li>
          ))}
        </ol>
        <figure data-hw="" className="card m-0 flex flex-col gap-6 p-5 sm:p-8">
          <fieldset className="m-0 flex flex-wrap gap-2 border-0 p-0">
            <legend className="sr-only">Which trade to weigh</legend>
            {HOW_TRADES.map((t, i) => (
              <label key={t.n} className="hw-opt">
                <input
                  type="radio"
                  name="hw-trade"
                  value={t.n}
                  data-hw-pick={i}
                  defaultChecked={i === 0}
                  className="sr-only"
                />
                {t.pick}
              </label>
            ))}
          </fieldset>
          <p
            data-hw-intro=""
            className="m-0 -mt-2 text-[15px] leading-[1.5] text-ink-2"
          >
            {HOW_INTRO}
          </p>
          {HOW_TRADES.map((t, i) => (
            <Trade key={t.n} trade={t} i={i} />
          ))}
          <HowItWorksMotion />
          {/* The figure's caption is its conclusion, so it comes last, after both trades. */}
          <figcaption
            data-hw-closing=""
            className="text-pretty text-[17px] leading-[1.5] text-ink-body sm:text-[19px]"
          >
            <strong className="font-semibold text-ink">
              {HOW_CLOSING.lead}
            </strong>{" "}
            {HOW_CLOSING.rest}
          </figcaption>
        </figure>
      </div>
    </section>
  );
}
