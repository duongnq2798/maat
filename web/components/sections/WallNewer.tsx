"use client";

import { useVault, type VaultView } from "./VaultDecisions";

/**
 * How many Decisions the live read found beyond the record: only a read that landed counts. A read still running, or
 * one that failed, says nothing new.
 */
export function newerCount(view: Pick<VaultView, "status" | "total">, recorded: number): number {
  return view.status === "live" ? Math.max(0, view.total - recorded) : 0;
}

/**
 * The row's one box, the same either way, so nothing moves when it fills (CLS 0). One line from 320 px, 32 px tall, so
 * the band stays a band on a phone (spec 2026-12-03 amendment 1, section 1.5); the link's .tap still gives it a 44 px
 * target.
 */
const ROW = "m-0 flex h-8 items-center text-[13px] font-medium leading-5";

/**
 * The reserved row under the featured line (spec 2026-12-03 section 4.2). With newer Decisions it reads "k newer since
 * this record → the ledger", k marked live. Otherwise it holds the record's block, in the static HTML too.
 */
export function WallNewerFace({ k, block }: { k: number; block: string }) {
  if (k > 0) {
    return (
      <p data-wall-newer="newer" className={ROW}>
        <a href="/ledger" className="tap">
          <span data-live="">{k}</span> newer since this record <span aria-hidden="true">→</span> the ledger
        </a>
      </p>
    );
  }
  return (
    <p data-wall-newer="recorded" className={ROW}>
      <span className="text-ink-2">{block}</span>
    </p>
  );
}

/** The row on the landing: it reads the landing's one vault read (VaultDecisionsProvider), so it adds no request. */
export function WallNewer({ recorded, block }: { recorded: number; block: string }) {
  const view = useVault();
  return <WallNewerFace k={newerCount(view, recorded)} block={block} />;
}
