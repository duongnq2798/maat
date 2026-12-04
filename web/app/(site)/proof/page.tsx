import type { Metadata } from "next";
import { Footer } from "@/components/sections/Footer";
import { Nav } from "@/components/sections/Nav";
import { ProofEngine } from "@/components/sections/ProofEngine";
import { Rehearsal, REHEARSAL_DOWN } from "@/components/sections/Rehearsal";
import { Weighbook } from "@/components/sections/Weighbook";
import { DECISIONS } from "@/content/weighbook";
import { pageOgImage } from "@/content/page-cards";
import { docsData } from "@/lib/docs/generated";
import { SITE } from "@/lib/site";
import { proofConfig } from "./config";
import { ProofApp } from "./ProofApp";
import { ProofLamp } from "./ProofLamp";
import { ProofSummary } from "./ProofSummary";

const TITLE = `Proof · ${SITE.name}`;
const DESCRIPTION =
  "How Maat counts outside briefs to its AI agent, and the counts, rebuilt from MaatInbox logs on Base by a script anyone can run.";

/** The build's deployments table: the static HTML shows the state the page settles on, before any chain read. */
const initial = proofConfig(docsData.deployments);

// A public page, indexed from the day it ships so the rule was on record before /ask opened; the nav links it once /ask is open.
export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/proof" },
  // Its own card (content/page-cards.ts), drawn at build time by app/og/proof.png/route.ts; the landing's image stays the landing's.
  openGraph: {
    type: "website",
    url: "/proof",
    siteName: SITE.name,
    title: TITLE,
    description: DESCRIPTION,
    locale: "en_US",
    images: [pageOgImage("/proof")],
  },
  twitter: {
    card: "summary_large_image",
    site: SITE.xHandle,
    creator: SITE.xHandle,
    title: TITLE,
    description: DESCRIPTION,
    images: [pageOgImage("/proof")],
  },
};

export default function ProofPage() {
  return (
    <>
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <Nav onLanding={false} />
      <main id="main" tabIndex={-1} className="outline-none">
        {/* Row 2's lamp reads the page's own count of the vault's Decision logs; the foot leaves the brief counts to the
            live count below. Rows 3 and 4 link down to the rehearsal's sieve, which this page holds above its counts. Story
            plan P1-6 puts the plain summary first after the lead, then the sieve under it. */}
        <ProofApp
          initial={initial}
          top={
            <Weighbook
              className="wb-page"
              lamp={<ProofLamp recorded={DECISIONS.total} />}
              briefs={false}
              down={REHEARSAL_DOWN}
            />
          }
          summary={<ProofSummary />}
          engine={<ProofEngine />}
          rehearsal={<Rehearsal page="proof" />}
        />
      </main>
      <Footer />
    </>
  );
}
