import type { CSSProperties } from "react";
import { RecordedSigilMark } from "@/components/ui/Sigil";
import { STAGE, STAGE_POSED, tapeName } from "@/content/hero-stage";

/** The id of the group around Decision n's mark on the tape, which the record's tile below draws again (SigilUse). */
export const tapeMarkId = (n: number) => `rt-m${n}`;

/** "Refused · Market closed (MARKET_CLOSED)": the verdict in words, and its code in the machine's voice. */
function verdictParts(v: string): readonly [string, string] {
  const m = /^(.*) (\([A-Z_]+\))$/.exec(v);
  return m ? [m[1]!, m[2]!] : [v, ""];
}

/**
 * The tape under the hero (paper redesign, PLAN section 2, "The tape"): every recorded Decision in order, each its own
 * mark at 44 px and its verdict word in colour, between full-bleed hairlines. Each cell is a button that weighs its
 * Decision on the scale (lib/motion/hero-scale.ts, announced on a pick only); the one on the scale carries a 3 px Base
 * Blue top bar and aria-pressed. Each names everything its mark and word stand for (content/hero-stage.ts tapeName),
 * its visible word first (WCAG 2.5.3). A hover or a keyboard focus shows the same label as a tooltip, drawn here on the
 * server and hidden from assistive tech, so it costs the motion's chunk nothing (PLAN ruling M7). Every Decision's own
 * page stays one click away, from the stage's caption and from the record below. On a phone the row scrolls sideways on
 * its own, snapping to a cell; the page never does.
 */
export function RecordTape({ current = STAGE_POSED.n }: { current?: number }) {
  return (
    <div data-tape="" role="group" aria-label="Every Decision on Base, in order: pick one to weigh it" className="rt frame">
      <ol className="rt-row" style={{ "--rt-n": STAGE.length } as CSSProperties}>
        {STAGE.map((d) => {
          const [verdict, code] = verdictParts(d.verdict);
          return (
            <li key={d.n} className="rt-cell" data-n={d.n}>
              <button type="button" className="rt-a" data-weigh={d.n} data-tone={d.tone} aria-pressed={d.n === current}>
                <RecordedSigilMark sigil={d.sigil} tone="paper" size={44} className="rt-mark" partsId={tapeMarkId(d.n)} />
                <span className="rt-w">{d.word}</span>
                <span className="sr-only">{`, ${tapeName(d)}`}</span>
              </button>
              <span className="rt-tip" aria-hidden="true">
                <span className="rt-tip-k">{`№ ${d.n} · ${d.when} New York`}</span>
                {d.what}
                <br />
                <span className="rt-tip-v" data-tone={d.tone}>
                  {verdict}
                </span>
                {code ? <span className="rt-tip-c">{` ${code}`}</span> : null}
                <br />
                {d.who}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
