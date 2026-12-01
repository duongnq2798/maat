"use client";

import { SourcePlate } from "@/components/instrument/SourcePlate";
import { bpsText } from "@/content/format";
import { SheetRow } from "./SheetRow";
import { useVault, type VaultView } from "./VaultDecisions";

/**
 * The Mandate card's weight row. The cap is per stock onchain (tokenConfig), and the owner moved it after the deploy,
 * so the row shows the cap the live vault has: the landing's one read of the vault (VaultReader) gives it, when every
 * stock shares one cap; until that read lands, and if it fails, `recorded`, the committed keyless read
 * (content/mandate.ts LIVE_CAP). The plate under the field's name says which: "live" or "recorded". `view` is for tests.
 */
export function WeightCap({ label, k, recorded, view }: { label: string; k: string; recorded: number; view?: VaultView }) {
  const read = useVault();
  const cap = (view ?? read).cap;
  return (
    <SheetRow
      label={label}
      k={k}
      under={
        <SourcePlate kind={cap === null ? "edition" : "live"} data-weight-source="" className="mt-1">
          {cap === null ? "recorded" : "live"}
        </SourcePlate>
      }
    >
      {bpsText(cap ?? recorded)}
    </SheetRow>
  );
}
