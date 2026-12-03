import { SectionHeading } from "@/components/ui/SectionHeading";
import { FACTS } from "@/content/facts";

/**
 * The loop's live steps, each label saying where it stands, as the vault's Decision events on Base mainnet show it
 * (story plan P0-2, ruling R1): buys run on mainnet, rebalanced past DEFAULT_POLICY.driftBps, 500 bps, a stock's weight 5
 * percentage points off its target; and the vault has paid one bill, the agent's Claude usage, in its one PAY_EXPENSE
 * (Decision 9, Tue 1 Dec 23:02 UTC, 18:02 in New York), to the payee it allowlists. test/page.test.tsx holds the label to
 * the recorded Decisions, so a second bill fails it until the label changes.
 */
const STEPS = [
  {
    n: "01 · Buy · live",
    title: "B20 stocks",
    body: `Equal-weight NVDAc, GOOGLc and AAPLc, rebalanced past a ${FACTS.rebalanceDriftPct.value}-point drift, only in session.`,
  },
  { n: "02 · Pay · paid once, Tue 1 Dec", title: "Its own bill", body: "Claude usage, paid to an allowlisted payee." },
] as const;

/**
 * Lending, folded into one line: supply and borrow on Aave V4 are built and run in fork tests of Base
 * (contracts/test/fork/MandateVaultCreditFork.t.sol), and the agent's credit actions are off by default
 * (DEFAULT_POLICY.creditActions); the vault records no credit Decision on mainnet. The live mandate does name the
 * deployed AaveV4CreditAdapter (read from Base on 3 Dec), so the line says it is off for the agent, not that the vault
 * cannot lend. x402 revenue was dropped for this season (PR #2, closed unmerged), so it is no longer a step.
 */
const LENDING = "Lending: built and tested on a copy of Base, not switched on for the agent.";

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
          <SectionHeading id="loop-title" title="Buying is live. Its first bill is paid." />
          <div className="flex flex-col gap-4">
            <ol className="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(min(100%,200px),1fr))] gap-3 p-0 text-balance">
              {STEPS.map((s) => (
                <li key={s.n} className="card flex flex-col gap-2.5 p-[22px]">
                  <span className="font-mono text-xs font-semibold text-accent">{s.n}</span>
                  <h3 className="m-0 text-xl font-semibold tracking-[-0.03em]">{s.title}</h3>
                  <p className="m-0 text-sm leading-[1.55] text-ink-2">{s.body}</p>
                </li>
              ))}
            </ol>
            <p className="m-0 text-sm leading-[1.55] text-ink-2">{LENDING}</p>
          </div>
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
