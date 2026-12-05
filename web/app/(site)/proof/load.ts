import type { Address, Hex, PublicClient } from "viem";
import { browserStorage, loadCache } from "@/lib/chain/cache";
import { readBriefs, type BriefRead, type InboxDeployment } from "@/lib/chain/inbox";
import type { LedgerClient } from "@/lib/chain/load";
import { rpcFailure, type RpcFailure } from "@/lib/chain/rpc-error";
import { parseSnapshot, snapshotId } from "@/lib/chain/snapshot";
import { countBriefs, countDecisions, type DecisionCount, type ProofCount, type ProofLists } from "./count";
import { LOG_WORKERS, snapshotSeed, traceTeam, type Rpc, type TeamInputs, type TeamTrace, type VaultSeed } from "./team";
import { readVerifiedAccounts } from "./verified";

/** The reads /proof makes: the ledger's, plus raw JSON-RPC requests for the team trace. A viem PublicClient has both. */
export type ProofClient = LedgerClient & Pick<PublicClient, "request">;

/** What a failed chunk of the Brief log scan leaves. */
export const SCAN_GAP = "Some blocks of the Brief logs could not be read, so briefs may be missing.";

export interface ProofRead {
  count: ProofCount;
  /** The Verified Account column, or null when it could not be read (`verifiedError` says why). */
  verified: Map<string, Hex | null> | null;
  /** The failed read's code and the RPC's own words, kept from the error itself, so a 429 is named RATE_LIMITED. */
  verifiedError: RpcFailure | null;
  /** False when a chunk of the log scan failed or the team trace has a gap; no brief line has a number then. */
  complete: boolean;
  /** Why the read is not complete, one sentence each. */
  problems: string[];
  /** The block the briefs were read to; the team set, the vault's Decisions and the column are read at this block too. */
  head: bigint;
  /** The blocks whose Brief logs came from the committed Brief snapshot, once Base confirmed it, or null. */
  briefsFrom: BriefRead["fromSnapshot"];
  team: TeamTrace;
  /** The Decision lines, from the vault's Decision logs the trace read, or null when it read no vault. */
  decisions: DecisionCount | null;
  /** Every Brief log read, in id order: the fee line (paid.ts) reads each one's receipt. */
  briefs: BriefRead["briefs"];
}

/** Raw JSON-RPC over the page's client, for team.ts, which the recount runs over fetch. */
export const clientRpc =
  (client: Pick<PublicClient, "request">): Rpc =>
  (method, params) =>
    client.request({ method, params } as never) as Promise<unknown>;

/** Logs /proof may start from instead of reading every block from the vault's and the inbox's deploy. */
export interface ProofSeeds {
  /** The committed snapshot, as /data/decisions-snapshot.json serves it (parsed JSON), or a promise of it. */
  snapshot?: unknown;
  /**
   * The committed Brief snapshot, as /data/briefs-snapshot.json serves it (parsed JSON), or a promise of it. readBriefs
   * takes its logs below the reorg window once Base confirms each one, and reads only the blocks after them.
   */
  briefs?: unknown;
  /** Where the ledger keeps its cache of the vault's logs: this browser's localStorage unless given. */
  storage?: Storage | null;
}

/**
 * The seed of `vault` that reaches the highest block: the committed snapshot below its reorg window, or the ledger's
 * browser cache. The trace checks every log it takes from either against its receipt (team.ts), so neither is trusted.
 * A cache that took logs from a snapshot is used only while the site serves that same file, the rule loadLedger keeps
 * it by (lib/chain/load.ts), so a file that is replaced or removed takes with it what it left in this browser.
 */
export async function vaultSeed(vault: string, seeds: ProofSeeds): Promise<VaultSeed | null> {
  const raw = await Promise.resolve(seeds.snapshot).catch(() => null);
  const file = snapshotSeed(raw, vault);
  const served = file ? parseSnapshot(raw, vault as Address) : null;
  const stored = loadCache(vault as Address, seeds.storage === undefined ? browserStorage() : seeds.storage);
  const cached = stored && (!stored.snapshot || (served !== null && snapshotId(served) === stored.snapshot)) ? stored : null;
  const cache: VaultSeed | null = cached
    ? { source: "cache", vault: vault.toLowerCase(), from: BigInt(cached.from), to: BigInt(cached.to), logs: cached.logs, anchor: null }
    : null;
  if (!file || !cache) return file ?? cache;
  return cache.to > file.to ? cache : file;
}

/**
 * Everything /proof shows, from the chain: every Brief log of the inbox up to the head (the /ask reader), the team set
 * traced at the head from those logs, the vault's and the committed lists, the briefs counted by the rule, the vault's
 * Decisions the trace read, each on its line, then the Verified Account of each outside wallet, read at the head block
 * and judged at its timestamp. An incomplete read gives no column, since its lines show no number. The vault's and the
 * inbox's logs may start from `seeds` (ProofSeeds); both scans read LOG_WORKERS windows at a time.
 */
export async function readProof(
  client: ProofClient,
  config: { inbox: Pick<InboxDeployment, "inbox" | "deployTx">; deployments: TeamInputs["deployments"] },
  lists: ProofLists,
  signal?: AbortSignal,
  seeds: ProofSeeds = {},
): Promise<ProofRead> {
  // The head first, so the trace reads the vault's logs to it while the Brief logs are read.
  const head = await client.getBlockNumber();
  const scan = readBriefs(client, {
    inbox: config.inbox.inbox,
    deployTx: config.inbox.deployTx,
    head,
    signal,
    concurrency: LOG_WORKERS,
    snapshot: seeds.briefs,
  });
  const vault = config.deployments.find((r) => r.contract === "MandateVault" && r.address.trim() !== "")?.address.trim();
  // The trace takes a team wallet's briefs as its sends from the Brief logs read here, so it reads none twice.
  const inputs = {
    team: lists.team,
    sends: lists.sends,
    stops: lists.stops,
    deployments: config.deployments,
    briefScan: scan,
    vaultSeed: vault ? vaultSeed(vault, seeds) : null,
  };
  const [read, team] = await Promise.all([scan, traceTeam(clientRpc(client), inputs, head, signal)]);
  const count = countBriefs(read.briefs, { ...lists, team: team.members });
  const problems = [...(read.complete ? [] : [SCAN_GAP]), ...team.gaps];
  const base = { count, complete: problems.length === 0, problems, head: read.head, briefsFrom: read.fromSnapshot, team, decisions: countDecisions(team), briefs: read.briefs };
  if (!base.complete || count.outsideWallets.length === 0) return { ...base, verified: new Map(), verifiedError: null };
  try {
    const block = await client.getBlock({ blockNumber: read.head });
    const verified = await readVerifiedAccounts(
      client,
      count.outsideWallets.map((w) => w.address),
      { blockNumber: read.head, now: block.timestamp },
    );
    return { ...base, verified, verifiedError: null };
  } catch (e) {
    if (signal?.aborted) throw e;
    return { ...base, verified: null, verifiedError: rpcFailure(e) };
  }
}
