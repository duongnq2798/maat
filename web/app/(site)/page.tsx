import { ThumbBar } from "@/components/instrument/ThumbBar";
import { AgentBuilders } from "@/components/sections/AgentBuilders";
import { Film } from "@/components/sections/Film";
import { Footer } from "@/components/sections/Footer";
import { Hero } from "@/components/sections/Hero";
import { HowItWorks } from "@/components/sections/HowItWorks";
import { Looks } from "@/components/sections/Looks";
import { Mandate } from "@/components/sections/Mandate";
import { Nav } from "@/components/sections/Nav";
import { SigilWall } from "@/components/sections/SigilWall";
import { Problem } from "@/components/sections/Problem";
import { Refusals } from "@/components/sections/Refusals";
import { Rehearsal } from "@/components/sections/Rehearsal";
import { TreasuryLoop } from "@/components/sections/TreasuryLoop";
import { TryIt } from "@/components/sections/TryIt";
import { VaultDecisionsProvider } from "@/components/sections/VaultDecisions";
import { ASK_OPEN } from "@/content/ask-open";
import { ASK_CTA, THUMB_TRY } from "@/content/hero";

// The landing reads Base once, after it has hydrated: VaultDecisionsProvider reads the mainnet vault's Decisions with
// /ledger's loader, for the wall's newer row and the cap's reading. Since the paper redesign (PLAN sections 2 and 3) the
// first screen is the record itself, server-rendered and never read live: the live strip moved to /now, the engine card
// to /proof, and the announcement bar's facts to the hero's fine print.
//
// The order explains before it proves (spec 2026-11-27, landing "explain in 10 seconds", section 3): what Maat is, then
// (since spec 2026-11-28, landing "a calmer first screen", section 2, a wall of marks since spec 2026-12-03) the vault's recorded answers, the
// film, why it matters, how it works and who can reuse it, then the simulator and the reference (the refusals, the
// mandate, the treasury loop). The stack it is built on closes the treasury loop's section, the last above the footer
// (redesign "One balance", Q8). The fork test's ledger is on /ledger, under the mainnet one.
//
// Since the Night Hall's amendment 1 (spec 2026-12-03, section 1) the landing is white paper with one night band:
// SigilWall's own <section id="record"> carries [data-world="night"], inside which app/globals.css remaps the light
// tokens. Everything else here, the Nav and the ThumbBar included, stays on the light tokens, and the layout's white
// theme colour applies. The paper card's 4 px Base Blue rule tops the page (PLAN section 1).
export default function Page() {
  return (
    <VaultDecisionsProvider>
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <div aria-hidden="true" data-paper-rule="" className="h-1 bg-accent" />
      <Nav />
      <main id="main" tabIndex={-1} className="outline-none">
        <Hero />
        <SigilWall />
        <Film />
        <Looks />
        <Problem />
        <HowItWorks />
        <Rehearsal />
        <AgentBuilders />
        <TryIt />
        <Refusals />
        <Mandate />
        <TreasuryLoop />
      </main>
      <Footer onLanding />
      {/* The bar links /ask in the hero's first CTA's words, unless the owner's switch keeps /ask closed: then the simulator. */}
      <ThumbBar
        {...(ASK_OPEN
          ? { label: ASK_CTA.label, arrow: ASK_CTA.arrow }
          : THUMB_TRY)}
      />
    </VaultDecisionsProvider>
  );
}
