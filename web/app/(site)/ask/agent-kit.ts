import type { Address, Hex } from "viem";
import { STARTER_BRIEFS } from "@/content/ask-dare";
import { BASE_CHAIN_ID } from "@/lib/chain/config";
import { checkBrief } from "@/lib/chain/inbox";
import { briefTxData, erc8021Suffix } from "@/lib/wallet/suffix";

// The "From your agent or a funded wallet" kit (traction plan P0-9, S3b): the brief in /ask's box as code a builder's
// own wallet or agent can send. Every snippet sends what /ask's Send would: brief(text) to MaatInbox on Base, then the
// Builder Code suffix when the page has read it. test/ask-agent-kit.test.ts reads each snippet back and holds its
// address, selector and data to deployments/README.md, the inbox ABI and the site's encoder.

/** The kit's heading, and its region's name. */
export const KIT_TITLE = "From your agent or a funded wallet";

/** The brief the snippets carry while the box holds none the inbox would take: the last starter brief, a question. */
export const KIT_SAMPLE: string = STARTER_BRIEFS[4];

/** Base's own keyless RPC, the one scripts/brief.mjs's cast line sends to. */
export const KIT_RPC = "https://mainnet.base.org";

/** brief(string) in viem's human-readable ABI, from contracts/src/MaatInbox.sol. */
export const KIT_SIGNATURE = "function brief(string text) returns (uint256 id)";

/** The repository's stdio MCP server, whose draft_brief tool returns the unsigned call. */
export const MCP_SERVER = "skills/maat-market-guard/scripts/mcp.mjs";

/** The repository a builder clones for the MCP server and scripts/brief.mjs. */
export const KIT_REPO = "https://github.com/duongnq2798/maat";

export interface Kit {
  /** The brief the snippets send. */
  text: string;
  /** True when `text` is KIT_SAMPLE because the box holds no brief the inbox takes. */
  sample: boolean;
  /** The ERC-8021 suffix, or null when the page could not read the Builder Code (the brief then goes without). */
  suffix: Hex | null;
  /** The transaction's input: brief(text) calldata, then the suffix. */
  data: Hex;
  cast: string;
  viem: string;
  ethereum: string;
  mcp: string;
  bankr: string;
}

/** Controls, format characters (bidi marks among them) and other invisible code points: what could hide or reorder code. */
const UNSAFE = /[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}]/gu;

/**
 * `text` as a JavaScript string literal, as JSON writes it, with every control, format and invisible code point written
 * as a \u escape: a brief from a link can be anyone's, and a raw direction mark could make a snippet read as code it
 * is not. Accents and emoji stay as they are.
 */
export function jsString(text: string): string {
  return JSON.stringify(text).replace(UNSAFE, (c) =>
    [...c]
      .flatMap((ch) => {
        const cp = ch.codePointAt(0)!;
        return cp > 0xffff ? [0xd800 + ((cp - 0x10000) >> 10), 0xdc00 + ((cp - 0x10000) & 0x3ff)] : [cp];
      })
      .map((u) => `\\u${u.toString(16).padStart(4, "0")}`)
      .join(""),
  );
}

/**
 * The kit for the brief in the box: `text` when the inbox takes it (1 to 280 bytes), else KIT_SAMPLE; with the
 * Builder Code's suffix when `code` is the code the page read, and without one when it is null.
 */
export function agentKit({ inbox, text, code }: { inbox: Address; text: string; code: string | null }): Kit {
  const sample = !checkBrief(text).ok;
  const brief = sample ? KIT_SAMPLE : text;
  const suffix = code === null ? null : erc8021Suffix(code);
  const data = briefTxData(brief, suffix);

  const cast = `cast send ${inbox} ${data} --rpc-url ${KIT_RPC} --account <your keystore>`;

  const viem = [
    'import { createWalletClient, http, parseAbi } from "viem";',
    'import { base } from "viem/chains";',
    "",
    "// account: your agent's own signer (a local key, a smart account or a server wallet)",
    "const wallet = createWalletClient({ account, chain: base, transport: http() });",
    "const hash = await wallet.writeContract({",
    `  address: "${inbox}",`,
    `  abi: parseAbi(["${KIT_SIGNATURE}"]),`,
    '  functionName: "brief",',
    `  args: [${jsString(brief)}],`,
    ...(suffix ? [`  dataSuffix: "${suffix}", // Builder Code ${code} (ERC-8021); the inbox ignores it`] : []),
    "});",
  ].join("\n");

  const ethereum = [
    'const [from] = await window.ethereum.request({ method: "eth_requestAccounts" });',
    "await window.ethereum.request({",
    '  method: "wallet_switchEthereumChain",',
    `  params: [{ chainId: "0x${BASE_CHAIN_ID.toString(16)}" }], // Base`,
    "});",
    "await window.ethereum.request({",
    '  method: "eth_sendTransaction",',
    "  params: [{",
    "    from,",
    `    to: "${inbox}",`,
    '    value: "0x0",',
    `    data: "${data}",`,
    "  }],",
    "});",
  ].join("\n");

  const mcp = JSON.stringify({ mcpServers: { maat: { command: "node", args: [`<your clone>/${MCP_SERVER}`] } } }, null, 2);

  const bankr = JSON.stringify({ to: inbox, data, value: "0", chainId: BASE_CHAIN_ID }, null, 2);

  return { text: brief, sample, suffix, data, cast, viem, ethereum, mcp, bankr };
}
