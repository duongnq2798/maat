import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { getAddress } from "viem";
import deployments from "../content/generated/deployments.json" with { type: "json" };
import { deploymentConfig } from "../lib/chain/config";
import { decisionLog } from "../test/helpers/fake-ledger";
import { installAskChain } from "./fake-ask-rpc";
import { collectErrors, measureFit, serveEmptyJournal } from "./helpers";

// /ask?diag=1 (gasless plan §2.4, PR-1): the read-only wallet readout for checking /ask inside Coinbase Wallet (formerly
// the Base App). A mock wallet that looks like that browser's (window.ethereum with isCoinbaseWallet, and an EIP-6963
// announcement) records every request: the readout may ask only for the chain, the account and the capabilities, never a
// send or a signature. Without ?diag=1, /ask loads none of the readout's code.

const RECORDED = deploymentConfig(deployments)!;
const DEPLOY = 61_698_517n;
const HEAD = DEPLOY + 120_000n;
const OWNER = getAddress("0x00000000000000000000000000000000000000a1");
const SENDER = getAddress("0x00000000000000000000000000000000000a11ce");
const TITLE = "What this browser's wallet reports";
const CAPS = { "0x2105": { paymasterService: { supported: true }, atomic: { status: "supported" } } };
/** The only methods the readout may ask a wallet. */
const READ_ONLY = ["eth_chainId", "eth_requestAccounts", "wallet_getCapabilities"];
/** Words /ask never says (gasless plan, "Honest copy on /ask"). */
const BANNED = /\b(rewards?|bonus(es)?|earn(s|ed|ing)?|airdrops?)\b|free gas|gasless giveaway|base mini ?app/i;

/** The recorded vault and inbox, on a fake Base with no brief: the page around the readout loads as it does today. */
async function installChain(page: Page) {
  const inbox = deployments.find((r) => r.contract === "MaatInbox")!;
  await installAskChain(page, {
    head: HEAD,
    vault: RECORDED.vault,
    owner: OWNER,
    vaultLogs: [decisionLog(1, DEPLOY + 5n)],
    inbox: getAddress(inbox.address),
    inboxLogs: [],
    receipts: { [RECORDED.deployTx!.toLowerCase()]: { block: DEPLOY }, [inbox.tx.toLowerCase()]: { block: HEAD - 2000n } },
    txs: {},
    preview: 1,
    decimals: {},
  });
}

/** A wallet like Coinbase Wallet's own browser gives: window.ethereum with its flags, announced through EIP-6963 too. */
async function installWallet(page: Page) {
  await page.addInitScript(
    ({ sender, caps }) => {
      const requests: string[] = [];
      (window as unknown as { __walletRequests: string[] }).__walletRequests = requests;
      const provider = {
        isCoinbaseWallet: true,
        isCoinbaseBrowser: true,
        request: async ({ method }: { method: string }) => {
          requests.push(method);
          if (method === "eth_requestAccounts" || method === "eth_accounts") return [sender];
          if (method === "eth_chainId") return "0x2105";
          if (method === "wallet_getCapabilities") return caps;
          throw Object.assign(new Error(`${method} is not supported`), { code: 4200 });
        },
      };
      (window as unknown as { ethereum: typeof provider }).ethereum = provider;
      const info = { uuid: "e2e-coinbase-wallet", name: "Coinbase Wallet", icon: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'/%3E", rdns: "com.coinbase.wallet" };
      const announce = () => window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: Object.freeze({ info, provider }) }));
      window.addEventListener("eip6963:requestProvider", announce);
      announce();
    },
    { sender: SENDER, caps: CAPS },
  );
}

async function serious(page: Page): Promise<string[]> {
  const { violations } = await new AxeBuilder({ page }).analyze();
  return violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(" ")).join(", ")})`);
}

/** Every script the page downloads, with its text, to tell whether the readout's code came with it. */
function scriptBodies(page: Page): Promise<string>[] {
  const bodies: Promise<string>[] = [];
  page.on("response", (r) => {
    if (r.url().endsWith(".js")) bodies.push(r.text().catch(() => ""));
  });
  return bodies;
}

test.describe("/ask?diag=1, the read-only wallet readout", () => {
  test("reads what the wallet injects and reports, never asks it to sign or send, and copies the readout", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const errors = collectErrors(page);
    await serveEmptyJournal(page);
    await installChain(page);
    await installWallet(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/ask?diag=1");

    const panel = page.locator("[data-wallet-diag]");
    await expect(panel.getByRole("heading", { level: 2, name: TITLE })).toBeVisible();
    await expect(panel).toContainText("Coinbase Wallet (formerly the Base App)");
    await expect(panel.getByRole("list", { name: "Wallets announced (EIP-6963)" }).getByRole("listitem")).toHaveText(["Coinbase Wallet · com.coinbase.wallet"]);
    await expect(panel.getByTestId("diag-flags")).toHaveText("isCoinbaseWallet: true · isMetaMask: not set · isCoinbaseBrowser: true");
    await expect(panel.getByTestId("diag-chain")).toHaveText("0x2105 (Base)");
    // The form below is today's, unchanged.
    await expect(page.getByLabel("Your brief")).toBeVisible();

    await panel.getByRole("button", { name: "Read wallet (no send)" }).click();
    await expect(panel.getByTestId("diag-account")).toContainText(SENDER);
    await expect(panel.getByTestId("diag-paymaster")).toContainText("Supported on Base");
    expect(JSON.parse((await panel.getByTestId("diag-capabilities").textContent())!)).toEqual(CAPS);
    expect(await measureFit(page)).toEqual({ overflow: 0, clipped: [] });

    await panel.getByRole("button", { name: "Copy readout" }).click();
    await expect(panel.getByText("Readout copied.")).toBeAttached();
    const copied = JSON.parse(await page.evaluate(() => navigator.clipboard.readText())) as Record<string, unknown>;
    expect(copied).toMatchObject({ chainId: "0x2105", read: { wallet: "Coinbase Wallet", account: SENDER, capabilities: CAPS, paymaster: true } });

    const methods = await page.evaluate(() => (window as unknown as { __walletRequests: string[] }).__walletRequests);
    expect(methods.length).toBeGreaterThan(0);
    expect(methods.filter((m) => !READ_ONLY.includes(m))).toEqual([]);
    expect(await page.locator("body").innerText()).not.toMatch(BANNED);
    expect(await serious(page)).toEqual([]);
    expect(errors).toEqual([]);
  });

  test("at 1440 the readout sits under the dare, and /ask without ?diag=1 loads none of its code", async ({ page }) => {
    const errors = collectErrors(page);
    await serveEmptyJournal(page);
    await installChain(page);
    await installWallet(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    const plain = scriptBodies(page);
    await page.goto("/ask");
    await expect(page.getByLabel("Your brief")).toBeVisible();
    await page.waitForLoadState("networkidle");
    await expect(page.locator("[data-wallet-diag]")).toHaveCount(0);
    expect((await Promise.all(plain)).some((b) => b.includes(TITLE))).toBe(false);
    expect(await page.evaluate(() => (window as unknown as { __walletRequests: string[] }).__walletRequests.filter((m) => m !== "eth_chainId"))).toEqual([]);

    const withDiag = scriptBodies(page);
    await page.goto("/ask?diag=1");
    await expect(page.getByRole("heading", { level: 2, name: TITLE })).toBeVisible();
    expect((await Promise.all(withDiag)).some((b) => b.includes(TITLE))).toBe(true);
    expect(await measureFit(page)).toEqual({ overflow: 0, clipped: [] });
    expect(await serious(page)).toEqual([]);
    expect(errors).toEqual([]);
  });
});
