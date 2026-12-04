import { RecordedSigilMark } from "@/components/ui/Sigil";
import { STAGE, STAGE_POSED, tapeName } from "@/content/hero-stage";

/**
 * The tape under the hero (paper redesign, PLAN section 2, "The tape"): every recorded Decision in order, each its own
 * mark at 44 px and its verdict word in colour, between full-bleed hairlines. The one on the scale carries a 3 px Base
 * Blue top bar and aria-current. Each cell names everything its mark and word stand for (content/hero-stage.ts
 * tapeName), and its visible word comes first in that name (WCAG 2.5.3).
 *
 * Until the replay lands (PLAN PR 3, which weighs a picked Decision on the scale), each cell links its Decision's own
 * page, so a click never does nothing, and with no script it still does that. On a phone the row scrolls sideways on its
 * own, snapping to a cell; the page never does.
 */
export function RecordTape({ current = STAGE_POSED.n }: { current?: number }) {
  return (
    <nav
      data-tape=""
      aria-label="Every Decision on Base, in order"
      className="rt frame"
    >
      <ol className="rt-row">
        {STAGE.map((d) => (
          <li key={d.n} className="rt-cell" data-n={d.n}>
            <a
              href={d.href}
              className="rt-a"
              data-tone={d.tone}
              aria-current={d.n === current ? "true" : undefined}
            >
              <RecordedSigilMark
                sigil={d.sigil}
                tone="paper"
                size={44}
                className="rt-mark"
              />
              <span className="rt-w">{d.word}</span>
              <span className="sr-only">{`, ${tapeName(d)}`}</span>
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
