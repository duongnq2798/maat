import type { ReactNode } from "react";
import { Ruler } from "@/components/instrument/Ruler";
import { EvidenceChip } from "@/components/ui/EvidenceChip";
import { LiveStrip } from "@/components/live/LiveStrip";
import { HERO_AUDIENCE, HERO_DEFINITION, HERO_PLAIN, heroCtas, TRY_LINK } from "@/content/hero";
import { DECISIONS } from "@/content/weighbook";
import { SITE } from "@/lib/site";
import { HallArt, HallGlow } from "./HallArt";
import { HeroCard, type TabId } from "./HeroCard";
import { HeroReason } from "./HeroReason";
import { Weighbook } from "./Weighbook";
import { WeighbookLive } from "./WeighbookLive";

/**
 * The engine card's evidence chips, one per face (story plan of 2026-12-03, P0-6): rendered here, on the server, and
 * handed to the client HeroCard, so the landing's script carries neither the chip nor the key's words.
 */
export const HERO_EVIDENCE: Readonly<Record<TabId, ReactNode>> = {
  mainnet: <EvidenceChip surface="hero-mainnet" />,
  fork: <EvidenceChip surface="hero-fork" />,
};

/** The CTAs' looks, in order: the first solid, the second outlined. */
const CTA_LOOK = ["pill-dark", "pill-line"] as const;

/**
 * The landing's first screen (spec 2026-11-27, landing "explain in 10 seconds", section 1, reordered by spec
 * 2026-11-30, landing "brief the agent first"): under the tick ruler, the H1, then what Maat is in one sentence, who it
 * is for (linked to the builders' section), and both CTAs, "Brief the agent" and the film (52 px and stacked on phones,
 * 44 px in a row from sm), so a phone's first screen says how to start. Then the one live line, "Right now, a buy would
 * be: ...", the three steps of every trade, each linked to How it works, and two text links, the simulator and the
 * tests, which end the left column. On the right, the engine card on its mainnet face holds the vault's
 * latest Decision, dated. Under both columns, from sm, one full-width row
 * quotes Claude's own reason for the first trade the vault allowed (HeroReason); below sm that row shows in How it works
 * instead (cold read of 2026-11-28, gap 6).
 *
 * Since 2026-11-28 (landing "a calmer first screen", section 1) the spec plate closes the "On the record" block right
 * under the hero (SpecPlate), so the left column ends on its own links (the CTAs and the link to the tests then, the two
 * text links since 2026-11-30), with more air between its parts.
 * Since 2026-11-30 (WOW plan V1) the live window opens on the Weighing, so from xl the hero's top padding is 24 px, not
 * 40, and both CTAs stay in the 1440x900 first screen.
 *
 * Since 2026-12-02 (plan "First glance", PR C) the Weighbook, four ruled rows of what the agent and the vault have done
 * in public, follows the CTAs and replaces the three steps (How it works keeps them). On a phone it comes right under
 * the CTAs, which sit side by side where both fit, so its rounds line and row 2's counts and lamp are in the 390x844
 * first screen; the live strip and the engine card follow. From xl it heads the right column, all four rows in the
 * 1440x900 first screen beside the H1, the CTAs and the live strip, and the engine card sits under it. The grid's
 * second row is flexible, so a Weighbook taller than the H1's block never pushes the live strip down; from xl the quote
 * of Claude's reason fills the left column beside the engine card.
 *
 * Since 2026-12-02 (first-glance plan, PR B) the engine card stands alone: the agent's round note that sat
 * under it was the build's copy of one round, days old by the time a judge read it, and /now reads the newest round live.
 *
 * Since 2026-12-03 (the Night Hall, spec section 2.3) the landing is night and the hall stands behind the hero.
 * HallArt (an arch, a floor under the live strip's block, and a faint grid in place of the light tick ruler, which
 * night hides) and HallGlow (a neutral glow behind the live strip's Balance) are the grid's first two children. Both
 * are aria-hidden and absolutely placed in the grid's own areas behind the content, so the order and every pin above
 * hold, and nothing moves. The H1's accent is pass-lit (section 2.4).
 */
export function Hero() {
  return (
    <header id="top" className="relative overflow-hidden">
      <Ruler className="absolute inset-x-0 top-0" />
      <div className="wrap relative isolate grid grid-cols-1 items-start gap-y-2 pb-16 pt-8 sm:gap-y-5 sm:pb-24 sm:pt-10 xl:grid-cols-[minmax(0,1fr)_560px] xl:grid-rows-[auto_1fr_auto] xl:gap-x-12 xl:pt-6">
        <HallArt />
        <HallGlow />
        <div className="flex min-w-0 flex-col gap-2.5 sm:gap-5 xl:col-start-1 xl:row-start-1">
          <h1 className="m-0 text-[clamp(44px,5.4vw,78px)] font-semibold leading-[0.96] tracking-[-0.055em] [text-wrap:balance]">
            The AI agent that knows <span className="text-pass-lit">when not to trade.</span>
          </h1>
          <p data-hero-definition="" className="lead max-w-[34em] text-[17px] leading-[1.35] text-ink-body [text-wrap:balance] sm:text-[19px] sm:leading-[1.55]">
            {HERO_DEFINITION}
          </p>
          {/* Ruling R4 of the story plan of 2026-12-03: the definition again in plain words. Below sm the hero sets its
              type and gaps a little tighter, so the Weighbook's row 2 still ends in a 390x844 first screen (e2e/weighbook.spec.ts);
              the two paragraphs wrap balanced, so no line runs to the edge and a platform that sets the type a hair wider
              never adds a line. The top padding stays the hall's (HallArt reaches it for the crown's rise). */}
          <p data-hero-plain="" className="-mt-1.5 max-w-[34em] text-[14px] leading-[1.35] text-ink-body [text-wrap:balance] sm:-mt-2 sm:text-[15px] sm:leading-normal">
            {HERO_PLAIN}
          </p>
          <p data-hero-audience="" className="-mt-1.5 max-w-[34em] text-[14px] leading-[1.4] text-ink-2 sm:-mt-2 sm:text-[15px] sm:leading-normal">
            {HERO_AUDIENCE.before}
            <a href={HERO_AUDIENCE.href} className="tap font-medium">
              {HERO_AUDIENCE.link}
            </a>
            {HERO_AUDIENCE.after}
          </p>
          {/* Side by side wherever both fit (a 390 px phone included), each growing to fill the row; stacked, full
              width, where they do not (360 px). */}
          <div className="flex flex-wrap gap-3">
            {heroCtas().map((cta, i) => (
              <a
                key={cta.href}
                data-hero-cta=""
                className={`${CTA_LOOK[i]} min-h-12 grow justify-center px-4 sm:min-h-11 sm:grow-0 sm:px-[22px]`}
                href={cta.href}
              >
                {cta.label}
                {cta.arrow ? <span aria-hidden="true">{cta.arrow}</span> : null}
              </a>
            ))}
          </div>
        </div>
        <Weighbook
          className="xl:col-start-2 xl:row-span-2 xl:row-start-1"
          lamp={<WeighbookLive recorded={DECISIONS.total} />}
        />
        <div className="flex min-w-0 flex-col gap-4 sm:gap-5 xl:col-start-1 xl:row-start-2">
          <LiveStrip />
          {/* 24 px between the rows when they wrap, so each link keeps its whole 44 px tap area. The quickstart runs the
              tests offline, touching no chain, so the link says so, in the footer's words. */}
          <div className="flex flex-wrap gap-6 text-[15px] font-medium">
            <a href={TRY_LINK.href} className="tap">
              {TRY_LINK.label}
              <span aria-hidden="true">{` ${TRY_LINK.arrow}`}</span>
            </a>
            <a href={SITE.quickstartUrl} className="tap">
              Run the tests in 5 minutes
              <span aria-hidden="true"> →</span>
            </a>
          </div>
        </div>
        <div className="mt-5 flex min-w-0 flex-col gap-4 xl:col-start-2 xl:row-start-3 xl:mt-0">
          <HeroCard evidence={HERO_EVIDENCE} />
        </div>
        <HeroReason className="mt-5 max-sm:hidden xl:col-span-1 xl:col-start-1 xl:row-start-3 xl:mt-0" />
      </div>
    </header>
  );
}
