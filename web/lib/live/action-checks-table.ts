import type { ActionName } from "@/content/decisions";

/** An action other than a BUY or a SELL: a payment or a credit action, which the vault checks by its own list. */
export type OtherAction = Exclude<ActionName, "BUY" | "SELL">;

/** The checks of the nine (content/engine.ts CHECK_LABELS, numbered 1 to 9) that an action other than a trade runs. */
export interface SharedChecks {
  /** The ones it runs whatever the vault holds, in number order. */
  readonly always: readonly number[];
  /** The ones it runs as well while credit debt is open, in number order; absent when debt changes nothing. */
  readonly withDebt?: readonly number[];
}

/**
 * Which of the nine checks each payment and credit action shares with a trade: its own list, in MandateVault._check,
 * _checkExpense and _checkCredit (contracts/src), runs these among checks of its own (the payee allowlist, the token
 * being USDC, the credit adapter's support, the balance, the health factor). docs/concepts/nine-checks.mdx, Other
 * actions, says each list in words; test/action-checks.test.ts works every entry out again from the lines of
 * contracts/src that return a refusal, so this table is the one copy the replay reads. It sits apart from the words in
 * lib/live/action-checks.ts, which /ask prints too, so /ask's bundle never carries a table it does not use.
 * - PAY_EXPENSE: the caps of check 8.
 * - SUPPLY: checks 1-3 on the stock it supplies.
 * - WITHDRAW_COLLATERAL: checks 1-3 on the stock it withdraws (1 asks only that the vault ever listed it, so a delisted
 *   stock can still come home); while debt is open, check 4 and checks 2, 5 and 6 on every supplied stock too.
 * - BORROW: check 4, and checks 1, 2, 5 and 6 on every supplied stock.
 * - REPAY: none of them.
 */
export const ACTION_CHECKS: Readonly<Record<OtherAction, SharedChecks>> = {
  SUPPLY: { always: [1, 2, 3] },
  WITHDRAW_COLLATERAL: { always: [1, 2, 3], withDebt: [4, 5, 6] },
  BORROW: { always: [1, 2, 4, 5, 6] },
  REPAY: { always: [] },
  PAY_EXPENSE: { always: [8] },
};
