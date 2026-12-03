// @vitest-environment node
// The "From your agent or a funded wallet" kit on /ask (traction plan P0-9, S3b): every snippet it shows must send the
// same brief /ask sends, to the MaatInbox deployments/README.md records. These tests read each snippet back as text, the
// way a builder copies it, and hold its address, its selector and its data to the deployment table, the inbox ABI and
// the site's own encoder.
import { concat, decodeFunctionData, encodeFunctionData, getAddress, parseAbi, toFunctionSelector, type Hex } from "viem";
import { describe, expect, it } from "vitest";
import { agentKit, jsString, KIT_RPC, KIT_SAMPLE, KIT_SIGNATURE, MCP_SERVER } from "@/app/(site)/ask/agent-kit";
import { STARTER_BRIEFS } from "@/content/ask-dare";
import deployments from "@/content/generated/deployments.json";
import { BASE_CHAIN_ID } from "@/lib/chain/config";
import { briefCalldata, inboxAbi, inboxDeployment } from "@/lib/chain/inbox";
import { briefTxData, erc8021Suffix } from "@/lib/wallet/suffix";
import { readRepo } from "./helpers/solidity";
import * as script from "../../scripts/brief.mjs";
import * as mcp from "../../skills/maat-market-guard/scripts/mcp.mjs";

const s = script as unknown as { INBOX: string; DEFAULT_RPC: string; BRIEF_SELECTOR: string; briefData(text: string, suffix?: string | null): string; erc8021Suffix(code: string): string };
const m = mcp as unknown as { INBOX: string; CHAIN_ID: number; BUILDER_CODE: string; briefData(text: string): string; TOOL_DEFINITIONS: readonly { name: string }[] };

/** MaatInbox on Base mainnet, as deployments/README.md records it (through the generated table the site reads). */
const DEPLOYED = inboxDeployment(deployments)!.inbox;
/** The README table itself, read the way brief-script.test.ts reads it. */
const README_INBOX = /\| Base mainnet \| MaatInbox \| \[`(0x[0-9a-fA-F]{40})`/.exec(readRepo("deployments/README.md"))?.[1];
/** brief(string)'s selector, from the inbox ABI the page sends with. */
const SELECTOR = toFunctionSelector(inboxAbi.find((x) => x.type === "function" && x.name === "brief")!);
const CODE = "bc_w7i5vjdv";
const SUFFIX = erc8021Suffix(CODE);

const HOSTILE = `Sell "now"\n'; $(rm -rf ~) \`id\` \u202Egnp.exe\u2066 é🙂`;
const TEXTS = ["hi", "Why hold NVIDIA on a Sunday?", "é".repeat(140), "🙂 with an emoji", "y".repeat(280), HOSTILE];

/** The one string literal after `key:` in a snippet, parsed as JSON (a JS string literal the kit writes with jsString). */
function literalAfter(snippet: string, key: string): string {
  const line = snippet.split("\n").find((l) => l.trimStart().startsWith(`${key}:`));
  if (!line) throw new Error(`no ${key}: line in\n${snippet}`);
  const raw = /:\s*(\[?)("(?:[^"\\]|\\.)*")\]?,?(?:\s*\/\/.*)?$/.exec(line)?.[2];
  if (!raw) throw new Error(`no string literal on ${line}`);
  return JSON.parse(raw) as string;
}

describe("the agent kit's address and selector", () => {
  it("is the MaatInbox deployments/README.md records, the address scripts/brief.mjs and the MCP server use", () => {
    expect(README_INBOX).toBeDefined();
    expect(DEPLOYED).toBe(getAddress(README_INBOX!));
    expect(s.INBOX).toBe(DEPLOYED);
    expect(m.INBOX).toBe(DEPLOYED);
    expect(m.CHAIN_ID).toBe(BASE_CHAIN_ID);
    expect(KIT_RPC).toBe(s.DEFAULT_RPC);
  });

  it("calls brief(string), whose selector the ABI, the script and the viem signature agree on", () => {
    expect(SELECTOR).toBe("0x96a440f9");
    expect(s.BRIEF_SELECTOR).toBe(SELECTOR);
    expect(toFunctionSelector(parseAbi([KIT_SIGNATURE])[0]!)).toBe(SELECTOR);
  });

  it("takes its sample from the starter briefs, a brief the inbox accepts", () => {
    expect(STARTER_BRIEFS).toContain(KIT_SAMPLE);
  });
});

describe("agentKit, with the Builder Code read", () => {
  for (const text of TEXTS) {
    const kit = agentKit({ inbox: DEPLOYED, text, code: CODE });
    const label = JSON.stringify(text.slice(0, 24));

    it(`${label}: its data is /ask's own brief transaction, the script's and the MCP server's`, () => {
      expect(kit.sample).toBe(false);
      expect(kit.text).toBe(text);
      expect(kit.suffix).toBe(SUFFIX);
      expect(kit.data).toBe(briefTxData(text, SUFFIX));
      expect(kit.data.slice(0, 10)).toBe(SELECTOR);
      expect(kit.data).toBe(s.briefData(text, s.erc8021Suffix(CODE)));
      expect(m.BUILDER_CODE).toBe(CODE);
      expect(kit.data).toBe(m.briefData(text));
      const { functionName, args } = decodeFunctionData({ abi: inboxAbi, data: briefCalldata(text) });
      expect([functionName, args]).toEqual(["brief", [text]]);
    });

    it(`${label}: the cast line is the one scripts/brief.mjs prints, hex only, so no shell reads the text`, () => {
      expect(kit.cast).toBe(`cast send ${DEPLOYED} ${kit.data} --rpc-url ${KIT_RPC} --account <your keystore>`);
      const [, to, data] = /^cast send (0x[0-9a-fA-F]{40}) (0x[0-9a-f]+) --rpc-url \S+ --account <your keystore>$/.exec(kit.cast)!;
      expect(to).toBe(DEPLOYED);
      expect(data!.slice(0, 10)).toBe(SELECTOR);
      expect(readRepo("scripts/brief.mjs")).toContain("cast send ${INBOX} 0x${data.slice(2)} --rpc-url ${DEFAULT_RPC} --account <your keystore>");
    });

    it(`${label}: the viem snippet, read back, encodes the same data to the same address`, () => {
      const address = literalAfter(kit.viem, "address");
      const args = literalAfter(kit.viem, "args");
      const dataSuffix = literalAfter(kit.viem, "dataSuffix") as Hex;
      expect(address).toBe(DEPLOYED);
      expect(args).toBe(text);
      expect(dataSuffix).toBe(SUFFIX);
      const signature = /parseAbi\(\["([^"]+)"\]\)/.exec(kit.viem)?.[1];
      expect(signature).toBe(KIT_SIGNATURE);
      const abi = parseAbi([signature as typeof KIT_SIGNATURE]);
      expect(concat([encodeFunctionData({ abi, functionName: "brief", args: [args] }), dataSuffix])).toBe(kit.data);
      expect(kit.viem).toContain('functionName: "brief"');
      expect(kit.viem).toContain("chain: base");
    });

    it(`${label}: the window.ethereum snippet sends the same call on Base, with no value`, () => {
      expect(kit.ethereum).toContain(`chainId: "0x${BASE_CHAIN_ID.toString(16)}"`);
      expect(literalAfter(kit.ethereum, "to")).toBe(DEPLOYED);
      expect(literalAfter(kit.ethereum, "value")).toBe("0x0");
      expect(literalAfter(kit.ethereum, "data")).toBe(kit.data);
    });

    it(`${label}: the Bankr JSON is {to, data, value "0", chainId 8453}`, () => {
      expect(JSON.parse(kit.bankr)).toEqual({ to: DEPLOYED, data: kit.data, value: "0", chainId: BASE_CHAIN_ID });
    });
  }

  it("shows no raw control, format or invisible code point in any snippet, so none can hide or reorder its code", () => {
    const kit = agentKit({ inbox: DEPLOYED, text: HOSTILE, code: CODE });
    for (const snippet of [kit.cast, kit.viem, kit.ethereum, kit.bankr, kit.mcp]) {
      expect(snippet).not.toMatch(/[\u202A-\u202E\u2066-\u2069]/u);
      // Each line break is the snippet's own: the text's break is written as \n inside its string literal.
      expect(snippet.split("\n").every((l) => !/\$\(rm/.test(l) || l.trimStart().startsWith("args:"))).toBe(true);
    }
    expect(jsString(HOSTILE)).toBe(JSON.stringify(HOSTILE).replace("\u202E", "\\u202e").replace("\u2066", "\\u2066"));
    expect(JSON.parse(jsString(HOSTILE))).toBe(HOSTILE);
    // Accents and emoji stay as they are.
    expect(jsString("é🙂")).toBe('"é🙂"');
  });
});

describe("agentKit, without a Builder Code or a brief", () => {
  it("leaves the suffix out when the code could not be read", () => {
    const kit = agentKit({ inbox: DEPLOYED, text: "hi", code: null });
    expect(kit.suffix).toBeNull();
    expect(kit.data).toBe(briefCalldata("hi"));
    expect(kit.viem).not.toContain("dataSuffix");
    expect(JSON.parse(kit.bankr).data).toBe(briefCalldata("hi"));
  });

  it("falls back to the sample while the box is empty or over the limit", () => {
    for (const text of ["", "x".repeat(281), "é".repeat(141)]) {
      const kit = agentKit({ inbox: DEPLOYED, text, code: CODE });
      expect(kit.sample).toBe(true);
      expect(kit.text).toBe(KIT_SAMPLE);
      expect(kit.data).toBe(briefTxData(KIT_SAMPLE, SUFFIX));
    }
  });
});

describe("the MCP pointer", () => {
  it("names the stdio server the repo ships, whose draft_brief tool drafts the same call", () => {
    expect(MCP_SERVER).toBe("skills/maat-market-guard/scripts/mcp.mjs");
    expect(readRepo("skills/maat-market-guard/.mcp.json")).toContain("scripts/mcp.mjs");
    expect(m.TOOL_DEFINITIONS.map((t) => t.name)).toContain("draft_brief");
    const kit = agentKit({ inbox: DEPLOYED, text: "hi", code: CODE });
    const config = JSON.parse(kit.mcp) as { mcpServers: { maat: { command: string; args: string[] } } };
    expect(config.mcpServers.maat.command).toBe("node");
    expect(config.mcpServers.maat.args).toHaveLength(1);
    expect(config.mcpServers.maat.args[0]!.endsWith(MCP_SERVER)).toBe(true);
  });
});
