import type { ReactNode } from "react";
import { CountDigits, READING } from "@/components/instrument/CountDigits";
import {
  emptyCount,
  formatCount,
  proofLines,
  splitText,
  valueText,
  verifiedText,
  type DecisionCount,
  type LinesState,
  type ProofCount,
  type ProofLine,
  type VerifiedColumn,
} from "./count";
import { PAID_LABEL, paidWord } from "./paid";
import type { PaidCount } from "./sponsored";
import type { TeamTrace } from "./team";

const MONO = "font-mono text-[13px] text-ink [overflow-wrap:anywhere]";
/** What CountDigits draws: a count, with its thousands commas, or the "…" it shows while the briefs are read. */
const ROLLS = /^(?:[\d,]+|…)$/;

function Table({ label, head, rows, kind }: { label: string; head: readonly string[]; rows: readonly (readonly ReactNode[])[]; kind: string }) {
  return (
    <div className="flex flex-col gap-2">
      <h3 className="m-0 text-[15px] font-semibold text-ink">{label}</h3>
      <div className="overflow-x-auto">
        <table aria-label={label} className="w-full border-collapse text-left text-[14px]">
          <thead>
            <tr>
              {head.map((h) => (
                <th key={h} scope="col" className="border-b border-line py-2 pr-4 font-medium text-ink-2">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i} data-proof-row={kind}>
                {row.map((cell, j) => (
                  <td key={j} className={`border-b border-line py-2 pr-4 align-top ${j === 0 ? MONO : ""}`}>
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** The traced team set, the hop stops and what the trace cannot see, as plain text with no link. */
function TeamSet({ team }: { team: TeamTrace }) {
  return (
    <>
      <Table
        label="Team set"
        kind="team-set"
        head={["Wallet", "Hop", "Why"]}
        rows={team.members.map((m) => [m.address, String(m.hop), <span className="[overflow-wrap:anywhere]">{m.why.join("; ")}</span>])}
      />
      <Table label="Hop stops" kind="stop" head={["Address", "What", "Source"]} rows={team.stops.map((s) => [s.address, s.name, s.source])} />
      {team.notes.length > 0 ? (
        <ul className="m-0 flex list-disc flex-col gap-1 pl-5 text-[13px] leading-normal text-ink-2">
          {team.notes.map((n) => (
            <li key={n} className="[overflow-wrap:anywhere]">
              Not seen: {n}
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}

/** A number of the fee line, in the Ledger voice of the lines' numbers. */
const Figure = ({ n }: { n: number }) => <span className="font-mono font-medium text-ink">{formatCount(n)}</span>;
const briefWord = (n: number) => (n === 1 ? "brief" : "briefs");
const itsWord = (n: number) => (n === 1 ? "its" : "their");

/**
 * The fee line under the nine lines, a row of its own that is never added to one of them (sponsored.ts): how many
 * outside and team briefs had their network fee paid by a paymaster, read from each brief's receipt. "…" while the
 * briefs are read, "—" when they could not be, the state's word while the brief lines have none, and "not read" when
 * the receipts could not be read. `note` says who sponsors briefs, while someone does.
 */
function PaidLine({ paid, state, note }: { paid: PaidCount | null; state: "reading" | "unread" | LinesState; note: string | null }) {
  const word = state === "reading" ? "…" : state === "unread" ? null : paidWord(paid, state);
  return (
    <div data-testid="proof-paid" className="flex flex-col gap-1 border-b border-line py-2.5">
      <p className="m-0 text-[13px] text-ink-2">{PAID_LABEL}</p>
      {state === "unread" ? (
        <p className="m-0 font-mono text-[15px] text-ink">
          <span aria-hidden="true">—</span>
          <span className="sr-only">not read</span>
        </p>
      ) : word !== null || paid === null ? (
        <p className="m-0 font-mono text-[15px] text-ink">{word}</p>
      ) : (
        // The two sentences of count.ts paidLines, word for word.
        <p className="m-0 max-w-[720px] text-[15px] leading-relaxed text-ink-body">
          Of <Figure n={paid.outside} /> outside {briefWord(paid.outside)}, <Figure n={paid.outsidePaid} /> had {itsWord(paid.outsidePaid)} network fee
          paid by a paymaster. Of <Figure n={paid.team} /> team {briefWord(paid.team)}, <Figure n={paid.teamPaid} /> had {itsWord(paid.teamPaid)} network
          fee paid by a paymaster.
        </p>
      )}
      {note ? <p className="m-0 max-w-[720px] text-[13px] leading-normal text-ink-2">{note}</p> : null}
    </div>
  );
}

/**
 * The nine lines of the rule and the rows behind them, as plain text: every address and UID is text, never a link.
 * While the briefs are read (`state` "reading", `count` null) every line shows "…". When the read is incomplete or no
 * inbox is recorded, the brief lines say so in place of a number and list no row; the Decision lines, from the vault's
 * Decision logs, keep their number. A Decision line gives under its number how many of its Decisions the vault allowed
 * and refused, and says "not read" while `decisions` is null.
 */
export function ProofCounts({
  count,
  verified,
  state,
  team = null,
  decisions = null,
  paid = null,
  paidNote = null,
}: {
  count: ProofCount | null;
  verified: VerifiedColumn | null;
  /** "unread" when the briefs could not be read at all: every line shows "—", never a "…" that waits for nothing. */
  state: "reading" | "unread" | LinesState;
  team?: TeamTrace | null;
  decisions?: DecisionCount | null;
  /** The fee line's numbers, or null while they are not read. */
  paid?: PaidCount | null;
  /** Printed under the fee line while Maat sponsors briefs; null while it does not. */
  paidNote?: string | null;
}) {
  const c = count ?? emptyCount();
  const unread = state === "unread";
  const reading = state === "reading" || state === "unread" || count === null;
  const lines = proofLines(c, verified, decisions);
  const shown = (l: ProofLine) => (reading ? READING : valueText(l, state as LinesState));
  const counted = state === "counted" && count !== null;
  return (
    <div className="flex flex-col gap-8">
      {/* The fee line sits right under the nine lines, a row of its own below their grid. */}
      <div className="flex flex-col">
        <dl className="m-0 grid grid-cols-1 gap-x-6 sm:grid-cols-2 lg:grid-cols-3">
          {lines.map((l) => (
            <div key={l.key} className="flex flex-col gap-1 border-b border-line py-2.5">
              <dt className="text-[13px] text-ink-2">{l.label}</dt>
              <dd data-testid={`proof-${l.key}`} className="m-0 font-mono text-[20px] font-medium text-ink">
                {/* A number, or "…" while the briefs are read, rolls in when it comes (M4); words stay plain text. A read
                    that failed shows "—" to the eye and says why to a screen reader. */}
                {unread ? (
                  <>
                    <span aria-hidden="true">—</span>
                    <span className="sr-only">not read</span>
                  </>
                ) : ROLLS.test(shown(l)) ? (
                  <CountDigits value={shown(l)} />
                ) : (
                  shown(l)
                )}
              </dd>
              {!reading && l.split ? (
                <dd data-testid={`proof-${l.key}-split`} className="m-0 text-[13px] text-ink-2">
                  {splitText(l.split)}
                </dd>
              ) : null}
            </div>
          ))}
        </dl>
        <PaidLine paid={paid} state={unread ? "unread" : reading ? "reading" : (state as LinesState)} note={paidNote} />
      </div>
      {counted && c.outsideWallets.length > 0 ? (
        <Table
          label="Outside wallets"
          kind="outside"
          head={["Wallet", "Briefs", "Verified Account (EAS UID)"]}
          rows={c.outsideWallets.map((w) => [w.address, formatCount(w.briefs), <span className={MONO}>{verifiedText(verified, w.address)}</span>])}
        />
      ) : null}
      {counted && c.teamWallets.length > 0 ? (
        <Table label="Team wallets" kind="team" head={["Wallet", "Briefs"]} rows={c.teamWallets.map((w) => [w.address, formatCount(w.briefs)])} />
      ) : null}
      {counted && c.hidden.length > 0 ? (
        <Table label="Hidden briefs" kind="hidden" head={["From", "Brief"]} rows={c.hidden.map((h) => [h.from, `#${h.id}`])} />
      ) : null}
      {team ? <TeamSet team={team} /> : null}
    </div>
  );
}
