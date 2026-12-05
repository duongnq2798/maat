import { encodeAbiParameters, encodeEventTopics, parseAbi, zeroAddress, type Address, type Hash, type Hex } from "viem";
import type { ProofLists } from "@/app/(site)/proof/count";
import type { FakeLog, FakeTx, ProofChain } from "./fake-proof-chain";

// A Base chain for the /proof fee line (gasless plan PR-5): outside briefs from a browser wallet and from smart accounts
// (Base Account), some sponsored by a paymaster and some not, and a sponsored brief from the owner's test Base Account on
// the team list. test/proof-sponsored.test.ts reads it with the page's reader and the recount; the page test renders it.

export const ENTRY_POINT_V06: Address = "0x5FF137D4b0FDCD49DcA30c7CF57E578a026d2789";
export const ENTRY_POINT_V07: Address = "0x0000000071727De22E5E9d8BAf0edAc6f37da032";
export const PAYMASTER: Address = "0x2FAEB0760D4230Ef2aC21496Bb4F0b47D634FD4c";
export const INBOX: Address = "0x00000000000000000000000000000000000B0001";
export const DEPLOY_TX: Hash = `0x${"d1".repeat(32)}`;
export const DEPLOY = 62_000_000n;
export const HEAD = DEPLOY + 1_000n;
/** An outsider's browser wallet: its own transaction, its own fee. */
export const ALICE: Address = "0x00000000000000000000000000000000000A11cE";
/** Outsiders' smart accounts (Base Account): their briefs ride in a bundle a bundler sends. */
export const SMART: Address = "0x00000000000000000000000000000000005a0001";
export const SMART_SELF: Address = "0x00000000000000000000000000000000005a0002";
export const SMART_B: Address = "0x00000000000000000000000000000000005a0003";
export const SMART_C: Address = "0x00000000000000000000000000000000005a0004";
/** The owner's test Base Account, on the team list (plan PR-4). */
export const TEAM_ACCOUNT: Address = "0x00000000000000000000000000000000007e0001";
export const BUNDLER: Address = "0x0000000000000000000000000000000000b0d1e5";
export const ZERO32: Hex = `0x${"0".repeat(64)}`;
const lower = (a: string) => a.toLowerCase();
export const hash = (n: number): Hash => `0x${n.toString(16).padStart(64, "0")}`;

export const UOE_ABI = parseAbi([
  "event UserOperationEvent(bytes32 indexed userOpHash, address indexed sender, address indexed paymaster, uint256 nonce, bool success, uint256 actualGasCost, uint256 actualGasUsed)",
]);
export const BRIEF_ABI = parseAbi(["event Brief(uint256 indexed id, address indexed from, string text)"]);

/** The EntryPoint's UserOperationEvent for `sender`'s user operation, paid by `paymaster` (the zero address: the account). */
export function userOpLog(sender: Address, paymaster: Address, opts: { entryPoint?: Address; success?: boolean } = {}): FakeLog {
  return {
    address: opts.entryPoint ?? ENTRY_POINT_V06,
    topics: encodeEventTopics({ abi: UOE_ABI, eventName: "UserOperationEvent", args: { userOpHash: hash(0xabc), sender, paymaster } }) as Hex[],
    data: encodeAbiParameters(
      [{ type: "uint256" }, { type: "bool" }, { type: "uint256" }, { type: "uint256" }],
      [0n, opts.success ?? true, 12_000_000_000_000n, 180_000n],
    ),
  };
}

/** MaatInbox's Brief log of brief `id` from `from`. */
export function briefLog(id: number, from: Address, text: string): FakeLog {
  return {
    address: INBOX,
    topics: encodeEventTopics({ abi: BRIEF_ABI, eventName: "Brief", args: { id: BigInt(id), from } }) as Hex[],
    data: encodeAbiParameters([{ type: "string" }], [text]),
  };
}

/**
 * Alice sends from her browser wallet. SMART's brief is sponsored; SMART_SELF's account pays its own fee; SMART_B and
 * SMART_C share one bundle, and only SMART_C's operation is sponsored. The owner's test Base Account, on the team list,
 * sends one sponsored brief. Each bundle is a transaction a bundler sends to the EntryPoint.
 */
export const BUNDLES: FakeTx[] = [
  { hash: hash(0xb1), from: BUNDLER, nonce: 0, to: ENTRY_POINT_V06, block: DEPLOY + 20n, logs: [briefLog(2, SMART, "sponsored"), userOpLog(SMART, PAYMASTER)] },
  { hash: hash(0xb2), from: BUNDLER, nonce: 1, to: ENTRY_POINT_V06, block: DEPLOY + 30n, logs: [briefLog(3, SMART_SELF, "self-paid"), userOpLog(SMART_SELF, zeroAddress)] },
  {
    hash: hash(0xb3),
    from: BUNDLER,
    nonce: 2,
    to: ENTRY_POINT_V06,
    block: DEPLOY + 40n,
    logs: [briefLog(4, SMART_B, "b"), userOpLog(SMART_B, zeroAddress), briefLog(5, SMART_C, "c"), userOpLog(SMART_C, PAYMASTER)],
  },
  {
    hash: hash(0xb4),
    from: BUNDLER,
    nonce: 3,
    to: ENTRY_POINT_V06,
    block: DEPLOY + 50n,
    logs: [briefLog(6, TEAM_ACCOUNT, "Team test: checking that Maat's paymaster pays the fee."), userOpLog(TEAM_ACCOUNT, PAYMASTER)],
  },
];
export const CHAIN: ProofChain = {
  chainId: 8453,
  head: HEAD,
  headTime: 1_795_619_778n,
  inbox: INBOX,
  deployTx: DEPLOY_TX,
  deployBlock: DEPLOY,
  briefs: [
    { id: 1, from: ALICE, text: "plain", block: DEPLOY + 10n },
    { id: 2, from: SMART, text: "sponsored", block: DEPLOY + 20n, txHash: hash(0xb1), logIndex: 0 },
    { id: 3, from: SMART_SELF, text: "self-paid", block: DEPLOY + 30n, txHash: hash(0xb2), logIndex: 0 },
    { id: 4, from: SMART_B, text: "b", block: DEPLOY + 40n, txHash: hash(0xb3), logIndex: 0 },
    { id: 5, from: SMART_C, text: "c", block: DEPLOY + 40n, txHash: hash(0xb3), logIndex: 2 },
    { id: 6, from: TEAM_ACCOUNT, text: "Team test: checking that Maat's paymaster pays the fee.", block: DEPLOY + 50n, txHash: hash(0xb4), logIndex: 0 },
  ],
  uids: {},
  attestations: {},
  txs: BUNDLES,
};
export const ROWS = [{ network: "Base mainnet", contract: "MaatInbox", address: INBOX, tx: DEPLOY_TX, date: "2026-11-30" }];
export const CONFIG = { inbox: { inbox: INBOX, deployTx: DEPLOY_TX }, deployments: ROWS };
export const LISTS: ProofLists = { team: [{ address: TEAM_ACCOUNT, role: "owner's test Base Account (sponsored-gas test)" }], hidden: [4], sends: [], stops: [] };
export const EXPECTED = ["Of 5 outside briefs, 2 had their network fee paid by a paymaster.", "Of 1 team brief, 1 had its network fee paid by a paymaster."];
