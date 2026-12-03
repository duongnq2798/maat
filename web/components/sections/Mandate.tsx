import { isoOfDay, localTime } from "@/content/calendar";
import { FACTS } from "@/content/facts";
import { clockLabel, dayLabel } from "@/content/format";
import { LIVE_CAP, mandateRows } from "@/content/mandate";
import { SheetRow } from "./SheetRow";
import { WeightCap } from "./WeightCap";

/**
 * "Sun 29 Nov 19:36 ET": a block time as a day and a minute in New York, as the landing gives every time (the vault
 * card, the strip). The minute and its zone are bound by a no-break space, so a line never ends between them.
 */
export function etMinute(blockTime: number): string {
  const { etDay, minuteOfDay } = localTime(blockTime);
  return `${dayLabel(isoOfDay(etDay))} ${clockLabel(minuteOfDay)} ET`;
}

/**
 * The mandate sheet on the vault the owner deployed on Base mainnet: the Mandate struct's rows are the default it was
 * deployed with and still holds (its mandateHash is the chip's), and the weight row is the stocks' cap the vault has
 * now, which the owner lowered from the default through the timelock (WeightCap, LIVE_CAP). The note under the sheet
 * says so, each number from its source. It also says what the cap does: the vault refuses a buy that would take a
 * stock above it (contracts/src/MandateVault.sol), and a stock can still sit above it until a sell, as AAPLc did before
 * Decision 8. It says "by" LIVE_CAP's time: that block applied the last of the three changes (NVDAc's and GOOGLc's
 * applied seconds before).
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
              <li key={t} className="rounded-full border border-line bg-night px-3 py-2 font-mono text-xs">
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
            The owner lowered each stock&apos;s cap from the {FACTS.mandate.value.maxWeightBps / 100}% default by{" "}
            {etMinute(LIVE_CAP.blockTime)}, through the {hours} h timelock. The vault refuses a buy that would take a stock above
            it.
          </p>
        </div>
      </div>
    </section>
  );
}
