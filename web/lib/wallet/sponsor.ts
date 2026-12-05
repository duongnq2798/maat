import type { Address } from "viem";
import { OWN_FEE, SPONSOR_REFUSED, SPONSOR_SAY, type OwnFeeReason } from "@/content/ask-sponsor";
import { CAPABILITIES_TIMEOUT_MS, supportsPaymaster } from "./capabilities";
import type { Eip1193Provider } from "./eip6963";

// Whether Maat's paymaster pays this brief's fee (gasless plan §2.3). /ask loads this module with import() only while a
// paymaster is set (content/ask-open.ts, ASK_PAYMASTER), so with none its first scripts and its wallet calls are today's.
// Two questions, both read-only: does the wallet say it can use a paymaster on Base (wallet_getCapabilities), and has the
// proxy room left today (GET <proxy>?sender=)? Only a yes to both offers sponsorship; anything else sends as today.

export { OWN_FEE, SPONSOR_REFUSED, SPONSOR_SAY };

/** How long the page waits for the proxy's status before it sends without sponsorship. */
export const STATUS_TIMEOUT_MS = 3000;

/** What the proxy says of a sender today: room left, or why not. */
export type SponsorStatus = { ok: true } | { ok: false; reason: OwnFeeReason };

const REASONS: readonly string[] = ["sender-cap", "day-cap", "off", "unavailable"] satisfies readonly OwnFeeReason[];

/**
 * The proxy's status for `sender`: ops/paymaster-proxy answers a GET with { ok: true } or { ok: false, reason }. Never
 * throws: no answer within STATUS_TIMEOUT_MS, an HTTP error, a body that is not that shape or an unknown reason are all
 * "unavailable", so the page never offers sponsorship it cannot vouch for.
 */
export async function sponsorStatus(url: string, sender: Address, fetchImpl: typeof fetch = (...a) => fetch(...a), timeoutMs = STATUS_TIMEOUT_MS): Promise<SponsorStatus> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const at = new URL(url);
    at.searchParams.set("sender", sender);
    const res = await fetchImpl(at.href, { signal: controller.signal, cache: "no-store" });
    const body = (res.ok ? await res.json() : null) as { ok?: unknown; reason?: unknown } | null;
    if (body?.ok === true) return { ok: true };
    const reason = body?.ok === false && typeof body.reason === "string" && REASONS.includes(body.reason) ? (body.reason as OwnFeeReason) : "unavailable";
    return { ok: false, reason };
  } catch {
    return { ok: false, reason: "unavailable" };
  } finally {
    clearTimeout(timer);
  }
}

/** Whether to send this brief sponsored: yes, or why not ("wallet" when the wallet cannot use a paymaster). */
export type SponsorPlan = { sponsored: true } | { sponsored: false; why: OwnFeeReason | "wallet" };

/**
 * Asks the wallet first, and the proxy only when the wallet can use a paymaster, so a browser wallet that cannot (an
 * extension, a plain account) never makes the page call the proxy. Never throws.
 */
export async function sponsorPlan(
  provider: Eip1193Provider,
  account: Address,
  url: string,
  { fetchImpl, timeoutMs = CAPABILITIES_TIMEOUT_MS }: { fetchImpl?: typeof fetch; timeoutMs?: number } = {},
): Promise<SponsorPlan> {
  if (!(await supportsPaymaster(provider, account, timeoutMs))) return { sponsored: false, why: "wallet" };
  const status = await sponsorStatus(url, account, fetchImpl, timeoutMs);
  return status.ok ? { sponsored: true } : { sponsored: false, why: status.reason };
}

/**
 * The wallet errors that mean the paymaster did not pay (Coinbase's paymasterService reference, read 5 Dec 2026, "not
 * yet finalized"): 4100 not supported, 4200 invalid URL, 4300 paymaster service error, 5700 capability required.
 */
export const REFUSAL_CODES: readonly number[] = [4100, 4200, 4300, 5700];

/**
 * How every refusal of ops/paymaster-proxy begins (a cap, its off switch, an upstream that would not sign, or no
 * upstream). The proxy answers those with JSON-RPC -32602 or -32603, which a wallet may pass on under its own code
 * rather than one of REFUSAL_CODES, so its words are the sign.
 */
const PROXY_WORDS = "Maat's paymaster";

/**
 * Whether a send failed because the paymaster did not pay, at any depth of the error's causes (viem wraps the wallet's
 * error): one of REFUSAL_CODES, or the proxy's own refusal in any message. A decline in the wallet (4001) never counts:
 * the reader said no, and the page asks nothing again.
 */
export function paymasterRefused(e: unknown): boolean {
  const codes: number[] = [];
  let proxySaid = false;
  for (let x: unknown = e, i = 0; x && typeof x === "object" && i < 8; x = (x as { cause?: unknown }).cause, i++) {
    const { code, message, details } = x as { code?: unknown; message?: unknown; details?: unknown };
    if (typeof code === "number") codes.push(code);
    if ([message, details].some((m) => typeof m === "string" && m.includes(PROXY_WORDS))) proxySaid = true;
  }
  return !codes.includes(4001) && (proxySaid || codes.some((c) => REFUSAL_CODES.includes(c)));
}
