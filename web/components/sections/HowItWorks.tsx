import {
  CHECK_WORD,
  HOW_H2,
  HOW_KICKER,
  HOW_LEAD,
  HOW_NUMBER,
  HOW_PATH,
  HOW_TRADES,
  QUOTE_KICKER,
  type WeighedTrade,
} from "@/content/how-it-weighs";
import { RULE_CELLS } from "@/content/rulebook";
import { HowItWorksMotion } from "./HowItWorksMotion";
import { PaperSection } from "./PaperSection";

/** A check's number as the strip and the lamps write it: 4 → "04". */
const two = (n: number) => String(n).padStart(2, "0");

/**
 * One worked trade's checks: nine lamps in a 3 x 3 grid of hairline cells, in CHECK_LABELS order, each with its
 * number, its label and its answer in words ("yes", "no", "never ran"). A lamp that lit holds a dot: ink for a check a
 * refusal passed on its way, Base Blue on a yes, ember for the check that said no; a check that never ran is an empty
 * ring with no dot, so its shape says so as well as its word. Then the line that says what the checks came to and what
 * the page does not claim, with the way to the Decision's raw record.
 */
function Panel({ trade, i }: { trade: WeighedTrade; i: number }) {
  return (
    <div data-hw-panel={i} data-hw-show={i} data-decision={trade.n} data-verdict={trade.verdict.word === "Allowed" ? "yes" : "no"} className="hw-panel">
      <ol className="hw-checks" data-lit={trade.lit}>
        {trade.checks.map((c, k) => (
          <li key={c.label} data-c={c.state}>
            <span aria-hidden="true" className="hw-lamp">
              {c.state === "skip" ? null : <span data-lamp-dot="" className="hw-dot" />}
            </span>
            <span className="min-w-0">
              <span className="hw-l">
                <span aria-hidden="true" className="hw-n">
                  {two(k + 1)}
                </span>
                {c.label}
              </span>
              <span className="hw-st">
                <span className="sr-only">: </span>
                {CHECK_WORD[c.state]}
              </span>
            </span>
          </li>
        ))}
      </ol>
      <p data-hw-note="" className="hw-note">
        {trade.note}{" "}
        <a href={`${trade.href}#check-it-yourself`} className="tap">
          See the raw record<span aria-hidden="true"> →</span>
        </a>
      </p>
    </div>
  );
}

/**
 * Claude's words for one trade, as its transaction carries them: the kicker, the words as a text node (never markup),
 * and the line under them. The yes's card is the landing's one copy of Claude's reason for its first allowed trade
 * (paper redesign, PLAN section 3, "HeroReason → #how quote"), so it carries [data-hero-reason].
 */
function Quote({ trade, i }: { trade: WeighedTrade; i: number }) {
  return (
    <figure
      data-hw-quote={i}
      data-hw-show={i}
      data-hero-reason={trade.verdict.word === "Allowed" ? "" : undefined}
      className="hw-quote ps-push"
      data-reveal=""
    >
      <figcaption className="hw-quote-k">{QUOTE_KICKER}</figcaption>
      <blockquote>{`“${trade.quote.text}”`}</blockquote>
      {trade.quote.gloss === null ? null : <p className="hw-quote-g">{trade.quote.gloss}</p>}
    </figure>
  );
}

/**
 * 04 #how, how the vault weighs one trade (paper redesign, PLAN section 2, "04 #how"; Night Hall amendment 1, section 4
 * L5, kept), on the second layer's skeleton. On the left, the H2, the lede that glosses the mandate where the page first
 * names it, and Claude's words for the trade on show, at the column's foot so both columns end together. On the right,
 * the record's own pair, Decision 3 on Thanksgiving night and Decision 4 the next morning, behind a two-way toggle, and
 * the nine checks of the one on show. Under both, "The mandate, check by check": eight cells, each limit tagged with the
 * check that enforces it.
 *
 * The toggle is two radios, both trades are in the static HTML, and CSS alone shows the chosen one's checks and words
 * ([data-hw-show], ./section-css.ts): it works with no script. The one island, HowItWorksMotion, lights the lamps once
 * when they are first seen, and again on each pick. Every word and number comes from content/how-it-weighs.ts and
 * content/rulebook.ts; the full rulebook and the nineteen refusals are /docs's (PLAN section 3).
 */
export function HowItWorks() {
  return (
    <PaperSection id="how" n={HOW_NUMBER} kicker={HOW_KICKER} path={HOW_PATH}>
      <div className="ps-grid hw-grid">
        <div className="ps-text">
          <h2 id="how-title" className="ps-h2" data-reveal="">
            {HOW_H2.lead} <span data-tone="no">{HOW_H2.no}</span>
          </h2>
          <p className="ps-lede" data-reveal="">
            {HOW_LEAD}
          </p>
          {HOW_TRADES.map((t, i) => (
            <Quote key={t.n} trade={t} i={i} />
          ))}
        </div>
        <figure data-hw="" className="hw-fig">
          <fieldset className="hw-toggle">
            <legend className="sr-only">Which trade to weigh</legend>
            {HOW_TRADES.map((t, i) => (
              <label key={t.n} className="hw-opt">
                <input type="radio" name="hw-trade" value={t.n} data-hw-pick={i} defaultChecked={i === 0} className="sr-only" />
                {/* A screen reader hears the Decision's number in words; the eye reads it as "№ 3". */}
                <span className="sr-only">{`${t.pick} (Decision ${t.n})`}</span>
                <span aria-hidden="true">
                  {t.pick}
                  <span className="hw-opt-n">{`№ ${t.n}`}</span>
                </span>
              </label>
            ))}
          </fieldset>
          {HOW_TRADES.map((t, i) => (
            <Panel key={t.n} trade={t} i={i} />
          ))}
          <HowItWorksMotion />
        </figure>
      </div>
      <div className="hw-rules" data-reveal="">
        <p id="how-rules-k" className="hw-rules-k">
          The mandate, check by check
        </p>
        <dl aria-labelledby="how-rules-k" data-rule-cells="">
          {RULE_CELLS.map((c) => (
            <div key={`${c.check ?? "rulebook"}-${c.value}`} data-check={c.check ?? undefined}>
              <dt>
                <span className="hw-rc" data-none={c.check === null ? "" : undefined}>
                  {c.check === null ? "The rulebook" : `Check ${two(c.check)}`}
                </span>{" "}
                {c.href ? (
                  <a href={c.href} className="tap">
                    {c.text}
                  </a>
                ) : (
                  c.text
                )}
              </dt>
              <dd>{c.value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </PaperSection>
  );
}
