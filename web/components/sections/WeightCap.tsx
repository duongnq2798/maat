"use client";

import { SourcePlate } from "@/components/instrument/SourcePlate";
import { bpsText } from "@/content/format";
import { useVault, type VaultView } from "./VaultDecisions";

/**
 * The names under the rulebook's cap line (components/sections/Mandate.tsx): the field, then the cap the live vault has.
 * The cap is per stock onchain (tokenConfig), and the owner moved it after the deploy, so the landing's one read of the
 * vault (VaultReader) gives it, when every stock shares one cap; until that read lands, and if it fails, `recorded`, the
 * committed keyless read (content/mandate.ts LIVE_CAP). The plate after it says which: "live" or "recorded". The film's
 * capture reads [data-weight-value] only while the plate says live (film/lib/sources.mjs). `view` is for tests.
 */
export function WeightCap({ recorded, view }: { recorded: number; view?: VaultView }) {
  const read = useVault();
  const cap = (view ?? read).cap;
  return (
    <span data-weight-row="" className="flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[12px] leading-4 text-ink-2">
      <code>
        maxWeightBps · <span data-weight-value="">{bpsText(cap ?? recorded)}</span>
      </code>
      {/* The plate keeps the width of "recorded" (7.03em of its 11 px mono, engraved), so that between 340 and 375 px,
          where "recorded" wraps under the cap and "live" would not, the line keeps its height when the read lands. Inline,
          not a utility: the stylesheet is shared with /ledger, whose gzip ratchet has a few bytes left. */}
      <SourcePlate kind={cap === null ? "edition" : "live"} data-weight-source="" style={{ minWidth: "7.25em" }}>
        {cap === null ? "recorded" : "live"}
      </SourcePlate>
    </span>
  );
}
