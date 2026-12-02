import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { toBytes, keccak256, type Hash, type Hex } from "viem";
import { formatQty } from "@/components/ledger/format";
import briefsSnapshot from "@/content/generated/briefs-snapshot.json";
import decisionsSnapshot from "@/content/generated/decisions-snapshot.json";
import deployments from "@/content/generated/deployments.json";
import { RECORD_MOMENTS } from "@/content/record";
import { RECORDED_CALLDATA } from "@/content/recorded-calldata";
import { MAINNET_DECISIONS, RECORDED_DECIMALS } from "@/content/recorded-decisions";
import { REASON_LABEL, type ReasonCode } from "@/content/reasons";
import { decodeVaultLogs, type DecisionEvent } from "@/lib/chain/events";
import { formatUsd6, verifyJournal, type SenderLabel } from "@/lib/chain/ledger";
import { canon, claudeWrote, decodeExecuteInput } from "@/lib/chain/rationale";
import { symbolOf } from "@/lib/chain/tokens";

// What a banner may print, read from the repository's committed files: the recorded Decisions, their calldata and their
// decoders, the deployments table, the fork-evals README's stamp table, the verify-by-hand transcript, the test fixtures
// that are byte copies of the agent's public journal, and the committed keyless reads of the cap change. Nothing here reads the network: lib/banner/live.ts does, and the
// generator stops when what it reads disagrees with what these files say.

/** The repository's root: web/lib/banner is three folders down. */
export const REPO_ROOT = fileURLToPath(new URL("../../../", import.meta.url));
/** The folder of the byte-copied journal rows and the captured runs the tests read. */
export const FIXTURE_DIR = join(REPO_ROOT, "web/test/fixtures/banner");

/** A committed text file, its line ends as git stores them (a Windows checkout may hold CRLF). */
const read = (rel: string) => readFileSync(join(REPO_ROOT, rel), "utf8").replace(/\r\n/g, "\n");

/** One vault Decision as content/recorded-decisions.ts records it, decoded by the site's own decoder. */
export interface RecordedDecision {
  txHash: Hash;
  blockNumber: number;
  logIndex: number;
  blockTime: number;
  gasUsed: number;
  sender: SenderLabel;
  action: DecisionEvent["action"];
  /** The token the Decision names, in lowercase. */
  token: string;
  symbol: string;
  /** "$4.68" for a BUY's or a PAY_EXPENSE's USDC amount, "0.0039 AAPLc" for a SELL's stock amount, as /ledger prints each. */
  amount: string;
  allowed: boolean;
  reason: ReasonCode;
  reasonLabel: string;
  rationaleHash: Hex;
}

/**
 * A Decision's amount as /ledger prints it: a BUY's and a PAY_EXPENSE's in USDC, a SELL's in the stock, in the decimals
 * the record holds for it (content/recorded-decisions.ts RECORDED_DECIMALS). A banner prints no other action's amount.
 */
function amountOf(event: DecisionEvent): string {
  if (event.action === "BUY" || event.action === "PAY_EXPENSE") return formatUsd6(event.amount);
  const decimals = RECORDED_DECIMALS[event.token.toLowerCase()];
  if (event.action === "SELL" && decimals !== undefined) return `${formatQty(event.amount, decimals)} ${symbolOf(event.token)}`;
  throw new Error(`${event.txHash} is a ${event.action}: a banner prints a BUY's or a PAY_EXPENSE's USDC amount or a SELL's stock amount only`);
}

/** Every recorded Decision, oldest first, decoded with lib/chain/events.ts decodeVaultLogs. */
export function recordedDecisions(): RecordedDecision[] {
  return MAINNET_DECISIONS.value.map((log) => {
    const [event] = decodeVaultLogs([{ blockNumber: log.blockNumber, logIndex: log.logIndex, transactionHash: log.transactionHash, topics: [...log.topics], data: log.data }]);
    if (!event || event.name !== "Decision") throw new Error(`${log.transactionHash} log ${log.logIndex} is not a Decision log`);
    return {
      txHash: log.transactionHash.toLowerCase() as Hash,
      blockNumber: Number(log.blockNumber),
      logIndex: log.logIndex,
      blockTime: log.blockTime,
      gasUsed: Number(log.gasUsed),
      sender: log.sender,
      action: event.action,
      token: event.token.toLowerCase(),
      symbol: symbolOf(event.token),
      amount: amountOf(event),
      allowed: event.allowed,
      reason: event.reason,
      reasonLabel: REASON_LABEL[event.reason],
      rationaleHash: event.rationaleHash,
    };
  });
}

/** The recorded Decision with this transaction hash. */
export function decisionOf(txHash: string): RecordedDecision {
  const d = recordedDecisions().find((x) => x.txHash === txHash.toLowerCase());
  if (!d) throw new Error(`${txHash} is not a Decision content/recorded-decisions.ts records`);
  return d;
}

export interface Deployment {
  contract: string;
  address: string;
  /** The block of its deploy transaction, as the committed snapshot of its logs starts there. */
  deployBlock: number;
}

/** The vault and the inbox of deployments/README.md, with the deploy block each committed log snapshot starts at. */
export function deploymentsOf(): { vault: Deployment; inbox: Deployment } {
  const row = (name: string) => {
    const r = deployments.find((d) => d.network === "Base mainnet" && d.contract === name);
    if (!r) throw new Error(`deployments/README.md has no Base mainnet ${name}`);
    return r;
  };
  const vault = row("MandateVault");
  const inbox = row("MaatInbox");
  if (vault.address.toLowerCase() !== decisionsSnapshot.vault.toLowerCase()) throw new Error("the Decision snapshot is of another vault");
  if (inbox.address.toLowerCase() !== briefsSnapshot.inbox.toLowerCase()) throw new Error("the Brief snapshot is of another inbox");
  return {
    vault: { contract: vault.contract, address: vault.address, deployBlock: Number(decisionsSnapshot.floor) },
    inbox: { contract: inbox.contract, address: inbox.address, deployBlock: Number(briefsSnapshot.floor) },
  };
}

/** The agent's first sell: the first recorded Decision whose action is SELL. */
export function firstSell(): RecordedDecision {
  const d = recordedDecisions().find((x) => x.action === "SELL");
  if (!d) throw new Error("content/recorded-decisions.ts records no SELL");
  return d;
}

export const CALLDATA_SRC = "web/content/recorded-calldata.ts";

/**
 * A recorded Decision's calldata (content/recorded-calldata.ts), split by lib/chain/rationale.ts decodeExecuteInput:
 * the sender, the input, and Claude's sentence, the `t` of its maat:v1 blob when Claude wrote it (claudeWrote), with
 * the keccak256 of the blob's bytes and the rationaleHash the intent carries.
 */
export function recordedCall(txHash: string): { from: string; input: string; claude: { text: string; model: string } | null; blobHash: Hash | null; intentHash: Hash } {
  const tx = RECORDED_CALLDATA[txHash.toLowerCase() as Hash];
  if (!tx) throw new Error(`${CALLDATA_SRC} holds no calldata for ${txHash}`);
  const call = decodeExecuteInput(tx.input);
  if (!call) throw new Error(`${txHash}'s recorded calldata is not a direct execute call`);
  const f = call.blob.status === "v1" ? call.blob.fields : null;
  const claude = f && f.m !== undefined && claudeWrote(f) ? { text: f.t, model: f.m } : null;
  return { from: tx.from.toLowerCase(), input: tx.input.toLowerCase(), claude, blobHash: call.blobHash, intentHash: call.intentRationaleHash };
}

export const DECISION_TXS = "web/test/fixtures/decision-txs.json";

export interface CapChange {
  /** The block of the last of the stocks' cap changes to apply, and its time. */
  block: number;
  blockTime: number;
  /** maxWeightBps before and after it. */
  before: number;
  after: number;
  /** The stock tokens it changed, in lowercase. */
  stocks: string[];
}

/** The owner's timelocked change of the stocks' weight caps, as the committed keyless reads give it (decision-txs.json caps). */
export function capChange(): CapChange {
  const caps = (JSON.parse(read(DECISION_TXS)) as { caps?: Partial<CapChange> }).caps;
  if (!caps || !Number.isInteger(caps.block) || !Number.isInteger(caps.blockTime) || !Number.isInteger(caps.before) || !Number.isInteger(caps.after) || !Array.isArray(caps.stocks)) {
    throw new Error(`${DECISION_TXS} has no complete caps read`);
  }
  return { block: caps.block!, blockTime: caps.blockTime!, before: caps.before!, after: caps.after!, stocks: caps.stocks.map((s) => s.toLowerCase()) };
}

/** The Thanksgiving refusal's sentence of Claude's rationale, as content/record.ts carries it. */
export function recordQuote(txHash: string): string {
  const m = RECORD_MOMENTS.find((x) => x.txHash.toLowerCase() === txHash.toLowerCase());
  if (!m?.quote) throw new Error(`content/record.ts holds no quote for ${txHash}`);
  return m.quote;
}

export interface FilmExpect {
  hash: string;
  event: string;
  contract: string;
  reason: string;
  sender: string;
  etDate: string;
}

/** film/txs.json's expectation for one of its keys. */
export function filmExpect(key: string): FilmExpect {
  const f = JSON.parse(read("film/txs.json")) as { txs: Record<string, { hash: string | null; expect: Omit<FilmExpect, "hash"> }> };
  const t = f.txs[key];
  if (!t?.hash) throw new Error(`film/txs.json has no tx for ${key}`);
  return { hash: t.hash.toLowerCase(), ...t.expect };
}

// ---- verify.mjs and the transcript docs/guides/verify-by-hand.mdx commits

export const VERIFY_SCRIPT = "skills/maat-market-guard/scripts/verify.mjs";
export const VERIFY_DOC = "web/content/docs/guides/verify-by-hand.mdx";

/** The verify.mjs output verify-by-hand.mdx commits, the block after "Output, with long hashes shortened here:". */
export function verifyTranscript(): string[] {
  const mdx = read(VERIFY_DOC);
  const m = /Output, with long hashes shortened here:\s*```text\n([\s\S]*?)\n```/.exec(mdx);
  if (!m) throw new Error(`${VERIFY_DOC} has no verify.mjs transcript`);
  return m[1]!.split("\n");
}

/** The tx the transcript's command checks, and the journal file it names. */
export function verifyCommand(): { tx: Hash; journal: string } {
  const mdx = read(VERIFY_DOC);
  const m = /node verify\.mjs --tx (0x[0-9a-f]{64}) --rpc \S+ \\\n\s*--journal \S*\/(\d{4}-\d{2}-\d{2}\.jsonl)/.exec(mdx);
  if (!m) throw new Error(`${VERIFY_DOC} has no verify.mjs command`);
  return { tx: m[1] as Hash, journal: m[2]! };
}

/**
 * A verify.mjs line as the docs print it: every 32-byte 0x hash and every bare 40-hex commit kept to its first eight
 * and last four digits with "…" between. Addresses stay whole, as the transcript prints the vault's.
 */
export function shortenVerifyLine(line: string): string {
  return line
    .replace(/\b0x([0-9a-f]{8})[0-9a-f]{52}([0-9a-f]{4})\b/g, "0x$1…$2")
    .replace(/(?<![0-9a-fx])([0-9a-f]{8})[0-9a-f]{28}([0-9a-f]{4})(?![0-9a-f])/g, "$1…$2");
}

/** The script's own placeholders: what it calls the RPC and the journal in its usage line. */
export function verifyUsage(): { rpc: string; text: string } {
  const text = read(VERIFY_SCRIPT);
  const m = /node verify\.mjs --tx <hash> --rpc (<[a-z]+>)/.exec(text);
  if (!m) throw new Error(`${VERIFY_SCRIPT} has no usage line`);
  return { rpc: m[1]!, text };
}

/** What the B3 chips claim about verify.mjs, each read from the file itself. */
export function verifyScriptFacts(): { imports: string[]; builtinsOnly: boolean; readsEnv: boolean; sends: boolean } {
  const text = read(VERIFY_SCRIPT);
  const imports = [...text.matchAll(/^import\s[^;]*?from\s+"([^"]+)";/gm)].map((m) => m[1]!);
  const dynamic = [...text.matchAll(/\bimport\(\s*["']([^"']+)["']\s*\)|\brequire\(\s*["']([^"']+)["']\s*\)/g)].map((m) => m[1] ?? m[2]!);
  const all = [...imports, ...dynamic];
  return {
    imports: all,
    builtinsOnly: all.length > 0 && all.every((s) => s.startsWith("node:")),
    readsEnv: /process\.env/.test(text),
    sends: /eth_send(Raw)?Transaction|personal_sign|eth_sign\b|signTransaction|privateKey/i.test(text),
  };
}

export const RECOUNT_SCRIPT = "scripts/recount.mjs";

/** What B6's NO KEY chip claims about recount.mjs, read from the file itself: it reads no secret and never signs or sends. */
export function recountScriptFacts(): { noKey: boolean } {
  const text = read(RECOUNT_SCRIPT);
  return { noKey: !/process\.env/.test(text) && !/eth_send(Raw)?Transaction|personal_sign|eth_sign\b|signTransaction|privateKey/i.test(text) };
}

// ---- the fork-evals preregistration stamp

export const FORK_EVALS_README = "docs/security/fork-evals/README.md";
export const PREREG_FILE = "docs/security/fork-evals/prereg.json";

export interface StampTable {
  file: string;
  commit: string;
  /** Unix seconds of the commit, as the README gives it. */
  committedAt: number;
  bytes: number;
  sha256: string;
  eas: string;
  tx: Hash;
  owner: string;
  block: number;
  /** Unix seconds of the stamp, as the README gives it. */
  stampedAt: number;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function utcSeconds(day: string, month: string, year: string, clock: string): number {
  const mi = MONTHS.indexOf(month);
  const [h, m, s] = clock.split(":").map(Number);
  if (mi < 0 || h === undefined || m === undefined || s === undefined) throw new Error(`not a date: ${day} ${month} ${year} ${clock}`);
  return Date.UTC(Number(year), mi, Number(day), h, m, s) / 1000;
}
const int = (s: string) => Number(s.replaceAll(",", ""));

/** The "Timestamp on Base" table of docs/security/fork-evals/README.md. */
export function stampTable(): StampTable {
  const md = read(FORK_EVALS_README);
  const file = /\| File \| `([^`]+)` at `([0-9a-f]{40})` \([^)]*committed (\d+) (\w{3}) (\d{4}), (\d\d:\d\d:\d\d) UTC\), ([\d,]+) bytes \|/.exec(md);
  const sha = /\| sha256 \| `([0-9a-f]{64})` \|/.exec(md);
  const eas = /\| Contract \| EAS `(0x[0-9a-fA-F]{40})`/.exec(md);
  const tx = /\| Transaction \| \[`(0x[0-9a-f]{64})`\]\([^)]*\), from the owner `(0x[0-9a-fA-F]{40})`, block ([\d,]+) \|/.exec(md);
  const at = /\| Stamped at \| (\d+) (\w{3}) (\d{4}), (\d\d:\d\d:\d\d) UTC/.exec(md);
  if (!file || !sha || !eas || !tx || !at) throw new Error(`${FORK_EVALS_README} has no complete "Timestamp on Base" table`);
  return {
    file: file[1]!,
    commit: file[2]!,
    committedAt: utcSeconds(file[3]!, file[4]!, file[5]!, file[6]!),
    bytes: int(file[7]!),
    sha256: sha[1]!,
    eas: eas[1]!,
    tx: tx[1] as Hash,
    owner: tx[2]!,
    block: int(tx[3]!),
    stampedAt: utcSeconds(at[1]!, at[2]!, at[3]!, at[4]!),
  };
}

/** sha256 and size of the working tree's prereg.json; the README says it is unchanged since the stamped commit. */
export function preregDigest(bytes: Buffer = readFileSync(join(REPO_ROOT, PREREG_FILE))): { sha256: string; bytes: number } {
  return { sha256: createHash("sha256").update(bytes).digest("hex"), bytes: bytes.length };
}

/** check-timestamp.mjs's command as the README gives it: the file, the commit and the tx. */
export function checkTimestampCommand(): { file: string; commit: string; tx: string } {
  const m = /node ops\/evals\/check-timestamp\.mjs (\S+) ([0-9a-f]{40}) --tx (0x[0-9a-f]{64})/.exec(read(FORK_EVALS_README));
  if (!m) throw new Error(`${FORK_EVALS_README} has no check-timestamp command`);
  return { file: m[1]!, commit: m[2]!, tx: m[3]! };
}

// ---- the agent's journal rows (byte copies of origin/agent-journal, re-hashed here)

export interface JournalDay {
  name: string;
  text: string;
  rows: { line: number; hash: Hash; fields: Readonly<Record<string, unknown>> }[];
}

/** A whole journal day file: every row verified, from GENESIS, by lib/chain/ledger.ts verifyJournal. */
export function journalDay(name: string, text: string): JournalDay {
  const chain = verifyJournal([{ name, text }]);
  if (chain.failure) throw new Error(`${name} line ${chain.failure.line}: ${chain.failure.problem}`);
  return { name, text, rows: chain.rows.map((r) => ({ line: r.line, hash: r.hash, fields: r.fields })) };
}

/** One journal row out of its day: canonical JSON whose `hash` is keccak256 of its other fields, as verifyJournal checks. */
export function journalRow(text: string): Readonly<Record<string, unknown>> {
  const fields = JSON.parse(text) as Record<string, unknown>;
  if (canon(fields) !== text) throw new Error("the journal row is not in canonical form");
  const { hash, ...rest } = fields;
  if (keccak256(toBytes(canon(rest))) !== hash) throw new Error("the journal row's hash is not keccak256 of its other fields");
  return fields;
}

/** A committed fixture of this folder, as text. */
export const fixture = (name: string) => readFileSync(join(FIXTURE_DIR, name), "utf8");
