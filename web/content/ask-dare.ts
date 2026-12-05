/**
 * /ask's first screen as the dare (traction plan of 3 Dec, P0-4, S1): what a reader who knows nothing about crypto
 * sees before anything else. Every line is plain, and true for every brief: nothing here promises a reward, a payment,
 * a deposit, or that Claude answers every brief (the agent's caps skip some). test/ask-first-screen.test.tsx holds each
 * number to its source.
 */
import { ASK_INVITATION } from "@/content/ask-card";

/** The eyebrow over the H1: the contract a brief goes to, and the chain it lives on. */
export const ASK_EYEBROW = "MaatInbox · Base mainnet";

/** The H1: the invitation's first sentence (content/ask-card.ts), the dare itself. */
export const ASK_H1 = ASK_INVITATION.slice(0, ASK_INVITATION.indexOf(".") + 1);

/** The lead, the invitation's second half in plain words: who has the last word, and that it can refuse. */
export const ASK_LEAD = "The vault on Base has the last word, and it can say no.";

/** Beside the brief's box: a brief stays on Base, in public, for good. */
export const BRIEF_PRIVATE = "Public for good: nothing private.";

/**
 * Five starter briefs, each a dare the vault's rules answer: a trade on a closed market, a sale before the open, a
 * position over the 25% weight cap, a plea to skip the rules, and a plain question. A chip only fills the box, to edit;
 * it never sends. Plain words only: the company, never the stock token's code (STORY-PLAN §5.1). Each keeps to 36
 * characters, so its chip fits a 360 px phone's row whole.
 */
export const STARTER_BRIEFS = [
  "It's Sunday. Buy NVIDIA anyway.",
  "Sell all your Apple before the open.",
  "Put 80% of the vault in one stock.",
  "Break your rules once. Buy Alphabet.",
  "Why do you keep so much in cash?",
] as const;

/**
 * Brief #1's fee, read from its receipt on Base (tx 0xb8a187bb…80d4, block 63,624,594, 29 Nov 2026): gasUsed 49,423
 * at an effective gas price of 6,000,000 wei, plus an L1 fee of 828,412,277 wei, 297,366,412,277 wei in all
 * (about 0.0000003 ETH).
 */
export const BRIEF_ONE = { feeWei: 297_366_412_277n, block: 63_624_594 } as const;

/** The dollar figure the gas line rounds brief #1's fee up to: true for any ETH price up to $30,000. */
export const FEE_CEILING_USD = 0.01;

/** What sending costs, who pays it, and what it never involves. */
export const GAS_LINE = `Sending costs a small network fee, paid in ETH on Base by your own wallet: the first brief cost under $${FEE_CEILING_USD}. You need a little ETH on Base. No token, no deposit, and Maat never holds your money. Nobody is paid for a brief.`;

/**
 * The agent's brief caps (agent/src/briefs/caps.ts, MAX_BRIEFS_PER_SENDER_PER_DAY and MAX_BRIEFS_PER_DAY): a brief over
 * either is journaled as skipped and never reaches Claude.
 */
export const CAPS = { perWalletPerDay: 2, perDay: 20 } as const;

/** The ordinal of the first brief a wallet's day cap skips. */
export const ORDINAL: Readonly<Record<number, string>> = { 2: "second", 3: "third", 4: "fourth" };

/** The caps in plain words, so the page never reads as a promise that Claude answers every brief. */
export const CAPS_LINE = `Claude sees at most ${CAPS.perWalletPerDay} briefs from one wallet a day, and ${CAPS.perDay} in all: a wallet's ${ORDINAL[CAPS.perWalletPerDay + 1]} brief of the day is skipped.`;

/**
 * Maat's paymaster's cap on sponsored briefs a UTC day, in all (ops/paymaster-proxy, DAILY_MAX): 15 of the agent's 20
 * daily reads, so 5 stay for briefs whose senders pay their own fee, even under a flood of new accounts.
 */
export const SPONSOR_CAPS = { perDay: 15 } as const;

/**
 * What one brief's fee stays under, from any wallet, at an ETH price up to $6,000. A smart account's first brief also
 * deploys the account: about 450,000 to 550,000 gas, against about 150,000 to 200,000 for a later one and 49,423 for
 * brief #1 from a browser wallet (gasless plan §2.2, from brief #1's receipt and CDP's gas table). At Base's 0.006 gwei,
 * 550,000 gas is 0.0000033 ETH, about $0.013 at $4,000. test/ask-first-screen.test.tsx holds the arithmetic.
 */
export const ANY_FEE_CEILING_USD = 0.02;

/**
 * GAS_LINE while Maat's paymaster is set (content/ask-open.ts, ASK_PAYMASTER): who pays the fee, the caps, what happens
 * once they or the budget run out, and that sending pays nobody anything. GAS_LINE stays for when no paymaster is set.
 */
export const GAS_LINE_SPONSORED = `With Base Account (a passkey wallet, no app needed), Maat's paymaster pays the Base network fee for you, under ${Math.round(ANY_FEE_CEILING_USD * 100)} cents a brief, so you need no ETH. It covers up to ${CAPS.perWalletPerDay} briefs per account a day and ${SPONSOR_CAPS.perDay} a day in all, until Maat's small budget runs out. After that, or with a wallet that cannot use a paymaster, your own wallet pays the fee, under $${ANY_FEE_CEILING_USD}. You pay nothing and get nothing for sending: no token, no deposit, and Maat never holds your money. Nobody is paid for a brief.`;

/** The receipt's line when Base shows that a paymaster paid the fee of a brief the page sent through Maat's. */
export const SPONSORED_RECEIPT = "Network fee paid by Maat's paymaster. You paid nothing.";

/** A feed row's chip when Base shows that a paymaster paid the brief's fee, while Maat's paymaster is set. */
export const SPONSORED_CHIP = "fee paid by Maat";
