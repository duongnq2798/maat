import { SectionHeading } from "@/components/ui/SectionHeading";
import { FACTS } from "@/content/facts";

/**
 * The loop as designed, each step's label saying where it stands, as the README's status table and the vault's
 * Decision events show it: x402 revenue was dropped for this season (PR #2, closed unmerged), buys run on Base mainnet,
 * supply and borrow have run only in fork tests (credit actions are off by default), and paying is armed: each live
 * round of the agent queues a PAY_EXPENSE once its unpaid Claude bill reaches the minimum (agent/src/loop/runOnce.ts),
 * to the payee the vault allowlists, though none had landed by 28 Nov. "Armed" and the title stay true when the first
 * bill lands. The vault refuses a borrow that would leave the health factor below its floor (HEALTH_FACTOR_LOW).
 */
const STEPS = [
  { n: "01 · Earn · dropped", title: "x402 revenue", body: "Paid safety checks for other agents." },
  {
    n: "02 · Buy · live",
    title: "B20 stocks",
    body: `Equal-weight NVDAc, GOOGLc and AAPLc, rebalanced past a ${FACTS.rebalanceDriftPct.value}% drift, only in session.`,
  },
  { n: "03 · Supply · fork only", title: "Aave V4", body: "Stocks become collateral on the Equities Hub." },
  { n: "04 · Borrow · fork only", title: "USDC runway", body: "A loan covers compute, never below the health factor floor." },
  { n: "05 · Pay · armed", title: "Its own bill", body: "Claude usage, paid to an allowlisted payee." },
] as const;

/** The stack Maat is built on, in text only. */
export const STACK = ["Base", "B20 stocks", "Chainlink", "Aerodrome", "Aave V4", "Coinbase CDP", "Claude"] as const;

/**
 * The treasury loop, and under it the stack the loop runs on: the landing's last section, just above the footer. The
 * stack was a band of its own until the landing's second pass (redesign "One balance", Q8) merged the two, since the
 * loop's steps already name most of it: one section, credibility, not explanation. The stack's row keeps the band's
 * 26 px, so the section ends on the footer's own padding (spec 2026-11-27 section 4), not on a section's full one too.
 */
export function TreasuryLoop() {
  return (
    <section aria-labelledby="loop-title">
      <div className="wrap">
        <div className="flex flex-col gap-12 py-20 md:py-32">
          <SectionHeading id="loop-title" title="Buying is live. Paying is armed." />
          <ol className="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(min(100%,200px),1fr))] gap-3 p-0 text-balance">
            {STEPS.map((s) => (
              <li key={s.n} className="card flex flex-col gap-2.5 p-[22px]">
                <span className="font-mono text-xs font-semibold text-accent">{s.n}</span>
                <h3 className="m-0 text-xl font-semibold tracking-[-0.03em]">{s.title}</h3>
                <p className="m-0 text-sm leading-[1.55] text-ink-2">{s.body}</p>
              </li>
            ))}
          </ol>
        </div>
        {/* The label names the list, and stands as one item of the row: the list draws no box of its own (`contents`),
            so the label and the names share one baseline. Below lg they start at the left edge and wrap there, so a
            phone's last row is never spread across the width; from lg the eight spread evenly across the row, as the
            stack's band did. The list keeps its role and name (e2e/smoke.spec.ts checks both in a real browser). */}
        <div className="flex flex-wrap items-baseline gap-x-8 gap-y-3 border-t border-line py-[26px] lg:justify-between">
          <p id="built-on" className="m-0 font-mono text-xs text-ink-2">
            Built on
          </p>
          <ul aria-labelledby="built-on" className="contents">
            {STACK.map((name) => (
              <li key={name} className="text-[17px] font-semibold tracking-[-0.02em] text-ink-body">
                {name}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
