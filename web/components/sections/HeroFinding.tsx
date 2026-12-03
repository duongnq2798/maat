import { EvidenceChip } from "@/components/ui/EvidenceChip";
import { RecordedSigilMark } from "@/components/ui/Sigil";
import { FINDING_BAR, FINDING_CAPTION, FINDING_LINK, FINDING_PAIR, FINDING_SENTENCE, type FindingSide } from "@/content/hero-finding";

/** The verdict word's colour on paper: ember for no, Base Blue for yes (amendment 1, section 2.1). */
const WORD = { Refused: "text-refuse", Allowed: "text-accent" } as const;

/**
 * One Decision of the pair: its mark in a hall niche, a link to its own page named as spec 3.4 names a mark, then its
 * label: when, what, the verdict in the site's grammar and who proposed it. The label's top rule is the verdict's
 * colour, and the word says it again, so colour is never the only signal; the mark says it a third time by shape (a
 * whole ring, a broken one). The mark is drawn in the static HTML and stays drawn: paper marks never draw in
 * (amendment 1, section 6).
 */
function Side({ side }: { side: FindingSide }) {
  const refused = side.verdict.word === "Refused";
  return (
    <li data-finding-side={refused ? "refused" : "allowed"} className="flex min-w-0 flex-col">
      <a href={side.href} aria-label={side.name} data-finding-mark={side.n} className="hf-niche">
        <RecordedSigilMark sigil={side.sigil} tone="paper" size={96} className="relative size-[72px] sm:size-24" />
      </a>
      <p className={`m-0 border-t-2 pt-2 text-[13px] leading-[1.35] text-ink-body sm:text-[14px] ${refused ? "border-refuse" : "border-accent"}`}>
        <span data-finding-when="" className="block font-mono text-[12px] text-ink-2">
          {side.when}
        </span>{" "}
        <span data-finding-what="" className="block">
          {side.what}
        </span>{" "}
        <span data-finding-verdict="" className="block font-medium text-ink">
          <span className={WORD[side.verdict.word]}>{`${side.verdict.word} · ${side.verdict.reason}`}</span>{" "}
          <span className="font-mono text-[12px] font-normal text-ink-2 [overflow-wrap:anywhere]">{side.verdict.code}</span>
        </span>{" "}
        <span data-finding-sender="" className="block text-ink-2">
          {side.sender}
        </span>
      </p>
    </li>
  );
}

/** A fraction of the bar as a CSS length. */
const pct = (f: number) => `${(f * 100).toFixed(2)}%`;

/**
 * Chart C2 (amendment 1, section 5): the pair on one New York clock. The closed hours are surface-soft, labelled in
 * full where the bar is at least 480 px wide and "NYSE closed" where it is narrower (a container query); a 2 px ink
 * tick is the bell; an ember pin and a blue pin are the two Decisions, each with its own time under it. HTML over a
 * plain bar, positioned in percent, so it draws at every width with no script and its text never scales.
 */
function TimeBar() {
  const [no, yes] = FINDING_BAR.pins;
  return (
    <div data-finding-bar="" role="img" aria-label={FINDING_BAR.label} className="@container mt-5 sm:mt-6">
      <div aria-hidden="true" className="relative h-14 whitespace-nowrap text-[12px] leading-4">
        <span className="absolute left-0 top-0 text-ink-2">
          <span className="@[480px]:hidden">{FINDING_BAR.closedNarrow}</span>
          <span className="hidden @[480px]:inline">{FINDING_BAR.closedWide}</span>
        </span>
        <span className="absolute top-0 -translate-x-full pr-1.5 font-mono text-ink" style={{ left: pct(FINDING_BAR.bell) }}>
          {FINDING_BAR.bellLabel}
        </span>
        <span className="absolute inset-x-0 top-[22px] h-3 border border-line-strong bg-white">
          <span className="absolute inset-y-0 left-0 bg-surface-soft" style={{ width: pct(FINDING_BAR.bell) }} />
        </span>
        <span className="absolute top-4 h-6 w-0.5 -translate-x-1/2 bg-ink" style={{ left: pct(FINDING_BAR.bell) }} />
        <span data-pin="refused" className="hf-pin bg-refuse" style={{ left: pct(no.at) }} />
        <span data-pin="allowed" className="hf-pin bg-accent" style={{ left: pct(yes.at) }} />
        <span className="absolute bottom-0 left-0 font-mono text-ink-2">{no.label}</span>
        <span className="absolute bottom-0 right-0 font-mono text-ink-2">{yes.label}</span>
      </div>
    </div>
  );
}

/**
 * The hero's finding (Night Hall amendment 1, ruling A3, section 4 L1): what the vault is for, shown by the record
 * itself. A plain sentence (a paragraph; the H1 stays the page's only h1), the pair of Decisions in their hall niches,
 * the time bar, the caption with its evidence chip, and the way to the whole night. From xl it is the right column of
 * the hero's first row; below xl it follows the H1 and the plain line. Server-rendered, with no script: nothing here
 * moves at hydration, and every word is in the static HTML. Its words and numbers come from content/hero-finding.ts.
 */
export function HeroFinding({ className }: { className?: string }) {
  return (
    <figure data-hero-finding="" aria-labelledby="hero-finding-sentence" className={`m-0 min-w-0 ${className ?? ""}`}>
      <p
        id="hero-finding-sentence"
        data-finding-sentence=""
        className="m-0 max-w-[36em] text-[22px] font-medium leading-[1.2] tracking-[-0.02em] text-ink [text-wrap:pretty] sm:text-[24px] xl:text-[28px]"
      >
        {FINDING_SENTENCE}
      </p>
      <ul className="m-0 mt-4 grid list-none grid-cols-2 gap-x-4 p-0 sm:mt-5 sm:gap-x-6">
        {FINDING_PAIR.map((s) => (
          <Side key={s.n} side={s} />
        ))}
      </ul>
      <TimeBar />
      <figcaption className="mt-3 flex flex-col items-start gap-2 text-[15px] leading-[1.45] text-ink-body">
        <span data-finding-caption="">
          {FINDING_CAPTION} <EvidenceChip surface="hero-finding" />
        </span>
        <a href={FINDING_LINK.href} className="tap font-medium">
          {FINDING_LINK.label}
          <span aria-hidden="true">{` ${FINDING_LINK.arrow}`}</span>
        </a>
      </figcaption>
    </figure>
  );
}
