import { Ruler } from "@/components/instrument/Ruler";
import { LiveStrip } from "@/components/live/LiveStrip";
import { HERO_AUDIENCE, HERO_DEFINITION, HERO_STEPS, heroCtas, TRY_LINK } from "@/content/hero";
import { SITE } from "@/lib/site";
import { HeroCard } from "./HeroCard";
import { HeroReason } from "./HeroReason";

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
 * Since 2026-12-02 (first-glance plan, PR B) the card stands alone in the right column: the agent's round note that sat
 * under it was the build's copy of one round, days old by the time a judge read it, and /now reads the newest round live.
 */
export function Hero() {
  return (
    <header id="top" className="relative overflow-hidden">
      <Ruler className="absolute inset-x-0 top-0" />
      <div className="wrap relative grid grid-cols-[repeat(auto-fit,minmax(min(100%,440px),1fr))] items-start gap-10 pb-16 pt-8 sm:pb-24 sm:pt-10 md:gap-14 xl:pt-6 xl:grid-cols-[minmax(0,1fr)_560px] xl:gap-12">
        <div className="flex min-w-0 flex-col gap-4 sm:gap-5">
          <h1 className="m-0 text-[clamp(44px,5.4vw,78px)] font-semibold leading-[0.96] tracking-[-0.055em] [text-wrap:balance]">
            The AI agent that knows <span className="text-accent">when not to trade.</span>
          </h1>
          <p data-hero-definition="" className="lead max-w-[34em] text-[17px] leading-[1.55] text-ink-body sm:text-[19px]">
            {HERO_DEFINITION}
          </p>
          <p data-hero-audience="" className="-mt-2 max-w-[34em] text-[15px] leading-normal text-ink-2">
            {HERO_AUDIENCE.before}
            <a href={HERO_AUDIENCE.href} className="tap font-medium">
              {HERO_AUDIENCE.link}
            </a>
            {HERO_AUDIENCE.after}
          </p>
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            {heroCtas().map((cta, i) => (
              <a key={cta.href} data-hero-cta="" className={`${CTA_LOOK[i]} min-h-[52px] justify-center sm:min-h-11`} href={cta.href}>
                {cta.label}
                {cta.arrow ? <span aria-hidden="true">{cta.arrow}</span> : null}
              </a>
            ))}
          </div>
          <LiveStrip />
          <ol
            data-hero-steps=""
            aria-label="How a trade is weighed"
            className="m-0 grid list-none grid-cols-3 gap-3 border-t border-line p-0 [text-wrap:balance]"
          >
            {HERO_STEPS.map((step, i) => (
              <li key={step} className="min-w-0">
                <a
                  href="#how"
                  className="flex min-h-11 flex-col gap-1 pt-3 text-[14px] font-medium leading-[1.35] text-ink hover:text-accent sm:text-[15px]"
                >
                  <span aria-hidden="true" className="font-mono text-[11px] font-semibold text-accent">
                    {i + 1}
                  </span>
                  {step}
                </a>
              </li>
            ))}
          </ol>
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
        <div className="flex min-w-0 flex-col gap-4">
          <HeroCard />
        </div>
        <HeroReason className="max-sm:hidden" />
      </div>
    </header>
  );
}
