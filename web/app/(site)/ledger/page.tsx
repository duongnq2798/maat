import type { Metadata } from "next";
import { getAddress, isAddress } from "viem";
import { LedgerTable } from "@/components/LedgerTable";
import { RecordBand, timelineMarks } from "@/components/ledger/HallBand";
import { HowWeRead } from "@/components/ledger/HowWeRead";
import { LedgerApp } from "@/components/ledger/LedgerApp";
import type { LedgerFacts } from "@/components/ledger/StatusStrip";
import { VerifyByHand, type VerifyTargets } from "@/components/ledger/VerifyByHand";
import { Footer } from "@/components/sections/Footer";
import { Nav } from "@/components/sections/Nav";
import { DataBadge } from "@/components/ui/DataBadge";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { getDecisions } from "@/content/decisions";
import snapshot from "@/content/generated/decisions-snapshot.json";
import { pageOgImage } from "@/content/page-cards";
import { deploymentConfig } from "@/lib/chain/config";
import { parseSnapshot } from "@/lib/chain/snapshot";
import { snapshotKpis } from "@/lib/chain/snapshot-kpis";
import { docsData } from "@/lib/docs/generated";
import { SITE } from "@/lib/site";

const TITLE = "Mainnet ledger · Maat";
const DESCRIPTION =
  "Every decision Maat's MandateVault makes on Base, allowed or refused, with its treasury and rules, read from the chain in your browser.";

// Its own card (content/page-cards.ts), drawn at build time by app/og/ledger.png/route.ts; the landing's image stays the landing's.
export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/ledger" },
  openGraph: { type: "website", url: "/ledger", siteName: SITE.name, title: TITLE, description: DESCRIPTION, locale: "en_US", images: [pageOgImage("/ledger")] },
  twitter: { card: "summary_large_image", site: SITE.xHandle, creator: SITE.xHandle, title: TITLE, description: DESCRIPTION, images: [pageOgImage("/ledger")] },
};

/** The addresses the verify-by-hand commands read, from the deployments table; null until the vault and calendar are recorded. */
function verifyTargets(): VerifyTargets | null {
  const vault = deploymentConfig(docsData.deployments);
  const calendar = docsData.deployments.find((r) => r.network === "Base mainnet" && r.contract === "MarketCalendar")?.address.trim();
  if (!vault?.deployTx || !calendar || !isAddress(calendar, { strict: false })) return null;
  return { vault: vault.vault, deployTx: vault.deployTx, calendar: getAddress(calendar) };
}

/**
 * What the build knows of the vault before Base is read: its address from the deployments table, and its deploy block
 * and the block of the snapshot this build serves (app/data/decisions-snapshot.json), so the static HTML draws the
 * strip with every line it keeps. Null before the deploy.
 */
function ledgerFacts(): LedgerFacts | null {
  const vault = deploymentConfig(docsData.deployments)?.vault;
  if (!vault) return null;
  const s = parseSnapshot(snapshot, vault);
  return { vault, floor: s ? Number(s.floor) : null, snapshotBlock: s ? Number(s.block) : null };
}

export default function LedgerPage() {
  // The build's deployments table decides the static HTML: the waiting view, or a connecting line once a vault is recorded.
  const facts = ledgerFacts();
  const initial = facts ? "loading" : "waiting";
  // The Summary tiles' counts until Base is read: the committed snapshot's, never "not read yet" for a count it holds.
  const seed = facts ? snapshotKpis(snapshot, facts.vault) : null;
  const targets = verifyTargets();
  return (
    <>
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <Nav onLanding={false} />
      <main id="main" tabIndex={-1} className="outline-none">
        {/* The record's hall band (the Night Hall, section 5): every recorded mark on night, above the light page. */}
        <RecordBand />
        <LedgerApp initial={initial} facts={facts} seed={seed} marks={timelineMarks()} />
        {targets ? <VerifyByHand targets={targets} /> : null}
        <section id="fork" aria-labelledby="fork-title" className="border-t border-line">
          <div className="wrap flex flex-col gap-8 py-16 md:py-24">
            <LedgerTable
              rows={getDecisions()}
              heading={
                <div className="flex max-w-[720px] flex-col items-start gap-3">
                  <SectionHeading id="fork-title" eyebrow="Before mainnet" title="The fork run" />
                  {/* The fork badge the landing puts on every number of this run (spec 2026-11-27 section 3). */}
                  <DataBadge kind="fork" />
                </div>
              }
            />
            <a href={SITE.forkEvidenceUrl} className="-mt-4 self-start text-sm font-medium">
              How to rerun this fork yourself
              <span aria-hidden="true"> ↗</span>
            </a>
          </div>
        </section>
        <HowWeRead />
      </main>
      <Footer />
    </>
  );
}
