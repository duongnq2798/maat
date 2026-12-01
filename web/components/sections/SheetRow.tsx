import type { ReactNode } from "react";

/**
 * One row of the Mandate card's sheet: the plain-English label over the field's name onchain, then the value. `under`
 * sits below the field's name, left-aligned, so a provenance plate there never moves when its words change.
 */
export function SheetRow({ label, k, under, children }: { label: string; k: string; under?: ReactNode; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] items-baseline gap-4 border-b border-line-soft py-[11px]">
      <dt className="flex flex-col items-start gap-0.5">
        <span className="text-sm font-medium text-ink">{label}</span>
        <span className="font-mono text-[11px] text-ink-2">{k}</span>
        {under}
      </dt>
      <dd className="m-0 text-right font-mono text-sm font-medium [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}
