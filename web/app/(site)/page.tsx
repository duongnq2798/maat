import { ThumbBar } from "@/components/instrument/ThumbBar";
import { Film } from "@/components/sections/Film";
import { Hero } from "@/components/sections/Hero";
import { HowItWorks } from "@/components/sections/HowItWorks";
import { LandingFooter } from "@/components/sections/LandingFooter";
import { Looks } from "@/components/sections/Looks";
import { Nav } from "@/components/sections/Nav";
import { RecordSection } from "@/components/sections/Record";
import { PaperRehearsal } from "@/components/sections/PaperRehearsal";
import { YourTurn } from "@/components/sections/YourTurn";
import { ASK_OPEN } from "@/content/ask-open";
import { ASK_CTA, OLD_ANCHORS_SCRIPT, THUMB_TRY } from "@/content/hero";

// The landing reads nothing from Base: since the paper redesign (PLAN sections 2 and 3) the first screen is the record
// itself, server-rendered and never read live. The live strip moved to /now, the engine card to /proof, the announcement
// bar's facts to the hero's fine print, and the rulebook, whose cap line was the landing's last read of the vault, to
// /docs (PLAN PR 5), with the nineteen refusals.
//
// The final order (PLAN section 2, PR 7): the hero, then six numbered sections on paper: 01 #record, the vault's
// recorded answers, folding in the treasury loop's heading (ruling R1); 02 #film; 03 #looks, the agent's journal; 04
// #how, the nine checks worked on the record's own pair, with the mandate summed up check by check; 05 #rehearsal; and 06
// #ask, the visitor's turn. Since amendment 2 (ruling M1) the landing is white paper only; night stays for /ledger's hall
// band. What left the landing has a home of its own (PLAN section 3): the simulator is /try, the problem cards are on
// /gap-index, the builders' section is the docs' agent checklist, the rulebook /docs/concepts/mandate#rulebook and the
// refusals /docs/concepts/refusal-codes. The old anchors of those sections lead there (OLD_ANCHORS_SCRIPT). The paper
// card's 4 px Base Blue rule tops the page (PLAN section 1).
export default function Page() {
  return (
    <>
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      {/* Before the page paints: a link to a section that left the landing goes on to its new home. */}
      <script dangerouslySetInnerHTML={{ __html: OLD_ANCHORS_SCRIPT }} />
      <div aria-hidden="true" data-paper-rule="" className="h-1 bg-accent" />
      <Nav />
      <main id="main" tabIndex={-1} className="outline-none">
        <Hero />
        <RecordSection />
        <Film />
        <Looks />
        <HowItWorks />
        <PaperRehearsal />
        <YourTurn />
      </main>
      <LandingFooter />
      {/* The bar links /ask in the hero's first CTA's words, unless the owner's switch keeps /ask closed: then the simulator. */}
      <ThumbBar {...(ASK_OPEN ? { label: ASK_CTA.label, arrow: ASK_CTA.arrow } : THUMB_TRY)} />
    </>
  );
}
