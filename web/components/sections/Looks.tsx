import { SectionHeading } from "@/components/ui/SectionHeading";
import {
  LOOKS_CAPTION,
  LOOKS_FOOTNOTE,
  LOOKS_ID,
  LOOKS_LEAD,
  LOOKS_PROPOSAL_NOTE,
  LOOKS_RING_NOTE,
  LOOKS_SOURCE,
  LOOKS_TITLE,
} from "@/content/looks";
import { looksChartHtml, looksTableHtml } from "./looks-chart";

/** The key's two lines: what each look's mark means, then what the strip's ground means. */
const KEY = [
  [
    ["lk-k-tick", "Looked, and waited"],
    ["lk-ring", "The rule said trade; NYSE was closed, so Claude waited"],
    ["lk-k-pt", "Claude proposed; above it, the mark of each Decision it became"],
  ],
  [
    ["lk-k-day", "NYSE closed"],
    ["lk-k-day lk-k-open", "NYSE open"],
  ],
] as const;

/**
 * Looks (Night Hall amendment 1, section 4 L4; chart C1 of section 5), on paper: every look of Maat's agent, one row
 * per New York day, midnight to midnight, the market's closed hours grey and its session white. A look it waited on is
 * a tick; a look where the rebalance rule said trade while NYSE was closed is a hollow ring (a wait, never ember: ember
 * is the vault's no); a look where Claude proposed carries the reduced mark of each Decision it became. The chart is
 * static and server-rendered (components/sections/looks-chart.ts), every number is in the HTML with no script, and the
 * table under it says the same in words. Its words and numbers come from content/looks.ts.
 */
export function Looks() {
  const [first, second] = LOOKS_TITLE.split(/(?<=\.) /);
  const ds = LOOKS_PROPOSAL_NOTE.decisions;
  return (
    <section id={LOOKS_ID} aria-labelledby="looks-title">
      <div className="wrap flex flex-col gap-10 py-20 md:gap-14 md:py-32">
        <SectionHeading
          id="looks-title"
          layout="split"
          title={
            <>
              {first} <span className="sm:block">{second}</span>
            </>
          }
          lead={LOOKS_LEAD}
        />
        <figure data-looks="" className="card m-0 flex min-w-0 flex-col gap-6 p-4 sm:p-8">
          <figcaption className="flex flex-col gap-3">
            <p id="looks-caption" className="m-0 text-pretty text-[17px] font-medium leading-[1.4] text-ink">
              {LOOKS_CAPTION}
            </p>
            {KEY.map((line, i) => (
              <ul key={i} data-looks-key="" className="lk-key">
                {line.map(([glyph, words]) => (
                  <li key={words}>
                    <i aria-hidden="true" className={glyph} />
                    {words}
                  </li>
                ))}
              </ul>
            ))}
          </figcaption>
          <div role="img" aria-labelledby="looks-caption" dangerouslySetInnerHTML={{ __html: looksChartHtml() }} />
          <div className="flex max-w-[72ch] flex-col gap-3 text-pretty text-[16px] leading-[1.55] text-ink-body">
            {LOOKS_RING_NOTE ? (
              <p data-looks-rings="" className="m-0">
                <i aria-hidden="true" className="lk-ring lk-k-in" />
                {LOOKS_RING_NOTE}
              </p>
            ) : null}
            <p data-looks-proposals="" className="m-0">
              {LOOKS_PROPOSAL_NOTE.lead}
              {ds.length === 1 ? "Decision " : "Decisions "}
              {ds.map((d, i) => (
                <span key={d.n}>
                  {i === 0 ? "" : i === ds.length - 1 ? " and " : ", "}
                  <a href={d.href} className="underline underline-offset-2">
                    {d.n}
                  </a>
                </span>
              ))}
              . {LOOKS_PROPOSAL_NOTE.verdict}
            </p>
            <p data-looks-footnote="" className="m-0 text-[14px] leading-[1.5] text-ink-2">
              {LOOKS_FOOTNOTE} {LOOKS_SOURCE.text}{" "}
              <a href={LOOKS_SOURCE.href} className="tap">
                {LOOKS_SOURCE.link}
                <span aria-hidden="true"> →</span>
              </a>
            </p>
          </div>
          <details className="text-[14px]">
            <summary className="w-fit cursor-pointer py-1 font-medium text-ink">The looks per day, as a table</summary>
            <div className="mt-3 overflow-x-auto rounded-xl border border-line">
              <table className="lk-t">
                <caption className="sr-only">Maat&apos;s agent&apos;s looks per New York day</caption>
                <thead>
                  <tr>
                    <th scope="col">Day (New York)</th>
                    <th scope="col">Looks</th>
                    <th scope="col">No trade</th>
                    <th scope="col">Of those, rule said trade, NYSE closed</th>
                  </tr>
                </thead>
                <tbody dangerouslySetInnerHTML={{ __html: looksTableHtml() }} />
              </table>
            </div>
          </details>
        </figure>
      </div>
    </section>
  );
}
