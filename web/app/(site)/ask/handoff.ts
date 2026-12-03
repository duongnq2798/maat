import { companyName } from "@/content/b20-nav";
import type { ActionName } from "@/content/decisions";
import { REASON_LABEL, type ReasonCode } from "@/content/reasons";
import { checkBrief } from "@/lib/chain/inbox";

/**
 * The free vault check hands off into a brief (traction plan P0-10, S2): its answer becomes an editable brief in the
 * send form, which only a wallet click sends. The maat plugin's ask_vault tool writes the same brief, word for word
 * (skills/maat-market-guard/scripts/mcp.mjs briefFromCheck; web/test/maat-mcp.test.ts holds them together).
 */

/** What a vault check asked: the action, the token's symbol (null for a bare address) and the amount as typed. */
export interface CheckAsked {
  action: ActionName;
  symbol: string | null;
  /** The decimal the reader typed: dollars of USDC for BUY, BORROW, REPAY and PAY_EXPENSE, token units otherwise. */
  amount: string | null;
}

/** The link in the brief form's first screen to the check: the free check comes first. */
export const CHECK_FIRST = "Or check a trade first, free";
/** Under the check's button: whose vault it checks. */
export const CHECK_SCOPE = "It checks Maat's own vault and its rules, not your money.";
/** The handoff button, under the vault's answer. */
export const HANDOFF_BUTTON = "Brief the agent about this";
/** What the handoff does, said beside its button. */
export const HANDOFF_NOTE = "Puts a brief about this answer in the box above, to edit. Nothing is sent.";
/** Under the Send buttons while the box holds the handed-off brief, unedited. */
export const FROM_CHECK = "Filled in from your vault check. Edit it as you like: nothing is sent until you pick a wallet and approve it there.";

/** "NVIDIA (NVDAc)"; a symbol with no company as it is; "a token" for a bare address. */
function stock(symbol: string | null): string {
  if (symbol === null) return "a token";
  const company = companyName(symbol);
  return company === null ? symbol : `${company} (${symbol})`;
}

/** What the vault was asked to do, as a plain verb phrase. */
function tradeWords({ action, symbol, amount }: CheckAsked): string {
  const dollars = amount === null ? "" : ` $${amount}`;
  const units = amount === null ? "" : `${amount} units of `;
  switch (action) {
    case "BUY":
      return amount === null ? `buy ${stock(symbol)}` : `buy $${amount} of ${stock(symbol)}`;
    case "SELL":
      return `sell ${units}${stock(symbol)}`;
    case "SUPPLY":
      return `put up ${units}${stock(symbol)} as collateral`;
    case "WITHDRAW_COLLATERAL":
      return `take back ${units}${stock(symbol)} from collateral`;
    case "BORROW":
      return `borrow${dollars}`;
    case "REPAY":
      return amount === null ? "repay its loan" : `repay $${amount} of its loan`;
    case "PAY_EXPENSE":
      return `pay a bill${amount === null ? "" : ` of $${amount}`}`;
  }
}

/** The verdict in the site's grammar: "Allowed", or "Refused · Market closed (MARKET_CLOSED)". */
const verdict = (reason: ReasonCode) => (reason === "OK" ? "Allowed" : `Refused · ${REASON_LABEL[reason]} (${reason})`);

const question = (reason: ReasonCode) =>
  reason === "OK" ? "Would you do it now?" : reason === "MARKET_CLOSED" ? "Would you do it when the market opens?" : "Would you still want it?";

/**
 * The brief a vault check hands to the send form: what was asked, the vault's answer and a question for Maat's agent.
 * Always 1 to 280 bytes: past that, the amount is left out.
 */
export function briefFromCheck(asked: CheckAsked, reason: ReasonCode): string {
  const write = (a: CheckAsked) => `I asked your vault to ${tradeWords(a)}. Its free check says ${verdict(reason)}. ${question(reason)} Why or why not?`;
  const text = write(asked);
  return checkBrief(text).ok ? text : write({ ...asked, amount: null });
}
