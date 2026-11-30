// @vitest-environment node
import { type Abi, type AbiFunction, concat, encodeFunctionData, getAddress, keccak256, toBytes, toFunctionSelector, toHex } from "viem";
import { base } from "viem/chains";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import abis from "@/content/generated/abi.json";
import deployments from "@/content/generated/deployments.json";
import { inboxAbi, MAX_BRIEF_BYTES } from "@/lib/chain/inbox";
import { briefTxData, erc8021Suffix } from "@/lib/wallet/suffix";
import * as guard from "../../skills/maat-market-guard/scripts/check.mjs";
import { readRepo } from "./helpers/solidity";

// web/public/wallet-plugin.md is a Wallet MCP plugin file, served at /wallet-plugin.md and offered to coinbase/agents
// as skills/wallet-mcp/plugins/maat.md. It follows that repository's plugin spec (skills/wallet-mcp/references/
// plugin-spec.md, read at commit 89ce2d87 on 2026-11-30) and the pattern of its plugins/yo.md: reads through
// chain_rpc_request, one unsigned call through send_calls. An agent builds the calldata by hand from this file, so
// these tests hold every address, selector, worked example and the written recipe to viem and to the repository's own
// records. web/scripts/wallet-plugin-fork.ts sends the worked brief on a Base fork.

const PATH = "web/public/wallet-plugin.md";
const lf = (rel: string) => readRepo(rel).replace(/\r\n/g, "\n");
const md = lf(PATH);
const front = /^---\n([\s\S]*?)\n---\n/.exec(md);
const body = md.slice(front?.[0].length ?? 0);

/** The lines under the heading line `heading`, up to the next heading of its level or above. */
function under(text: string, heading: string): string {
  const level = /^#+/.exec(heading)?.[0].length ?? 0;
  const lines = text.split("\n");
  const start = lines.findIndex((l) => l === heading);
  expect(start, `no "${heading}"`).toBeGreaterThanOrEqual(0);
  const end = lines.findIndex((l, i) => i > start && (/^#+ /.exec(l)?.[0].length ?? Infinity) <= level);
  return lines.slice(start + 1, end < 0 ? undefined : end).join("\n");
}
/** The body rows of the first table in `text`, each as its trimmed cells. */
function tableRows(text: string): string[][] {
  const lines = text.split("\n");
  const start = lines.findIndex((l) => l.startsWith("|"));
  if (start < 0) return [];
  const end = lines.findIndex((l, i) => i > start && !l.startsWith("|"));
  return lines.slice(start + 2, end < 0 ? undefined : end).map((l) => l.split("|").slice(1, -1).map((c) => c.trim()));
}
const unquote = (cell: string) => cell.replace(/^`|`$/g, "");
/** The fenced code blocks of `text`, in order. */
const blocks = (text: string) => [...text.matchAll(/```\n([\s\S]*?)\n```/g)].map((m) => m[1]!);
/** The value after `key` at the start of a line in a code block, such as `data  0x…`. */
const field = (block: string, key: string) => new RegExp(`^${key}\\s+(\\S+)`, "m").exec(block)?.[1];

const deployed = (name: string) => deployments.find((d) => d.network === "Base mainnet" && d.contract === name)?.address;
const CONTRACTS = Object.fromEntries(tableRows(under(md, "### Contracts")).map((r) => [unquote(r[0]!), unquote(r[1]!)]));
const SUFFIX = `0x${/^SUFFIX = ([0-9a-f]+)$/m.exec(under(md, "### Builder Code suffix"))?.[1]}` as const;
const ZERO32 = `0x${"00".repeat(32)}` as const;
const ZERO20 = `0x${"00".repeat(20)}` as const;

/** brief(text) calldata, built by the letter of the file's recipe, from its own selector and SUFFIX. */
function byTheRecipe(text: string): string {
  const recipe = under(md, "### brief");
  const selector = /data = "(0x[0-9a-f]{8})"/.exec(recipe)?.[1];
  expect(selector).toBeDefined();
  const bytes = new TextEncoder().encode(text);
  const pad32 = (n: number) => n.toString(16).padStart(64, "0");
  const hex = Buffer.from(bytes).toString("hex");
  return `${selector}${pad32(0x20)}${pad32(bytes.length)}${hex.padEnd(Math.ceil(hex.length / 64) * 64, "0")}${SUFFIX.slice(2)}`;
}

const TEXTS = ["hi", "Hold more USDC before the long weekend?", "x".repeat(32), "é".repeat(140), "🙂 a brief with an emoji", "y".repeat(280)];

describe("web/public/wallet-plugin.md: the Wallet MCP plugin spec", () => {
  it("opens with the spec's frontmatter: every required field, valid enums, and the yo.md integration type", () => {
    expect(front).not.toBeNull();
    expect(parse(front![1]!)).toEqual({
      title: "Maat Plugin",
      description: expect.any(String),
      tags: ["ai-agents", "tokenized-stocks", "market-hours"],
      name: "maat",
      version: "0.1.1",
      integration: "semantic-base-tool",
      chains: ["base"],
      requires: { shell: "none", allowlist: [], externalMcp: null, cliPackage: null },
      auth: "none",
      risk: ["irreversible"],
    });
    // Like plugins/yo.md: onchain reads, one write, no HTTP host, so nothing for web_request's allowlist.
    expect(lf(PATH)).not.toMatch(/web_request\(|https:\/\/api\./);
  });

  it("has the body sections the spec requires, in its canonical order and with its exact names", () => {
    const lines = body.split("\n").filter((l) => l.trim() !== "");
    expect(lines[0]).toBe("# Maat Plugin");
    expect(lines[1]).toBe("> [!IMPORTANT]");
    expect(lines[2]).toMatch(/^> Complete the short Wallet MCP onboarding flow defined in `SKILL\.md`/);
    expect(body.split("\n").filter((l) => /^## /.test(l))).toEqual([
      "## Overview",
      "## Surface Routing",
      "## Orchestration",
      "## Submission",
      "## Example Prompts",
      "## Risks & Warnings",
      "## Notes",
    ]);
    // The spec's Submission names a concrete Wallet MCP tool; risk "irreversible" needs its own bullet.
    expect(under(md, "## Submission")).toMatch(/^Target tool: \*\*`send_calls`\*\*/m);
    expect(under(md, "## Risks & Warnings")).toMatch(/^- \*\*irreversible\*\* — /m);
    const prompts = under(md, "## Example Prompts").split("\n").filter((l) => /^\*\*".+"\*\*$/.test(l));
    expect(prompts.length).toBeGreaterThanOrEqual(2);
    expect(prompts.length).toBeLessThanOrEqual(4);
  });

  it("sends a brief in approval mode only, and stops a headless session before send_calls", () => {
    // Wallet MCP has two execution modes (docs.cdp.coinbase.com, Wallet MCP, read 2026-11-30): approval mode, where the
    // user approves each call, and a headless agent-wallet mode, whose get_wallets lists only the bound agent wallet.
    // Its guidance: autonomous sessions stop before unverified workflows, and a plugin does not make itself autonomous.
    const recipe = under(md, "### brief");
    expect(recipe).toMatch(/A headless session lists only its bound agent\s+wallet and no baseAccount: there, stop before step 6/);
    expect(recipe).toMatch(/Never switch to another\s+wallet or mode/);
    expect(recipe).toMatch(/^6\. send_calls\(/m);
    const submission = under(md, "## Submission");
    expect(submission).toContain("- **Execution mode** — approval mode only");
    expect(submission).toContain("A headless session stops before this call");
    expect(tableRows(under(md, "## Surface Routing")).find((r) => r[0]!.startsWith("`brief`"))?.[2]).toMatch(/^Approval mode, on every surface\. A headless session stops before `send_calls`/);
    // The file never tells a headless session to send: no idempotency key to supply for a brief.
    expect(md).not.toMatch(/headless sessions do/);
  });

  it("resolves every in-file anchor to a heading", () => {
    const slug = (h: string) => h.toLowerCase().replace(/[^a-z0-9 -]/g, "").replace(/ /g, "-");
    const anchors = new Set(body.split("\n").flatMap((l) => (/^#+ (.+)$/.exec(l) ? [slug(/^#+ (.+)$/.exec(l)![1]!)] : [])));
    for (const [, a] of md.matchAll(/\]\(#([^)]+)\)/g)) expect(anchors, a).toContain(a);
  });

  it("follows the Wallet MCP tone rules and Maat's own wording", () => {
    // references/tone.md: "onchain", never "on-chain" or "on chain", and never "web3".
    expect(md).not.toMatch(/on-chain|on chain|web3/i);
    expect(md).toContain("a 280-byte message your wallet signs; zero value; Maat holds none of your funds");
    expect(md).toContain("works with Coinbase Wallet MCP");
    expect(md).not.toMatch(/integrated (into|with) Coinbase/i);
    expect(md).toContain("PREVIEW · eth_call at block N · not a Decision");
    expect(md).not.toMatch(/co-authored-by|generated with/i);
  });
});

describe("web/public/wallet-plugin.md: addresses and selectors", () => {
  it("names the contracts of the deployment table, the guard's tokens and viem's Multicall3 for Base", () => {
    expect(CONTRACTS).toEqual({
      MandateVault: deployed("MandateVault"),
      MarketCalendar: deployed("MarketCalendar"),
      MaatInbox: deployed("MaatInbox"),
      Multicall3: getAddress(base.contracts.multicall3.address),
      ...guard.TOKENS,
    });
    for (const a of Object.values(CONTRACTS)) expect(getAddress(a)).toBe(a);
    // The block the inbox was deployed in, which the eth_getLogs read starts from, as deployments/README.md records it.
    expect(lf("deployments/README.md")).toContain("at block 62,792,948");
    expect(under(md, "### readInbox")).toContain(`fromBlock: "${toHex(62_792_948n)}" (62792948, the inbox's deploy block)`);
  });

  it("gives each read and write selector the hash viem computes from the published ABIs", () => {
    const fns = [...(abis.MandateVault as Abi), ...(abis.MarketCalendar as Abi), ...(abis.MaatInbox as Abi)].filter(
      (i): i is AbiFunction => i.type === "function",
    );
    const canonical = (p: { type: string; components?: readonly { type: string }[] }): string =>
      p.type.startsWith("tuple") ? `(${p.components!.map(canonical).join(",")})${p.type.slice(5)}` : p.type;
    const signature = (f: AbiFunction) => `${f.name}(${f.inputs.map(canonical).join(",")})`;
    const outside = new Set(["getBlockNumber()", "getCurrentBlockTimestamp()", "decimals()"]);
    const rows = [...tableRows(under(md, "### Calldata reference")), ...tableRows(under(md, "### Calldata reference").split("**Write selector**")[1]!)];
    expect(rows.length).toBe(14);
    for (const [sigCell, selCell] of rows) {
      const sig = unquote(sigCell!);
      const selector = unquote(selCell!);
      expect(selector, sig).toBe(toFunctionSelector(sig));
      if (!outside.has(sig)) expect(fns.map(signature), sig).toContain(sig);
    }
    // Every selector the recipes write in data="0x…" is one of the table's.
    const tableSelectors = new Set(rows.map((r) => unquote(r[1]!)));
    for (const [, sel] of under(md, "## Orchestration").matchAll(/data="(0x[0-9a-f]{8})/g)) expect(tableSelectors, sel).toContain(sel);
  });

  it("writes the Brief topic and the BadLength selector viem computes", () => {
    const rows = Object.fromEntries(tableRows(under(md, "### Calldata reference").split("**Log and error:**")[1]!).map((r) => [r[0], unquote(r[1]!)]));
    expect(rows["`Brief(uint256,address,string)` topic 0"]).toBe(keccak256(toBytes("Brief(uint256,address,string)")));
    expect(rows["`BadLength(uint256)` error selector"]).toBe(toFunctionSelector("BadLength(uint256)"));
    expect(under(md, "### readInbox")).toContain(rows["`Brief(uint256,address,string)` topic 0"]);
  });

  it("lists every typed reason as the market guard does, with the vault's ids", () => {
    const rows = tableRows(under(md, "### Typed reasons"));
    expect(rows.map((r) => [Number(r[0]), unquote(r[1]!), r[2] || null, r[3]])).toEqual(guard.REASONS.map((r, i) => [i, r.name, r.group, r.meaning]));
    expect(rows).toHaveLength(20);
  });

  it("numbers the actions as enum Action does", () => {
    expect(under(md, "### askVault")).toContain(guard.ACTIONS.map((a, i) => `${a} ${i}`).join(", "));
  });
});

describe("web/public/wallet-plugin.md: calldata", () => {
  it("carries the ERC-8021 schema 0 suffix of Maat's Builder Code, which /ask and scripts/brief.mjs add", () => {
    expect(SUFFIX).toBe(erc8021Suffix("bc_w7i5vjdv"));
    expect((SUFFIX.length - 2) / 2).toBe(29);
    expect(under(md, "### Builder Code suffix")).toContain("29 bytes in all");
  });

  it("builds brief calldata by the written recipe exactly as viem encodes brief(text) plus the suffix", () => {
    for (const text of TEXTS) {
      const viem = concat([encodeFunctionData({ abi: inboxAbi, functionName: "brief", args: [text] }), SUFFIX]);
      expect(byTheRecipe(text), text).toBe(viem);
      expect(byTheRecipe(text), text).toBe(briefTxData(text, SUFFIX));
    }
    expect(new TextEncoder().encode("y".repeat(280)).length).toBe(MAX_BRIEF_BYTES);
  });

  it("gives worked examples that equal viem's encoding", () => {
    const worked = blocks(under(md, "### Worked examples"));
    expect(worked).toHaveLength(3);
    const [brief, preview, isOpen] = worked as [string, string, string];

    const text = "Hold more USDC before the long weekend?";
    expect(field(brief, "to")).toBe(CONTRACTS.MaatInbox);
    expect(field(brief, "value")).toBe("0x0");
    expect(field(brief, "data")).toBe(concat([encodeFunctionData({ abi: inboxAbi, functionName: "brief", args: [text] }), SUFFIX]));
    expect(new TextEncoder().encode(text).length).toBe(39);
    expect(md).toContain(`\`brief("${text}")\`, 39 bytes`);

    expect(field(preview, "to")).toBe(CONTRACTS.MandateVault);
    expect(field(preview, "data")).toBe(
      encodeFunctionData({
        abi: abis.MandateVault as Abi,
        functionName: "previewIntent",
        args: [{ id: ZERO32, action: 0, token: CONTRACTS.NVDAc, amount: 5_000_000n, minOut: 0n, payee: ZERO20, rationaleHash: ZERO32 }],
      }),
    );

    expect(field(isOpen, "to")).toBe(CONTRACTS.MarketCalendar);
    expect(field(isOpen, "data")).toBe(encodeFunctionData({ abi: abis.MarketCalendar as Abi, functionName: "isOpen", args: [1_795_705_200n, 0] }));
    // 1795705200 is 15:00 UTC on 26 Nov 2026, 10:00 in New York, Thanksgiving: a holiday on the calendar.
    expect(new Date(1_795_705_200 * 1000).toISOString()).toBe("2026-11-26T15:00:00.000Z");
    expect(readRepo("contracts/src/MarketCalendar.sol")).toContain("_addHoliday(2026, 11, 26); // Thanksgiving");
  });

  it("names a next-open step that lands on 09:30 New York time in and out of daylight saving time", () => {
    // t = d*86400 + 34200 + etOffsetSeconds(d*86400 + 52200), with etOffsetSeconds as MarketCalendar computes it.
    expect(under(md, "### marketSession")).toContain("`t = d*86400 + 34200 + etOffsetSeconds(d*86400 + 52200)`");
    const ny = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    for (const iso of ["2026-11-30", "2026-12-24", "2027-03-15", "2027-07-06", "2027-11-08"]) {
      const d = Date.parse(`${iso}T00:00:00Z`) / 86_400_000;
      const probe = new Date((d * 86_400 + 52_200) * 1000);
      const offset = ny.format(probe) === "10:30" ? 14_400 : 18_000;
      expect(ny.format(new Date((d * 86_400 + 34_200 + offset) * 1000)), iso).toBe("09:30");
    }
  });
});

describe("where the plugin file is linked", () => {
  it("is linked from the brief docs page and the README", () => {
    expect(lf("web/content/docs/guides/brief-the-agent.mdx")).toContain("(/wallet-plugin.md)");
    expect(lf("README.md")).toContain("(https://maatonbase.xyz/wallet-plugin.md)");
  });
});
