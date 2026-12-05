// Which briefs had their network fee paid by a paymaster, read from Base (gasless plan §2.3, "Disclosure, read from the
// chain", and PR-5): the /proof line "Of N outside briefs, M had their network fee paid by a paymaster." kept apart from
// the counting rule's nine lines, which it never changes. A brief sent from a smart account (Base Account) rides in an
// ERC-4337 bundle: the EntryPoint runs each user operation, then emits UserOperationEvent(userOpHash, sender, paymaster,
// nonce, success, actualGasCost, actualGasUsed) for it, and a non-zero `paymaster` means that contract paid the fee, not
// the account. A brief from a browser wallet's own transaction leaves no such event, and counts as paid by its sender.
// It has no import and only erasable types, so the page loads it with import() once it has briefs to check, and
// `node scripts/recount.mjs` runs this same file with Node's own type stripping, as it runs team.ts.

/** One JSON-RPC call: its result, or a thrown error (team.ts Rpc). */
export type PaidRpc = (method: string, params: unknown[]) => Promise<unknown>;

/**
 * The ERC-4337 EntryPoints whose events count, lowercased: v0.6, which Coinbase Smart Wallet (Base Account) uses, and
 * v0.7. The same addresses as ops/paymaster-proxy/src/config.ts, from the eth-infinitism release notes. An event from
 * any other address is ignored, so no other contract can claim a fee was paid.
 */
export const ENTRY_POINTS: readonly string[] = ["0x5ff137d4b0fdcd49dca30c7cf57e578a026d2789", "0x0000000071727de22e5e9d8baf0edac6f37da032"];

/**
 * topic0 of IEntryPoint's UserOperationEvent, the same in v0.6 and v0.7: keccak256 of
 * "UserOperationEvent(bytes32,address,address,uint256,bool,uint256,uint256)". Node has no keccak, so it is written
 * here; test/proof-sponsored.test.ts computes it with viem.
 */
export const USER_OPERATION_EVENT = "0x49628fd1471006c1482da88028e9ce4dbb080b815c9b0344d39e5a8e6ec1419f";

/** Receipts in flight at once: one batch of the page's client, as team.ts READ_WORKERS reads transactions. */
export const PAID_READ_WORKERS = 25;

/** A log of a transaction receipt as the RPC gives it. */
export interface PaidLog {
  address: string;
  topics: readonly string[];
  data: string;
  logIndex: string | number;
}

/** The fields of a Brief log this reads: its transaction and where in it the Brief log is. */
export interface PaidBrief {
  id: number;
  from: string;
  txHash: string;
  logIndex: number;
}

/** The outside and team briefs, as the rule splits them, and how many of each had their fee paid by a paymaster. */
export interface PaidCount {
  outside: number;
  outsidePaid: number;
  team: number;
  teamPaid: number;
}

const ZERO_ADDRESS = `0x${"0".repeat(40)}`;
const addressOf = (topic: string) => `0x${topic.slice(-40)}`.toLowerCase();

/**
 * The paymaster that paid the fee of the user operation that emitted `brief`, from its receipt's logs, or null. The
 * EntryPoint emits a user operation's UserOperationEvent right after that operation's own logs, so the operation of a
 * Brief log is closed by the first EntryPoint UserOperationEvent after it. That event must name the brief's sender as
 * its `sender`, report success and name a paymaster other than the zero address; any other case is null: a plain
 * transaction from a browser wallet, an account that paid its own fee, or a log that does not line up.
 */
export function paidBy(logs: readonly PaidLog[], brief: Pick<PaidBrief, "from" | "logIndex">): string | null {
  const op = logs
    .filter(
      (l) =>
        Number(l.logIndex) > brief.logIndex &&
        ENTRY_POINTS.includes(String(l.address).toLowerCase()) &&
        l.topics.length === 4 &&
        String(l.topics[0]).toLowerCase() === USER_OPERATION_EVENT,
    )
    .sort((a, b) => Number(a.logIndex) - Number(b.logIndex))[0];
  if (!op || addressOf(String(op.topics[2])) !== brief.from.toLowerCase()) return null;
  // The data words: nonce, success, actualGasCost, actualGasUsed.
  const data = String(op.data);
  if (!/^0x[0-9a-fA-F]{256}$/.test(data) || BigInt(`0x${data.slice(66, 130)}`) === 0n) return null;
  const paymaster = addressOf(String(op.topics[3]));
  return paymaster === ZERO_ADDRESS ? null : paymaster;
}

/**
 * The ids of `briefs` whose fee a paymaster paid, from each brief's transaction receipt (one read per transaction,
 * PAID_READ_WORKERS at a time). A receipt the RPC does not give, or a read that fails, throws: the line then says not
 * read, never a guess.
 */
export async function readPaid(rpc: PaidRpc, briefs: readonly PaidBrief[], signal?: AbortSignal): Promise<Set<number>> {
  const hashes = [...new Set(briefs.map((b) => b.txHash.toLowerCase()))];
  const logsOf = new Map<string, readonly PaidLog[]>();
  let next = 0;
  const worker = async () => {
    while (next < hashes.length) {
      const hash = hashes[next++] as string;
      if (signal?.aborted) throw new DOMException("The fee read was aborted.", "AbortError");
      const receipt = (await rpc("eth_getTransactionReceipt", [hash])) as {
        logs?: PaidLog[];
      } | null;
      if (!receipt || !Array.isArray(receipt.logs)) throw new Error(`the RPC has no receipt for ${hash}, the transaction of a brief`);
      logsOf.set(hash, receipt.logs);
    }
  };
  await Promise.all(Array.from({ length: Math.min(PAID_READ_WORKERS, hashes.length) }, worker));
  return new Set(briefs.filter((b) => paidBy(logsOf.get(b.txHash.toLowerCase()) ?? [], b) !== null).map((b) => b.id));
}

/**
 * The fee line's numbers: `briefs` split as the rule splits them (a brief from a member of `team`, the whole team set,
 * is a team brief; every other one, hidden or not, an outside brief), and how many of each are in `paid`.
 */
export function countPaid(briefs: readonly Pick<PaidBrief, "id" | "from">[], team: readonly { address: string }[], paid: ReadonlySet<number>): PaidCount {
  const members = new Set(team.map((m) => m.address.toLowerCase()));
  const out: PaidCount = { outside: 0, outsidePaid: 0, team: 0, teamPaid: 0 };
  for (const b of briefs) {
    const inside = members.has(b.from.toLowerCase());
    out[inside ? "team" : "outside"] += 1;
    if (paid.has(b.id)) out[inside ? "teamPaid" : "outsidePaid"] += 1;
  }
  return out;
}
