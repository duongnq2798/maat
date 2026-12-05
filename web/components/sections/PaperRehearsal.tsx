import { EvidenceChip } from "@/components/ui/EvidenceChip";
import {
  DIRECT_READOUT,
  REHEARSAL_H2,
  REHEARSAL_ID,
  REHEARSAL_KICKER,
  REHEARSAL_NUMBER,
  REHEARSAL_PATH,
  REHEARSAL_SOURCE,
  SIEVE_KEY,
  TILES,
} from "@/content/rehearsal";
import { PaperSection } from "./PaperSection";
import { sieveSvg } from "./rehearsal-sieve";

/**
 * 05 #rehearsal on the landing (paper redesign, PLAN section 2, "05 #rehearsal"), on the second layer's skeleton: on the
 * left, the H2 whose last clause turns Base Blue, the Rehearsal chip with its gloss, the red-team sentence (tile 1's
 * words) and, at the column's foot, the source line with both files' labels word for word; on the right, the direct
 * arm's readout (sent straight to the vault, refused with a reason, stopped by a revert, got through) over its sieve, one
 * tick per bad trade on the vault's Base Blue line, and the sieve's key. Server-drawn in its final frame; the ticks drop
 * in once, the first time the sieve is seen (PaperSectionMotion), and nothing moves without JS or under reduced motion.
 */
export function PaperRehearsal() {
  return (
    <PaperSection id={REHEARSAL_ID} n={REHEARSAL_NUMBER} kicker={REHEARSAL_KICKER} path={REHEARSAL_PATH}>
      <div className="ps-grid rh-grid">
        <div className="ps-text">
          <h2 id={`${REHEARSAL_ID}-title`} className="ps-h2" data-reveal="">
            {REHEARSAL_H2.lead} <span data-tone="yes">{REHEARSAL_H2.accent}</span>
          </h2>
          <p className="m-0" data-reveal="">
            <EvidenceChip surface="rehearsal-replay" />
          </p>
          <p className="ps-lede" data-rehearsal-tricks="" data-reveal="">
            {TILES[0].text}
          </p>
          <p className="rh-src ps-push" data-rehearsal-source="" data-reveal="">
            {REHEARSAL_SOURCE}
          </p>
        </div>
        <figure data-rehearsal="" aria-labelledby="rehearsal-key" className="rh-fig">
          <dl data-rehearsal-readout="" className="ps-readout rh-readout">
            {DIRECT_READOUT.map((r) => (
              <div key={r.k} data-k={r.k}>
                <dt>{r.label}</dt>
                <dd>
                  {r.value}
                  {r.small ? <small>{r.small}</small> : null}
                </dd>
              </div>
            ))}
          </dl>
          <div data-sieve="" data-drop="" className="rh-sv" dangerouslySetInnerHTML={{ __html: sieveSvg() }} />
          <figcaption id="rehearsal-key" className="rh-key">
            {SIEVE_KEY.map((k) => (
              <span key={k.k}>
                <i aria-hidden="true" data-k={k.k} />
                {k.words}
              </span>
            ))}
          </figcaption>
        </figure>
      </div>
    </PaperSection>
  );
}
