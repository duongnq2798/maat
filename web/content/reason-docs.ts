import { repoFileUrl } from "../lib/site";
import {
  CHECKLIST_PATH,
  GUARD_CHECKLIST,
  OK_MEANING,
  REASON_GROUPS,
  REASON_LABEL,
  REASON_RAISED_AT,
  REASONS,
  type RefusalCode,
} from "./reasons";

/**
 * The docs' line per refusal, in the contracts' own terms: the docs table (components/docs/content.tsx), its Markdown
 * copy (lib/docs/component-text.ts), /reasons.json, the skill's scripts/check.mjs and the mainnet ledger's decisions
 * and refusal chart (lib/chain/reason.ts). These were REASON_MEANING's lines before the plain-words pass, with five
 * widened to match the code; the landing's Refusals section keeps REASON_MEANING.
 *
 * They live in this module, not in content/reasons.ts, so the landing, which imports reasons.ts, never ships them: the
 * landing's gzip budget (e2e/weight.spec.ts).
 */
export const REASON_MEANING_DOCS: Readonly<Record<RefusalCode, string>> = {
  VAULT_PAUSED: "The owner paused the vault. Only repaying debt still goes through.",
  ACTION_NOT_SUPPORTED: "Credit actions are off: this vault has no credit adapter.",
  TOKEN_NOT_ALLOWED: "This token can't be used for this action.",
  TOKEN_PAUSED: "The token's transfers are paused, or their state can't be read.",
  POLICY_BLOCKED: "The token's own transfer policy does not allow this path.",
  MARKET_CLOSED: "The market is closed for the mandate's session (a weekend, a holiday or outside its hours), or the calendar can't be read.",
  FEED_STALE: "The Chainlink price is older than the mandate allows.",
  BAD_PRICE: "The Chainlink answer is zero, negative, undated or from the future, or the feed or the pool's TWAP could not be read.",
  MULTIPLIER_COOLDOWN: "The token's multiplier changed recently or has a change scheduled, as around a split, or can't be read.",
  PREMIUM_TOO_HIGH: "The pool price is too far above or below Chainlink.",
  SIZE_LIMIT: "Over the per-trade cap or the daily cap.",
  CONCENTRATION: "The buy would push one stock past its maximum weight, or its weight can't be measured.",
  PAYEE_NOT_ALLOWED: "The payee is not on the allowlist, which the deploy sets and the owner changes only through the timelock.",
  INSUFFICIENT_BALANCE: "Not enough funds for the amount, or an amount of zero.",
  SWAP_FAILED: "The swap reverted, for example on slippage past the limit.",
  TRANSFER_FAILED: "A token transfer or approval failed.",
  CREDIT_FAILED: "An Aave call failed, or its account data couldn't be read.",
  HEALTH_FACTOR_LOW: "The move would leave the Aave health factor under the floor.",
  DERISK_WINDOW: "Before the feed pauses for a weekend or holiday, the target health factor applies, not just the floor.",
};

const TYPES_FILE = "contracts/src/Types.sol";

/**
 * out/reasons.json, which app/reasons.json/route.ts serves: every refusal code with its enum id, label, group, meaning,
 * checklist line and the contract lines that return it. `base` is the site's URL, for the docs links.
 */
export function reasonsFile(base: URL) {
  const groupOf = (code: RefusalCode) => REASON_GROUPS.find((g) => g.codes.includes(code))?.title;
  const guardOf = (code: RefusalCode) => GUARD_CHECKLIST.find((g) => g.code === code);
  return {
    enum: { file: TYPES_FILE, name: "Reason", url: repoFileUrl(TYPES_FILE) },
    docs: { refusalCodes: new URL("/docs/concepts/refusal-codes", base).href, checklist: new URL(CHECKLIST_PATH, base).href },
    ok: { id: 0, name: "OK", label: REASON_LABEL.OK, meaning: OK_MEANING },
    reasons: REASONS.map((code, i) => ({
      id: i + 1,
      name: code,
      label: REASON_LABEL[code],
      group: groupOf(code),
      meaning: REASON_MEANING_DOCS[code],
      check: guardOf(code)?.check,
      stops: guardOf(code)?.stops,
      raisedAt: REASON_RAISED_AT[code].map((s) => ({ file: s.file, line: s.line, function: s.fn, url: `${repoFileUrl(s.file)}#L${s.line}` })),
    })),
  };
}
