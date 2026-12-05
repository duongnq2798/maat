import {
  askedLabel,
  LOOKS_CAPTION,
  LOOKS_CLOCK,
  LOOKS_FOOTNOTE,
  LOOKS_H2,
  LOOKS_ID,
  LOOKS_KEY,
  LOOKS_KICKER,
  LOOKS_LEDE,
  LOOKS_MOMENTS,
  LOOKS_NUMBER,
  LOOKS_PATH,
  LOOKS_SOURCE,
  type Moment,
} from "@/content/looks";
import { looksTableHtml, skyClockSvg } from "./looks-clock";
import { PaperSection } from "./PaperSection";

/** One moment's words: a night it waited, or a round whose proposals the vault weighed, each Decision a link. */
function MomentWords({ m }: { m: Moment }) {
  if (m.kind === "waits") return <>{`${m.waits} ${m.waits === 1 ? "round" : "rounds"} waited: NYSE closed`}</>;
  if (m.decisions.length === 0) return <>{`proposed ${m.asked}; none sent to the vault`}</>;
  const asked = askedLabel(m);
  return (
    <>
      {"sent to the vault: "}
      {m.decisions.map((d, i) => (
        <span key={d.n}>
          {i === 0 ? null : ", "}
          <a href={d.href}>
            <span aria-hidden="true">№</span>
            <span className="sr-only">Decision</span>
            {` ${d.n}`}
          </a>
          {" "}
          <b data-tone={d.tone}>{d.word}</b>
        </span>
      ))}
      {asked === null ? null : (
        <span className="lk-asked">
          {" · "}
          <span data-asked="">{asked}</span>
        </span>
      )}
    </>
  );
}

/**
 * 03 #looks, the agent's journal (paper redesign, PLAN section 2, "03 #looks"): on the left, the H2 that counts the
 * rounds and, in Base Blue, the ones Claude chose not to trade on, the lede, the moments (each night it waited, each
 * round whose proposals the vault weighed, with the Decisions they became) and the source line at the column's foot; on
 * the right, the sky clock, one dot per round on its New York day's ring at its minute, with its key and its sentence.
 * A visually hidden table says the same per day in words. From 961 px the source line sits at the text column's foot,
 * so both columns end together; one column on a phone, the clock under the words.
 *
 * Server-drawn in its final frame (components/sections/looks-clock.ts); the dots fade in once, in time order, the
 * first time the clock is seen (PaperSectionMotion), and nothing moves without JS or under reduced motion.
 */
export function Looks() {
  return (
    <PaperSection id={LOOKS_ID} n={LOOKS_NUMBER} kicker={LOOKS_KICKER} path={LOOKS_PATH}>
      <div className="ps-grid lk-grid">
        <div className="ps-text">
          <h2 id={`${LOOKS_ID}-title`} className="ps-h2" data-reveal="">
            {LOOKS_H2.lead} <span data-tone="yes">{LOOKS_H2.accent}</span>
          </h2>
          <p className="ps-lede" data-reveal="">
            {LOOKS_LEDE}
          </p>
          <ol className="lk-moments" data-moments="" data-reveal="">
            {LOOKS_MOMENTS.map((m) => (
              <li key={`${m.kind}-${m.at}`} data-moment={m.kind}>
                <span className="lk-mt">{m.when}</span>
                <span className="lk-mx">
                  <MomentWords m={m} />
                </span>
              </li>
            ))}
          </ol>
          <p className="lk-src ps-push" data-reveal="">
            {LOOKS_SOURCE} {LOOKS_FOOTNOTE}
          </p>
        </div>
        <figure data-looks="" className="lk-fig">
          <div role="img" aria-labelledby="looks-caption" data-dots="" className="lk-clock" dangerouslySetInnerHTML={{ __html: skyClockSvg(LOOKS_CLOCK) }} />
          <figcaption className="lk-cap">
            <ul data-looks-key="" className="lk-ckey">
              {LOOKS_KEY.map((k) => (
                <li key={k.k}>
                  <i aria-hidden="true" data-k={k.k} />
                  {k.words}
                </li>
              ))}
            </ul>
            <span id="looks-caption">{LOOKS_CAPTION}</span>
          </figcaption>
          <div className="sr-only">
            <table>
              <caption>Rounds of Maat&apos;s agent per New York day</caption>
              <thead>
                <tr>
                  <th scope="col">Day (New York)</th>
                  <th scope="col">Rounds</th>
                  <th scope="col">Held</th>
                  <th scope="col">Waited: NYSE closed</th>
                  <th scope="col">Proposed a trade</th>
                </tr>
              </thead>
              <tbody dangerouslySetInnerHTML={{ __html: looksTableHtml() }} />
            </table>
          </div>
        </figure>
      </div>
    </PaperSection>
  );
}
