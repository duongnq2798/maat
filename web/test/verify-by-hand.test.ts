// @vitest-environment node
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { DOCS_FACTS } from "@/content/docs-facts";
import { FACTS } from "@/content/facts";
import { MAINNET_DECISIONS } from "@/content/recorded-decisions";
import { parseDeployments } from "@/lib/docs/docs-data";
import * as verify from "../../skills/maat-market-guard/scripts/verify.mjs";
import decisionTxs from "./fixtures/decision-txs.json";
import { enumMembers, readRepo } from "./helpers/solidity";

const PAGE = "web/content/docs/guides/verify-by-hand.mdx";
const TYPES = "contracts/src/Types.sol";
const SECTION = "### Read the owner, the executor and the mandate";

interface Row {
  readonly field: string;
  /** The "Read from the vault" cell, without its backticks. */
  readonly vault: string;
  /** The "Reads as" cell. */
  readonly readsAs: string;
}

/** The text of the page's command 2 step: from its heading to the next heading of the same level. */
function section(source: string): string {
  const start = source.indexOf(SECTION);
  if (start < 0) throw new Error(`${PAGE} has no "${SECTION}"`);
  const rest = source.slice(start + SECTION.length);
  const end = rest.search(/^### /m);
  return end < 0 ? rest : rest.slice(0, end);
}

/** The mandate table of command 2: one row per field, as the page writes it. */
function mandateRows(source: string): Row[] {
  return [...section(source).matchAll(/^\| `(\w+)` \| `([^`]+)` \| (.*) \|$/gm)].map((m) => ({
    field: m[1] ?? "",
    vault: m[2] ?? "",
    readsAs: m[3] ?? "",
  }));
}

/** The mandate lines of command 2's output: every line after the owner and the executor, without cast's [9e4] note. */
function mandateOutput(source: string): string[] {
  const block = /^```text\n([\s\S]*?)^```$/m.exec(section(source))?.[1];
  if (block === undefined) throw new Error(`${PAGE}: command 2 shows no output`);
  return block
    .trimEnd()
    .split("\n")
    .slice(2)
    .map((l) => l.replace(/ \[[^\]]*\]$/, ""));
}

/** The field names of Types.sol's Mandate struct, in their order. */
function structFields(types: string): string[] {
  const body = /struct Mandate \{([\s\S]*?)\n\}/.exec(types)?.[1];
  if (body === undefined) throw new Error(`${TYPES} has no struct Mandate`);
  return [...body.replace(/\/\/[^\n]*/g, "").matchAll(/^\s*\w+\s+(\w+);/gm)].map((m) => m[1] ?? "");
}

/** "1.5" with 18 decimals is "1500000000000000000": a decimal number in the raw units the vault stores. */
function scaled(value: number, decimals: number): string {
  const [whole = "", fraction = ""] = String(value).split(".");
  if (fraction.length > decimals) throw new Error(`${value} has more than ${decimals} decimals`);
  return BigInt(whole + fraction.padEnd(decimals, "0")).toString();
}

/** WAD, the 18-decimal fixed point of the health factors (Types.sol). */
const WAD_DECIMALS = 18;

/** The repository's default mandate field `key` (FACTS.mandate) as `cast call ... mandate()` prints it. */
function defaultRaw(key: string, types: string): string {
  const m = FACTS.mandate.value;
  switch (key) {
    case "sessionMode":
      return String(enumMembers(types, "SessionMode").indexOf(m.sessionMode));
    case "perTradeCapUsd":
    case "dailyCapUsd":
      return scaled(m[key], DOCS_FACTS.usdcDecimals.value);
    case "minHealthFactor":
    case "targetHealthFactor":
      return scaled(m[key], WAD_DECIMALS);
    case "maxStalenessSec":
    case "maxPremiumBps":
    case "maxSlippageBps":
    case "twapWindowSec":
    case "multiplierCooldownSec":
    case "deriskWindowSec":
      return String(m[key]);
    default:
      throw new Error(`no raw form for mandate.${key}`);
  }
}

/**
 * Where the page's mandate table disagrees with command 2's output, with the repository's default mandate in its
 * Reads as column, or with the deployments table for the three addresses. Empty when the page holds together.
 */
function mandateProblems(source: string, types: string, deploymentsReadme: string): string[] {
  const rows = mandateRows(source);
  const output = mandateOutput(source);
  const deployments = parseDeployments(deploymentsReadme);
  const problems: string[] = [];
  const fields = structFields(types);
  if (rows.map((r) => r.field).join(",") !== fields.join(",")) {
    problems.push(`table fields ${rows.map((r) => r.field).join(",")} are not Mandate's ${fields.join(",")}`);
  }
  if (output.length !== rows.length) problems.push(`command 2 prints ${output.length} mandate lines, the table has ${rows.length} rows`);
  rows.forEach((r, i) => {
    const printed = output[i] ?? "";
    const [head = "", tail] = r.vault.split("...");
    const matches = tail === undefined ? printed === r.vault : printed.startsWith(head) && printed.endsWith(tail);
    if (!matches) problems.push(`${r.field}: the table reads ${r.vault}, command 2 prints ${printed}`);
    const fact = /<Fact name="mandate\.(\w+)" \/>/.exec(r.readsAs)?.[1];
    if (fact !== undefined) {
      const want = defaultRaw(fact, types);
      if (r.vault !== want) problems.push(`${r.field}: the vault value ${r.vault} is not the default mandate's ${want}`);
    }
    const contract = /^The `(\w+)` row/.exec(r.readsAs)?.[1];
    if (contract !== undefined) {
      const address = deployments.find((d) => d.contract === contract)?.address;
      if (address?.toLowerCase() !== printed.toLowerCase()) problems.push(`${r.field}: command 2 prints ${printed}, the ${contract} row holds ${address}`);
    }
  });
  return problems;
}

describe("Verify Maat by hand: the mandate the vault returned (command 2)", () => {
  const page = readRepo(PAGE).replace(/\r\n/g, "\n");
  const types = readRepo(TYPES);
  const deployments = readRepo("deployments/README.md");

  it("reads a table row for each Mandate field and the fourteen output lines that go with them", () => {
    expect(mandateRows(page)).toHaveLength(structFields(types).length);
    expect(mandateOutput(page)).toHaveLength(structFields(types).length);
    expect(mandateRows(page).filter((r) => r.readsAs.includes('<Fact name="mandate.'))).toHaveLength(11);
    expect(mandateRows(page).filter((r) => /^The `\w+` row/.test(r.readsAs))).toHaveLength(3);
  });

  it("shows, next to each default it renders, the value command 2 printed, which equals that default", () => {
    expect(mandateProblems(page, types, deployments)).toEqual([]);
  });

  it("fails once the default mandate and the value read from the vault differ, or the table and the output", () => {
    const table = page.replace("| `maxSlippageBps` | `150` |", "| `maxSlippageBps` | `151` |");
    expect(mandateProblems(table, types, deployments)).toEqual([
      "maxSlippageBps: the table reads 151, command 2 prints 150",
      "maxSlippageBps: the vault value 151 is not the default mandate's 150",
    ]);
    const output = page.replace("\n1800\n", "\n1801\n");
    expect(mandateProblems(output, types, deployments)).toEqual(["twapWindow: the table reads 1800, command 2 prints 1801"]);
    const adapter = page.replace("0x45dEA6BBeD30c120794115FeC8b01C346564aB2C\n", "0x45dEA6BB00000000000000000000000000aB2C\n");
    expect(mandateProblems(adapter, types, deployments)).toEqual([
      "creditAdapter: command 2 prints 0x45dEA6BB00000000000000000000000000aB2C, the AaveV4CreditAdapter row holds 0x45dEA6BBeD30c120794115FeC8b01C346564aB2C",
    ]);
  });
});

const VERIFY = "skills/maat-market-guard/scripts/verify.mjs";
/**
 * The commit the README and this page pin verify.mjs to in their raw.githubusercontent.com links, and git's blob id for
 * the file at that commit (git rev-parse <commit>:skills/maat-market-guard/scripts/verify.mjs). A change to verify.mjs
 * changes its blob id: commit it, then pin the links to that commit and its blob id here.
 */
const PIN = { commit: "169744a6f8261c3b92de6e4e0e16d9c01b1263e3", blob: "f123e444133c093d56fb2a782946e63639a25cb9" } as const;
/** The agent's first Decision, the refusal on Thanksgiving night, which the page and the README's first lines verify. */
const THANKSGIVING_TX = "0xca9e2dfe58cea6dc033292a1733a64658e702c3de25627ee7af136d42a38bed6";
const SHORT_WAY = "## The short way: one script";

/** git's id for a file's bytes: sha1 of "blob <length>\0" and the bytes. */
const gitBlob = (text: string) => {
  const bytes = Buffer.from(text, "utf8");
  return createHash("sha1").update(`blob ${bytes.length}\0`).update(bytes).digest("hex");
};
/** The commit of every raw.githubusercontent.com link to verify.mjs in `text`. */
const pins = (text: string) =>
  [...text.matchAll(/https:\/\/raw\.githubusercontent\.com\/duongnq2798\/maat\/([^/\s]+)\/skills\/maat-market-guard\/scripts\/verify\.mjs/g)].map((m) => m[1]);
/** The first fenced block of `lang` in `text`, without its fences, and with its opening fence's indent removed. */
const fence = (text: string, lang: string) => {
  const m = new RegExp("^( *)```" + lang + "\\n([\\s\\S]*?)^\\1```$", "m").exec(text);
  if (!m) throw new Error(`no ${lang} block`);
  const indent = m[1]!.length;
  return m[2]!
    .split("\n")
    .map((l) => l.slice(indent))
    .join("\n");
};
/** Long hashes as the page shortens them: 0x and 8 hex digits, an ellipsis, the last 4; a 40-hex commit to 8 and 4. */
const shorten = (line: string) =>
  line
    .replace(/0x[0-9a-f]{64}/g, (h) => `${h.slice(0, 10)}…${h.slice(-4)}`)
    .replace(/commit ([0-9a-f]{40})/, (_, c: string) => `commit ${c.slice(0, 8)}…${c.slice(-4)}`);

describe("Verify Maat by hand: the short way, verify.mjs", () => {
  const page = readRepo(PAGE).replace(/\r\n/g, "\n");
  const readme = readRepo("README.md").replace(/\r\n/g, "\n");
  const short = page.slice(page.indexOf(SHORT_WAY), page.indexOf("<Callout"));

  it("pins verify.mjs to a commit whose file is the one in this tree, in the README and on this page", () => {
    // Fails when verify.mjs changes: commit it, then move PIN and the links to that commit.
    expect(gitBlob(readRepo(VERIFY))).toBe(PIN.blob);
    expect(pins(page)).toEqual([PIN.commit]);
    // The README's first lines, then step 5 of its Check it yourself.
    expect(pins(readme)).toEqual([PIN.commit, PIN.commit]);
    expect(readme).toContain(`pins the file to commit \`${PIN.commit.slice(0, 7)}\``);
  });

  it("runs the same two commands as the README's first lines, on the agent's Thanksgiving refusal", () => {
    const commands = fence(short, "bash");
    expect(commands).toBe(fence(readme, "bash"));
    expect(commands.split("\n")[1]).toBe(`node verify.mjs --tx ${THANKSGIVING_TX} --rpc https://mainnet.base.org \\`);
  });

  it("prints what verify.mjs prints for the recorded transaction, its Decision log and the vault's owner", async () => {
    const tx = (decisionTxs.txs as Record<string, { from: string; to: string; input: string }>)[THANKSGIVING_TX]!;
    const log = MAINNET_DECISIONS.value.find((l) => l.transactionHash === THANKSGIVING_TX)!;
    // A JSON-RPC answer for each read verify.mjs makes, from the transaction and the log copied from Base mainnet.
    const fetchImpl = (async (_url: string, init?: RequestInit) => {
      const { id, method } = JSON.parse(String(init?.body)) as { id: number; method: string };
      const result =
        method === "eth_getTransactionByHash"
          ? { hash: THANKSGIVING_TX, ...tx }
          : method === "eth_getTransactionReceipt"
            ? { status: "0x1", logs: [{ address: log.address, topics: log.topics, data: log.data }] }
            : method === "eth_call"
              ? `0x${"0".repeat(24)}${decisionTxs.owner.slice(2)}`
              : null;
      return Response.json({ jsonrpc: "2.0", id, result });
    }) as typeof fetch;
    const out: string[] = [];
    expect(await verify.main(["--tx", THANKSGIVING_TX, "--rpc", "https://rpc.example"], { out: (s: string) => out.push(s), fetchImpl })).toBe(0);
    const printed = fence(short, "text").trimEnd().split("\n");
    // Without --journal it prints every line but the two the journal day file adds.
    expect(printed.filter((l) => !/^PASS (journal|anchor) /.test(l))).toEqual(out.map(shorten));
    const j = /, j (0x[0-9a-f]{64})$/.exec(out.find((l) => l.startsWith("PASS blob"))!)![1]!;
    const anchor = new RegExp(
      `^PASS anchor    j ${shorten(j)} is the hash of 2026-11-27\\.jsonl:\\d+, before 2026-11-27\\.jsonl:\\d+ \\(the sent row for tx ${shorten(THANKSGIVING_TX)}\\)$`,
    );
    expect(printed.find((l) => l.startsWith("PASS anchor"))).toMatch(anchor);
    // The README's step 5 reads the same day file, so the same chain and head.
    expect(readme).toContain(`   ${printed.find((l) => l.startsWith("PASS journal"))}\n`);
    expect(short).toContain(`it retries a busy RPC ${verify.DEFAULT_RETRIES} times`);
  });
});
