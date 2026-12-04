import { HERO_SUB_PARTS, heroCtas } from "@/content/hero";
import { SITE } from "@/lib/site";
import { HERO_CSS } from "./hero-css";
import { STAGE_MOTION, STAGE_PAIR } from "@/content/hero-stage";
import { HeroStage } from "./HeroStage";
import { HeroStageMotion } from "./HeroStageMotion";
import { RecordTape } from "./RecordTape";

/** The CTAs' looks, in order: the first solid Base Blue, the second outlined. */
const CTA_LOOK = ["hero-btn hero-btn-primary", "hero-btn hero-btn-quiet"] as const;

/** The H1 in its four set lines (L1: its words never change). Each line is one unbroken row, so no width leaves a word alone. */
const H1_LINES = ["The AI agent", "that knows"] as const;
const H1_ACCENT = ["when not", "to trade."] as const;

/**
 * The landing's first screen (paper redesign, PLAN sections 1 and 2; amendment 2, rulings M3, M4 and M6): the owner's
 * paper post card brought to life. On the left, the H1 (its words unchanged, L1), the subline (HERO_SUB, the plain line
 * without its prefix), both CTAs and the fine print, whose first sentence is SITE.footerLine, on the first screen at every
 * width. On the right, the stage (HeroStage): Maat's scale weighing the record, posed on Decision 3. Under both, the tape
 * of every recorded Decision (RecordTape). The one island, HeroStageMotion, replays the pair and weighs a pick.
 *
 * One focal point: the definition, the audience, the evidence key, the finding's niches and time bar, the Weighbook,
 * the live strip and the engine card left the first screen (PLAN section 3). The engine card and the key now head /proof,
 * the Weighbook was already there, and the live strip reads Base on /now.
 *
 * From 961 px the two columns end together: the text column is a flex column that puts the H1 at its top and the
 * subline, the CTAs and the fine print at its foot, level with the stage's last line (e2e/hero-columns.spec.ts). The H1
 * is sized in container units of that column, so "The AI agent" always fits it. At 960 px and below one column: the H1,
 * the subline, the CTAs (hidden below 641 px, where the ThumbBar carries the first), the fine print, then the stage. The
 * DOM follows that order, so a screen reader and the Tab key meet the parts as a phone shows them.
 */
export function Hero() {
  const [before, yes, or, no, after] = HERO_SUB_PARTS;
  return (
    <header id="top" className="hero-paper">
      {/* The hero's own rules (./hero-css.ts), hoisted into the landing's <head>: no other page downloads them. */}
      <style href="hero-paper" precedence="default">
        {HERO_CSS}
      </style>
      <div className="hero frame">
        <div className="hero-text">
          <h1 data-h1="" className="hero-h1">
            {H1_LINES.map((l) => (
              <span key={l} className="ln">
                {l}{" "}
              </span>
            ))}
            <span className="text-accent">
              {H1_ACCENT.map((l, i) => (
                <span key={l} className="ln">
                  {l}
                  {i < H1_ACCENT.length - 1 ? " " : ""}
                </span>
              ))}
            </span>
          </h1>
          <div className="hero-act">
            <p data-hero-sub="" className="hero-sub">
              {before}
              <span className="font-semibold text-accent">{yes}</span>
              {or}
              <span className="font-semibold text-refuse">{no}</span>
              {after}
            </p>
            <div className="hero-ctas">
              {heroCtas().map((cta, i) => (
                <a key={cta.href} data-hero-cta="" className={CTA_LOOK[i]} href={cta.href}>
                  {cta.label}
                  {cta.arrow ? <span aria-hidden="true">{` ${cta.arrow}`}</span> : null}
                </a>
              ))}
            </div>
            <p data-fine="" className="hero-fine">
              {SITE.footerLine} <span className="hero-fine-x">Unaudited, small on purpose.</span>
            </p>
          </div>
        </div>
        <HeroStage />
      </div>
      <RecordTape />
      <HeroStageMotion rows={STAGE_MOTION} pair={STAGE_PAIR} />
    </header>
  );
}
