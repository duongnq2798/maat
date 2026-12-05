/**
 * What /ask's status line says on the way to a sponsored brief (gasless plan, "Honest copy on /ask"). Only the paymaster
 * module (lib/wallet/sponsor.ts) imports this file, and the page loads that module with import() only while a paymaster
 * is set, so none of these words reach /ask's first scripts. Every line keeps to what the page knows: the wallet's
 * answer, the proxy's answer, or the wallet's refusal.
 */
import { ANY_FEE_CEILING_USD } from "@/content/ask-dare";

/** Why the reader's own wallet pays this time, as the proxy's status answers it. */
export type OwnFeeReason = "sender-cap" | "day-cap" | "off" | "unavailable";

/** The proxy's answer in a sentence, before "Confirm the brief…". */
export const OWN_FEE: Record<OwnFeeReason, string> = {
  "sender-cap": "Maat's paymaster has covered this account's briefs for today (UTC), so your wallet pays the fee.",
  "day-cap": "Maat's paymaster has covered today's briefs (UTC), so your wallet pays the fee.",
  off: "Maat's paymaster is off, so your wallet pays the fee.",
  unavailable: "Maat's paymaster did not answer, so your wallet pays the fee.",
};

export const SPONSOR_SAY = {
  checking: (name: string) => `Checking whether ${name} can let Maat's paymaster pay the fee…`,
  sponsored: (name: string) => `Confirm the brief in ${name}. Maat's paymaster pays the network fee.`,
  ownFee: (name: string, why: OwnFeeReason) => `Confirm the brief in ${name}. ${OWN_FEE[why]}`,
} as const;

/** When the wallet says the paymaster refused: no second wallet prompt, and the next click sends unsponsored. */
export const SPONSOR_REFUSED = `Maat's paymaster could not cover this brief (today's limit or budget is used up). Send again to pay the fee from your own wallet, under $${ANY_FEE_CEILING_USD}.`;
