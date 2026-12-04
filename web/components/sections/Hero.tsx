import type { ReactNode } from "react";
import { Ruler } from "@/components/instrument/Ruler";
import { EvidenceChip } from "@/components/ui/EvidenceChip";
import { LiveStrip } from "@/components/live/LiveStrip";
import { HERO_AUDIENCE, HERO_DEFINITION, HERO_KEY_LEAD, HERO_PLAIN, heroCtas, TRY_LINK } from "@/content/hero";
import { HERO_AS_OF } from "@/content/hero-as-of";
import { DECISIONS } from "@/content/weighbook";
import { SITE } from "@/lib/site";
import { HeroCard, type TabId } from "./HeroCard";
import { HeroFinding } from "./HeroFinding";
import { HeroReason } from "./HeroReason";
import { REHEARSAL_DOWN } from "./Rehearsal";
import { Weighbook, type WeighbookDown } from "./Weighbook";
import { WeighbookLive } from "./WeighbookLive";

/**
 * The engine card's evidence chips, one per face (story plan of 2026-12-03, P0-6): rendered here, on the server, and
 * handed to the client HeroCard, so the landing's script carries neither the chip nor the key's words.
 */
export const HERO_EVIDENCE: Readonly<Record<TabId, ReactNode>> = {
  mainnet: <EvidenceChip surface="hero-mainnet" />,
  fork: <EvidenceChip surface="hero-fork" />,
};

/**
 * Each of the hero's two rows is its own grid: one column below xl, two from xl (the left flexible, the right 560 px).
 * Two grids, so each has one flexible row (the first's row 6, the second's row 2): a column taller than its neighbour
 * grows that row alone and never spreads the other column's lines apart, and the second row starts under the taller
 * column of the first.
 */
const ROW = "grid grid-cols-1 items-start xl:grid-cols-[minmax(0,1fr)_560px] xl:gap-x-12";

/** The CTAs' looks, in order: the first solid, the second outlined. */
const CTA_LOOK = ["pill-dark", "pill-line"] as const;

/**
 * The Weighbook rows' "↓" links on the landing, each to the chart that shows its count (amendment 1, section 4 L1):
 * row 1 to the looks by day (N7), row 2 to the wall of marks, rows 3 and 4 to the rehearsal's sieve (N9). No link here
 * points at a section the page does not hold (test/hero-finding.test.tsx checks each target against the landing).
 */
export const WEIGHBOOK_DOWN: WeighbookDown = {
  rounds: { href: "#looks", label: "Looks by day" },
  decisions: { href: "#record", label: "On the record" },
  ...REHEARSAL_DOWN,
};

/**
 * The evidence key (story plan of 2026-12-03, P0-6; amendment 1, section 4 L1, item 6): one line on what the chips
 * mean, the two kinds the hero's figures carry, each in its own chip with its gloss, and under them the line that dates
 * the page's recorded figures, in the ledger voice.
 */
function HeroKey({ className }: { className: string }) {
  return (
    <div data-hero-key="" className={`min-w-0 ${className}`}>
      <p className="m-0 text-[14px] leading-[1.4] text-ink-body">{HERO_KEY_LEAD}</p>
      <ul className="m-0 mt-2 flex list-none flex-wrap gap-2 p-0">
        <li className="flex">
          <EvidenceChip surface="hero-key-real" />
        </li>
        <li className="flex">
          <EvidenceChip surface="hero-key-rehearsal" />
        </li>
      </ul>
      <p data-hero-as-of="" className="m-0 mt-2.5 max-w-[46em] font-mono text-[12px] leading-[1.45] text-ink-2 [text-wrap:balance]">
        {HERO_AS_OF}
      </p>
    </div>
  );
}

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
 * Since the Night Hall's amendment 1 (spec 2026-12-03, ruling A3, section 4 L1) the hero holds the finding. From xl its
 * first row is the H1, the definition, the plain line, the audience, both CTAs and the evidence key on the left, and
 * the finding (HeroFinding: Decisions 3 and 4, chart C2) on the right, all in the 1440x900 first screen. Its second row
 * is the live strip and its text links on the left and the Weighbook on the right, then the quote of Claude's reason and
 * the engine card. Below xl the order is the H1, the plain line, the finding, the definition, the audience, the CTAs,
 * the key, the Weighbook, the live strip and its links, the engine card and the quote, so a phone's first screen holds
 * the finding's sentence, both marks and both verdicts, and the ThumbBar carries "Brief the agent" until the CTAs come
 * into view (components/instrument/ThumbBar.tsx). The DOM follows the phone's order, so a screen reader and the Tab key
 * meet the parts in the same order at every width; from xl each row's grid places them (ROW).
 *
 * Since 2026-12-04 (owner's report of a white gap at 1860 px) the second row's two columns end together from xl: the
 * left holds the live strip, its text links and the quote of Claude's reason, stacked so the quote reads at the
 * column's full width; the right holds the Weighbook. The engine card is the hero's last row, the width of both columns
 * (its latest Decision and verdict on the left, the recent list or the nine checks beside them), so a card that grows
 * as the live read lands never opens a band beside it. e2e/hero-columns.spec.ts holds the two columns' bottoms within
 * 24 px at 1280, 1440 and 1920 px.
 */
export function Hero() {
  return (
    <header id="top" className="relative overflow-hidden">
      <Ruler className="absolute inset-x-0 top-0" />
      <div className="wrap relative pb-16 pt-8 sm:pb-24 sm:pt-10 xl:pt-6">
        <div data-hero-row="first" className={`${ROW} xl:grid-rows-[repeat(5,auto)_1fr]`}>
          <h1 className="m-0 text-[clamp(44px,5.4vw,78px)] font-semibold leading-[0.96] tracking-[-0.055em] [text-wrap:balance] xl:col-start-1 xl:row-start-1">
            The AI agent that knows <span className="text-accent">when not to trade.</span>
          </h1>
          {/* Ruling R4 of the story plan of 2026-12-03: the definition again in plain words. On a phone it comes right
            under the H1, before the finding (amendment 1, A3); from xl it sits under the definition. */}
          <p
            data-hero-plain=""
            className="mt-2.5 max-w-[34em] text-[14px] leading-[1.35] text-ink-body [text-wrap:balance] sm:mt-3 sm:text-[15px] sm:leading-normal xl:col-start-1 xl:row-start-3 xl:mt-3"
          >
            {HERO_PLAIN}
          </p>
          <HeroFinding className="mt-7 sm:mt-9 xl:col-start-2 xl:row-span-6 xl:row-start-1 xl:mt-1.5" />
          <p
            data-hero-definition=""
            className="lead mt-8 max-w-[34em] text-[17px] leading-[1.45] text-ink-body [text-wrap:balance] sm:mt-10 sm:text-[19px] sm:leading-[1.55] xl:col-start-1 xl:row-start-2 xl:mt-5"
          >
            {HERO_DEFINITION}
          </p>
          <p
            data-hero-audience=""
            className="mt-2 max-w-[34em] text-[14px] leading-[1.4] text-ink-2 sm:mt-3 sm:text-[15px] sm:leading-normal xl:col-start-1 xl:row-start-4"
          >
            {HERO_AUDIENCE.before}
            <a href={HERO_AUDIENCE.href} className="tap font-medium">
              {HERO_AUDIENCE.link}
            </a>
            {HERO_AUDIENCE.after}
          </p>
          {/* Side by side wherever both fit (a 390 px phone included), each growing to fill the row; stacked, full
            width, where they do not (360 px). */}
          <div className="mt-5 flex flex-wrap gap-3 xl:col-start-1 xl:row-start-5">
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
          <HeroKey className="mt-6 xl:col-start-1 xl:row-start-6" />
        </div>
        <div data-hero-row="second" className={`${ROW} xl:grid-rows-[auto_1fr_auto]`}>
          <Weighbook
            className="mt-12 xl:col-start-2 xl:row-span-2 xl:row-start-1 xl:mt-10"
            lamp={<WeighbookLive recorded={DECISIONS.total} />}
            down={WEIGHBOOK_DOWN}
          />
          <div className="mt-10 flex min-w-0 flex-col gap-4 sm:gap-5 xl:col-start-1 xl:row-start-1 xl:mt-10">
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
          <div className="mt-10 flex min-w-0 flex-col gap-4 xl:col-span-2 xl:col-start-1 xl:row-start-3 xl:mt-12">
            <HeroCard evidence={HERO_EVIDENCE} />
          </div>
          <HeroReason className="mt-5 max-sm:hidden xl:col-span-1 xl:col-start-1 xl:row-start-2 xl:mt-6 xl:grid-cols-1" />
        </div>
      </div>
    </header>
  );
}
