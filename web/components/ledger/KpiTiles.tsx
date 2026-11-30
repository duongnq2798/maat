import { Digits } from "@/components/instrument/Digits";
import { formatInt } from "@/content/format";
import { formatUsd6, type Summary } from "@/lib/chain/ledger";
import type { Treasury } from "@/lib/chain/treasury";
import { Shim, ShimLine } from "./Shim";

/**
 * What a tile's value is: a number read from Base, which rolls (Digits) when a refresh changes it; a word when there is
 * no number to show; or null while Base is read, which draws a placeholder of the value's height.
 */
type Value = { digits: string } | { word: string } | null;

function Tile({ label, value, sub }: { label: string; value: Value; sub: string | null }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-xl border border-line bg-bg px-5 py-4">
      <dt className="text-xs text-ink-2">{label}</dt>
      {value === null ? (
        <dd className="flex text-2xl font-semibold">
          <Shim ch={6} font="digits" />
          <span className="sr-only">not read yet</span>
        </dd>
      ) : "digits" in value ? (
        <dd className="flex text-2xl font-semibold text-ink">
          <Digits value={value.digits} />
        </dd>
      ) : (
        <dd className="flex text-2xl font-semibold text-ink-2">{value.word}</dd>
      )}
      {sub === null ? (
        <dd>
          <ShimLine lineClass="text-xs" width="9rem" />
        </dd>
      ) : (
        <dd className="text-xs text-ink-2">{sub}</dd>
      )}
    </div>
  );
}

const NOT_READ = { word: "not read" };

/**
 * Headline numbers: decisions from the events, equity from the treasury read, flows from the events. `state` is
 * "reading" before the first read of Base (each value a placeholder), "read" after it, and "recorded" when Base could
 * not be read: the Decisions tile then counts the Decisions this build records, saying so, and the rest are not read.
 */
export function KpiTiles({ summary, treasury, state }: { summary: Summary | null; treasury: Treasury | null; state: "reading" | "read" | "recorded" }) {
  const s = state === "reading" ? null : summary;
  const equity = treasury?.equityUsd6;
  const money = (v: bigint | undefined): Value => (state === "recorded" ? NOT_READ : v === undefined ? null : { digits: formatUsd6(v) });
  return (
    <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,200px),1fr))] gap-3">
      <Tile
        label="Decisions"
        value={s ? { digits: formatInt(s.allowed + s.refused) } : null}
        sub={s ? `${formatInt(s.allowed)} allowed · ${formatInt(s.refused)} refused${state === "recorded" ? ", as recorded" : ""}` : null}
      />
      <Tile
        label="Net equity"
        value={state === "recorded" ? NOT_READ : !s ? null : equity?.ok ? { digits: formatUsd6(equity.value) } : { word: "unavailable" }}
        sub="USDC + stocks held and supplied − debt"
      />
      <Tile label="Revenue received" value={money(s?.revenueUsd6)} sub="RevenueReceived events" />
      <Tile label="Expenses paid" value={money(s?.expensesUsd6)} sub="allowed PAY_EXPENSE decisions" />
    </dl>
  );
}
