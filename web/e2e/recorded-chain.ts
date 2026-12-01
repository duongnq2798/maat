import { getAddress, type Address, type Hash, type Hex } from "viem";
import addresses from "../content/generated/base-addresses.json" with { type: "json" };
import deployments from "../content/generated/deployments.json" with { type: "json" };
import snapshot from "../content/generated/decisions-snapshot.json" with { type: "json" };
import type { RefusalCode } from "../content/reasons";
import { MAINNET_DECISIONS, RECORDED_DECIMALS } from "../content/recorded-decisions";
import { deploymentConfig } from "../lib/chain/config";
import txs from "../test/fixtures/decision-txs.json" with { type: "json" };
import { decisionLog } from "../test/helpers/fake-ledger";
import type { FakeScenario } from "./fake-rpc";

// The Base mainnet vault as this build records it, for the fake RPC of e2e/fake-rpc.ts: the committed snapshot's logs
// (content/generated/decisions-snapshot.json), each Decision's block time and gas (content/recorded-decisions.ts) and
// its sender and calldata (test/fixtures/decision-txs.json), so /ledger reads every recorded Decision with its maat:v1
// blob, and Base gives the snapshot's block the hash the file records. Each stock has the decimals it has on Base
// (RECORDED_DECIMALS), so a recorded SELL reads as it does there. Only the treasury is made up: the vault holds what
// `TREASURY` says, which no spec reads as a fact about the real vault.

const addr = (name: string) => getAddress(addresses.find((a) => a.name === name)!.value);
const RECORDED = deploymentConfig(deployments)!;

export const RECORDED_VAULT: Address = RECORDED.vault;
/** The vault's deploy block on Base. */
export const RECORDED_DEPLOY = BigInt(snapshot.floor);
/** The committed snapshot's block N. */
export const RECORDED_SNAPSHOT_BLOCK = BigInt(snapshot.block);
/** The fake head: 3,000 blocks above N, so the page reads the window and the blocks past it. */
export const RECORDED_HEAD = RECORDED_SNAPSHOT_BLOCK + 3_000n;

const last = MAINNET_DECISIONS.value.at(-1)!;
/** Base makes a block every 2 s: the time of block `n`, counted from the newest recorded Decision. */
const timeOf = (n: bigint) => last.blockTime + Number(n - BigInt(last.blockNumber)) * 2;

const NVDAC = addr("NVDAC");
const GOOGLC = addr("GOOGLC");
const AAPLC = addr("AAPLC");
const FEED: Record<string, Address> = { [NVDAC]: addr("NVDA_FEED"), [GOOGLC]: addr("GOOGL_FEED"), [AAPLC]: addr("AAPL_FEED") };
const CREDIT = getAddress(deployments.find((d) => d.contract === "AaveV4CreditAdapter")!.address);
const CALENDAR = getAddress(deployments.find((d) => d.contract === "MarketCalendar")!.address);
const SWAP = getAddress(deployments.find((d) => d.contract === "AerodromeSwapAdapter")!.address);
const AGENT = getAddress(Object.values(txs.txs).find((t) => t.from.toLowerCase() !== txs.owner.toLowerCase())!.from);

const receipts: Record<string, { block: bigint; gasUsed: bigint }> = {
  [RECORDED.deployTx!.toLowerCase()]: { block: RECORDED_DEPLOY, gasUsed: 4_000_000n },
};
for (const l of snapshot.logs) receipts[l.transactionHash.toLowerCase()] ??= { block: BigInt(l.blockNumber), gasUsed: 60_000n };
for (const d of MAINNET_DECISIONS.value) receipts[d.transactionHash.toLowerCase()] = { block: BigInt(d.blockNumber), gasUsed: BigInt(d.gasUsed) };

/** Each stock's decimals on Base, as the record holds them. */
const decimalsOf = (t: Address) => RECORDED_DECIMALS[t.toLowerCase()]!;

/** The made-up treasury: about $5 of each stock (0.026 NVDAc, 0.015 GOOGLc, 0.017 AAPLc) and $15 of USDC, no debt. */
const TREASURY = {
  usdc: 15_000_000n,
  stocks: { [NVDAC]: 26n * 10n ** BigInt(decimalsOf(NVDAC) - 3), [GOOGLC]: 15n * 10n ** BigInt(decimalsOf(GOOGLC) - 3), [AAPLC]: 17n * 10n ** BigInt(decimalsOf(AAPLC) - 3) } as Record<string, bigint>,
  price8: { [NVDAC]: 18_512_000_000n, [GOOGLC]: 31_700_000_000n, [AAPLC]: 27_800_000_000n } as Record<string, bigint>,
};

export function recordedScenario(over: Partial<FakeScenario> = {}): FakeScenario {
  const head = over.head ?? RECORDED_HEAD;
  const headTime = timeOf(head);
  return {
    head,
    headTime,
    vault: RECORDED_VAULT,
    logs: snapshot.logs.map((l) => ({ ...l, transactionHash: l.transactionHash as Hash, topics: l.topics as Hex[], data: l.data as Hex })),
    times: {
      ...Object.fromEntries(MAINNET_DECISIONS.value.map((d) => [d.blockNumber, d.blockTime])),
      [snapshot.block]: timeOf(RECORDED_SNAPSHOT_BLOCK),
    },
    hashes: { [snapshot.block]: snapshot.blockHash as Hash },
    receipts,
    txs: Object.fromEntries(
      Object.entries(txs.txs).map(([h, t]) => [h.toLowerCase(), { from: getAddress(t.from), to: getAddress(t.to), input: t.input as Hex }]),
    ),
    calls: {
      [RECORDED_VAULT.toLowerCase()]: {
        TIMELOCK: 86_400n,
        owner: getAddress(txs.owner),
        executor: AGENT,
        paused: false,
        mandate: {
          sessionMode: 0,
          maxPremiumBps: 100,
          maxSlippageBps: 150,
          maxStaleness: 90_000,
          multiplierCooldown: 86_400,
          twapWindow: 1800,
          perTradeCapUsd: 50_000_000n,
          dailyCapUsd: 100_000_000n,
          calendar: CALENDAR,
          swapAdapter: SWAP,
          creditAdapter: CREDIT,
          minHealthFactor: 1_500_000_000_000_000_000n,
          targetHealthFactor: 2_000_000_000_000_000_000n,
          deriskWindow: 28_800,
        },
        mandateHash: `0x${"77".repeat(32)}`,
        tokens: [NVDAC, GOOGLC, AAPLC],
        usdc: addr("USDC"),
        tokenConfig: ([token]: readonly unknown[]) => [true, FEED[getAddress(token as Address)]!, getAddress("0x0000000000000000000000000000000000000d01"), 2500],
      },
      ...Object.fromEntries(
        [NVDAC, GOOGLC, AAPLC].map((t) => [t.toLowerCase(), { balanceOf: TREASURY.stocks[t]!, balanceOfUI: TREASURY.stocks[t]!, decimals: decimalsOf(t) }]),
      ),
      [addr("USDC").toLowerCase()]: { balanceOf: TREASURY.usdc },
      ...Object.fromEntries(
        [NVDAC, GOOGLC, AAPLC].map((t) => [FEED[t]!.toLowerCase(), { latestRoundData: [1n, TREASURY.price8[t]!, BigInt(headTime - 600), BigInt(headTime - 600), 1n] }]),
      ),
      [CREDIT.toLowerCase()]: { debt: 0n, healthFactor: 2n ** 256n - 1n, suppliedOf: 0n },
    },
    ...over,
  };
}

/**
 * The recorded vault and one newer Decision read from Base after the record: a refusal for `reason` of a GOOGLc buy,
 * sent by the executor (with the calldata of the newest recorded executor transaction), 100 blocks under the head. For
 * a spec that a newer Decision than the record's lands on /ledger without moving anything. `n` seeds its transaction
 * hash and `block` places it, so a spec can stack several.
 */
export function withNewerRefusal(s: FakeScenario, reason: RefusalCode, n = 9001, block = s.head - 100n): FakeScenario {
  const log = decisionLog(n, block, { reason, token: GOOGLC, amount: 4_680_000n });
  const input = Object.values(txs.txs).filter((t) => t.from.toLowerCase() !== txs.owner.toLowerCase()).at(-1)!.input as Hex;
  const hash = log.transactionHash.toLowerCase();
  return {
    ...s,
    logs: [...s.logs, log],
    times: { ...s.times, [block.toString()]: timeOf(block) },
    receipts: { ...s.receipts, [hash]: { block, gasUsed: 60_000n } },
    txs: { ...s.txs, [hash]: { from: AGENT, to: RECORDED_VAULT, input } },
  };
}
