import type { ReactNode } from "react";
import { EvidenceChip } from "@/components/ui/EvidenceChip";
import { HERO_KEY_LEAD } from "@/content/hero";
import { HERO_AS_OF } from "@/content/hero-as-of";
import { HeroCard, type TabId } from "./HeroCard";
import { VaultDecisionsProvider } from "./VaultDecisions";

/**
 * The engine card's evidence chips, one per face (story plan of 2026-12-03, P0-6): rendered here, on the server, and
 * handed to the client HeroCard, so the page's script carries neither the chip nor the key's words.
 */
export const HERO_EVIDENCE: Readonly<Record<TabId, ReactNode>> = {
  mainnet: <EvidenceChip surface="hero-mainnet" />,
  fork: <EvidenceChip surface="hero-fork" />,
};

/**
 * The evidence key (story plan of 2026-12-03, P0-6; Night Hall amendment 1, section 4 L1, item 6): one line on what the
 * chips mean, the two kinds the engine card's faces carry, each in its own chip with its gloss, and under them the line
 * that dates the recorded figures, in the ledger voice.
 */
export function EvidenceKey({ className }: { className?: string }) {
  return (
    <div data-hero-key="" className={`min-w-0 ${className ?? ""}`}>
      <p className="m-0 text-[14px] leading-[1.4] text-ink-body">
        {HERO_KEY_LEAD}
      </p>
      <ul className="m-0 mt-2 flex list-none flex-wrap gap-2 p-0">
        <li className="flex">
          <EvidenceChip surface="hero-key-real" />
        </li>
        <li className="flex">
          <EvidenceChip surface="hero-key-rehearsal" />
        </li>
      </ul>
      <p
        data-hero-as-of=""
        className="m-0 mt-2.5 max-w-[46em] font-mono text-[12px] leading-[1.45] text-ink-2 [text-wrap:balance]"
      >
        {HERO_AS_OF}
      </p>
    </div>
  );
}

/**
 * The engine card on /proof (paper redesign, PLAN section 3: it left the landing's first screen with the evidence key):
 * the mainnet vault's latest Decision, read in the browser with /ledger's loader, on its default face, and the fork test
 * on the other tab, drawn only once that tab is opened. The page's one VaultDecisionsProvider wraps it.
 */
export function ProofEngine() {
  return (
    <section
      aria-labelledby="engine-title"
      data-proof-engine=""
      className="flex flex-col gap-5"
    >
      <div className="flex max-w-[720px] flex-col gap-2">
        <h2
          id="engine-title"
          className="m-0 text-[24px] font-semibold leading-tight tracking-[-0.02em] text-ink"
        >
          The vault&apos;s latest Decision
        </h2>
        <EvidenceKey />
      </div>
      <VaultDecisionsProvider>
        <HeroCard evidence={HERO_EVIDENCE} />
      </VaultDecisionsProvider>
    </section>
  );
}
