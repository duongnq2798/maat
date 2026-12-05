import type { CSSProperties } from "react";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { WeightCap } from "./WeightCap";
import { decisionPath } from "@/content/decision-numbers";
import { LIVE_CAP } from "@/content/mandate";
import {
  CAP_BAR,
  CAP_NOTE,
  CAP_SENTENCE,
  LENDING_ROWS,
  MANDATE_HASH_CHIP,
  RECORD_LINES,
  RULE_LINES,
  RULEBOOK_CHIP,
} from "@/content/rulebook";

/** The rule lines, and the lending fold after them, run down two columns from lg: this many rows, the first the longer. */
const RULE_ROWS = Math.ceil((RULE_LINES.length + 1) / 2);

/** The text with each hyphenated compound ("24-hour", "per-stock") kept on one line, so no line ends on its hyphen. */
function keepCompounds(text: string) {
  return text.split(/(\S+-\S+)/).map((part, i) => (i % 2 === 1 ? <span key={i} className="whitespace-nowrap">{part}</span> : part));
}

/**
 * The chart's marks over its 24 px track, placed by `left`, so they keep their shape at every width: the plan a 2 px
 * accent tick the bar's height, the limit a 2 px ink wall standing 6 px past the bar on both sides, Apple a hollow ink-2
 * ring; the key draws the plan as a filled swatch with its tick. Inline rather than in globals.css: that stylesheet is
 * shared with /ask and /ledger, whose gzip ratchets have no room for marks only the landing draws.
 */
const MARK = { position: "absolute", translate: "-50% 0" } as const satisfies CSSProperties;
const PLAN_MARK: CSSProperties = { ...MARK, top: -1, width: 2, height: 24, background: "var(--color-accent)" };
const WALL_MARK: CSSProperties = { ...MARK, top: -7, width: 2, height: 36, background: "var(--color-ink)" };
const RING_MARK: CSSProperties = {
  ...MARK,
  top: 4,
  width: 14,
  height: 14,
  border: "2px solid var(--color-ink-2)",
  borderRadius: "50%",
  background: "var(--color-bg)",
};
const PLAN_KEY: CSSProperties = { width: 14, height: 14, borderRight: "2px solid var(--color-accent)", background: "var(--color-accent-soft)" };

/** A percent of the bar's 0-30% span, as a CSS length from its left edge. */
const at = (pct: number) => `${(pct / CAP_BAR.max) * 100}%`;

/**
 * Chart C5 (Night Hall amendment 1, section 5): one 0-30% bar. The track is the box behind the SVG, and the SVG,
 * stretched to the column, fills it to the plan; the marks (the plan's tick, the limit's 2 px wall, Apple's hollow ring) are HTML over it, so they keep
 * their shape at every width. The key names each mark in words, so no label sits on the bar to collide with another.
 */
function CapBar() {
  return (
    <figure data-cap-bar="" className="m-0 flex h-full flex-col justify-between gap-5">
      <figcaption id="cap-bar-sentence" className="m-0 text-pretty text-[17px] font-medium leading-[1.45] text-ink">
        {CAP_SENTENCE}
      </figcaption>
      <div className="flex flex-col gap-2 pt-2">
        <div className="relative h-6 rounded border border-line-strong bg-surface-soft">
          <svg role="img" aria-labelledby="cap-bar-sentence" viewBox="0 0 300 22" preserveAspectRatio="none" className="block h-full w-full">
            <rect x="0" y="0" width={(CAP_BAR.planPct / CAP_BAR.max) * 300} height="22" className="fill-accent-soft" />
          </svg>
          <i aria-hidden="true" data-cap-mark="plan" style={{ ...PLAN_MARK, left: at(CAP_BAR.planPct) }} />
          <i aria-hidden="true" data-cap-mark="limit" style={{ ...WALL_MARK, left: at(CAP_BAR.capPct) }} />
          <i aria-hidden="true" data-cap-mark="apple" style={{ ...RING_MARK, left: at(CAP_BAR.apple.pct) }} />
        </div>
        <div aria-hidden="true" className="relative h-4 font-mono text-[12px] leading-4 text-ink-2">
          {CAP_BAR.axis.map((p) => (
            <span
              key={p}
              data-cap-axis=""
              className={`absolute top-0 ${p === 0 ? "" : p === CAP_BAR.max ? "-translate-x-full" : "-translate-x-1/2"}`}
              style={{ left: at(p) }}
            >
              {`${p}%`}
            </span>
          ))}
        </div>
      </div>
      <ul data-cap-key="" className="m-0 flex list-none flex-col gap-2 p-0 text-[14px] leading-[1.4] text-ink-body">
        <li className="flex items-center gap-3">
          <i aria-hidden="true" className="flex-none" style={PLAN_KEY} />
          {`The agent's plan: ${CAP_BAR.planPct}% per stock`}
        </li>
        <li className="flex items-center gap-3">
          <i aria-hidden="true" className="lk-k-pt mx-1.5 flex-none" />
          {`Limit: no buy past ${CAP_BAR.capPct}%`}
        </li>
        <li className="flex items-center gap-3">
          <i aria-hidden="true" className="lk-ring h-3.5 w-3.5 flex-none border-2" />
          {`Apple before Decision ${CAP_BAR.apple.decision}, by price moves; Claude's own count: ${CAP_BAR.apple.pct}%`}
        </li>
      </ul>
      <p data-cap-note="" className="m-0 text-pretty text-[14px] leading-[1.5] text-ink-2">
        {CAP_NOTE} (
        <a href={decisionPath(CAP_BAR.apple.decision)} className="tap text-ink underline underline-offset-2">
          {`Decision ${CAP_BAR.apple.decision}`}
        </a>
        ).
      </p>
    </figure>
  );
}

/**
 * The rulebook (Night Hall amendment 1, section 4 L12; story plan P1-4 and P1-7): the vault's rules in plain words on
 * one card, each followed by the names the code gives it, small and grey; the lending rules folded, as they are not
 * switched on; the chip; then chart C5 and what "on the public record" means. Every value comes from
 * content/rulebook.ts, which computes it from its source. From lg the lines run down two columns of the card, and the
 * chart and the band stand side by side under it, ending together (owner rule: no white gaps). Its links are plain anchors, as the landing's others are:
 * next/link would add a router chunk of about 3.3 KB gzip to the page.
 *
 * Since the treasury loop folded into 01 #record (paper redesign PR 4) it is the landing's last section, so it ends on
 * a shorter padding and the footer's own (spec 2026-11-27 section 4: no empty band above "Watch it say no.").
 */
export function Mandate() {
  return (
    <section id="mandate" aria-labelledby="mandate-title" className="border-y border-line bg-surface-soft">
      <div className="wrap flex flex-col gap-10 pt-20 pb-16 md:gap-14 md:pt-32">
        <SectionHeading
          id="mandate-title"
          layout="split"
          title="The rulebook fits on one card."
          lead={
            <>
              The vault&apos;s rules in plain words. After each one, in grey, the names its code <span className="whitespace-nowrap">gives it.</span>
            </>
          }
        />
        <div data-rulebook-grid="" className="flex flex-col gap-4 md:gap-7">
          <div data-rulebook="" className="card flex min-w-0 flex-col overflow-hidden">
            <div className="flex justify-between gap-4 border-b border-line bg-surface-head px-5 py-3.5 font-mono text-xs sm:px-[22px]">
              <span className="font-semibold text-ink">rulebook · Maat #1</span>
              <span className="text-ink-2">Base mainnet</span>
            </div>
            <ol data-rules="" className="rb-rules m-0 list-none px-5 py-1 sm:px-[22px]" style={{ "--rb-rows": RULE_ROWS } as CSSProperties}>
              {RULE_LINES.map((r, i) => (
                <li key={r.code} className={`flex flex-col gap-1 py-3.5 ${i === 0 ? "" : i === RULE_ROWS ? "border-t border-line-soft lg:border-t-0" : "border-t border-line-soft"}`}>
                  <span className="text-pretty text-[16px] leading-[1.45] text-ink sm:text-[17px]">{keepCompounds(r.text)}</span>
                  {r.fields.includes("maxWeightBps") ? (
                    <WeightCap recorded={LIVE_CAP.bps} />
                  ) : (
                    <code className="font-mono text-[12px] leading-4 text-ink-2 [overflow-wrap:anywhere]">{r.code}</code>
                  )}
                </li>
              ))}
              <li data-lending-line="" className="border-t border-line-soft py-1.5">
                <details data-lending="">
                  <summary className="cursor-pointer py-2 text-[14px] leading-[1.4] text-ink-body">
                    Lending rules: built and tested on a copy of Base, not switched on.
                  </summary>
                  <dl className="m-0 pb-2">
                    {LENDING_ROWS.map((r) => (
                      <div key={r.k} className="grid grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] items-baseline gap-4 border-t border-line-soft py-2.5">
                        <dt className="flex flex-col gap-0.5">
                          <span className="text-[14px] text-ink">{r.label}</span>
                          <code className="font-mono text-[12px] text-ink-2">{r.k}</code>
                        </dt>
                        <dd className="m-0 text-right font-mono text-[13px] text-ink">{r.v}</dd>
                      </div>
                    ))}
                  </dl>
                </details>
              </li>
            </ol>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line bg-surface-head px-5 py-4 sm:px-[22px]">
              <span data-rulebook-chip="" className="rounded-full border border-accent-soft bg-accent-tint px-3 py-1.5 text-[14px] font-medium leading-[1.4] text-ink">
                {RULEBOOK_CHIP}
              </span>
              <span className="font-mono text-[12px] text-ink-2">{MANDATE_HASH_CHIP}</span>
            </div>
          </div>
          <div className="grid gap-4 md:gap-7 lg:grid-cols-2">
            <div data-cap-card="" className="card min-w-0 p-5 sm:p-7">
              <CapBar />
            </div>
            <div data-record-band="" className="card flex min-w-0 flex-col justify-between gap-6 p-5 sm:p-7">
              <div className="flex flex-col gap-5">
                <h3 className="m-0 text-[20px] font-semibold leading-tight tracking-[-0.01em] text-ink">
                  What &ldquo;on the public record&rdquo; means
                </h3>
                <ul className="m-0 flex list-none flex-col gap-5 p-0">
                  {RECORD_LINES.map((l) => (
                    <li key={l.text} className="flex flex-col gap-1.5">
                      <span aria-hidden="true" className="text-[34px] font-semibold leading-none tracking-[-0.03em] tabular-nums text-ink">
                        {l.figure}
                      </span>
                      <span className="text-pretty text-[16px] leading-[1.5] text-ink-body">{keepCompounds(l.text)}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <a href="/proof" className="tap self-start text-[16px] font-medium text-accent">
                Check it without trusting us<span aria-hidden="true"> →</span>
              </a>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
