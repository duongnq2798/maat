import type { Metadata } from "next";
import { Footer } from "@/components/sections/Footer";
import { Nav } from "@/components/sections/Nav";
import { TryIt } from "@/components/sections/TryIt";
import { OG_IMAGE } from "@/lib/og-image";
import { SITE } from "@/lib/site";

const TRY_TITLE = `Simulator · ${SITE.name}`;
const TRY_DESCRIPTION =
  "Try to make Maat's mandate say no: pick a stock, an amount and a moment, and see which check refuses it. A simulation in your browser; nothing is sent.";

// This page has no card of its own: its link preview is the landing's image, named here because a page's openGraph
// replaces the layout's whole.
export const metadata: Metadata = {
  title: TRY_TITLE,
  description: TRY_DESCRIPTION,
  alternates: { canonical: "/try" },
  openGraph: { type: "website", url: "/try", siteName: SITE.name, title: TRY_TITLE, description: TRY_DESCRIPTION, locale: "en_US", images: [OG_IMAGE] },
  twitter: { card: "summary_large_image", site: SITE.xHandle, creator: SITE.xHandle, title: TRY_TITLE, description: TRY_DESCRIPTION, images: [OG_IMAGE] },
};

/**
 * /try, the simulator's own page since the paper redesign (PLAN section 3 and PR 7): the landing's #try section moved
 * here whole, its notes and fork badges with it, so the landing's first layer carries no Simulation next to a Real
 * figure. 06 #ask on the landing links it ("No wallet? Try the simulator"), the landing's footer lists it, and the
 * landing sends its old #try links here with their query, so a shared simulator link still reproduces its moment.
 */
export default function TryPage() {
  return (
    <>
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <Nav onLanding={false} />
      <main id="main" tabIndex={-1} className="outline-none">
        <TryIt />
      </main>
      <Footer />
    </>
  );
}
