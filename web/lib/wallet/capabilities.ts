import type { Address } from "viem";
import type { Eip1193Provider } from "./eip6963";

// What a wallet says it can do (EIP-5792 wallet_getCapabilities), read for ERC-7677's paymasterService: whether the
// wallet can let a paymaster pay a brief's network fee. Read per wallet at runtime, because the capability is "not yet
// finalized" (Coinbase's paymasterService reference, read 5 Dec 2026), so any error or silence means "not supported" and
// the page keeps today's send. /ask?diag=1 shows the raw answer; the send path will ask only the yes or no.

/**
 * Base mainnet (chain id 8453) as wallet_getCapabilities keys it: a hex chain id. Written out, not computed, so this
 * module imports nothing at runtime and /ask?diag=1's lazy chunk pulls no shared code with it; a test ties it to
 * BASE_CHAIN_ID.
 */
export const BASE_HEX = "0x2105";
/** The key EIP-5792 gives to capabilities a wallet has on every chain. */
const EVERY_CHAIN = "0x0";

/** How long the page waits for wallet_getCapabilities before it treats the wallet as not supporting it. */
export const CAPABILITIES_TIMEOUT_MS = 3000;

/** wallet_getCapabilities' answer, as a readout keeps it, or why there is none. */
export type CapabilitiesRead =
  | { ok: true; raw: unknown; paymaster: boolean }
  | { ok: false; code?: number; message: string; timedOut: boolean };

const isRecord = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);

/** Whether a chain's capabilities say paymasterService.supported, as the boolean true and nothing looser. */
const chainSupports = (caps: unknown) => isRecord(caps) && isRecord(caps.paymasterService) && caps.paymasterService.supported === true;

/**
 * Whether a wallet_getCapabilities answer says the wallet can use a paymaster on Base: paymasterService.supported under
 * Base's 0x2105 or under 0x0, every chain. A chain the wallet does not support is left out of the answer, not an error.
 */
export function paymasterSupported(answer: unknown): boolean {
  if (!isRecord(answer)) return false;
  return chainSupports(answer[BASE_HEX]) || chainSupports(answer[EVERY_CHAIN]);
}

const codeOf = (e: unknown): number | undefined => {
  const code = isRecord(e) ? e.code : undefined;
  return typeof code === "number" ? code : undefined;
};

const TIMED_OUT = Symbol("timed out");

/**
 * Asks the wallet for `account`'s capabilities on Base and keeps its answer as it came, with the paymaster yes or no.
 * Never throws: an error keeps its code and message (4100 when the account is not connected, 4200 when the wallet has no
 * such method), and a wallet that has not answered after CAPABILITIES_TIMEOUT_MS is given up on. It reads only; it asks
 * the wallet to sign or send nothing.
 */
export async function readCapabilities(provider: Eip1193Provider, account: Address, timeoutMs = CAPABILITIES_TIMEOUT_MS): Promise<CapabilitiesRead> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const hang = new Promise<typeof TIMED_OUT>((resolve) => {
    timer = setTimeout(() => resolve(TIMED_OUT), timeoutMs);
  });
  try {
    const answer = await Promise.race([Promise.resolve().then(() => provider.request({ method: "wallet_getCapabilities", params: [account, [BASE_HEX]] })), hang]);
    if (answer === TIMED_OUT) return { ok: false, message: `The wallet did not answer within ${timeoutMs / 1000} s.`, timedOut: true };
    return { ok: true, raw: answer, paymaster: paymasterSupported(answer) };
  } catch (e) {
    const code = codeOf(e);
    return { ok: false, ...(code === undefined ? {} : { code }), message: e instanceof Error ? e.message : String(e), timedOut: false };
  } finally {
    clearTimeout(timer);
  }
}

/** Whether the wallet can let a paymaster pay on Base: false on any error, refusal or silence. */
export async function supportsPaymaster(provider: Eip1193Provider, account: Address, timeoutMs = CAPABILITIES_TIMEOUT_MS): Promise<boolean> {
  const read = await readCapabilities(provider, account, timeoutMs);
  return read.ok && read.paymaster;
}
