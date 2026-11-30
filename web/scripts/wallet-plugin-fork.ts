// The fork selftest of public/wallet-plugin.md, the Wallet MCP plugin file: it forks Base mainnet locally with
// base-anvil and runs what the file tells an agent to run. It sends the file's worked brief, Builder Code suffix
// included, from an anvil dev account, and checks that MaatInbox emits Brief with the exact text, that eth_call
// gives the id the brief gets, that a call with ETH or with 281 bytes reverts, and that the file's worked reads answer
// as viem's do. The fork is local, so nothing is signed for or broadcast to Base: the only network traffic is anvil
// reading Base state through --fork-url. test/wallet-plugin.test.ts holds the same file to viem offline, in CI.
//
//   npm run wallet-plugin:fork -- [--port 8576] [--fork-url https://mainnet.base.org] [--block <n>] [--anvil-bin <path>]
//
// base-anvil v1.5.1 is the binary agent/test/integration/anvil.ts describes; on Windows pass the real anvil.exe with
// --anvil-bin or MAAT_ANVIL_BIN. Exit codes: 0 every check passed, 1 a check failed, 2 the fork could not be run.

import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { parseArgs } from "node:util";
import {
  type Abi,
  type Address,
  type Hex,
  concat,
  decodeEventLog,
  decodeFunctionResult,
  encodeFunctionData,
  getAddress,
  toHex,
} from "viem";
import abis from "../content/generated/abi.json";
import { inboxAbi } from "../lib/chain/inbox";

const FILE = new URL("../public/wallet-plugin.md", import.meta.url);
/** anvil's first dev account, unlocked and funded on any anvil fork: it signs on the fork only. */
const SENDER = getAddress("0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266");
const HINT = "set MAAT_ANVIL_BIN or --anvil-bin to the base-anvil binary (e.g. ~/.foundry/versions/base-v1.5.1/anvil.exe)";

class Setup extends Error {}

/** One JSON-RPC call. A JSON-RPC error comes back as { error }, so a check can expect a revert. */
async function rpc(url: string, method: string, params: unknown[]): Promise<{ result?: unknown; error?: { message: string; data?: unknown } }> {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  if (!res.ok) throw new Setup(`${method}: HTTP ${res.status}`);
  return (await res.json()) as { result?: unknown; error?: { message: string; data?: unknown } };
}
async function call<T>(url: string, method: string, params: unknown[]): Promise<T> {
  const r = await rpc(url, method, params);
  if (r.error) throw new Setup(`${method}: ${r.error.message}`);
  return r.result as T;
}

/** The lines under the heading line `heading`, up to the next heading of its level or above. */
function under(md: string, heading: string): string {
  const level = /^#+/.exec(heading)![0].length;
  const lines = md.split("\n");
  const start = lines.findIndex((l) => l === heading);
  if (start < 0) throw new Setup(`${FILE.pathname} has no "${heading}"`);
  const end = lines.findIndex((l, i) => i > start && (/^#+ /.exec(l)?.[0].length ?? Infinity) <= level);
  return lines.slice(start + 1, end < 0 ? undefined : end).join("\n");
}

/** What the fork run takes from the plugin file: its addresses, its suffix and its three worked examples. */
function readPluginFile() {
  const md = readFileSync(FILE, "utf8").replace(/\r\n/g, "\n");
  const contracts = Object.fromEntries(
    under(md, "### Contracts")
      .split("\n")
      .filter((l) => /^\| `?[A-Za-z0-9]+`? \| `0x/.test(l))
      .map((l) => l.split("|").map((c) => c.trim().replace(/^`|`$/g, "")))
      .map((c) => [c[1]!, getAddress(c[2]!)]),
  ) as Record<string, Address>;
  const suffix = `0x${/^SUFFIX = ([0-9a-f]+)$/m.exec(under(md, "### Builder Code suffix"))?.[1] ?? ""}` as Hex;
  const worked = [...under(md, "### Worked examples").matchAll(/```\n([\s\S]*?)\n```/g)].map((m) => m[1]!);
  const field = (block: string, key: string) => /^\S+/.exec(block.split("\n").find((l) => l.startsWith(`${key} `))?.slice(key.length).trim() ?? "")?.[0];
  const text = /`brief\("([^"]+)"\)`/.exec(under(md, "### Worked examples"))?.[1];
  if (worked.length !== 3 || !text || suffix === "0x") throw new Setup(`${FILE.pathname} does not have its three worked examples and its suffix`);
  const [brief, preview, isOpen] = worked as [string, string, string];
  return {
    contracts,
    suffix,
    brief: { text, to: getAddress(field(brief, "to")!), value: field(brief, "value") as Hex, data: field(brief, "data") as Hex },
    preview: { to: getAddress(field(preview, "to")!), data: field(preview, "data") as Hex },
    isOpen: { to: getAddress(field(isOpen, "to")!), data: field(isOpen, "data") as Hex },
  };
}

async function startAnvil(bin: string, forkUrl: string, block: bigint, port: number) {
  const url = `http://127.0.0.1:${port}`;
  // Never attach to a node someone else started: the checks would run on an unknown chain.
  const answers = () =>
    rpc(url, "eth_chainId", []).then(
      () => true,
      () => false,
    );
  if (await answers()) throw new Setup(`port ${port} already answers JSON-RPC; stop that node first`);
  const proc = spawn(bin, ["--fork-url", forkUrl, "--fork-block-number", block.toString(), "--port", String(port), "--silent", "--base"], {
    stdio: "ignore",
    env: { ...process.env, FOUNDRY_BASE: "true" },
  });
  let failure: Error | undefined;
  const exited = new Promise<void>((resolve) => {
    proc.once("exit", () => resolve());
    proc.once("error", () => resolve());
  });
  proc.once("error", (e) => (failure = new Setup(`could not start ${bin}: ${e.message}; ${HINT}`)));
  proc.once("exit", (code) => (failure ??= new Setup(`anvil exited early (code ${code}); ${HINT}`)));
  const stop = async () => {
    if (proc.exitCode === null && proc.signalCode === null) proc.kill();
    await exited;
  };
  for (let i = 0; i < 240; i++) {
    if (failure) throw failure;
    if (await answers()) return { url, stop };
    await delay(500);
  }
  await stop();
  throw new Setup("anvil did not start within 120 s");
}

async function main(argv: string[]): Promise<number> {
  const { values: v } = parseArgs({
    args: argv,
    options: { port: { type: "string" }, "fork-url": { type: "string" }, block: { type: "string" }, "anvil-bin": { type: "string" } },
  });
  const port = Number(v.port ?? 8576);
  const forkUrl = v["fork-url"] ?? "https://mainnet.base.org";
  const bin = v["anvil-bin"] ?? process.env.MAAT_ANVIL_BIN ?? "base-anvil";
  const file = readPluginFile();
  const block = v.block !== undefined ? BigInt(v.block) : BigInt(await call<string>(forkUrl, "eth_blockNumber", [])) - 5n;

  const results: [string, boolean, string][] = [];
  const check = (name: string, ok: boolean, detail: string) => {
    results.push([name, ok, detail]);
    console.log(`${ok ? "PASS" : "FAIL"} ${name.padEnd(10)} ${detail}`);
  };

  console.log(`wallet-plugin fork selftest: Base mainnet forked at block ${block} through ${new URL(forkUrl).host}, base-anvil on port ${port}`);
  const anvil = await startAnvil(bin, forkUrl, block, port);
  try {
    const url = anvil.url;
    const eth = (to: Address, data: Hex, extra: Record<string, string> = {}, tag = "latest") => rpc(url, "eth_call", [{ to, data, ...extra }, tag]);
    const word = async (to: Address, data: Hex, extra: Record<string, string> = {}, tag = "latest") => {
      const r = await eth(to, data, extra, tag);
      if (r.error) throw new Setup(`eth_call ${data.slice(0, 10)} to ${to}: ${r.error.message}`);
      return BigInt(r.result as Hex);
    };
    const { MaatInbox: inbox, MandateVault: vault, MarketCalendar: calendar, Multicall3: multicall } = file.contracts as Record<string, Address>;

    const chain = Number(BigInt(await call<string>(url, "eth_chainId", [])));
    check("fork", chain === 8453, `chain ${chain}, block ${BigInt(await call<string>(url, "eth_blockNumber", []))}`);
    const codes = await Promise.all([inbox!, vault!, calendar!, multicall!].map((a) => call<string>(url, "eth_getCode", [a, "latest"])));
    check("code", codes.every((c) => c.length > 2), "MaatInbox, MandateVault, MarketCalendar and Multicall3 have code at the fork block");

    // The worked brief is the file's own bytes; it must be viem's encoding of the same text plus the file's suffix.
    const viemData = concat([encodeFunctionData({ abi: inboxAbi, functionName: "brief", args: [file.brief.text] }), file.suffix]);
    check("calldata", file.brief.data === viemData && file.brief.to === inbox && file.brief.value === "0x0", `the worked brief equals viem's brief("${file.brief.text}") plus the 29-byte suffix`);

    // The reads, as the file runs them: pin the block with Multicall3, then the calendar and the vault at that block.
    const n = await word(multicall!, "0x42cbb15c");
    const tag = toHex(n);
    const t = await word(multicall!, "0x0f28c97d", {}, tag);
    const stamp = BigInt((await call<{ timestamp: Hex }>(url, "eth_getBlockByNumber", [tag, false])).timestamp);
    check("pin", t === stamp, `getBlockNumber() ${n}, getCurrentBlockTimestamp() ${t}, the block's own timestamp ${stamp}`);
    const holiday = await word(calendar!, file.isOpen.data, {}, tag);
    check("isOpen", file.isOpen.to === calendar && holiday === 0n, "the worked isOpen(1795705200, 0), Thanksgiving 10:00 ET, answers false");
    const nowOpen = await word(calendar!, encodeFunctionData({ abi: abis.MarketCalendar as Abi, functionName: "isOpen", args: [t, 0] }), {}, tag);
    const executor = getAddress(`0x${(await word(vault!, "0xc34c08e5", {}, tag)).toString(16).padStart(40, "0")}`);
    const preview = await eth(vault!, file.preview.data, { from: executor }, tag);
    const reason = preview.error
      ? -1
      : Number(decodeFunctionResult({ abi: abis.MandateVault as Abi, functionName: "previewIntent", data: preview.result as Hex }) as number);
    // Closed, the calendar check refuses a BUY with MARKET_CLOSED (6) unless an earlier token check refuses first.
    check(
      "preview",
      file.preview.to === vault && reason >= 0 && reason <= 19 && (nowOpen === 1n || reason !== 0),
      `the worked previewIntent (BUY $5 NVDAc) from the executor ${executor} answers reason ${reason} at block ${n}; isOpen(T, 0) is ${nowOpen === 1n}`,
    );

    // The brief itself: simulate, then send it on the fork from anvil's dev account.
    const before = await word(inbox!, "0xc1292cc3");
    const simulated = await word(inbox!, file.brief.data, { from: SENDER });
    check("simulate", simulated === before + 1n, `eth_call of the worked brief from ${SENDER} returns id ${simulated}; lastId() is ${before}`);

    const sim = await rpc(url, "eth_simulateV1", [{ blockStateCalls: [{ calls: [{ from: SENDER, to: inbox, data: file.brief.data }] }] }, "latest"]);
    if (sim.error) console.log(`SKIP simulateV1 eth_simulateV1 is not served here: ${sim.error.message}`);
    else {
      const logs = (sim.result as { calls: { status: Hex; logs: { address: Address; topics: Hex[]; data: Hex }[] }[] }[])[0]!.calls[0]!.logs;
      const ev = logs.length === 1 ? decodeEventLog({ abi: inboxAbi, data: logs[0]!.data, topics: logs[0]!.topics as [Hex, ...Hex[]] }) : null;
      check(
        "simulateV1",
        ev?.eventName === "Brief" && ev.args.text === file.brief.text && ev.args.id === before + 1n && getAddress(ev.args.from) === SENDER,
        `eth_simulateV1 of the worked brief emits Brief(${ev?.args.id}, ${ev ? getAddress(ev.args.from) : "?"}, "${ev?.args.text}")`,
      );
    }

    const hash = await call<Hex>(url, "eth_sendTransaction", [{ from: SENDER, to: inbox, value: "0x0", data: file.brief.data }]);
    let receipt: { status: Hex; logs: { address: Address; topics: Hex[]; data: Hex }[] } | null = null;
    for (let i = 0; i < 40 && receipt === null; i++) {
      receipt = await call(url, "eth_getTransactionReceipt", [hash]);
      if (receipt === null) await delay(250);
    }
    const tx = await call<{ input: Hex; value: Hex }>(url, "eth_getTransactionByHash", [hash]);
    const logs = (receipt?.logs ?? []).filter((l) => getAddress(l.address) === inbox);
    const ev = logs.length === 1 ? decodeEventLog({ abi: inboxAbi, data: logs[0]!.data, topics: logs[0]!.topics as [Hex, ...Hex[]] }) : null;
    check(
      "send",
      receipt?.status === "0x1" &&
        ev?.eventName === "Brief" &&
        ev.args.text === file.brief.text &&
        ev.args.id === before + 1n &&
        getAddress(ev.args.from) === SENDER &&
        tx.input === file.brief.data &&
        tx.input.endsWith(file.suffix.slice(2)) &&
        BigInt(tx.value) === 0n,
      `the sent brief emits Brief(${ev?.args.id}, ${ev ? getAddress(ev.args.from) : "?"}, "${ev?.args.text}"); its input is the worked data and ends with the suffix`,
    );
    const after = await word(inbox!, "0xc1292cc3");
    check("lastId", after === before + 1n, `lastId() went from ${before} to ${after}`);

    const paid = await eth(inbox!, file.brief.data, { from: SENDER, value: "0x1" });
    check("value", paid.error !== undefined, `the same call with 1 wei reverts: ${paid.error?.message ?? "it did not revert"}`);
    const long = await eth(inbox!, concat([encodeFunctionData({ abi: inboxAbi, functionName: "brief", args: ["z".repeat(281)] }), file.suffix]), { from: SENDER });
    const revertData = typeof long.error?.data === "string" ? long.error.data : JSON.stringify(long.error?.data ?? "");
    check(
      "length",
      long.error !== undefined && revertData.includes(`1b697901${(281).toString(16).padStart(64, "0")}`),
      `a 281-byte brief reverts with BadLength(281): ${long.error ? "yes" : "it did not revert"}`,
    );
  } finally {
    await anvil.stop();
  }
  const failed = results.filter((r) => !r[1]).length;
  console.log(failed === 0 ? `PASS ${results.length}/${results.length} checks` : `FAIL ${failed} of ${results.length} checks`);
  return failed === 0 ? 0 : 1;
}

main(process.argv.slice(2)).then(
  (code) => (process.exitCode = code),
  (e: unknown) => {
    console.error(e instanceof Error ? e.message : String(e));
    process.exitCode = 2;
  },
);
