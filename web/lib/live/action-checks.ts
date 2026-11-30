import type { ActionName } from "@/content/decisions";

// Which of the nine each of these actions shares with a trade is lib/live/action-checks-table.ts ACTION_CHECKS, a
// module of its own that only the replay imports, so /ask, which prints only these words, never ships the table.

/** "SUPPLY is not a trade, so no tick lights": why the Balance lights no tick for it, on /ask and in the replay. */
export const notATrade = (action: ActionName) => `${action} is not a trade, so no tick lights`;

/** "the vault checks SUPPLY by its own list", or with "it" in place of the action's name. */
export const byOwnList = (subject: string) => `the vault checks ${subject} by its own list`;

/** Where the docs list what the vault checks for each action that is not a trade (concepts/nine-checks.mdx, Other actions). */
export const NOT_A_TRADE_DOCS = "/docs/concepts/nine-checks#other-actions";

/** The link's words beside NOT_A_TRADE_DOCS, on /ask and in the replay. */
export const NOT_A_TRADE_LINK = "See its list";
