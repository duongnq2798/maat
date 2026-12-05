import type { CSSProperties } from "react";
import type { LedgerDeps } from "@/components/ledger/useLedger";
import { VaultDecisionsProvider } from "@/components/sections/VaultDecisions";
import { decisionPath } from "@/content/decision-numbers";
import { LIVE_CAP } from "@/content/mandate";
import {
  CAP_BAR,
  CAP_NOTE,
  CAP_SENTENCE,
  LENDING_ROWS,
  LENDING_SUMMARY,
  MANDATE_HASH_CHIP,
  RECORD_LINES,
  RECORD_LINES_TITLE,
  RULE_LINES,
  RULEBOOK_CHIP,
} from "@/content/rulebook";
import { RulebookCap } from "./RulebookCap";

/** The text with each hyphenated compound ("24-hour", "per-stock") kept on one line, so no line ends on its hyphen. */
function keepCompounds(text: string) {
  return text.split(/(\S+-\S+)/).map((part, i) => (i % 2 === 1 ? <span key={i} className="whitespace-nowrap">{part}</span> : part));
}

/**
 * The chart's marks over its 24 px track, placed by `left`, so they keep their shape at every width: the plan a 2 px
 * primary tick the bar's height, the limit a 2 px foreground wall standing 6 px past the bar on both sides, Apple a
 * hollow muted ring; the key draws the plan as a filled swatch with its tick, the limit as its wall and Apple as its ring.
 */
const MARK = { position: "absolute", translate: "-50% 0" } as const satisfies CSSProperties;
const PLAN_MARK: CSSProperties = { ...MARK, top: -1, width: 2, height: 24, background: "var(--color-fd-primary)" };
const WALL_MARK: CSSProperties = { ...MARK, top: -7, width: 2, height: 36, background: "var(--color-fd-foreground)" };
const RING: CSSProperties = { width: 14, height: 14, border: "2px solid var(--color-fd-muted-foreground)", borderRadius: "50%", background: "var(--color-fd-background)" };
const RING_MARK: CSSProperties = { ...MARK, ...RING, top: 4 };
const PLAN_KEY: CSSProperties = { width: 14, height: 14, borderRight: "2px solid var(--color-fd-primary)", background: "var(--color-fd-accent)" };
const WALL_KEY: CSSProperties = { width: 2, height: 16, margin: "0 6px", background: "var(--color-fd-foreground)" };

/** A percent of the bar's 0-30% span, as a CSS length from its left edge. */
const at = (pct: number) => `${(pct / CAP_BAR.max) * 100}%`;

/**
 * Chart C5 (Night Hall amendment 1, section 5): one 0-30% bar. The track is the box behind the SVG, and the SVG,
 * stretched to the column, fills it to the plan; the marks are HTML over it, so they keep their shape at every width.
 * The key names each mark in words, so no label sits on the bar to collide with another.
 */
function CapBar() {
  return (
    <figure data-cap-bar="" className="m-0 flex h-full flex-col justify-between gap-5">
      <figcaption id="cap-bar-sentence" className="m-0 text-pretty text-base font-medium leading-snug text-fd-foreground">
        {CAP_SENTENCE}
      </figcaption>
      <div className="flex flex-col gap-2 pt-2">
        <div className="relative h-6 rounded border border-fd-border bg-fd-muted">
          <svg role="img" aria-labelledby="cap-bar-sentence" viewBox="0 0 300 22" preserveAspectRatio="none" className="block h-full w-full">
            <rect x="0" y="0" width={(CAP_BAR.planPct / CAP_BAR.max) * 300} height="22" style={{ fill: "var(--color-fd-accent)" }} />
          </svg>
          <i aria-hidden="true" data-cap-mark="plan" style={{ ...PLAN_MARK, left: at(CAP_BAR.planPct) }} />
          <i aria-hidden="true" data-cap-mark="limit" style={{ ...WALL_MARK, left: at(CAP_BAR.capPct) }} />
          <i aria-hidden="true" data-cap-mark="apple" style={{ ...RING_MARK, left: at(CAP_BAR.apple.pct) }} />
        </div>
        <div aria-hidden="true" className="relative h-4 font-mono text-xs leading-4 text-fd-muted-foreground">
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
      <ul data-cap-key="" className="m-0 flex list-none flex-col gap-2 p-0 text-sm leading-snug text-fd-foreground">
        <li className="m-0 flex items-center gap-3">
          <i aria-hidden="true" className="flex-none" style={PLAN_KEY} />
          {`The agent's plan: ${CAP_BAR.planPct}% per stock`}
        </li>
        <li className="m-0 flex items-center gap-3">
          <i aria-hidden="true" className="flex-none" style={WALL_KEY} />
          {`Limit: no buy past ${CAP_BAR.capPct}%`}
        </li>
        <li className="m-0 flex items-center gap-3">
          <i aria-hidden="true" className="flex-none" style={RING} />
          {`Apple before Decision ${CAP_BAR.apple.decision}, by price moves; Claude's own count: ${CAP_BAR.apple.pct}%`}
        </li>
      </ul>
      <p data-cap-note="" className="m-0 text-pretty text-sm leading-normal text-fd-muted-foreground">
        {CAP_NOTE} (
        <a href={decisionPath(CAP_BAR.apple.decision)} className="font-medium text-fd-foreground underline underline-offset-2">
          {`Decision ${CAP_BAR.apple.decision}`}
        </a>
        ).
      </p>
    </figure>
  );
}

/**
 * The rulebook card (Night Hall amendment 1, section 4 L12; story plan P1-4 and P1-7), on /docs since the paper redesign
 * (PLAN PR 5: "Mandate full rulebook → /docs#rulebook"; the landing keeps an eight-cell summary in 04 #how): the vault's
 * rules in plain words on one card, each followed by the names the code gives it, small and grey; the lending rules
 * folded, as they are not switched on; the chip; then chart C5 and what "on the public record" means. Every value comes
 * from content/rulebook.ts, which computes it from its source; lib/docs/component-text.ts prints the same in the
 * Markdown copies. The cap line reads the live vault once the page has hydrated (RulebookCap), through the provider
 * /ledger's loader backs; its reader is a chunk of its own, loaded after hydration. `deps` is for tests.
 */
export function Rulebook({ deps }: { deps?: LedgerDeps } = {}) {
  return (
    <VaultDecisionsProvider deps={deps}>
      <div id="rulebook-card" data-rulebook-grid="" className="not-prose my-6 flex flex-col gap-4">
        <div data-rulebook="" className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-fd-border bg-fd-card">
          <div className="flex justify-between gap-4 border-b border-fd-border px-5 py-3 font-mono text-xs">
            <span className="font-semibold text-fd-foreground">rulebook · Maat #1</span>
            <span className="text-fd-muted-foreground">Base mainnet</span>
          </div>
          <ol data-rules="" className="m-0 list-none px-5 py-1">
            {RULE_LINES.map((r, i) => (
              <li key={r.code} className={`m-0 flex flex-col gap-1 py-3 ${i === 0 ? "" : "border-t border-fd-border"}`}>
                <span className="text-pretty text-base leading-normal text-fd-foreground">{keepCompounds(r.text)}</span>
                {r.fields.includes("maxWeightBps") ? (
                  <RulebookCap recorded={LIVE_CAP.bps} />
                ) : (
                  <code className="font-mono text-xs leading-4 text-fd-muted-foreground [overflow-wrap:anywhere]">{r.code}</code>
                )}
              </li>
            ))}
            <li data-lending-line="" className="m-0 border-t border-fd-border py-1.5">
              <details data-lending="">
                <summary className="cursor-pointer py-2 text-sm leading-snug text-fd-foreground">{LENDING_SUMMARY}</summary>
                <dl className="m-0 pb-2">
                  {LENDING_ROWS.map((r) => (
                    <div key={r.k} className="grid grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] items-baseline gap-4 border-t border-fd-border py-2.5">
                      <dt className="flex flex-col gap-0.5">
                        <span className="text-sm text-fd-foreground">{r.label}</span>
                        <code className="font-mono text-xs text-fd-muted-foreground">{r.k}</code>
                      </dt>
                      <dd className="m-0 text-right font-mono text-[13px] text-fd-foreground">{r.v}</dd>
                    </div>
                  ))}
                </dl>
              </details>
            </li>
          </ol>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-fd-border px-5 py-3.5">
            <span data-rulebook-chip="" className="rounded-full border border-fd-primary/30 bg-fd-accent px-3 py-1.5 text-sm font-medium leading-snug text-fd-foreground">
              {RULEBOOK_CHIP}
            </span>
            <span className="font-mono text-xs text-fd-muted-foreground">{MANDATE_HASH_CHIP}</span>
          </div>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <div data-cap-card="" className="min-w-0 rounded-xl border border-fd-border bg-fd-card p-5">
            <CapBar />
          </div>
          <div data-record-band="" className="flex min-w-0 flex-col justify-between gap-6 rounded-xl border border-fd-border bg-fd-card p-5">
            <div className="flex flex-col gap-5">
              <h3 className="m-0 text-lg font-semibold leading-tight text-fd-foreground">{RECORD_LINES_TITLE}</h3>
              <ul className="m-0 flex list-none flex-col gap-5 p-0">
                {RECORD_LINES.map((l) => (
                  <li key={l.text} className="m-0 flex flex-col gap-1.5">
                    <span aria-hidden="true" className="text-[30px] font-semibold leading-none tracking-tight tabular-nums text-fd-foreground">
                      {l.figure}
                    </span>
                    <span className="text-pretty text-base leading-normal text-fd-foreground">{keepCompounds(l.text)}</span>
                  </li>
                ))}
              </ul>
            </div>
            <a href="/proof" className="self-start font-medium text-fd-primary">
              Check it without trusting us<span aria-hidden="true"> →</span>
            </a>
          </div>
        </div>
      </div>
    </VaultDecisionsProvider>
  );
}
