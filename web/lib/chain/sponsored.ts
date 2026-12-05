import { getAddress, toEventSelector, zeroAddress, type Address } from "viem";
import type { Brief, ReceiptLog } from "./inbox";
import type { LedgerClient } from "./load";

// Whether a paymaster paid a brief's network fee, read from Base and never from the page's own claim (gasless plan §2.3,
// "Disclosure, read from the chain"). A smart account's brief rides in an ERC-4337 bundle: the EntryPoint emits
// UserOperationEvent(userOpHash, sender, paymaster, ...) for each user operation in it, and a non-zero `paymaster` means
// that contract paid the fee, not the account. /ask loads this module with import() only once it has a brief to check
// and a paymaster set, so its first scripts do not carry it.

/**
 * The ERC-4337 EntryPoints whose events count: v0.6, which Coinbase Smart Wallet (Base Account) uses, and v0.7. The
 * same addresses as ops/paymaster-proxy/src/config.ts, from the eth-infinitism release notes; both hold code on Base.
 * An event from any other address is ignored, so no contract can fake one.
 */
export const ENTRY_POINTS: readonly Address[] = ["0x5FF137D4b0FDCD49DcA30c7CF57E578a026d2789", "0x0000000071727De22E5E9d8BAf0edAc6f37da032"];

/** topic0 of IEntryPoint's UserOperationEvent, the same in v0.6 and v0.7, computed here rather than typed in. */
export const USER_OPERATION_EVENT = toEventSelector("UserOperationEvent(bytes32,address,address,uint256,bool,uint256,uint256)");

const isEntryPoint = (a: string) => ENTRY_POINTS.some((e) => e.toLowerCase() === a.toLowerCase());
/** The address an indexed topic holds: its last 20 bytes. */
const topicAddress = (topic: string) => getAddress(`0x${topic.slice(-40)}`);

/**
 * The paymaster that paid `sender`'s user operation in a transaction, from its receipt's logs, or null when none did:
 * no EntryPoint event for that sender (a plain transaction from a browser wallet), or one with the zero paymaster (the
 * account paid its own fee).
 */
export function paymasterOf(logs: readonly ReceiptLog[], sender: Address): Address | null {
  for (const log of logs) {
    const [topic0, , who, paymaster] = log.topics;
    if (!isEntryPoint(log.address) || log.topics.length !== 4 || topic0?.toLowerCase() !== USER_OPERATION_EVENT) continue;
    if (topicAddress(who!).toLowerCase() !== sender.toLowerCase()) continue;
    const paid = topicAddress(paymaster!);
    if (paid !== zeroAddress) return paid;
  }
  return null;
}

/** At most this many of the newest briefs are checked, so a long feed costs a bounded number of receipt reads. */
export const SPONSOR_CHECKS = 100;

/**
 * The ids of the briefs whose fee a paymaster paid, from each brief's transaction receipt on Base (the newest
 * SPONSOR_CHECKS; one read per transaction, which the site's RPC batches). A receipt that cannot be read marks nothing:
 * the feed then shows no chip for that brief, never a guess.
 */
export async function sponsoredBriefs(client: Pick<LedgerClient, "getTransactionReceipt">, briefs: readonly Brief[]): Promise<Set<number>> {
  const newest = [...briefs].sort((a, b) => b.id - a.id).slice(0, SPONSOR_CHECKS);
  const receipts = new Map<string, Promise<readonly ReceiptLog[] | null>>();
  const logsOf = (hash: Brief["txHash"]) => {
    const key = hash.toLowerCase();
    let read = receipts.get(key);
    if (!read) {
      read = client.getTransactionReceipt({ hash }).then(
        (r) => r.logs ?? [],
        () => null,
      );
      receipts.set(key, read);
    }
    return read;
  };
  const paid = await Promise.all(
    newest.map(async (b) => {
      const logs = await logsOf(b.txHash);
      return logs ? paymasterOf(logs, b.from) : null;
    }),
  );
  return new Set(newest.filter((_, i) => paid[i] !== null).map((b) => b.id));
}
