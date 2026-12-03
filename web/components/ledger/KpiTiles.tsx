import { Digits } from "@/components/instrument/Digits";
import { formatInt } from "@/content/format";
import { formatUsd6, type Summary } from "@/lib/chain/ledger";
import type { SnapshotKpis } from "@/lib/chain/snapshot-kpis";
import type { Treasury } from "@/lib/chain/treasury";
import { Shim, ShimLine } from "./Shim";

/**
 * What a tile's value is: a number read from Base, which rolls (Digits) when a refresh changes it; a word when there is
 * no number to show; or null while Base is read, which draws a placeholder of the value's height.
 */
type Value = { digits: string } | { word: string } | null;

/**
 * A tile. `source` marks a value taken from the committed snapshot before Base is read: a word beside the value, in its
 * line, so the tile keeps its height when the read replaces it.
 */
function Tile({ label, value, sub, source = null }: { label: string; value: Value; sub: string | null; source?: { block: number } | null }) {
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
          {source ? (
            <span
              data-kpi-source=""
              title={`From the committed snapshot of block ${formatInt(source.block)}, until Base is read`}
              className="ml-2 self-center text-xs font-normal text-ink-2"
            >
              snapshot
            </span>
          ) : null}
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
 * "reading" before the first read of Base, "read" after it, and "recorded" when Base could not be read: the Decisions
 * tile then counts the Decisions this build records, saying so, and the rest are not read. While reading, the
 * Decisions, revenue and expenses tiles show `seed`, the committed snapshot's counts, each marked "snapshot" (story plan
 * P0-1: never "not read yet" for a count the build holds); net equity, which the snapshot does not hold, and every tile
 * without a seed are a placeholder.
 */
export function KpiTiles({
  summary,
  treasury,
  state,
  seed = null,
}: {
  summary: Summary | null;
  treasury: Treasury | null;
  state: "reading" | "read" | "recorded";
  seed?: SnapshotKpis | null;
}) {
  const s = state === "reading" ? null : summary;
  const snap = state === "reading" ? seed : null;
  const counts = s ?? snap;
  const source = snap ? { block: snap.block } : null;
  const equity = treasury?.equityUsd6;
  const money = (v: bigint | undefined): Value => (state === "recorded" ? NOT_READ : v === undefined ? null : { digits: formatUsd6(v) });
  return (
    <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,200px),1fr))] gap-3">
      <Tile
        label="Decisions"
        value={counts ? { digits: formatInt(counts.allowed + counts.refused) } : null}
        sub={counts ? `${formatInt(counts.allowed)} allowed · ${formatInt(counts.refused)} refused${state === "recorded" ? ", as recorded" : ""}` : null}
        source={source}
      />
      <Tile
        label="Net equity"
        value={state === "recorded" ? NOT_READ : !s ? null : equity?.ok ? { digits: formatUsd6(equity.value) } : { word: "unavailable" }}
        sub="USDC + stocks held and supplied − debt"
      />
      <Tile label="Revenue received" value={money(counts?.revenueUsd6)} sub="RevenueReceived events" source={source} />
      <Tile label="Expenses paid" value={money(counts?.expensesUsd6)} sub="allowed PAY_EXPENSE decisions" source={source} />
    </dl>
  );
}
