// No network: git runs on temporary repositories, and every RPC answer comes from a fake fetch built on the receipt
// of a local base-anvil fork (fixtures/fork-receipt.json) or from a JSON-RPC server on 127.0.0.1.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, mkdtempSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { run as runCheck, parseArgs } from "../check-timestamp.mjs";
import {
  EAS,
  GET_TIMESTAMP_SELECTOR,
  MAX_SCAN_BLOCKS,
  TIMESTAMPED_TOPIC,
  blobAt,
  blocksAt,
  checkCommand,
  checkStamp,
  decodeUint64,
  findStampLog,
  getTimestampCalldata,
  ownerCommand,
  precheckCommand,
  rawUrl,
  rpcClient,
  sha256Hex,
  stampOf,
  uint64Topic,
} from "../lib/stamp.mjs";
import { run as runStamp } from "../timestamp.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const FIX = JSON.parse(readFileSync(join(HERE, "fixtures", "fork-receipt.json"), "utf8"));
const OWNER = "0x3c3a66f713DAE7e4A03Bbd81dB79FF65F42C1D6a";
const OTHER = "0x00000000000000000000000000000000000000aa";
/** web3_clientVersion of https://mainnet.base.org on 30 Nov 2026. */
const MAINNET_CLIENT = "reth/v2.5.2-9e380dd/x86_64-unknown-linux-gnu/base/v1.5.6";

/** Runs git in `dir` with a fixed identity; returns stdout. */
function gitIn(dir, ...args) {
  const r = spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", ...args], { cwd: dir, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim();
}

/** A temporary repository with one file committed twice; the working copy then differs from both commits. */
function tempRepo() {
  const dir = mkdtempSync(join(tmpdir(), "maat-stamp-"));
  const git = (...args) => gitIn(dir, "-c", "core.autocrlf=false", ...args);
  git("init", "-q");
  mkdirSync(join(dir, "data"));
  writeFileSync(join(dir, "data", "prereg.json"), '{"v":1}\n');
  git("add", ".");
  git("commit", "-q", "-m", "one");
  const first = git("rev-parse", "HEAD");
  git("tag", "prereg-v1");
  writeFileSync(join(dir, "data", "prereg.json"), '{"v":2}\n');
  git("commit", "-q", "-am", "two");
  const second = git("rev-parse", "HEAD");
  writeFileSync(join(dir, "data", "prereg.json"), '{"v":3, "local": true}\r\n');
  return { dir, first, second, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

/** The fixture's receipt with its log's topics[1] set to `hash`: a stamp of another file in the same block. */
function receiptFor(hash) {
  return { ...FIX.receipt, logs: FIX.receipt.logs.map((l) => ({ ...l, topics: [l.topics[0], `0x${hash}`, l.topics[2]] })) };
}

/** floor(a / b) for bigints, b > 0. */
const floorDiv = (a, b) => (a >= 0n ? a / b : -((-a + b - 1n) / b));

/**
 * A fake Base JSON-RPC after the stamp of FIX.sha256. Blocks come `rate` per `gap` seconds (5 per second, as on Base
 * today, by default); the receipt's block is block number `pos` of its group, so the stamped second has `rate` blocks.
 */
function fakeChain({ stamped = FIX.sha256, receipt = FIX.receipt, block = FIX.block, chainId = "0x2105", client = MAINNET_CLIENT, rate = 5n, gap = 1n, pos = 2n, ahead = 10_000n } = {}) {
  /** @type {Array<{ method: string; params: any[] }>} */
  const calls = [];
  const K = BigInt(block.number);
  const T = BigInt(block.timestamp);
  const top = K + ahead;
  const timeOf = (k) => T + gap * floorDiv(k - K + pos, rate);
  const blockByNumber = (n) => {
    const k = n === "latest" ? top : BigInt(n);
    if (k < 0n || k > top) return null;
    return { number: `0x${k.toString(16)}`, timestamp: `0x${timeOf(k).toString(16)}` };
  };
  const answer = (method, params) => {
    switch (method) {
      case "eth_chainId":
        return chainId;
      case "web3_clientVersion":
        return client;
      case "eth_call": {
        const { to, data } = params[0];
        assert.equal(to, EAS);
        assert.ok(data.startsWith(GET_TIMESTAMP_SELECTOR));
        return data.slice(10) === stamped ? uint64Topic(T) : uint64Topic(0n);
      }
      case "eth_getBlockByNumber":
        return blockByNumber(params[0]);
      case "eth_getTransactionReceipt":
        return params[0] === receipt.transactionHash ? receipt : null;
      case "eth_getLogs": {
        const f = params[0];
        assert.ok(BigInt(f.toBlock) - BigInt(f.fromBlock) < MAX_SCAN_BLOCKS, "a bounded scan");
        const inRange = BigInt(f.fromBlock) <= BigInt(receipt.blockNumber) && BigInt(receipt.blockNumber) <= BigInt(f.toBlock);
        const match = receipt.logs.filter((l) => inRange && l.address === f.address && f.topics.every((t, i) => t === null || l.topics[i] === t));
        return match.map((l) => ({ ...l, transactionHash: receipt.transactionHash }));
      }
      default:
        throw new Error(`unexpected ${method}`);
    }
  };
  /** @type {typeof fetch} */
  const fetchImpl = async (_url, init) => {
    const { id, method, params } = JSON.parse(String(init?.body));
    calls.push({ method, params });
    if (method === "web3_clientVersion" && client === null) {
      return new Response(JSON.stringify({ jsonrpc: "2.0", id, error: { code: -32601, message: "the method web3_clientVersion does not exist" } }), { status: 200 });
    }
    return new Response(JSON.stringify({ jsonrpc: "2.0", id, result: answer(method, params) }), { status: 200 });
  };
  const rpc = rpcClient("http://fake.invalid", fetchImpl);
  return { rpc, fetchImpl, calls, K, T, top };
}

describe("sha256 of the committed blob", () => {
  it("matches the FIPS 180-2 vector", () => {
    assert.equal(sha256Hex(Buffer.from("abc")), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });

  it("hashes the file as committed at the ref, never the working copy, and names the full commit", () => {
    const r = tempRepo();
    try {
      const at1 = stampOf(r.dir, "prereg-v1", "data/prereg.json");
      assert.deepEqual(at1, { commit: r.first, path: "data/prereg.json", size: 8, hash: sha256Hex(Buffer.from('{"v":1}\n')) });
      const at2 = stampOf(r.dir, "HEAD", join(r.dir, "data", "prereg.json"));
      assert.equal(at2.commit, r.second);
      assert.equal(at2.hash, sha256Hex(Buffer.from('{"v":2}\n')));
      const fromSub = stampOf(join(r.dir, "data"), r.first.slice(0, 12), "prereg.json");
      assert.equal(fromSub.hash, at1.hash);
      assert.equal(fromSub.path, "data/prereg.json");
    } finally {
      r.cleanup();
    }
  });

  it("hashes the LF bytes git holds when core.autocrlf and an eol=crlf rule check the file out with CRLF", () => {
    const dir = mkdtempSync(join(tmpdir(), "maat-stamp-eol-"));
    try {
      gitIn(dir, "init", "-q");
      gitIn(dir, "config", "core.autocrlf", "true");
      writeFileSync(join(dir, ".gitattributes"), "*.json text eol=crlf\n");
      writeFileSync(join(dir, "p.json"), '{\n  "a": 1\n}\n');
      gitIn(dir, "add", ".");
      gitIn(dir, "commit", "-q", "-m", "lf");
      rmSync(join(dir, "p.json"));
      gitIn(dir, "checkout", "--", "p.json");
      const working = readFileSync(join(dir, "p.json"));
      assert.ok(working.includes("\r\n"), "the working copy has CRLF");
      const s = stampOf(dir, "HEAD", "p.json");
      assert.equal(s.hash, sha256Hex(Buffer.from('{\n  "a": 1\n}\n')));
      assert.notEqual(s.hash, sha256Hex(working));
      assert.equal(s.size, 13);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("refuses a missing file, a folder, a path outside the repository, an unknown ref and an option-like ref", () => {
    const r = tempRepo();
    try {
      assert.throws(() => blobAt(r.dir, "HEAD", "data/nope.json"), /git cat-file/);
      assert.throws(() => blobAt(r.dir, "HEAD", "data"), /is a tree, not a file/);
      assert.throws(() => blobAt(r.dir, "HEAD", "../elsewhere.json"), /not a file inside the repository/);
      assert.throws(() => blobAt(r.dir, "no-such-ref", "data/prereg.json"), /git rev-parse/);
      assert.throws(() => blobAt(r.dir, "--all", "data/prereg.json"), /not a git ref/);
    } finally {
      r.cleanup();
    }
  });
});

describe("the printed commands", () => {
  const h = "ab".repeat(32);
  it("prints the owner's one cast send, exactly", () => {
    assert.equal(
      ownerCommand(h),
      `& "C:\\Users\\eric\\.foundry\\bin\\cast.exe" send 0x4200000000000000000000000000000000000021 "timestamp(bytes32)" 0x${h} --account maat-owner --rpc-url https://mainnet.base.org`,
    );
  });
  it("prints a keyless pre-check and the check anyone runs", () => {
    assert.equal(
      precheckCommand(h),
      `& "C:\\Users\\eric\\.foundry\\bin\\cast.exe" call 0x4200000000000000000000000000000000000021 "getTimestamp(bytes32)(uint64)" 0x${h} --rpc-url https://mainnet.base.org`,
    );
    assert.equal(checkCommand("docs/a b.json", "c0ffee"), 'node ops/evals/check-timestamp.mjs "docs/a b.json" c0ffee');
    assert.equal(checkCommand("docs/x.json", "c0ffee", `0x${h}`), `node ops/evals/check-timestamp.mjs docs/x.json c0ffee --tx 0x${h}`);
    assert.equal(rawUrl("c0ffee", "docs/security/x.json"), "https://raw.githubusercontent.com/duongnq2798/maat/c0ffee/docs/security/x.json");
  });
  it("refuses a hash that is not 64 lowercase hex characters", () => {
    for (const bad of ["", `0x${h}`, h.toUpperCase(), h.slice(2)]) assert.throws(() => ownerCommand(bad), /not a sha256/);
  });
});

describe("timestamp.mjs", () => {
  it("prints the hash, the raw URL and the owner command for a file at a ref", () => {
    const r = tempRepo();
    try {
      const out = runStamp(["data/prereg.json", "prereg-v1"], r.dir);
      assert.equal(out.code, 0);
      const hash = sha256Hex(Buffer.from('{"v":1}\n'));
      assert.match(out.out, new RegExp(`^sha256   ${hash}$`, "m"));
      assert.match(out.out, new RegExp(`^commit   ${r.first} \\(prereg-v1\\)$`, "m"));
      assert.ok(out.out.split("\n").includes(ownerCommand(hash)));
      assert.ok(out.out.split("\n").includes(checkCommand("data/prereg.json", r.first)));
      const json = JSON.parse(runStamp(["data/prereg.json", "prereg-v1", "--json"], r.dir).out);
      assert.equal(json.sha256, hash);
      assert.equal(json.owner, ownerCommand(hash));
      assert.equal(json.check, checkCommand("data/prereg.json", r.first));
    } finally {
      r.cleanup();
    }
  });
  it("defaults the ref to HEAD and exits 2 on bad arguments", () => {
    const r = tempRepo();
    try {
      assert.equal(JSON.parse(runStamp(["data/prereg.json", "--json"], r.dir).out).commit, r.second);
      assert.equal(runStamp([], r.dir).code, 2);
      assert.equal(runStamp(["a", "b", "c"], r.dir).code, 2);
      assert.equal(runStamp(["data/prereg.json", "--ref"], r.dir).code, 2);
      assert.match(runStamp(["data/missing.json"], r.dir).err, /^timestamp: /);
    } finally {
      r.cleanup();
    }
  });
});

describe("the Timestamped log", () => {
  it("reads the fork receipt: EAS, topic0, the hash in topics[1] and the block time in topics[2]", () => {
    const log = findStampLog(FIX.receipt, FIX.sha256);
    assert.deepEqual(log, { timestamp: BigInt(FIX.block.timestamp), logIndex: "0x0" });
    assert.equal(FIX.receipt.logs[0].topics[0], TIMESTAMPED_TOPIC);
    assert.equal(FIX.receipt.logs[0].data, "0x");
  });
  it("finds nothing for another hash, another contract or another event", () => {
    assert.equal(findStampLog(FIX.receipt, "00".repeat(32)), null);
    const moved = { logs: FIX.receipt.logs.map((l) => ({ ...l, address: OWNER })) };
    assert.equal(findStampLog(moved, FIX.sha256), null);
    const other = { logs: FIX.receipt.logs.map((l) => ({ ...l, topics: [`0x${"11".repeat(32)}`, ...l.topics.slice(1)] })) };
    assert.equal(findStampLog(other, FIX.sha256), null);
  });
  it("decodes uint64 words and refuses wider ones", () => {
    assert.equal(decodeUint64(uint64Topic(1795917092n)), 1795917092n);
    assert.throws(() => decodeUint64(`0x${"0".repeat(47)}1${"0".repeat(16)}`), /not a uint64/);
    assert.throws(() => decodeUint64("0x01"), /not a 32-byte word/);
    assert.equal(getTimestampCalldata("ab".repeat(32)), `0xd45c4435${"ab".repeat(32)}`);
  });
});

describe("blocksAt", () => {
  it("returns every block of the stamped second when five blocks share it, wherever the stamp block sits", async () => {
    for (const pos of [0n, 2n, 4n]) {
      const c = fakeChain({ pos });
      assert.deepEqual(await blocksAt(c.rpc, c.T), [c.K - pos, c.K - pos + 4n], `pos ${pos}`);
    }
  });
  it("returns one block with one block per second, and null for a second with no block (2 s blocks)", async () => {
    const one = fakeChain({ rate: 1n, pos: 0n });
    assert.deepEqual(await blocksAt(one.rpc, one.T), [one.K, one.K]);
    const two = fakeChain({ rate: 1n, gap: 2n, pos: 0n });
    assert.deepEqual(await blocksAt(two.rpc, two.T), [two.K, two.K]);
    assert.equal(await blocksAt(two.rpc, two.T + 1n), null);
  });
  it("reads a few dozen blocks, not the whole chain", async () => {
    const c = fakeChain({ ahead: 5_000_000n });
    await blocksAt(c.rpc, c.T);
    assert.ok(c.calls.length <= 40, `${c.calls.length} calls`);
  });
  it("ends the range at the latest block when the stamped second is the newest one", async () => {
    const c = fakeChain({ ahead: 1n });
    assert.deepEqual(await blocksAt(c.rpc, c.T), [c.K - 2n, c.K + 1n]);
  });
  it("refuses a time after the latest block, and a second with more blocks than the bound", async () => {
    const c = fakeChain();
    await assert.rejects(blocksAt(c.rpc, c.T + 3000n), /no block yet/);
    const crowded = fakeChain({ rate: 1000n, pos: 0n });
    await assert.rejects(blocksAt(crowded.rpc, crowded.T), /more than 256 blocks/);
  });
});

describe("rpcClient", () => {
  const ok = (result) => new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result }), { status: 200 });
  const err = (status, code, message) => new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, error: { code, message } }), { status });

  it("retries a network error, HTTP 429 and a busy JSON-RPC error, waiting longer each time", async () => {
    const answers = [
      () => {
        throw new TypeError("fetch failed");
      },
      () => err(429, -32011, "request limit reached"),
      () => err(200, -32005, "limit exceeded"),
      () => ok("0x2105"),
    ];
    const waits = [];
    let n = 0;
    const rpc = rpcClient("http://x.invalid", async () => answers[n++](), { sleep: async (ms) => waits.push(ms) });
    assert.equal(await rpc("eth_chainId", []), "0x2105");
    assert.equal(n, 4);
    assert.deepEqual(waits, [500, 1000, 2000]);
  });
  it("gives up after the last try and says how many it made", async () => {
    let n = 0;
    const rpc = rpcClient("http://x.invalid", async () => (n++, new Response("busy", { status: 503 })), { tries: 3, sleep: async () => {} });
    await assert.rejects(rpc("eth_chainId", []), /eth_chainId at http:\/\/x\.invalid: HTTP 503 \(tried 3 times\)/);
    assert.equal(n, 3);
  });
  it("fails at once on an error that waiting cannot fix, such as a refused archive read", async () => {
    let n = 0;
    const rpc = rpcClient("http://x.invalid", async () => (n++, err(403, -32602, "Archive requests require a personal token")), {
      sleep: async () => assert.fail("no wait"),
    });
    await assert.rejects(rpc("eth_getLogs", [{}]), /Archive requests require a personal token$/);
    assert.equal(n, 1);
  });
});

describe("checkStamp", () => {
  const base = { hash: FIX.sha256 };

  it("passes with the transaction hash, and names the block, the sender and the time", async () => {
    const { rpc } = fakeChain();
    const r = await checkStamp({ ...base, tx: FIX.receipt.transactionHash, signer: OWNER, call: rpc, logs: rpc });
    assert.equal(r.ok, true, r.lines.join("\n"));
    assert.equal(r.stamp?.block, BigInt(FIX.block.number));
    assert.equal(r.stamp?.from, FIX.receipt.from);
    assert.equal(r.lines.at(-1), `PASS: 0x${FIX.sha256} was timestamped on Base at 2026-11-29T01:51:32Z`);
  });

  it("passes by scanning the blocks of the stamped second, with one getLogs call over exactly those blocks", async () => {
    const c = fakeChain();
    const r = await checkStamp({ ...base, by: new Date("2026-11-29T14:00:00Z"), call: c.rpc, logs: c.rpc });
    assert.equal(r.ok, true, r.lines.join("\n"));
    assert.equal(r.stamp?.tx, FIX.receipt.transactionHash);
    const scans = c.calls.filter((x) => x.method === "eth_getLogs");
    assert.equal(scans.length, 1);
    assert.deepEqual([BigInt(scans[0].params[0].fromBlock), BigInt(scans[0].params[0].toBlock)], [c.K - 2n, c.K + 2n]);
    assert.ok(r.lines.includes(`found the Timestamped log by scanning blocks ${c.K - 2n}-${c.K + 2n}`));
  });

  it("passes when another contract called EAS: the log from EAS's address is the proof", async () => {
    const { rpc } = fakeChain({ receipt: { ...FIX.receipt, to: OTHER } });
    const r = await checkStamp({ ...base, tx: FIX.receipt.transactionHash, call: rpc, logs: rpc });
    assert.equal(r.ok, true, r.lines.join("\n"));
    assert.ok(r.lines.some((l) => l.endsWith(`to ${OTHER}`)));
  });

  it("labels a PASS from a local fork of Base as a fork's, and passes when the RPC does not name its client", async () => {
    const anvil = fakeChain({ client: "anvil/v1.6.0" });
    const r = await checkStamp({ ...base, tx: FIX.receipt.transactionHash, call: anvil.rpc, logs: anvil.rpc });
    assert.equal(r.ok, true, r.lines.join("\n"));
    assert.ok(r.lines.includes("FORK: the RPC is anvil/v1.6.0, a local node, so this check proves nothing about Base mainnet"));
    assert.match(r.lines.at(-1), /^PASS \(FORK, not Base mainnet\): .* on the local fork at 2026-11-29T01:51:32Z$/);
    const quiet = fakeChain({ client: null });
    const q = await checkStamp({ ...base, tx: FIX.receipt.transactionHash, call: quiet.rpc, logs: quiet.rpc });
    assert.equal(q.ok, true, q.lines.join("\n"));
    assert.match(q.lines.at(-1), /^PASS: .* on Base at /);
    assert.ok(!q.lines.some((l) => l.startsWith("FORK")));
  });

  it("fails when the hash has no stamp, when the RPC is not Base, or when the stamp is after --by", async () => {
    const none = fakeChain({ stamped: "00".repeat(32) });
    assert.match((await checkStamp({ ...base, call: none.rpc, logs: none.rpc })).lines.at(-1), /^FAIL: .* is 0 on Base/);
    const eth = fakeChain({ chainId: "0x1" });
    assert.match((await checkStamp({ ...base, call: eth.rpc, logs: eth.rpc })).lines.at(-1), /not Base/);
    const late = fakeChain();
    const r = await checkStamp({ ...base, by: new Date("2026-11-29T01:51:31Z"), call: late.rpc, logs: late.rpc });
    assert.equal(r.ok, false);
    assert.match(r.lines.at(-1), /after 2026-11-29T01:51:31/);
  });

  it("fails on a reverted transaction, a log from another contract, no log, another sender or an unknown transaction", async () => {
    const cases = [
      [{ ...FIX.receipt, status: "0x0" }, /reverted/],
      [{ ...FIX.receipt, logs: FIX.receipt.logs.map((l) => ({ ...l, address: OTHER })) }, /holds no Timestamped log from EAS/],
      [{ ...FIX.receipt, logs: [] }, /holds no Timestamped log from EAS/],
    ];
    for (const [receipt, re] of cases) {
      const { rpc } = fakeChain({ receipt });
      const r = await checkStamp({ ...base, tx: FIX.receipt.transactionHash, call: rpc, logs: rpc });
      assert.equal(r.ok, false);
      assert.match(r.lines.at(-1), re);
    }
    const { rpc } = fakeChain();
    const other = await checkStamp({ ...base, tx: FIX.receipt.transactionHash, signer: EAS, call: rpc, logs: rpc });
    assert.match(other.lines.at(-1), /^FAIL: sent by/);
    const unknown = await checkStamp({ ...base, tx: `0x${"12".repeat(32)}`, call: rpc, logs: rpc });
    assert.match(unknown.lines.at(-1), /no receipt/);
  });

  it("fails by scanning when the stamped second's blocks hold no log for the hash", async () => {
    const c = fakeChain({ receipt: { ...FIX.receipt, logs: [] } });
    const r = await checkStamp({ ...base, call: c.rpc, logs: c.rpc });
    assert.match(r.lines.at(-1), /^FAIL: no Timestamped log for this hash in blocks /);
  });

  it("says to pass --tx when the logs RPC refuses an old block", async () => {
    const { rpc } = fakeChain();
    const refuse = async () => {
      throw new Error("eth_getLogs at x: Archive requests require a personal token");
    };
    await assert.rejects(checkStamp({ ...base, call: rpc, logs: refuse }), /pass --tx <hash>/);
  });
});

describe("check-timestamp.mjs", () => {
  /** @type {import("node:http").Server} */
  let server;
  let url = "";
  const chain = fakeChain();
  let repo;

  before(async () => {
    // The CLI stamps a file of a temporary repository, so the fake chain answers with the fixture's receipt whose log
    // carries that file's hash.
    repo = tempRepo();
    const hash = stampOf(repo.dir, "prereg-v1", "data/prereg.json").hash;
    const stamped = fakeChain({ stamped: hash, receipt: receiptFor(hash) });
    server = createServer((req, res) => {
      let body = "";
      req.on("data", (d) => (body += d));
      req.on("end", async () => {
        const r = await stamped.fetchImpl("http://local", { method: "POST", body });
        res.writeHead(200, { "content-type": "application/json" });
        res.end(await r.text());
      });
    });
    await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
    const addr = server.address();
    url = `http://127.0.0.1:${typeof addr === "object" && addr ? addr.port : 0}`;
  });
  after(() => {
    server?.close();
    repo?.cleanup();
  });

  it("prints PASS and exits 0 for the stamped file at its ref, by scanning, over a real HTTP JSON-RPC", async () => {
    const r = await runCheck(["data/prereg.json", "prereg-v1", "--rpc", url], { cwd: repo.dir });
    assert.equal(r.code, 0, `${r.out}\n${r.err}`);
    assert.match(r.out, /^PASS: /m);
    assert.match(r.out, new RegExp(`^rpc      ${url}$`, "m"));
    assert.match(r.out, /^found the Timestamped log by scanning blocks /m);
  });

  it("prints PASS with --tx and --signer", async () => {
    const r = await runCheck(["data/prereg.json", "prereg-v1", "--rpc", url, "--tx", FIX.receipt.transactionHash, "--signer", OWNER], { cwd: repo.dir });
    assert.equal(r.code, 0, `${r.out}\n${r.err}`);
    assert.match(r.out, /^PASS: /m);
  });

  it("prints FAIL and exits 1 for the same file at a later commit", async () => {
    const r = await runCheck(["data/prereg.json", "HEAD", "--rpc", url], { cwd: repo.dir });
    assert.equal(r.code, 1);
    assert.match(r.out, /^FAIL: /m);
  });

  it("exits 2 on bad arguments, with the usage line", async () => {
    for (const argv of [[], ["a"], ["a", "b", "--tx", "0x12"], ["a", "b", "--by", "tomorrow"], ["a", "b", "--by", "2026-11-29T14:00:00"], ["a", "b", "--signer", "me"], ["a", "b", "--nope"], ["a", "b", "--tx"]]) {
      const r = await runCheck(argv, { cwd: repo.dir, fetch: chain.fetchImpl });
      assert.equal(r.code, 2, argv.join(" "));
      assert.match(r.err, /usage: node ops\/evals\/check-timestamp\.mjs/);
    }
  });

  it("uses mainnet.base.org for calls and publicnode for logs unless told otherwise", () => {
    const a = parseArgs(["f", "r"]);
    assert.equal(a.rpc, "https://mainnet.base.org");
    assert.equal(a.logsRpc, "https://base-rpc.publicnode.com");
    const b = parseArgs(["f", "r", "--rpc", "http://127.0.0.1:8575"]);
    assert.equal(b.logsRpc, "http://127.0.0.1:8575");
  });
});
