import { B20_DECIMALS } from "@/content/b20-nav";
import { isoOfDay, localTime } from "@/content/calendar";
import type { Bill } from "@/content/bill";
import { ACTIONS, type ActionName } from "@/content/decisions";
import type { RecordedLog } from "@/content/facts";
import { clockLabel, dayLabel } from "@/content/format";
import addresses from "@/content/generated/base-addresses.json";
import { RECORDED_LATEST, RECORDED_TOTAL } from "@/content/recorded-latest";
import { REASONS, type ReasonCode } from "@/content/reasons";
import type { MainnetDecision, SenderLabel } from "@/lib/chain/ledger";

/**
 * One Decision of the mainnet vault as the landing shows it. Plain values only: the landing ships no ABI decoder in its
 * first load, so the recorded Decisions are read by the small decoder below and the live ones by the ledger's loader,
 * which the landing loads after it has painted (VaultDecisions.tsx).
 */
export interface VaultRow {
  key: string;
  txHash: `0x${string}`;
  /** Decimal. */
  block: string;
  /** Unix seconds of the block, or null when it was not read. */
  timestamp: number | null;
  /** "Tue 24 Nov 11:59" in New York, or "block N". */
  timeLabel: string;
  action: ActionName;
  symbol: string;
  /** "$5.00" for a USDC amount. */
  amountLabel: string;
  allowed: boolean;
  reason: ReasonCode;
  /** Decimal, or null when the receipt was not read. */
  gasUsed: string | null;
  /** For a PAY_EXPENSE, what is known of the bill (content/bill.ts); null for every other action. */
  bill: Bill | null;
  /** The bytes32 the Decision committed to. */
  rationaleHash: `0x${string}`;
  /** Who sent it, as /ledger labels it ("agent", "owner, by hand"...), or null while that is not known. */
  sender: SenderLabel | null;
}

/** What the live read knows of a PAY_EXPENSE beyond its log: whether its blob is a bill's, its payee, the vault's owner. */
export interface BillContext {
  compute?: boolean;
  payee?: string | null;
  owner?: string | null;
}

function billOf(action: ActionName, amountLabel: string, allowed: boolean, ctx: BillContext): Bill | null {
  if (action !== "PAY_EXPENSE") return null;
  return { name: ctx.compute ? "Compute bill" : "Expense", amount: amountLabel, allowed, payee: ctx.payee ?? null, owner: ctx.owner ?? null };
}

/**
 * A live Decision from the ledger's loader (lib/chain/ledger.ts) as a row; vault-live.ts gives a bill its context and
 * the row its sender label.
 */
export function toVaultRow(d: MainnetDecision, bill: BillContext = {}, sender: SenderLabel | null = null): VaultRow {
  return {
    key: d.key,
    txHash: d.txHash,
    block: d.blockNumber.toString(),
    timestamp: d.timestamp,
    timeLabel: d.timeLabel,
    action: d.action,
    symbol: d.symbol,
    amountLabel: d.amountLabel,
    allowed: d.allowed,
    reason: d.reason,
    gasUsed: d.gasUsed === null ? null : d.gasUsed.toString(),
    bill: billOf(d.action, d.amountLabel, d.allowed, bill),
    rationaleHash: d.rationaleHash,
    sender,
  };
}

/**
 * "BUY NVDAc · $5.00"; an amount in the stock's own units already names it, "SELL 0.0039 AAPLc", so the card's line
 * stays one line at 320 px; a bill by its name, "Compute bill · $1.00", never as a trade.
 */
export function intentText(r: VaultRow): string {
  if (r.bill) return `${r.bill.name} · ${r.amountLabel}`;
  return r.amountLabel.endsWith(` ${r.symbol}`) ? `${r.action} ${r.amountLabel}` : `${r.action} ${r.symbol} · ${r.amountLabel}`;
}

/** The plate a Decision sits on: a paid bill on the neutral one, never Allowed; a refused bill is a refusal. */
export type PlateKind = "allowed" | "refused" | "bill";

export function plateOf(r: VaultRow): PlateKind {
  if (!r.allowed) return "refused";
  return r.bill ? "bill" : "allowed";
}

// The rules of lib/chain/ledger.ts and lib/chain/tokens.ts, which test/vault-decisions.test.tsx holds this decoder to.
const USDC_AMOUNT: ReadonlySet<ActionName> = new Set(["BUY", "BORROW", "REPAY", "PAY_EXPENSE"]);
const SYMBOLS: ReadonlyMap<string, string> = new Map(
  addresses
    .filter((a) => a.type === "address" && (a.name === "USDC" || (a.value.toLowerCase().startsWith("0xb2") && a.name.endsWith("C"))))
    .map((a) => [a.value.toLowerCase(), a.name === "USDC" ? "USDC" : `${a.name.slice(0, -1)}c`]),
);

const word = (data: string, i: number): bigint => BigInt(`0x${data.slice(2 + i * 64, 2 + (i + 1) * 64)}`);

function usd6(v: bigint): string {
  return `$${(Number(v) / 1e6).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** A B20 stock amount at most four decimals long, as lib/chain/ledger.ts prints one in the decimals() it reads. */
function b20Qty(v: bigint): string {
  return (Number(v) / 10 ** B20_DECIMALS).toLocaleString("en-US", { maximumFractionDigits: 4 });
}

/**
 * One recorded Decision log as a row: topics [event, intentId, token]; data, one word each, action, amount, allowed,
 * reason, rationaleHash (contracts/src/IMandateVaultEvents.sol, FACTS.decisionEvent).
 */
function recordedRow(l: RecordedLog): VaultRow {
  const action = ACTIONS[Number(word(l.data, 0))];
  const code = Number(word(l.data, 3));
  const reason: ReasonCode | undefined = code === 0 ? "OK" : REASONS[code - 1];
  if (action === undefined || reason === undefined) throw new Error(`recorded Decision ${l.transactionHash} does not decode`);
  const amount = word(l.data, 1);
  const token = `0x${(l.topics[2] ?? "").slice(26)}`.toLowerCase();
  const symbol = USDC_AMOUNT.has(action) && action !== "BUY" ? "USDC" : (SYMBOLS.get(token) ?? `${token.slice(0, 6)}…${token.slice(-4)}`);
  const t = localTime(l.blockTime);
  // A stock amount (a SELL's) in the B20 decimals every stock the record names has on Base (RECORDED_DECIMALS).
  const b20 = SYMBOLS.has(token) && symbol !== "USDC";
  const amountLabel = USDC_AMOUNT.has(action) ? usd6(amount) : b20 ? `${b20Qty(amount)} ${symbol}` : `${amount} raw ${symbol}`;
  const allowed = word(l.data, 2) === 1n;
  return {
    key: `${l.transactionHash}:${l.logIndex}`,
    txHash: l.transactionHash,
    block: l.blockNumber,
    timestamp: l.blockTime,
    timeLabel: `${dayLabel(isoOfDay(t.etDay))} ${clockLabel(t.minuteOfDay)}`,
    action,
    symbol,
    amountLabel,
    allowed,
    reason,
    gasUsed: l.gasUsed,
    // A recorded payment carries what its transaction says of the bill (RecordedLog.bill), held to the calldata and the
    // vault's owner() by test/recorded-decisions.test.ts; without it, it is an expense, payee not read.
    bill: billOf(action, amountLabel, allowed, l.bill ?? {}),
    rationaleHash: `0x${l.data.slice(2 + 4 * 64, 2 + 5 * 64)}`,
    sender: l.sender,
  };
}

/** Recorded Decision logs as rows, newest first. */
export function recordedRows(logs: readonly RecordedLog[]): VaultRow[] {
  return [...logs]
    .sort((a, b) => (a.blockNumber === b.blockNumber ? a.logIndex - b.logIndex : Number(BigInt(a.blockNumber) - BigInt(b.blockNumber))))
    .map(recordedRow)
    .reverse();
}

/**
 * The newest Decisions recorded in this build, newest first (content/recorded-latest.ts): the rows the landing shows
 * before its read of Base lands and if it fails. RECORDED_TOTAL is how many this build records in all.
 */
export const RECORDED_ROWS: readonly VaultRow[] = recordedRows(RECORDED_LATEST);
export { RECORDED_TOTAL };
