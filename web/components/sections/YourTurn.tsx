import { EvidenceChip } from "@/components/ui/EvidenceChip";
import { ASK_OPEN } from "@/content/ask-open";
import {
  TURN_ASK_CTA,
  TURN_BRIEFS,
  TURN_FINE,
  TURN_H2,
  TURN_ID,
  TURN_KICKER,
  TURN_LIMITS,
  TURN_LIMITS_HREF,
  TURN_LIMITS_TITLE,
  TURN_NUMBER,
  TURN_PATH,
  TURN_TRY_CTA,
} from "@/content/your-turn";
import { PaperSection } from "./PaperSection";

/**
 * 06 #ask, the landing's last section (paper redesign, PLAN section 2, "06 #ask"), centred so no column stands half
 * empty: /ask's dare as the H2, its second sentence in Base Blue; the five starter briefs, each a quoted chip that opens
 * /ask; "Brief the agent" and, for a visitor with no wallet, the simulator on /try; the Simulation chip with what a brief
 * is; then what this does not prove, in four cells. While the owner's switch keeps /ask closed (content/ask-open.ts) no
 * link here opens it: the briefs and the first CTA drop out, and the path link opens the simulator. Server-rendered; its
 * parts rise in once, the first time they are seen (PaperSectionMotion).
 */
export function YourTurn({ askOpen = ASK_OPEN }: { askOpen?: boolean }) {
  const path = askOpen ? TURN_PATH : { label: "The simulator", href: TURN_TRY_CTA.href, arrow: "→" };
  return (
    <PaperSection id={TURN_ID} n={TURN_NUMBER} kicker={TURN_KICKER} path={path}>
      <div className="yt">
        <h2 id={`${TURN_ID}-title`} className="ps-h2 yt-h2" data-reveal="">
          {TURN_H2.lead} <span data-tone="yes">{TURN_H2.accent}</span>
        </h2>
        {askOpen ? (
          <ul aria-label="Starter briefs on /ask" data-turn-briefs="" className="yt-briefs" data-reveal="">
            {TURN_BRIEFS.map((b) => (
              <li key={b}>
                <a href={TURN_ASK_CTA.href}>{b}</a>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="yt-ctas" data-reveal="">
          {askOpen ? (
            <a href={TURN_ASK_CTA.href} data-turn-cta="ask" className="hero-btn hero-btn-primary">
              {TURN_ASK_CTA.label}
              <span aria-hidden="true">{` ${TURN_ASK_CTA.arrow}`}</span>
            </a>
          ) : null}
          <a href={TURN_TRY_CTA.href} data-turn-cta="try" className="hero-btn hero-btn-quiet">
            {TURN_TRY_CTA.label}
          </a>
        </div>
        <p className="yt-fine" data-reveal="">
          <EvidenceChip surface="try" /> <span>{TURN_FINE}</span>
        </p>
        <div className="yt-limits" data-turn-limits="" data-reveal="">
          <p className="yt-limits-k">
            <a href={TURN_LIMITS_HREF}>{TURN_LIMITS_TITLE}</a>
          </p>
          <dl className="ps-readout yt-readout">
            {TURN_LIMITS.map((c) => (
              <div key={c.k} data-k={c.k}>
                <dt>{c.label}</dt>
                <dd>
                  {c.value}
                  {c.small ? <small>{c.small}</small> : null}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </PaperSection>
  );
}
