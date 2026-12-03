import type { Viewport } from "next";
import { ThumbBar } from "@/components/instrument/ThumbBar";
import { LiveSnapshotProvider } from "@/components/live/LiveSnapshotProvider";
import { AgentBuilders } from "@/components/sections/AgentBuilders";
import { AnnouncementBar } from "@/components/sections/AnnouncementBar";
import { Film } from "@/components/sections/Film";
import { Footer } from "@/components/sections/Footer";
import { Hero } from "@/components/sections/Hero";
import { HowItWorks } from "@/components/sections/HowItWorks";
import { Mandate } from "@/components/sections/Mandate";
import { Nav } from "@/components/sections/Nav";
import { SigilWall } from "@/components/sections/SigilWall";
import { Problem } from "@/components/sections/Problem";
import { Refusals } from "@/components/sections/Refusals";
import { TreasuryLoop } from "@/components/sections/TreasuryLoop";
import { TryIt } from "@/components/sections/TryIt";
import { VaultDecisionsProvider } from "@/components/sections/VaultDecisions";
import { ASK_OPEN } from "@/content/ask-open";
import { THUMB_TRY } from "@/content/hero";

/** The night landing's ground, for the browser's own chrome (spec 2026-12-03 section 2.2). Every other page keeps the layout's white. */
export const viewport: Viewport = { themeColor: "#080B18" };

// The landing reads Base twice, each once for the whole page. LiveSnapshotProvider reads the market (spec 2026-11-23
// section 3.8): the strip, its Pause key and the ThumbBar's lamp read it. VaultDecisionsProvider reads the mainnet
// vault's Decisions with /ledger's loader once the page has hydrated: the bar and the engine card read it.
//
// The order explains before it proves (spec 2026-11-27, landing "explain in 10 seconds", section 3): what Maat is, then
// (since spec 2026-11-28, landing "a calmer first screen", section 2, a wall of marks since spec 2026-12-03) the vault's recorded answers, the
// film, why it matters, how it works and who can reuse it, then the simulator and the reference (the refusals, the
// mandate, the treasury loop). The stack it is built on closes the treasury loop's section, the last above the footer
// (redesign "One balance", Q8). The fork test's ledger is on /ledger, under the mainnet one.
//
// Since spec 2026-12-03 (the Night Hall, section 2.2) everything the landing renders sits in one night world, inside
// the two providers: app/globals.css remaps the light tokens inside [data-world="night"], so only `/` is night.
export default function Page() {
  return (
    <LiveSnapshotProvider>
      <VaultDecisionsProvider>
        <div data-world="night">
          <a href="#main" className="skip-link">
            Skip to content
          </a>
          <AnnouncementBar />
          <Nav />
          <main id="main" tabIndex={-1} className="outline-none">
            <Hero />
            <SigilWall />
            <Film />
            <Problem />
            <HowItWorks />
            <AgentBuilders />
            <TryIt />
            <Refusals />
            <Mandate />
            <TreasuryLoop />
          </main>
          <Footer onLanding />
          {/* The bar links /ask, as the hero's first CTA does, unless the owner's switch keeps /ask closed: then the simulator. */}
          <ThumbBar {...(ASK_OPEN ? {} : THUMB_TRY)} />
        </div>
      </VaultDecisionsProvider>
    </LiveSnapshotProvider>
  );
}
