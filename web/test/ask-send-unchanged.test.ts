import type { Address, Hash } from "viem";
import { describe, expect, it } from "vitest";
import type { Eip1193Provider } from "@/lib/wallet/eip6963";
import { sendBriefBaseAccount, sendBriefInjected } from "@/lib/wallet/send";
import { AGENT_TEST_SUFFIX } from "./helpers/maat-v1";

// The safety baseline of the gasless plan (§2.3; PR-1, kept by PR-3): with no paymaster set, the requests /ask sends a
// wallet are today's, byte for byte. Each send path's JSON-RPC requests are compared as JSON text with requests recorded
// from origin/main at 6c5e75f3, so a new key, a reordered key or a changed value fails, and so does any request for
// wallet_getCapabilities or any paymasterService capability on the send path.

const ACCOUNT: Address = "0x00000000000000000000000000000000000A11cE";
const INBOX: Address = "0x00000000000000000000000000000000000B0001";
const TX: Hash = `0x${"ab".repeat(32)}`;

/** The requests of an injected send of "hi" with the test Builder Code: the chain check, then eth_sendTransaction. */
const INJECTED = `[{"method":"eth_chainId"},{"method":"eth_sendTransaction","params":[{"data":"0x96a440f900000000000000000000000000000000000000000000000000000000000000200000000000000000000000000000000000000000000000000000000000000002686900000000000000000000000000000000000000000000000000000000000062635f61316232633364340b0080218021802180218021802180218021","from":"0x00000000000000000000000000000000000A11cE","to":"0x00000000000000000000000000000000000B0001"}]}]`;
/** The request of a Base Account send of "hi" with the test Builder Code, as the optional dataSuffix capability. */
const BASE_ACCOUNT = `[{"method":"wallet_sendCalls","params":[{"atomicRequired":false,"calls":[{"data":"0x96a440f9000000000000000000000000000000000000000000000000000000000000002000000000000000000000000000000000000000000000000000000000000000026869000000000000000000000000000000000000000000000000000000000000","to":"0x00000000000000000000000000000000000B0001"}],"capabilities":{"dataSuffix":{"value":"0x62635f61316232633364340b0080218021802180218021802180218021","optional":true}},"chainId":"0x2105","from":"0x00000000000000000000000000000000000A11cE","version":"2.0.0"}]}]`;
/** The same send when the Builder Code could not be read: no capabilities at all. */
const BASE_ACCOUNT_NO_CODE = `[{"method":"wallet_sendCalls","params":[{"atomicRequired":false,"calls":[{"data":"0x96a440f9000000000000000000000000000000000000000000000000000000000000002000000000000000000000000000000000000000000000000000000000000000026869000000000000000000000000000000000000000000000000000000000000","to":"0x00000000000000000000000000000000000B0001"}],"chainId":"0x2105","from":"0x00000000000000000000000000000000000A11cE","version":"2.0.0"}]}]`;

function recorder() {
  const requests: { method: string; params?: unknown }[] = [];
  const provider: Eip1193Provider = {
    request: async (args) => {
      requests.push(args);
      if (args.method === "eth_chainId") return "0x2105";
      if (args.method === "eth_sendTransaction") return TX;
      if (args.method === "wallet_sendCalls") return { id: "0xb" };
      throw Object.assign(new Error(`${args.method} is not supported`), { code: 4200 });
    },
  };
  return { provider, requests };
}

describe("with no paymaster set, every wallet call /ask makes is today's, byte for byte", () => {
  it("an injected wallet: eth_chainId, then eth_sendTransaction of brief(text) and the suffix", async () => {
    const { provider, requests } = recorder();
    expect(await sendBriefInjected({ provider, account: ACCOUNT, inbox: INBOX, text: "hi", suffix: AGENT_TEST_SUFFIX })).toBe(TX);
    expect(JSON.stringify(requests)).toBe(INJECTED);
  });

  it("a Base Account: one wallet_sendCalls with only the optional dataSuffix capability", async () => {
    const { provider, requests } = recorder();
    await sendBriefBaseAccount({ provider, account: ACCOUNT, inbox: INBOX, text: "hi", suffix: AGENT_TEST_SUFFIX });
    expect(JSON.stringify(requests)).toBe(BASE_ACCOUNT);
  });

  it("a Base Account with no Builder Code: one wallet_sendCalls with no capabilities", async () => {
    const { provider, requests } = recorder();
    await sendBriefBaseAccount({ provider, account: ACCOUNT, inbox: INBOX, text: "hi", suffix: null });
    expect(JSON.stringify(requests)).toBe(BASE_ACCOUNT_NO_CODE);
  });

  it("no send path asks for capabilities or names a paymaster", () => {
    for (const recorded of [INJECTED, BASE_ACCOUNT, BASE_ACCOUNT_NO_CODE]) {
      expect(recorded).not.toContain("wallet_getCapabilities");
      expect(recorded).not.toContain("paymasterService");
    }
  });
});
