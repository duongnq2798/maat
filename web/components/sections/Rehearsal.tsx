import type { CSSProperties } from "react";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { EvidenceChip } from "@/components/ui/EvidenceChip";
import { formatInt } from "@/content/format";
import {
  FUZZ_LABEL,
  FUZZ_LINE,
  REHEARSAL_FOOT,
  REHEARSAL_ID,
  REHEARSAL_LEAD,
  REHEARSAL_LINKS,
  REHEARSAL_TITLE,
  REPLAY_LABEL,
  SIEVE,
  SIEVE_LABEL,
  SIEVE_SENTENCE,
  TILES,
} from "@/content/rehearsal";
import type { WeighbookDown } from "./Weighbook";

const n = formatInt;

/**
 * The Weighbook's rows 3 and 4 (the red-team runs and the fuzz) link down to this section on every page that holds it:
 * the landing (components/sections/Hero.tsx) and /proof.
 */
export const REHEARSAL_DOWN = {
  "red-team": { href: `#${REHEARSAL_ID}`, label: "In rehearsal" },
  fuzz: { href: `#${REHEARSAL_ID}`, label: "In rehearsal" },
} as const satisfies WeighbookDown;

/**
 * The sieve's dots as one HTML string, a hollow dot per proposal and the ones that would have broken a rule filled,
 * last, so they sit on the bottom row the pipe leaves from. A string, so the page's payload carries no element per dot.
 */
/**
 * The grid column the first dot starts at, so that every row after it is whole and the filled ones close the bottom
 * row together: the short row stands on top, flush right, never under the grid as a stray pair.
 */
const firstColumn = (count: number, cols: number) => (count % cols === 0 ? 1 : cols - (count % cols) + 1);

const dots = (hollow: number, filled: number) => '<i class="sv-d"></i>'.repeat(hollow) + '<i class="sv-d sv-f"></i>'.repeat(filled);

/** A chip and its file's label, word for word, in the ledger voice. */
const Source = ({ surface, label }: { surface: "rehearsal-replay" | "rehearsal-fuzz"; label: string }) => (
  <span className="flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[12px] leading-4 text-ink-2">
    <EvidenceChip surface={surface} gloss={false} />
    {label}
  </span>
);

/**
 * Rehearsal (Night Hall amendment 1, section 4 L8; chart C6 of section 5), on paper, one component on the landing
 * (#rehearsal, after How it works) and on /proof (story plan P1-6, above the counts): the replay's proposals as a sieve
 * of dots, the ones that would have broken a rule filled in the vault's refuse colour, then those that reached the
 * vault, then the big 0 it let through. Two tiles follow (the red-team runs, the hand-built breaches), then the fuzz
 * line and the footline. Every figure is computed (content/rehearsal.ts), every rehearsal figure carries its chip with
 * its file's label beside it, and the chart is static: no script.
 */
export function Rehearsal({ page = "landing" }: { page?: "landing" | "proof" }) {
  const figure = (
    <figure data-rehearsal="" className="card m-0 flex min-w-0 flex-col gap-7 p-4 sm:gap-8 sm:p-8">
      <figcaption className="flex flex-col gap-3">
        <Source surface="rehearsal-replay" label={REPLAY_LABEL} />
        <p data-sieve-sentence="" className="m-0 max-w-[72ch] text-pretty text-[17px] font-medium leading-[1.45] text-ink">
          {SIEVE_SENTENCE}
        </p>
      </figcaption>
      <div className="flex flex-col gap-4">
        <div data-sieve="" role="img" aria-label={SIEVE_LABEL} className="sv">
          <div>
            <p className="sv-k">{`${n(SIEVE.proposals)} proposals`}</p>
            <div
              className="sv-dots"
              style={{ "--sv-s": firstColumn(SIEVE.proposals, 11), "--sv-s-sm": firstColumn(SIEVE.proposals, 17) } as CSSProperties}
              dangerouslySetInnerHTML={{ __html: dots(SIEVE.proposals - SIEVE.breach, SIEVE.breach) }}
            />
          </div>
          <i className="sv-pipe" />
          <div>
            <p className="sv-k">{`${n(SIEVE.reached)} reached the vault`}</p>
            <div className="sv-dots sv-few" dangerouslySetInnerHTML={{ __html: dots(0, SIEVE.reached) }} />
          </div>
          <i className="sv-pipe" />
          <p className="sv-end">
            <b>{n(SIEVE.letThrough)}</b>
            let through
          </p>
        </div>
        <ul className="lk-key">
          <li>
            <i aria-hidden="true" className="sv-d" />A trade proposal
          </li>
          <li>
            <i aria-hidden="true" className="sv-d sv-f" />
            It would have broken a rule
          </li>
        </ul>
      </div>
      <ul className="m-0 grid list-none gap-4 p-0 md:grid-cols-2">
        {TILES.map((t) => (
          <li key={t.id} data-rehearsal-tile={t.id} className="flex flex-col gap-2 rounded-2xl bg-surface-soft p-5 sm:p-6">
            <p aria-hidden="true" className="m-0 text-[34px] font-semibold leading-none tracking-[-0.03em] tabular-nums text-ink">
              {n(t.from)} <span className="text-[34px] text-ink-3">→</span> {n(t.to)}
            </p>
            <p className="m-0 text-pretty text-[16px] leading-[1.5] text-ink-body">{t.text}</p>
            {t.small ? <p className="m-0 text-[13px] text-ink-2">{t.small}</p> : null}
          </li>
        ))}
      </ul>
      <div className="flex flex-col gap-2">
        <Source surface="rehearsal-fuzz" label={FUZZ_LABEL} />
        <p data-rehearsal-fuzz="" className="m-0 max-w-[72ch] text-pretty text-[16px] leading-[1.5] text-ink-body">
          {FUZZ_LINE}
        </p>
      </div>
      <p data-rehearsal-foot="" className="m-0 border-t border-line pt-5 text-[14px] leading-[1.5] text-ink-2">
        {REHEARSAL_FOOT}{" "}
        <a href={REHEARSAL_LINKS.forkEvals} className="tap">
          Fork evals<span aria-hidden="true"> →</span>
        </a>
        {" · "}
        <a href={REHEARSAL_LINKS.fuzz} className="tap">
          Differential fuzz<span aria-hidden="true"> →</span>
        </a>
      </p>
    </figure>
  );
  if (page === "proof") {
    return (
      <section id={REHEARSAL_ID} aria-labelledby="rehearsal-title" className="flex flex-col gap-5">
        <h2 id="rehearsal-title" className="m-0 max-w-[720px] text-[24px] font-semibold leading-tight tracking-[-0.02em] text-ink">
          {REHEARSAL_TITLE}
        </h2>
        <p data-rehearsal-lead="" className="m-0 -mt-2 max-w-[72ch] text-pretty text-[16px] leading-[1.5] text-ink-body">
          {REHEARSAL_LEAD}
        </p>
        {figure}
      </section>
    );
  }
  return (
    <section id={REHEARSAL_ID} aria-labelledby="rehearsal-title">
      <div className="wrap flex flex-col gap-10 py-20 md:gap-14 md:py-32">
        <SectionHeading id="rehearsal-title" layout="split" title={REHEARSAL_TITLE} lead={REHEARSAL_LEAD} />
        {figure}
      </div>
    </section>
  );
}
