import { Simulator } from "@/components/Simulator";
import { DataBadge } from "@/components/ui/DataBadge";
import { EvidenceChip } from "@/components/ui/EvidenceChip";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { isoOfDay, WINDOW } from "@/content/calendar";
import { FACTS } from "@/content/facts";
import { tickerCompany } from "@/content/b20-nav";
import { andList, clockLabel, dayLabel, formatInt, pctText } from "@/content/format";
import { FEED_AGE_TOKEN, SIM_MAX_WEIGHT_BPS } from "@/content/simulator";
import { repoFileUrl } from "@/lib/site";

/**
 * The simulator section, #try: its own page, /try, since the paper redesign (PLAN section 3 and PR 7), where its title is
 * the page's h1. 06 #ask on the landing links it for a visitor with no wallet.
 */
export function TryIt() {
  const { holidays, earlyCloses } = FACTS.calendar.value;
  const lastListed = isoOfDay(WINDOW.last);
  const session = FACTS.nyseSessionMin.value;
  const premiums = FACTS.premiumsBps.value;
  const unmeasured = andList(FACTS.basket.value.filter((t) => t !== FEED_AGE_TOKEN));
  // The notes that give a value of the fork test, its block, feed age, premiums and starting balance, carry its badge
  // (spec 2026-11-27, landing "explain in 10 seconds", section 3), as the simulator's own fork rows do.
  const notes: readonly { title: string; body: string; fork?: true }[] = [
    {
      title: "Simulated",
      // A count and an end date: the full list repeats day labels across two years ("Thanksgiving on Thu 26 Nov").
      body: `The market session (NYSE ${clockLabel(session.open)}–${clockLabel(session.close)} ET, weekends, and the ${holidays.length} holidays and ${earlyCloses.length} early closes the calendar lists, up to ${dayLabel(lastListed)} ${lastListed.slice(0, 4)}), the token list, the per-trade and daily caps, the weight, capped at ${pctText(SIM_MAX_WEIGHT_BPS)} as on the live vault, and the vault's USDC balance.`,
    },
    {
      title: "Fixed at fork values",
      fork: true,
      body: `Measured on Base at block ${formatInt(FACTS.forkBlock.value)}: token not paused, transfer path authorized, an official price for ${FEED_AGE_TOKEN} ${FACTS.feedAgeSec.value} s old (the ${unmeasured} prices are assumed fresh), no stock split, and a gap between the trading price and the official price of ${andList(
        FACTS.basket.value.map((t) => `${pctText(premiums[t])} for ${tickerCompany(t)}`),
      )}.`,
    },
    {
      title: "Starting point",
      fork: true,
      body: `Each day starts with $${FACTS.forkVaultUsd.value} USDC and no stock, as the fork vault did. Holdings are valued at cost; the vault values them at the official price (Chainlink).`,
    },
  ];

  return (
    // The page's one section, so it ends on a shorter padding and the footer's own (spec 2026-11-27 section 4: no empty
    // band above "Watch it say no.").
    <section id="try" aria-labelledby="try-title" className="border-b border-line bg-surface-soft">
      <div className="wrap flex flex-col gap-12 pt-12 pb-16 sm:pt-16 md:pt-20">
        <SectionHeading
          id="try-title"
          level={1}
          layout="split"
          title="Try to make it say no."
          // The evidence key's chip (story plan of 2026-12-03, P0-6) heads the lead, on a line of its own: nothing here is
          // sent to Base.
          lead={
            <>
              <EvidenceChip surface="try" />
              <br />
              {`A simulation of the default mandate, with the live vault's ${pctText(SIM_MAX_WEIGHT_BPS)} cap per stock, running in your browser. Pick a stock, an amount and a moment. The contract is the source of truth.`}
            </>
          }
        />
        {/* From lg one grid holds the simulator's two cards and the notes: the notes sit under the controls, beside the
            taller result, so the two columns end together instead of leaving a blank band under the controls. */}
        <div data-try-layout="" className="flex flex-col gap-12 lg:grid lg:grid-cols-2 lg:grid-rows-[auto_1fr] lg:items-start lg:gap-6">
          <Simulator />
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,260px),1fr))] gap-x-10 gap-y-5 text-sm leading-relaxed text-ink-2 lg:col-start-1 lg:row-start-2 lg:grid-cols-1 lg:gap-y-6 lg:pt-4 lg:text-[15px]">
            {notes.map((n) => (
              <p key={n.title} data-try-note={n.title} className="m-0">
                <strong className="font-medium text-ink">{n.title}.</strong>{" "}
                {n.fork ? (
                  <>
                    <DataBadge kind="fork" className="align-[1px]" />{" "}
                  </>
                ) : null}
                {n.body}
              </p>
            ))}
            {/* Medium weight: inside ink-2 text the accent colour alone does not set a link apart (axe link-in-text-block). */}
            <p className="m-0">
              <strong className="font-medium text-ink">Source of truth.</strong> The contracts decide, not this page. Read{" "}
              <a className="font-medium" href={repoFileUrl("contracts/src/MarketCalendar.sol")}>MarketCalendar.sol</a> and{" "}
              <a className="font-medium" href={repoFileUrl("contracts/src/MandateVault.sol")}>MandateVault.sol</a>.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
