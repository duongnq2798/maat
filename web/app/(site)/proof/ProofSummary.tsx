import type { ReactNode } from "react";
import { EvidenceChip } from "@/components/ui/EvidenceChip";
import { SUMMARY_LINES, SUMMARY_REHEARSAL } from "@/content/proof-summary";
import { WEIGHBOOK_LINKS as L } from "@/content/weighbook";

/** A line's way to its proof, as the Weighbook's rows have it. */
const Go = ({ href, children }: { href: string; children: ReactNode }) => (
  <a href={href} className="tap wb-go font-medium">
    {children}
    <span aria-hidden="true"> →</span>
  </a>
);

/**
 * A sentence as a reader should meet it: each number kept on the line of the word after it ("9 requests", "$20."), and
 * each hyphenated word kept whole ("rule-breaking" never breaks at its hyphen). The text a reader or a test gets is the
 * sentence, word for word, with no-break spaces after the numbers.
 */
const Plain = ({ text }: { text: string }) => (
  <>
    {text
      .replace(/(\d) /g, "$1 ")
      .split(/(\S+-\S+)/)
      .map((part, i) =>
        i % 2 ? (
          <span key={i} className="whitespace-nowrap">
            {part}
          </span>
        ) : (
          part
        ),
      )}
  </>
);

/**
 * One line of the summary: its kind on top (an evidence chip, or the words "Not proven yet"), the sentence, then its
 * source and its way to the proof, pinned to the card's foot so the three cards' feet line up. Below 360 px (a 320 px
 * phone) the rehearsal chip with its gloss is wider than the card, so there the gloss is kept for screen readers only
 * and the chip says its word alone; the card never pushes the page sideways (min-w-0).
 */
function Line({ id, kind, children, foot }: { id: string; kind: ReactNode; children: string; foot: ReactNode }) {
  return (
    <li
      data-proof-summary-line={id}
      className="card flex min-w-0 flex-col items-start gap-3 p-5 sm:p-6 max-[359px]:[&_.ev>span]:sr-only"
    >
      {kind}
      <p className="m-0 text-[17px] leading-relaxed text-ink">
        <Plain text={children} />
      </p>
      <p className="m-0 mt-auto text-[13px] leading-normal text-ink-2">{foot}</p>
    </li>
  );
}

/**
 * /proof's plain summary (story plan of 2026-12-03, P1-6), under the page's lead and above the counts: what is proven
 * and how, in three cards. The real line and the rehearsal each wear their evidence chip, with its gloss, and the
 * rehearsal's fork label stays beside it word for word; the last line names what is not proven yet. Server-rendered
 * from content/proof-summary.ts, so its words ship in the HTML and none in a script. The counting rule below, and its
 * §5 sentence, are untouched.
 */
export function ProofSummary() {
  return (
    <section aria-labelledby="summary-title" data-proof-summary="" className="flex flex-col gap-5">
      <div className="flex max-w-[720px] flex-col gap-2">
        <h2 id="summary-title" className="m-0 text-[24px] font-semibold leading-tight tracking-[-0.02em] text-ink">
          What is proven, and what is not
        </h2>
        <p data-proof-summary-as-of="" className="m-0 text-[15px] leading-relaxed text-ink-body">
          <Plain text={SUMMARY_LINES.asOf} />
        </p>
      </div>
      <ul className="m-0 grid list-none gap-4 p-0 lg:grid-cols-3">
        <Line id="real" kind={<EvidenceChip surface="proof-summary-real" />} foot={<Go href={L.decisions}>Ledger</Go>}>
          {SUMMARY_LINES.real}
        </Line>
        <Line
          id="rehearsal"
          kind={<EvidenceChip surface="proof-summary-rehearsal" />}
          foot={
            <>
              <span data-proof-summary-label="" className="block">
                {SUMMARY_REHEARSAL.label}
              </span>
              <Go href={L.redTeam}>Fork evals</Go>
            </>
          }
        >
          {SUMMARY_LINES.rehearsal}
        </Line>
        <Line id="not-proven" kind={<span className="eyebrow text-ink-2">Not proven yet</span>} foot={<Go href={L.notProven}>What it does not prove</Go>}>
          {SUMMARY_LINES.notProven}
        </Line>
      </ul>
    </section>
  );
}
