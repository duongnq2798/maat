import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { Attribution } from "ox/erc8021";
import {
  concat,
  encodeAbiParameters,
  encodeEventTopics,
  getAddress,
  keccak256 as viemKeccak,
  toBytes,
  toHex,
  zeroAddress,
  type Address,
  type Hex,
} from "viem";
import { describe, expect, it, vi } from "vitest";
import { mandateVaultAbi } from "../src/abi/index.js";
import { addressOf } from "../src/addresses.js";
import { builderSuffix } from "../src/exec/builderCode.js";
import { encodeExecute } from "../src/exec/calls.js";
import { project, rowHash } from "../src/ledger/journal.js";
import { GENESIS } from "../src/rationale/blob.js";
import { canon } from "../src/rationale/canon.js";
import { verifyDecision } from "../src/rationale/verify.js";
import type { OnchainIntent } from "../src/types.js";
import { main as tsMain, type VerifyClient } from "../scripts/verify-decision.js";

// skills/maat-market-guard/scripts/verify.mjs is the verifier a stranger curls and runs with no clone and no npm. It
// is a port of scripts/verify-decision.ts with Node built-ins only, so these tests run both on the same inputs and
// require the same lines, the same report and the same exit code.

const ROOT = join(import.meta.dirname, "..", "..");
const SCRIPT = join(ROOT, "skills", "maat-market-guard", "scripts", "verify.mjs");

interface Port {
  main(argv: readonly string[], o?: { out?: (s: string) => void; err?: (s: string) => void; fetchImpl?: typeof fetch; wait?: (ms: number) => Promise<void> }): Promise<number>;
  verifyDecision(v: Record<string, unknown>): unknown;
  keccak256(input: string | Uint8Array): string;
  checksum(address: string): string;
  canon(v: unknown): string;
  DEFAULT_VAULT: string;
  DEFAULT_RETRIES: number;
}
// A computed specifier, so the type checker takes the module as the Port it is checked against here.
const port = (await import(pathToFileURL(SCRIPT).href)) as Port;

const FIXTURES = join(import.meta.dirname, "fixtures");
const INPUT_FILE = join(FIXTURES, "calldata-v1.hex");
const JOURNAL_FILE = join(FIXTURES, "journal-v1.jsonl");
const INPUT = readFileSync(INPUT_FILE, "utf8").trim() as Hex;
const JOURNAL = readFileSync(JOURNAL_FILE, "utf8");
const V1: Hex = JSON.parse(readFileSync(join(FIXTURES, "maat-v1-vectors.json"), "utf8")).V1.hex;
const V1_TEXT = Buffer.from(V1.slice(2), "hex").toString("latin1");
const [RUN_LINE] = JOURNAL.split("\n");
const RUN_HASH = "0x892d2dce569c783139f62dec297729642d35ff7e88bccd9d21dcb2defe2b84ff";
const TX: Hex = `0x${"ab".repeat(32)}`;
const VAULT: Address = "0x3F956072d18ddD20d5eFb74e9CCabf8Deade699b";
const OWNER: Address = "0x3c3a66f713DAE7e4A03Bbd81dB79FF65F42C1D6a";
const AGENT: Address = "0x2222222222222222222222222222222222222222";
const LOOKALIKE: Address = "0x4444444444444444444444444444444444444444";
const ID = viemKeccak(toBytes("spec-example"));

const intent = (rationaleHash: Hex): OnchainIntent => ({ id: ID, action: 0, token: addressOf("NVDAc"), amount: 5_000_000n, minOut: 0n, payee: zeroAddress, rationaleHash });
const withBlob = (blob: string, code = "bc_fake1234"): Hex => concat([encodeExecute(intent(viemKeccak(toBytes(blob)))), toHex(blob), builderSuffix(code)]);

/** Published lines for `rows`, each chained to the one before it (§3.1). */
const chain = (rows: Record<string, unknown>[], start: Hex = GENESIS): string => {
  let prev = start;
  return rows
    .map((r) => {
      const hash = rowHash(r, prev);
      const line = canon({ ...r, prev, hash });
      prev = hash;
      return `${line}\n`;
    })
    .join("");
};
/** Local journal.jsonl lines: each row as written, hashed over its public projection (journal.ts). */
const localChain = (rows: Record<string, unknown>[]): string => {
  let prev: Hex = GENESIS;
  return rows
    .map((r) => {
      const hash = rowHash(project({ ...r, prev }), prev);
      const line = JSON.stringify({ ...r, prev, hash });
      prev = hash;
      return `${line}\n`;
    })
    .join("");
};
const runRow = () => {
  const { prev: _p, hash: _h, ...row } = JSON.parse(RUN_LINE!);
  return row as Record<string, unknown>;
};
const sentRow = (over: Record<string, unknown> = {}) => ({
  kind: "sent",
  ts: "2026-11-24T16:59:10.000Z",
  runId: "1795539542000-a1b2c3d4",
  commit: "0123456789abcdef0123456789abcdef01234567",
  index: 0,
  intentId: ID,
  action: "BUY",
  symbol: "NVDAc",
  amountUsd6: "5000000",
  rationaleHash: viemKeccak(V1),
  blob: V1_TEXT,
  preview: "OK",
  gate: "execute",
  txHash: TX,
  gas: "900000",
  ...over,
});
const j = (text: string, name = "journal-v1.jsonl") => [{ name, text }];

/** Both verifiers on the same request: the port's report must equal the agent's, field for field. */
const same = (req: Parameters<typeof verifyDecision>[0]) => {
  const want = verifyDecision(req);
  expect(port.verifyDecision(req as unknown as Record<string, unknown>)).toEqual(want);
  return want;
};

describe("verify.mjs, the zero-dependency port of verify-decision.ts", () => {
  it("imports Node built-ins only and names no AI tool, so it runs alone after a curl", () => {
    const src = readFileSync(SCRIPT, "utf8");
    expect(src).not.toMatch(/\brequire\(/);
    const specs = [...src.matchAll(/^\s*import\s[^;]*?\bfrom\s+["']([^"']+)["']|\bimport\(\s*["']([^"']+)["']/gm)].map((m) => m[1] ?? m[2]);
    expect(specs.length).toBeGreaterThan(0);
    expect(specs.filter((s) => !s?.startsWith("node:"))).toEqual([]);
    expect(src).not.toMatch(/co-authored-by|generated with|claude code|anthropic/i);
    expect(port.DEFAULT_VAULT).toBe(VAULT);
  });

  it("carries ops/journal/lib/keccak.mjs verbatim, from its round constants to its end", () => {
    const lib = readFileSync(join(ROOT, "ops", "journal", "lib", "keccak.mjs"), "utf8").replace(/\r\n/g, "\n");
    const body = lib.slice(lib.indexOf("const RC = ["));
    expect(body.length).toBeGreaterThan(2000);
    expect(readFileSync(SCRIPT, "utf8").replace(/\r\n/g, "\n")).toContain(body);
  });

  it("hashes as viem's keccak256 and checksums as getAddress", () => {
    for (let n = 0; n < 300; n += 7) {
      const bytes = Uint8Array.from({ length: n }, (_, i) => (i * 131 + n) & 0xff);
      expect(port.keccak256(bytes)).toBe(viemKeccak(bytes));
    }
    expect(port.keccak256("Owner-sent first decision: BUY 5 USD of NVDAc")).toBe("0x0baa4c52e17e7acc5c7cc851e57a9df523c70b5a1530d77055bb2401370f57f6");
    for (const a of [VAULT, OWNER, AGENT, addressOf("NVDAc"), addressOf("GOOGLc"), "0x9bc6e49d42e0659f3ef667b09b67506b348e115a"]) {
      expect(port.checksum(a.toLowerCase())).toBe(getAddress(a));
    }
  });

  it("gives the agent's report for the fixture input against the fixture journal", () => {
    const r = same({ input: INPUT, journal: j(JOURNAL) });
    expect(r.verdict).toBe("PASS");
  });

  it("gives the agent's report on tampered bytes, journals and anchors", () => {
    // A blob changed in flight, byte by byte through the first part of the blob.
    for (let k = 0; k < 40; k++) {
      const at = 2 + 2 * (228 + k);
      const flipped = ((parseInt(INPUT.slice(at, at + 2), 16) ^ 0x01) & 0xff).toString(16).padStart(2, "0");
      same({ input: `${INPUT.slice(0, at)}${flipped}${INPUT.slice(at + 2)}` as Hex, journal: j(JOURNAL) });
    }
    same({ input: INPUT, journal: j(JOURNAL.replace('"symbol":"NVDAc"', '"symbol":"AAPLc"')) });
    const [one, two] = JOURNAL.split("\n");
    same({ input: INPUT, journal: [{ name: "2026-11-24.jsonl", text: `${one}\n` }, { name: "2026-11-25.jsonl", text: `${two!.replace("BUY", "SELL")}\n` }] });
    same({ input: INPUT, journal: [{ name: "2026-11-24.jsonl", text: `${one}\n` }, { name: "2026-11-25.jsonl", text: `${two}` }] });
    same({ input: INPUT, txHash: TX, journal: j(JOURNAL) });
    same({ input: INPUT, txHash: TX, journal: j(chain([runRow(), sentRow()])) });
    same({ input: INPUT, txHash: TX, journal: j(chain([{ ...runRow(), runId: "another-run" }, sentRow()])) });
    same({ input: INPUT, txHash: TX, journal: j(chain([runRow(), sentRow({ blob: V1_TEXT.replace("Fixture", "Fixturf") })])) });
    const reconcile = { kind: "reconcile", ts: "2026-11-24T17:10:00.000Z", runId: "r2", commit: "unknown", intentId: ID, action: "BUY", txHash: TX, outcome: "applied" };
    same({ input: INPUT, txHash: TX, journal: j(chain([runRow(), reconcile])) });
    same({ input: INPUT, journal: j(`${JOURNAL}not json\n`) });
    same({ input: INPUT, journal: j(JOURNAL.replace("\n", "\r\n")) });
    same({ input: INPUT, journal: j(chain([runRow()], RUN_HASH)) });
    same({ input: INPUT, journal: j("") });
    const genesisBlob = V1_TEXT.replace(RUN_HASH, GENESIS);
    const genesisInput = withBlob(genesisBlob);
    same({ input: genesisInput, txHash: TX, journal: j(chain([sentRow({ blob: genesisBlob })])) });
    same({ input: genesisInput, txHash: TX, journal: j(chain([runRow(), sentRow({ blob: genesisBlob })])) });
  });

  it("gives the agent's report on a local journal, its summaries and replies sanitized as the projection does", () => {
    const rows = [
      { ...runRow(), summary: "One buy — see https://example.com/x “now” \u{1F600}  ok", error: "llm cap: daily" },
      { kind: "brief", ts: "2026-11-24T17:00:00.000Z", runId: "r", briefId: 1, from: AGENT, txHash: TX, logIndex: 3, block: "1", outcome: "replied", reply: `x ${"word ".repeat(80)}`, note: "kept local" },
      { kind: "run", ts: "2026-11-24T17:01:00.000Z", runId: "r2", mode: "live", ok: true, summary: "\u{1F600}\u{1F600}" },
    ];
    // A legacy row as older code wrote it: JSON.stringify order, ts first, so not canonical. A canonical first line
    // would make verifyJournal read the file as published.
    const local = `{"ts":"2026-11-20T00:00:00.000Z","kind":"run","runId":"old"}\n${localChain(rows)}{"cut short`;
    const r = same({ input: INPUT, journal: j(local, "journal.jsonl") });
    expect(r.checks.find((c) => c.name === "journal")?.status).toBe("pass");
    same({ input: INPUT, journal: j(local.replace("see https", "see http"), "journal.jsonl") });
  });

  it("gives the agent's report on a missing, invalid or foreign blob, and on a call that is not execute", () => {
    const text = "Owner-sent first decision: BUY 5 USD of NVDAc";
    const owner = concat([encodeExecute(intent(viemKeccak(toBytes(text)))), builderSuffix("bc_fake1234")]);
    same({ input: owner, rationale: text });
    same({ input: owner, rationale: `${text}.` });
    same({ input: owner });
    same({ input: encodeExecute(intent(viemKeccak(toBytes(text)))), rationale: text });
    same({ input: concat([INPUT.slice(0, 2 + 2 * 228) as Hex, V1, Attribution.toDataSuffix({ codes: ["a", "b"] }) as Hex]) });
    for (const bad of ["maat:v1:{}", 'maat:v1:{"b":1}', `maat:v1: ${V1_TEXT.slice(8)}`, V1_TEXT.replace('"t":"', '"t":"é'), V1_TEXT.replace("claude-sonnet-5-5", "https://x.io"), V1_TEXT.replace('"m":"claude-sonnet-5-5",', '"k":"probe",')]) {
      same({ input: withBlob(bad) });
    }
    same({ input: withBlob("hello") });
    same({ input: "0x12345678" });
    same({ input: "0x12" });
    same({ input: "0x" });
  });

  it("gives the agent's report with a Decision hash, a sender and a vault", () => {
    same({ input: INPUT, decisionHash: viemKeccak(V1) });
    same({ input: INPUT, decisionHash: GENESIS });
    same({ input: INPUT, decisionHash: null });
    same({ input: INPUT, from: AGENT, owner: OWNER });
    same({ input: INPUT, from: OWNER.toLowerCase() as Address, owner: OWNER });
    same({ input: withBlob(V1_TEXT.replace('"m":"claude-sonnet-5-5",', '"k":"probe",').replace("Fixture rationale", "PROBE v1, not a Claude proposal")), from: AGENT, owner: OWNER });
    same({ input: withBlob(V1_TEXT.replace('"m":"claude-sonnet-5-5",', '"m":"claude-sonnet-5-5","q":[4,7],')), from: AGENT, owner: OWNER });
    same({ input: INPUT, from: AGENT, owner: OWNER, to: VAULT, vault: VAULT });
    same({ input: INPUT, from: AGENT, owner: OWNER, to: LOOKALIKE, vault: VAULT });
    same({ input: "0x12345678", from: AGENT, owner: OWNER, to: LOOKALIKE, vault: VAULT });
  });
});

describe("verify.mjs on the command line", () => {
  type Lines = { code: number; out: string[]; err: string[] };
  const runPort = async (argv: string[], fetchImpl?: typeof fetch): Promise<Lines> => {
    const out: string[] = [];
    const err: string[] = [];
    const code = await port.main(argv, { out: (s) => out.push(s), err: (s) => err.push(s), wait: async () => {}, ...(fetchImpl ? { fetchImpl } : {}) });
    return { code, out, err };
  };
  const runTs = async (argv: string[], client?: VerifyClient): Promise<Lines> => {
    const out: string[] = [];
    const err: string[] = [];
    const code = await tsMain(argv, { out: (s) => out.push(s), err: (s) => err.push(s), ...(client ? { client: () => client } : {}) });
    return { code, out, err };
  };

  /** One chain state, served to the agent's viem client and, as JSON-RPC over a fake fetch, to the port. */
  interface Chain {
    input: Hex;
    from: Address;
    to: Address | null;
    logs: { address: Address; topics: [Hex, ...Hex[]]; data: Hex }[];
    owner: Address;
    journal?: string;
  }
  const decisionLog = (address: Address, rationaleHash: Hex, id: Hex = ID) => ({
    address,
    topics: encodeEventTopics({ abi: mandateVaultAbi, eventName: "Decision", args: { intentId: id, token: addressOf("NVDAc") } }) as [Hex, ...Hex[]],
    data: encodeAbiParameters([{ type: "uint8" }, { type: "uint256" }, { type: "bool" }, { type: "uint8" }, { type: "bytes32" }], [0, 5_000_000n, true, 0, rationaleHash]),
  });
  const client = (c: Chain): VerifyClient => ({
    getTransaction: async () => ({ input: c.input, from: c.from, to: c.to }),
    getTransactionReceipt: async () => ({ logs: c.logs }),
    readContract: async () => c.owner,
  });
  const URL_WITH_KEY = "https://base.example/v2/fake-key-123";
  const JOURNAL_URL = "https://raw.example/agent-journal/journal/2026-11-24.jsonl";
  const fakeFetch = (c: Chain, o: { fail?: number; status?: number; calls?: string[] } = {}): typeof fetch => {
    let failures = o.fail ?? 0;
    return (async (url: string, init?: RequestInit) => {
      if (failures > 0) {
        failures--;
        return new Response("busy", { status: o.status ?? 429 });
      }
      if (init?.method !== "POST") {
        o.calls?.push(`GET ${new URL(url).pathname.split("/").at(-1)}`);
        return c.journal === undefined ? new Response("", { status: 404 }) : new Response(c.journal);
      }
      const { id, method, params } = JSON.parse(String(init.body)) as { id: number; method: string; params: unknown[] };
      o.calls?.push(method);
      const result =
        method === "eth_getTransactionByHash"
          ? { hash: params[0], input: c.input, from: c.from.toLowerCase(), to: c.to?.toLowerCase() ?? null }
          : method === "eth_getTransactionReceipt"
            ? { status: "0x1", logs: c.logs.map((l) => ({ ...l, address: l.address.toLowerCase() })) }
            : method === "eth_call"
              ? `0x${"0".repeat(24)}${c.owner.slice(2).toLowerCase()}`
              : null;
      return Response.json({ jsonrpc: "2.0", id, result });
    }) as typeof fetch;
  };
  /** The port over JSON-RPC and the agent over viem, on one chain state: the same stdout and the same exit code. */
  const bothOver = async (argv: string[], c: Chain) => {
    const a = await runPort(argv, fakeFetch(c));
    const b = await runTs(argv.map((x) => (x === JOURNAL_URL ? JOURNAL_FILE : x)), client(c));
    expect(a.out).toEqual(b.out);
    expect(a.code).toBe(b.code);
    expect([...a.out, ...a.err].join("\n")).not.toContain("fake-key");
    return a;
  };
  const base = (over: Partial<Chain> = {}): Chain => ({ input: INPUT, from: AGENT, to: VAULT, logs: [decisionLog(VAULT, viemKeccak(V1))], owner: OWNER, ...over });

  it("prints the agent's lines for the fixture files, exit 0, and exits 1 and 2 where it does", async () => {
    for (const argv of [
      ["--input", INPUT_FILE, "--journal", JOURNAL_FILE],
      ["--input", INPUT],
      ["--input", INPUT_FILE, "--journal", JOURNAL_FILE, "--tx", TX],
      ["--input", INPUT_FILE, "--journal", JOURNAL_FILE, "--journal", JOURNAL_FILE],
      ["--input", "0x12345678"],
    ]) {
      const [a, b] = [await runPort(argv), await runTs(argv)];
      expect(a).toEqual(b);
    }
    expect((await runPort(["--input", INPUT_FILE, "--journal", JOURNAL_FILE])).code).toBe(0);
  });

  it("exits 3 where the agent does, on bad arguments and unreadable files", async () => {
    for (const argv of [
      [],
      ["--input", "0xzz"],
      ["--input", "0x123"],
      ["--input", join(FIXTURES, "missing.hex")],
      ["--input", INPUT, "--journal", join(FIXTURES, "missing.jsonl")],
      ["--rpc", "http://127.0.0.1:1"],
      ["--tx", "0x12", "--rpc", URL_WITH_KEY],
      ["--tx", "0xzz"],
      ["--input", INPUT_FILE, "--vault", VAULT],
      ["--tx", TX, "--rpc", URL_WITH_KEY, "--vault", "0x12"],
      ["--tx", TX, "--rpc", URL_WITH_KEY, "--input", INPUT],
      ["--bogus"],
    ]) {
      const [a, b] = [await runPort(argv, fakeFetch(base())), await runTs(argv, client(base()))];
      expect(a.code, argv.join(" ")).toBe(3);
      expect(b.code, argv.join(" ")).toBe(3);
      expect(a.out).toEqual([]);
      expect(a.err[0]).toMatch(/^verify\.mjs: /);
    }
    expect((await runPort([])).err).toEqual(["verify.mjs: give --input <hex or file>, or --tx <hash> with --rpc <url>"]);
    expect((await runPort(["--tx", TX, "--rpc", URL_WITH_KEY, "--retries", "x"])).code).toBe(3);
  });

  it("says which Node.js it needs when this one has no fetch, and still checks an input offline", async () => {
    vi.stubGlobal("fetch", undefined);
    try {
      const old = await runPort(["--tx", TX, "--rpc", URL_WITH_KEY]);
      expect(old).toEqual({ code: 3, out: [], err: [`verify.mjs: Node.js ${process.versions.node} has no fetch: run verify.mjs with Node.js 18.3 or later`] });
      expect((await runPort(["--input", INPUT, "--journal", JOURNAL_URL])).code).toBe(3);
      expect((await runPort(["--input", INPUT_FILE, "--journal", JOURNAL_FILE])).code).toBe(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("says which Node.js it needs when this one has no util.parseArgs (before 18.3), instead of failing to load", () => {
    // A named import of parseArgs is a SyntaxError on a Node.js without it, before any line runs, and exits 1, the
    // code for FAIL. So util is imported whole and the script checks for parseArgs itself.
    const src = readFileSync(SCRIPT, "utf8");
    expect(src).not.toMatch(/import\s*\{[^}]*\bparseArgs\b[^}]*\}\s*from/);
    expect(src).toContain('import * as util from "node:util";');
    // This Node.js has parseArgs, so a preload takes it away, as on Node.js 16.14 or 17.
    const noParseArgs = `data:text/javascript,${encodeURIComponent('import util from "node:util"; import m from "node:module"; util.parseArgs = undefined; m.syncBuiltinESMExports();')}`;
    const r = spawnSync(process.execPath, ["--import", noParseArgs, SCRIPT, "--input", INPUT_FILE], { encoding: "utf8" });
    expect({ code: r.status, out: r.stdout, err: r.stderr.trim() }).toEqual({
      code: 3,
      out: "",
      err: `verify.mjs: Node.js ${process.versions.node} has no util.parseArgs: run verify.mjs with Node.js 18.3 or later`,
    });
  });

  it("reads the tx, its receipt's Decision and owner() over JSON-RPC, as the agent reads them over viem", async () => {
    const calls: string[] = [];
    const ok = await runPort(["--tx", TX, "--rpc", URL_WITH_KEY], fakeFetch(base(), { calls }));
    expect(calls).toEqual(["eth_getTransactionByHash", "eth_getTransactionReceipt", "eth_call"]);
    expect(ok.code).toBe(0);
    expect(ok.out).toContainEqual("sender: agent");
    expect(ok.out).toContainEqual(`PASS calldata  228-byte execute call to the vault ${VAULT}, 438-byte blob, suffix codes fake_code`);
    expect(ok.out).toContainEqual("PASS decision  the Decision log's rationaleHash is the intent's");

    await bothOver(["--tx", TX, "--rpc", URL_WITH_KEY], base());
    await bothOver(["--tx", TX, "--rpc", URL_WITH_KEY, "--journal", JOURNAL_FILE], base());
    await bothOver(["--tx", TX, "--rpc", URL_WITH_KEY], base({ logs: [decisionLog(VAULT, GENESIS)] }));
    await bothOver(["--tx", TX, "--rpc", URL_WITH_KEY], base({ logs: [] }));
    await bothOver(["--tx", TX, "--rpc", URL_WITH_KEY], base({ logs: [decisionLog(VAULT, viemKeccak(V1), GENESIS), decisionLog(LOOKALIKE, viemKeccak(V1))] }));
    await bothOver(["--tx", TX, "--rpc", URL_WITH_KEY], base({ from: OWNER }));
    await bothOver(["--tx", TX, "--rpc", URL_WITH_KEY], base({ to: LOOKALIKE, logs: [decisionLog(LOOKALIKE, viemKeccak(V1))] }));
    await bothOver(["--tx", TX, "--rpc", URL_WITH_KEY, "--vault", LOOKALIKE], base({ to: LOOKALIKE, logs: [decisionLog(LOOKALIKE, viemKeccak(V1))] }));
    await bothOver(["--tx", TX, "--rpc", URL_WITH_KEY], base({ input: "0x12345678" }));
    expect((await bothOver(["--tx", TX, "--rpc", URL_WITH_KEY], base({ to: null }))).code).toBe(3);
  });

  it("reads a journal day file over https, naming it by its file name", async () => {
    const c = base({ journal: chain([runRow(), sentRow()]) });
    const calls: string[] = [];
    const r = await runPort(["--tx", TX, "--rpc", URL_WITH_KEY, "--journal", JOURNAL_URL], fakeFetch(c, { calls }));
    expect(calls).toContain("GET 2026-11-24.jsonl");
    expect(r.code).toBe(0);
    expect(r.out).toContainEqual(`PASS anchor    j ${RUN_HASH} is the hash of 2026-11-24.jsonl:1, before 2026-11-24.jsonl:2 (the sent row for tx ${TX})`);
    const missing = await runPort(["--input", INPUT, "--journal", JOURNAL_URL], fakeFetch(base()));
    expect(missing).toMatchObject({ code: 3, err: ["verify.mjs: cannot read --journal 2026-11-24.jsonl: 2026-11-24.jsonl: HTTP 404"] });
  });

  it("retries a busy RPC --retries times, then gives up with exit 3, never printing the URL", async () => {
    const calls: string[] = [];
    const r = await runPort(["--tx", TX, "--rpc", URL_WITH_KEY], fakeFetch(base(), { fail: 3, calls }));
    expect(r.code).toBe(0);
    expect(calls).toEqual(["eth_getTransactionByHash", "eth_getTransactionReceipt", "eth_call"]);
    const five = await runPort(["--tx", TX, "--rpc", URL_WITH_KEY], fakeFetch(base(), { fail: 4, status: 503 }));
    expect(five).toMatchObject({ code: 3, err: ["verify.mjs: the RPC read failed: eth_getTransactionByHash: HTTP 503"] });
    expect((await runPort(["--tx", TX, "--rpc", URL_WITH_KEY, "--retries", "4"], fakeFetch(base(), { fail: 4 }))).code).toBe(0);
    expect((await runPort(["--tx", TX, "--rpc", URL_WITH_KEY, "--retries", "0"], fakeFetch(base(), { fail: 1 }))).code).toBe(3);
    // A client error is an answer, not a busy server: it is not retried.
    const calls400: string[] = [];
    expect((await runPort(["--tx", TX, "--rpc", URL_WITH_KEY], fakeFetch(base(), { fail: 1, status: 400, calls: calls400 }))).code).toBe(3);
    expect(calls400).toEqual([]);
    const down = await runPort(["--tx", TX, "--rpc", URL_WITH_KEY], (async () => {
      throw new TypeError(`fetch failed for ${URL_WITH_KEY}`);
    }) as typeof fetch);
    expect(down.code).toBe(3);
    expect(down.err.join("\n")).not.toContain("fake-key");
  });
});

describe("SKILL.md on verify.mjs", () => {
  const skill = readFileSync(join(ROOT, "skills", "maat-market-guard", "SKILL.md"), "utf8").replace(/\r\n/g, "\n");
  const section = skill.slice(skill.indexOf("## Check a Decision the vault recorded"), skill.indexOf("## Test"));

  it("runs the script on the agent's Thanksgiving refusal, with the retries and exit codes the script has", async () => {
    expect(section).toContain("node scripts/verify.mjs --tx 0xca9e2dfe58cea6dc033292a1733a64658e702c3de25627ee7af136d42a38bed6 --rpc https://mainnet.base.org");
    expect(section).toContain(`retries a busy RPC ${port.DEFAULT_RETRIES} times`);
    expect(section).toContain("`0` PASS; `1` FAIL; `2` PENDING");
    const help: string[] = [];
    expect(await port.main(["--help"], { out: (s) => help.push(s) })).toBe(0);
    for (const flag of ["--tx", "--rpc", "--journal", "--retries", "--input", "--rationale", "--vault"]) expect(help.join("\n")).toContain(flag);
  });
});
