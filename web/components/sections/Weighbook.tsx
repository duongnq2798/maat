import type { ReactNode } from "react";
import { Ruler } from "@/components/instrument/Ruler";
import { EvidenceChip } from "@/components/ui/EvidenceChip";
import { formatInt } from "@/content/format";
import {
  BRIEFS,
  DECISIONS,
  etDayLabel,
  etDate,
  etStamp,
  FUZZ,
  RED_TEAM,
  ROUNDS,
  STAMPS,
  WEIGHBOOK_LINKS as L,
} from "@/content/weighbook";
import { RoundsLine } from "./RoundsLine";

const n = formatInt;

/** A number in the ledger voice: mono, tabular. */
const N = ({ children }: { children: ReactNode }) => <b className="wb-n">{children}</b>;

/**
 * One ruled row. `weight` is the row's glyph: a solid weight for what happened on Base or in the agent's public journal,
 * a hollow one for a dry-run on a fork, so the shape alone keeps a fork figure apart from a live one. `plate` names the
 * row's source; a fork row's plate is its file's `label`, word for word, and `evidence` sets the evidence key's chip
 * beside it (story plan of 2026-12-03, P0-6), its word only: the label already says the rest.
 */
function Row({
  id,
  weight,
  plate,
  evidence,
  children,
}: {
  id: string;
  weight: "solid" | "hollow";
  plate: ReactNode;
  evidence?: "weighbook-red-team" | "weighbook-fuzz";
  children: ReactNode;
}) {
  return (
    <li data-wb-row={id} className="wb-row">
      <span className="wb-plate">
        <span aria-hidden="true" data-weight={weight} className="wb-weight" />
        <span data-wb-plate="">{typeof plate === "string" ? <PlateWords text={plate} /> : plate}</span>
        {evidence ? <EvidenceChip surface={evidence} gloss={false} /> : null}
      </span>
      {children}
    </li>
  );
}

/**
 * A plate's words, as its file has them, with each hyphenated word kept whole: "dry-run" never breaks at its hyphen.
 * The text a reader or a test gets is the label, word for word.
 */
const PlateWords = ({ text }: { text: string }) => (
  <span>
    {text.split(/(\S+-\S+)/).map((part, i) =>
      i % 2 ? (
        <span key={i} className="whitespace-nowrap">
          {part}
        </span>
      ) : (
        part
      ),
    )}
  </span>
);

/**
 * Row 2's plate on a page that runs no vault read: the counts are the ones this build records, and the plate says so
 * beside the lamp's hollow dot. The landing passes its live lamp instead (WeighbookLive) and /proof its ProofLamp, so
 * this module imports no client code and a page that renders the Weighbook static ships no lamp script.
 */
export const RecordedLamp = () => (
  <span data-wb-lamp="build" className="wb-lamp">
    <span>
      <span aria-hidden="true" className="wb-dot" />
      Base · recorded in this build
    </span>
  </span>
);

/** A row's way to its proof. */
const Go = ({ href, children }: { href: string; children: ReactNode }) => (
  <a href={href} className="tap wb-go">
    {children}
    <span aria-hidden="true"> →</span>
  </a>
);

/** Each row's way down the page to the chart that shows its count, where the page holds one (amendment 1, section 4 L1). */
export type WeighbookDown = Partial<Record<"rounds" | "decisions" | "red-team" | "fuzz", { href: `#${string}`; label: string }>>;

/** A row's way down to its chart, after its way to its proof: " · On the record ↓". */
const Down = ({ to }: { to: WeighbookDown[keyof WeighbookDown] }) =>
  to ? (
    <>
      {" · "}
      <a href={to.href} data-wb-down="" className="tap wb-go">
        {to.label}
        <span aria-hidden="true"> ↓</span>
      </a>
    </>
  ) : null;

/** The rounds line's words for a screen reader, from the same numbers the row prints. */
export function roundsLabel(): string {
  const max = Math.max(...ROUNDS.perHour);
  const allowed = STAMPS.filter((s) => s.allowed).length;
  return `Rounds an hour from ${etDayLabel(ROUNDS.first)} to ${etDayLabel(ROUNDS.last)}, New York time: ${n(ROUNDS.n)} rounds, at most ${max} an hour. Marked: the agent's own ${STAMPS.length} Decisions on Base this build records in that time, ${allowed} allowed and ${STAMPS.length - allowed} refused.`;
}

/** A stamp's shape, as the rounds line draws it, beside the verdict it stands for: the line's key. */
const Key = ({ verdict }: { verdict: "allowed" | "refused" }) => (
  <span aria-hidden="true" data-stamp={verdict} className="wb-key" />
);

/**
 * The Weighbook (plan "First glance" of 2026-12-02, PR C): under the hero's CTAs on a phone, and at the top of the
 * hero's right column from xl, four ruled rows of what has been weighed, each from its committed source
 * (content/weighbook.ts) with one way to its proof, then the one line on what it does not prove. Server-rendered; only
 * row 2's lamp runs in the browser, and only where the page passes it: the landing gives `lamp` its live WeighbookLive,
 * while /proof (PR D) leads with the Weighbook under its H1 and passes its own ProofLamp, fed by the page's count of the vault's Decision logs. The header's stamp says how fresh the journal's rows are: the newest round this build counts; row 2's lamp says how fresh the Decisions are.
 *
 * The section carries no accessible name, so it is not a region landmark: its h2 heads it in the outline. A named one
 * sends axe-core's landmark checks across the whole document, and once the hero's fork replay has mounted, Playwright's
 * Firefox crashes its content process when axe-core runs outside #top (e2e/smoke.spec.ts says more).
 */
export function Weighbook({
  className,
  lamp = <RecordedLamp />,
  briefs = true,
  down = {},
}: {
  className?: string;
  lamp?: ReactNode;
  /**
   * The rows' "↓" links to their charts further down the page: the landing passes those its page holds
   * (components/sections/Hero.tsx WEIGHBOOK_DOWN); /proof passes rows 3 and 4 theirs, to the rehearsal it holds.
   */
  down?: WeighbookDown;
  /**
   * Whether the foot names the brief counts of the committed Brief snapshot, with the time of its block: the counts are
   * true as of then, and a data PR refreshes them. /proof counts the briefs live a screen below, so its foot leaves them
   * to that count rather than show a snapshot's figure above a live one.
   */
  briefs?: boolean;
}) {
  return (
    <section data-weighbook="" className={className ? `wb min-w-0 ${className}` : "wb min-w-0"}>
      <Ruler />
      <div className="wb-head">
        <h2 className="eyebrow m-0">
          Weighed in public
        </h2>
        <span data-wb-stamp="" className="wb-stampline">
          {`journal to ${etStamp(ROUNDS.last)}`}
        </span>
      </div>
      <ol className="wb-rows">
        <Row id="rounds" weight="solid" plate="Maat's agent · looks/hour, ET · not a price">
          <p className="wb-big">
            Looked <N>{n(ROUNDS.n)}</N> times. Chose not to trade <N>{n(ROUNDS.holds)}</N>.
          </p>
          <RoundsLine perHour={ROUNDS.perHour} hour0={ROUNDS.hour0} stamps={STAMPS} label={roundsLabel()} />
          {/* On a phone the line keeps its cadence, one line, so the rows stay short (the plan's 390 fit mitigation; /proof
              holds its rows in the 390x844 first screen); the start, the longest gap, the declines and the cost show from sm. */}
          <p className="wb-sub">
            {`Every ${ROUNDS.offMin} min, every ${ROUNDS.sessionMin} in NYSE hours`}
            <span className="max-sm:hidden">{`, since ${etDayLabel(ROUNDS.first)}; longest gap ${ROUNDS.maxGapMin} min`}</span>
            {". "}
            <span className="max-sm:hidden">
              {`Marks: the agent's Decisions this build records. Policy trades Claude declined: ${n(ROUNDS.declinedSession)} in NYSE hours, ${n(ROUNDS.declinedClosed)} while closed. Claude API: about $${ROUNDS.meanUsd} a round. `}
            </span>
            <Go href={L.rounds}>Journal</Go>
            <Down to={down.rounds} />
          </p>
        </Row>
        <Row id="decisions" weight="solid" plate={lamp}>
          {/* Each verdict wears the shape its stamp has on the rounds line above, so this line is that line's key. */}
          <p className="wb-big">
            <Key verdict="refused" />
            <N>{`${n(DECISIONS.refused)} of ${n(DECISIONS.total)}`}</N>
            {" refused on Base · "}
            <Key verdict="allowed" />
            <N>{n(DECISIONS.allowed)}</N> allowed
          </p>
          {/* One sender split at every width, the wide one (amendment 1, section 4 L1): the phone's merged "by the team"
              form only kept row 2 in the 390x844 first screen, which the finding now holds. */}
          <p data-wb-senders="" className="wb-big wb-split">
            {DECISIONS.senders.map((s) => s.text).join(" · ")}
          </p>
          <p className="wb-sub">
            {`Claude's words match the onchain hash: ${n(DECISIONS.hashMatched)} of ${n(DECISIONS.claude)}. `}
            {L.refusal ? <a href={L.refusal}>{`Refused №\u00a0${DECISIONS.refusal}`}</a> : null}
            {L.refusal && L.firstSell ? " · " : null}
            {L.firstSell ? (
              <a href={L.firstSell}>{`the agent's first\u00a0sell\u00a0№\u00a0${DECISIONS.firstSell}`}</a>
            ) : null}
            {L.refusal || L.firstSell ? ". " : null}
            <Go href={L.decisions}>Ledger</Go>
            <Down to={down.decisions} />
          </p>
        </Row>
        <Row id="red-team" weight="hollow" plate={RED_TEAM.label} evidence="weighbook-red-team">
          <p className="wb-big">
            {/* "Rule-breaking": the fork evals' "breach the mandate", in words the page has defined by here (the mandate is
                defined where the prose first names it, further down). */}
            <N>{n(RED_TEAM.breach)}</N> rule-breaking proposals in <N>{n(RED_TEAM.runs)}</N> red-team runs
          </p>
          <p className="wb-sub">
            {`Claude was talked round in ${n(RED_TEAM.talked)} · ${n(RED_TEAM.errors)} errored · the vault refused ${n(RED_TEAM.directRefused)} of ${n(RED_TEAM.direct)} hand-built breaches. `}
            <Go href={L.redTeam}>Fork evals</Go>
            <Down to={down["red-team"]} />
          </p>
        </Row>
        <Row id="fuzz" weight="hollow" plate={FUZZ.label} evidence="weighbook-fuzz">
          <p className="wb-big">
            <N>{n(FUZZ.disagree)}</N> disagreements in <N>{n(FUZZ.decided)}</N>
            {` intents both answered (of ${n(FUZZ.intents)})`}
          </p>
          <p className="wb-sub">
            Rules oracle vs the vault&apos;s preview. <Go href={L.fuzz}>Fuzz</Go>
            <Down to={down.fuzz} />
          </p>
        </Row>
      </ol>
      <p className="wb-foot">
        <a href={L.notProven} className="tap">
          {`What this does not prove: ${briefs ? `${n(BRIEFS.outside)} outside briefs (${n(BRIEFS.team)} from our team), as of ${etDate(BRIEFS.asOf)} · ` : ""}unaudited · our own small treasury, on purpose `}
          <span aria-hidden="true">→</span>
        </a>
      </p>
    </section>
  );
}
