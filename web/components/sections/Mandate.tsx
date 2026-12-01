import { FACTS } from "@/content/facts";
import { dayLabel } from "@/content/format";
import { LIVE_CAP, mandateRows } from "@/content/mandate";
import { formatDateUtc } from "@/lib/live/format";
import { SheetRow } from "./SheetRow";
import { WeightCap } from "./WeightCap";

/** "Mon 30 Nov 00:36 UTC": a block time as a day and a minute in UTC. */
export function utcMinute(blockTime: number): string {
  const [day, time] = formatDateUtc(blockTime).split(" ");
  return `${dayLabel(day!)} ${time} UTC`;
}

/**
 * The mandate sheet on the vault the owner deployed on Base mainnet: the Mandate struct's rows are the default it was
 * deployed with and still holds (its mandateHash is the chip's), and the weight row is the stocks' cap the vault has
 * now, which the owner lowered from the default through the timelock (WeightCap, LIVE_CAP). The note under the sheet
 * says so, each number from its source.
 */
export function Mandate() {
  const hours = FACTS.timelockHours.value;
  const chips = [`timelock ${hours}h`, "executor can only call execute()", "mandateHash 0x77a277…661b"];
  return (
    <section id="mandate" aria-labelledby="mandate-title" className="border-y border-line bg-surface-soft">
      <div className="wrap grid grid-cols-[repeat(auto-fit,minmax(min(100%,440px),1fr))] items-center gap-14 py-20 md:py-32">
        <div className="flex flex-col gap-5">
          <h2 id="mandate-title" className="h2">
            Rules the agent can&apos;t loosen.
          </h2>
          <p className="lead">
            The owner commits the mandate onchain. Any change is queued in public with its full contents and waits {hours}{" "}
            hours, so neither the agent nor a stolen key can relax a limit in the moment.
          </p>
          <ul className="m-0 flex list-none flex-wrap gap-2.5 p-0">
            {chips.map((t) => (
              <li key={t} className="rounded-full border border-line bg-white px-3 py-2 font-mono text-xs">
                {t}
              </li>
            ))}
          </ul>
        </div>
        <div className="card overflow-hidden">
          <div className="flex justify-between gap-4 border-b border-line bg-surface-head px-[22px] py-3.5 font-mono text-xs">
            <span className="font-semibold">mandate · Maat #1</span>
            <span className="text-ink-2">Base mainnet</span>
          </div>
          <dl className="m-0 px-[22px] pb-3.5 pt-2">
            {mandateRows(FACTS.mandate.value).map((r) =>
              r.k === "maxWeightBps" ? (
                <WeightCap key={r.k} label={r.label} k={r.k} recorded={LIVE_CAP.bps} />
              ) : (
                <SheetRow key={r.k} label={r.label} k={r.k}>
                  {r.v}
                </SheetRow>
              ),
            )}
          </dl>
          <p data-cap-note="" className="m-0 px-[22px] pb-4 text-[13px] leading-normal text-ink-2">
            The owner lowered the weight per stock from the {FACTS.mandate.value.maxWeightBps / 100}% default on {utcMinute(LIVE_CAP.blockTime)},
            through the {hours} h timelock.
          </p>
        </div>
      </div>
    </section>
  );
}
