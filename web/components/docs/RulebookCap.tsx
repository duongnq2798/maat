"use client";

import { useVault, type VaultView } from "@/components/sections/VaultDecisions";
import { bpsText } from "@/content/format";

/**
 * The names under the rulebook's cap line (components/docs/Rulebook.tsx): the field, then the cap the live vault has.
 * The cap is per stock onchain (tokenConfig), and the owner moved it after the deploy, so the page's one read of the
 * vault (VaultDecisionsProvider, /ledger's own loader) gives it, when every stock shares one cap; until that read lands,
 * and if it fails, `recorded`, the committed keyless read (content/mandate.ts LIVE_CAP). The plate after it says which:
 * "live" or "recorded". The film's capture reads [data-weight-value] only while the plate says live
 * (film/lib/sources.mjs). The plate keeps the width of "recorded", so the line keeps its height when the read lands.
 * [data-vault-read] says where the read is ("reading", "live", "recorded"). `view` is for tests.
 */
export function RulebookCap({ recorded, view }: { recorded: number; view?: VaultView }) {
  const read = useVault();
  const { cap, status } = view ?? read;
  const live = cap !== null;
  return (
    <span data-weight-row="" data-vault-read={status} className="flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-xs text-fd-muted-foreground">
      <code>
        maxWeightBps · <span data-weight-value="">{bpsText(cap ?? recorded)}</span>
      </code>
      <span
        data-weight-source=""
        data-plate={live ? "live" : "edition"}
        className={`inline-block rounded border px-1.5 py-px text-center text-[11px] uppercase tracking-wide ${live ? "border-fd-primary text-fd-primary" : "border-fd-border"}`}
        style={{ minWidth: "7.25em" }}
      >
        {live ? "live" : "recorded"}
      </span>
    </span>
  );
}
