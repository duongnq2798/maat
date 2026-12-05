// @vitest-environment node
import { execFile } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { toEventSelector, zeroAddress } from "viem";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { reportLines } from "@/app/(site)/proof/count";
import { feeLines, PAID_LABEL, paidLines, readProofPaid, SPONSOR_NOTE } from "@/app/(site)/proof/paid";
import { countPaid, ENTRY_POINTS, paidBy, readPaid, USER_OPERATION_EVENT, type PaidCount, type PaidLog } from "@/app/(site)/proof/sponsored";
import { ENTRY_POINTS as ASK_ENTRY_POINTS, USER_OPERATION_EVENT as ASK_USER_OPERATION_EVENT } from "@/lib/chain/sponsored";
import * as recount from "../../scripts/recount.mjs";
import { proofChainClient, serveProofChain, type FakeLog } from "./helpers/fake-proof-chain";
import {
  ALICE,
  briefLog,
  BUNDLER,
  CHAIN,
  CONFIG,
  DEPLOY,
  ENTRY_POINT_V07,
  EXPECTED,
  hash,
  HEAD,
  INBOX,
  LISTS,
  PAYMASTER,
  ROWS,
  SMART,
  SMART_B,
  SMART_C,
  TEAM_ACCOUNT,
  userOpLog,
  ZERO32,
} from "./helpers/sponsored-chain";
import { REPO_ROOT } from "./helpers/solidity";

// The /proof fee line (gasless plan PR-5): of the outside briefs and of the team's, how many had their network fee paid
// by a paymaster, read from each brief's receipt. It is apart from the counting rule's nine lines and changes none of
// them; the page and scripts/recount.mjs give it in the same words, from the same reader (proof/sponsored.ts).

vi.setConfig({ testTimeout: 60_000 });
const run = promisify(execFile);
const lower = (a: string) => a.toLowerCase();

/** `logs` as a receipt's, each at its index. */
const asReceipt = (logs: FakeLog[]): PaidLog[] => logs.map((l, i) => ({ address: lower(l.address), topics: l.topics.map(lower), data: l.data ?? "0x", logIndex: `0x${i.toString(16)}` }));

describe("the reader of the fee line", () => {
  it("knows the EntryPoints and the UserOperationEvent topic /ask's chip knows, the topic computed with viem", () => {
    expect(USER_OPERATION_EVENT).toBe(toEventSelector("UserOperationEvent(bytes32,address,address,uint256,bool,uint256,uint256)"));
    expect(USER_OPERATION_EVENT).toBe(ASK_USER_OPERATION_EVENT);
    expect(ENTRY_POINTS).toEqual(ASK_ENTRY_POINTS.map(lower));
  });

  it("names the paymaster when the brief's own user operation, closed by the next EntryPoint event, names one", () => {
    const logs = asReceipt([briefLog(2, SMART, "hi"), userOpLog(SMART, PAYMASTER)]);
    expect(paidBy(logs, { from: SMART, logIndex: 0 })).toBe(lower(PAYMASTER));
    // v0.7's EntryPoint emits the same event.
    expect(paidBy(asReceipt([briefLog(2, SMART, "hi"), userOpLog(SMART, PAYMASTER, { entryPoint: ENTRY_POINT_V07 })]), { from: SMART, logIndex: 0 })).toBe(lower(PAYMASTER));
  });

  it("gives null for a brief whose fee its sender paid, or whose event does not line up", () => {
    const cases: [string, PaidLog[], number][] = [
      ["a browser wallet's own transaction", asReceipt([briefLog(1, ALICE, "hi")]), 0],
      ["an account that paid its own fee", asReceipt([briefLog(2, SMART, "hi"), userOpLog(SMART, zeroAddress)]), 0],
      ["an event for another sender", asReceipt([briefLog(2, SMART, "hi"), userOpLog(SMART_B, PAYMASTER)]), 0],
      ["an event from a contract that is not an EntryPoint", asReceipt([briefLog(2, SMART, "hi"), userOpLog(SMART, PAYMASTER, { entryPoint: BUNDLER })]), 0],
      ["an operation that failed", asReceipt([briefLog(2, SMART, "hi"), userOpLog(SMART, PAYMASTER, { success: false })]), 0],
      ["an event before the Brief log, which closed another operation", asReceipt([userOpLog(SMART, PAYMASTER), briefLog(2, SMART, "hi")]), 1],
    ];
    for (const [why, logs, at] of cases) expect(paidBy(logs, { from: SMART, logIndex: at }), why).toBeNull();
    expect(paidBy(asReceipt([briefLog(1, ALICE, "hi")]), { from: ALICE, logIndex: 0 })).toBeNull();
  });

  it("tells two operations of one bundle apart: each brief by the event right after it", () => {
    const logs = asReceipt([briefLog(5, SMART_B, "b"), userOpLog(SMART_B, zeroAddress), briefLog(6, SMART_C, "c"), userOpLog(SMART_C, PAYMASTER)]);
    expect(paidBy(logs, { from: SMART_B, logIndex: 0 })).toBeNull();
    expect(paidBy(logs, { from: SMART_C, logIndex: 2 })).toBe(lower(PAYMASTER));
  });

  it("splits the briefs as the rule does and counts the paid ones on each side, a hidden brief still outside", () => {
    const briefs = [
      { id: 1, from: ALICE },
      { id: 2, from: SMART },
      { id: 3, from: lower(TEAM_ACCOUNT) },
      { id: 4, from: SMART },
    ];
    expect(countPaid(briefs, [{ address: TEAM_ACCOUNT }], new Set([2, 3]))).toEqual({ outside: 3, outsidePaid: 1, team: 1, teamPaid: 1 });
    expect(countPaid([], [{ address: TEAM_ACCOUNT }], new Set())).toEqual({ outside: 0, outsidePaid: 0, team: 0, teamPaid: 0 });
  });

  it("throws when a receipt is not given, so the line says not read rather than guess", async () => {
    const rpc = async () => null;
    await expect(readPaid(rpc, [{ id: 1, from: ALICE, txHash: hash(1), logIndex: 0 }])).rejects.toThrow(/no receipt/);
  });
});

describe("the fee line's words, on the page and in the recount", () => {
  const counts: PaidCount[] = [
    { outside: 0, outsidePaid: 0, team: 0, teamPaid: 0 },
    { outside: 1, outsidePaid: 1, team: 1, teamPaid: 0 },
    { outside: 5, outsidePaid: 2, team: 1, teamPaid: 1 },
    { outside: 1_234, outsidePaid: 1, team: 2, teamPaid: 2 },
  ];

  it("gives one sentence for the outside briefs and one for the team's, with brief or briefs and its or their", () => {
    expect(paidLines(counts[2]!, "counted")).toEqual([
      "Of 5 outside briefs, 2 had their network fee paid by a paymaster.",
      "Of 1 team brief, 1 had its network fee paid by a paymaster.",
    ]);
    expect(paidLines(counts[3]!, "counted")).toEqual([
      "Of 1,234 outside briefs, 1 had its network fee paid by a paymaster.",
      "Of 2 team briefs, 2 had their network fee paid by a paymaster.",
    ]);
  });

  it("gives the state's word while the brief lines have no number, and not read when the receipts were not read", () => {
    expect(paidLines(null, "counted")).toEqual([`${PAID_LABEL}: not read`]);
    expect(paidLines(counts[2]!, "incomplete")).toEqual([`${PAID_LABEL}: incomplete`]);
    expect(paidLines(null, "not-deployed")).toEqual([`${PAID_LABEL}: not deployed`]);
  });

  it("is word for word the recount's, in every state", () => {
    for (const c of [...counts, null]) {
      for (const state of ["counted", "incomplete", "not-deployed"] as const) expect(recount.paidLines(c, state)).toEqual(paidLines(c, state));
    }
    expect(recount.PAID_LABEL).toBe(PAID_LABEL);
    expect(recount.SPONSOR_NOTE).toBe(SPONSOR_NOTE);
  });

  it("never offers anything for a brief: no reward, bonus, earning, airdrop or free gas", () => {
    const words = [...counts.flatMap((c) => paidLines(c, "counted")), PAID_LABEL, SPONSOR_NOTE].join(" ");
    expect(words).not.toMatch(/reward|bonus|earn|airdrop|free gas|giveaway/i);
    expect(words).not.toMatch(/base mini app/i);
  });

  it("puts the fee line after the Decisions and before the rows, only when given, with the note under it", () => {
    const count = { outsideBriefs: 0, outsideWallets: [], teamBriefs: 0, teamWallets: [], hidden: [] };
    const plain = reportLines(count, new Map(), "counted");
    expect(plain.some((l) => l.includes("paymaster"))).toBe(false);
    expect(reportLines(count, new Map(), "counted", undefined, null, feeLines(counts[0]!, "counted")).slice(9)).toEqual(paidLines(counts[0]!, "counted"));
    expect(reportLines(count, new Map(), "counted", undefined, null, feeLines(counts[0]!, "counted", SPONSOR_NOTE)).slice(9)).toEqual([...paidLines(counts[0]!, "counted"), SPONSOR_NOTE]);
    expect(recount.reportLines(count, new Map(), "counted", [], null, recount.feeLines(counts[0]!, "counted", SPONSOR_NOTE) as never)).toEqual(
      reportLines(count, new Map(), "counted", undefined, null, feeLines(counts[0]!, "counted", SPONSOR_NOTE)),
    );
    for (const c of [...counts, null]) {
      for (const state of ["counted", "incomplete", "not-deployed"] as const) expect(recount.feeLines(c, state, SPONSOR_NOTE)).toEqual(feeLines(c, state, SPONSOR_NOTE));
    }
  });
});

const roots: string[] = [];
afterAll(() => {
  for (const r of roots) rmSync(r, { recursive: true, force: true });
});

/** A checkout with only the files the recount reads; `paymaster` writes web/content/ask-open.ts with it. */
function fixtureRoot(paymaster?: string | null): string {
  const root = mkdtempSync(join(tmpdir(), "maat-recount-paid-"));
  roots.push(root);
  mkdirSync(join(root, "deployments"));
  mkdirSync(join(root, "web", "content"), { recursive: true });
  const r = ROWS[0]!;
  writeFileSync(join(root, "deployments", "README.md"), `# Deployments\n\n| Network | Contract | Address | Tx | Date |\n|---|---|---|---|---|\n| ${r.network} | ${r.contract} | \`${r.address}\` | \`${r.tx}\` | ${r.date} |\n`);
  writeFileSync(join(root, "web", "package.json"), JSON.stringify({ type: "module" }));
  const ts = (name: string, value: unknown) => `export const ${name}: readonly unknown[] = ${JSON.stringify(value)};\n`;
  writeFileSync(join(root, "web", "content", "proof-team.ts"), ts("PROOF_TEAM", LISTS.team));
  writeFileSync(join(root, "web", "content", "ask-hidden.ts"), ts("HIDDEN_BRIEFS", LISTS.hidden));
  writeFileSync(join(root, "web", "content", "proof-sends.ts"), ts("PROOF_SENDS", LISTS.sends));
  writeFileSync(join(root, "web", "content", "proof-stops.ts"), ts("PROOF_STOPS", LISTS.stops));
  if (paymaster !== undefined) {
    writeFileSync(join(root, "web", "content", "ask-open.ts"), `export const ASK_OPEN: boolean = true;\nexport const ASK_PAYMASTER: string | null = ${JSON.stringify(paymaster)};\n`);
  }
  return root;
}

async function recountRun(args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  try {
    const { stdout, stderr } = await run(process.execPath, [join(REPO_ROOT, "scripts", "recount.mjs"), ...args], { cwd: REPO_ROOT, timeout: 60_000 });
    return { code: 0, stdout, stderr };
  } catch (e) {
    const err = e as { code?: number; stdout?: string; stderr?: string };
    return { code: typeof err.code === "number" ? err.code : 1, stdout: err.stdout ?? "", stderr: err.stderr ?? "" };
  }
}
const reportOf = (stdout: string) => {
  const lines = stdout.replace(/\r\n/g, "\n").trimEnd().split("\n");
  return lines.slice(lines.findIndex((l) => l.startsWith("Owner by hand Decisions: ")));
};

describe("the fee line from a chain with team, outside and sponsored briefs", () => {
  let rpc: Awaited<ReturnType<typeof serveProofChain>>;
  beforeAll(async () => {
    rpc = await serveProofChain(CHAIN);
  });
  afterAll(() => rpc.close());

  it("counts the sponsored briefs on their side of the rule and leaves the rule's lines as they are", async () => {
    const page = await readProofPaid(proofChainClient(CHAIN), CONFIG, LISTS);
    expect(page.complete).toBe(true);
    expect(page.paid).toEqual({ outside: 5, outsidePaid: 2, team: 1, teamPaid: 1 });
    const lines = reportLines(page.count, page.verified, "counted", page.team, page.decisions, feeLines(page.paid, "counted"));
    // The nine lines count every brief once, sponsored or not: the team's test brief is a team brief.
    expect(lines.slice(0, 9)).toContain("Outside briefs: 5");
    expect(lines.slice(0, 9)).toContain("Team briefs: 1");
    expect(lines.slice(0, 9)).toContain("Hidden briefs: 1");
    expect(lines.slice(9, 11)).toEqual(EXPECTED);
  });

  it("is printed by the recount in the same words, from Base alone, with no note while ASK_PAYMASTER is null", async () => {
    const page = await readProofPaid(proofChainClient(CHAIN), CONFIG, LISTS);
    for (const root of [fixtureRoot(), fixtureRoot(null)]) {
      const out = await recountRun(["--rpc", rpc.url, "--root", root]);
      expect(out.stderr).toBe("");
      expect(out.code).toBe(0);
      expect(reportOf(out.stdout)).toEqual(reportLines(page.count, page.verified, "counted", page.team, page.decisions, feeLines(page.paid, "counted")));
      expect(out.stdout).not.toContain(SPONSOR_NOTE);
    }
  });

  it("prints the note under the line once ASK_PAYMASTER is set, as /proof shows it", async () => {
    const page = await readProofPaid(proofChainClient(CHAIN), CONFIG, LISTS);
    const out = await recountRun(["--rpc", rpc.url, "--root", fixtureRoot("https://maat-paymaster.example.workers.dev")]);
    expect(out.code).toBe(0);
    expect(reportOf(out.stdout)).toEqual(reportLines(page.count, page.verified, "counted", page.team, page.decisions, feeLines(page.paid, "counted", SPONSOR_NOTE)));
    expect(reportOf(out.stdout).slice(9, 12)).toEqual([...EXPECTED, SPONSOR_NOTE]);
  });

  it("says not read when a receipt cannot be read, and every other line stands", async () => {
    const client = proofChainClient(CHAIN);
    // SMART is an outsider, so only the fee line reads its bundle's receipt.
    const request = (async (args: { method: string; params?: unknown[] }) => {
      if (args.method === "eth_getTransactionReceipt" && lower(String(args.params?.[0])) === hash(0xb1)) throw new Error("upstream request timed out");
      return client.request(args as never);
    }) as typeof client.request;
    const page = await readProofPaid({ ...client, request }, CONFIG, LISTS);
    expect(page.complete).toBe(true);
    expect(page.paid).toBeNull();
    const lines = reportLines(page.count, page.verified, "counted", page.team, page.decisions, feeLines(page.paid, "counted"));
    expect(lines.slice(9, 10)).toEqual([`${PAID_LABEL}: not read`]);
    expect(lines.slice(0, 9)).toContain("Outside briefs: 5");
  });

  it("reads no receipt while the count is incomplete, and says so", async () => {
    const page = await readProofPaid(proofChainClient({ ...CHAIN, failLogs: [{ from: DEPLOY, to: HEAD, address: INBOX }] }), CONFIG, LISTS);
    expect(page.complete).toBe(false);
    expect(page.paid).toBeNull();
    expect(reportLines(page.count, page.verified, "incomplete", page.team, page.decisions, feeLines(page.paid, "incomplete")).slice(9, 10)).toEqual([`${PAID_LABEL}: incomplete`]);
  });
});

// Keeps the fixtures honest: ZERO32 is the zero paymaster's topic, which the reader must treat as the account's own fee.
it("treats the zero paymaster topic as no paymaster", () => {
  const log = userOpLog(SMART, zeroAddress);
  expect(log.topics[3]).toBe(ZERO32);
});
