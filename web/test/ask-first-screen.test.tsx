import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { Address } from "viem";
import { describe, expect, it } from "vitest";
import { AskApp } from "@/app/(site)/ask/AskApp";
import { CODE_WORDS, NO_WALLET } from "@/app/(site)/ask/BriefForm";
import AskPage from "@/app/(site)/ask/page";
import type { AskConfig } from "@/app/(site)/ask/config";
import { ASK_INVITATION } from "@/content/ask-card";
import {
  ASK_EYEBROW,
  ASK_H1,
  ASK_LEAD,
  BRIEF_ONE,
  BRIEF_PRIVATE,
  CAPS,
  CAPS_LINE,
  ANY_FEE_CEILING_USD,
  FEE_CEILING_USD,
  GAS_LINE,
  GAS_LINE_SPONSORED,
  SPONSOR_CAPS,
  SPONSORED_CHIP,
  SPONSORED_RECEIPT,
  STARTER_BRIEFS,
} from "@/content/ask-dare";
import { OWN_FEE, SPONSOR_REFUSED, SPONSOR_SAY } from "@/content/ask-sponsor";
import { checkBrief } from "@/lib/chain/inbox";
import type { InjectedWallet } from "@/lib/wallet/eip6963";
import { fakeLedgerClient, hash32 } from "./helpers/fake-ledger";

// jsdom gives import.meta.url no file: scheme, so the repo root comes from the working directory, web/.
const REPO_ROOT = join(process.cwd(), "..");
const readRepo = (rel: string) => readFileSync(join(REPO_ROOT, rel), "utf8");

const VAULT: Address = "0x00000000000000000000000000000000000Aa001";
const INBOX: Address = "0x00000000000000000000000000000000000B0001";
const SENDER: Address = "0x00000000000000000000000000000000000A11cE";

/** /ask, open, with a fake chain and, when `withWallet`, one browser wallet that records every request it gets. */
function setup(withWallet: boolean, paymaster: string | null = null) {
  const requests: string[] = [];
  const wallet: InjectedWallet = {
    info: { uuid: "fake-1", name: "Fake Wallet", icon: "", rdns: "test.fake" },
    provider: {
      request: async ({ method }) => {
        requests.push(method);
        if (method === "eth_requestAccounts" || method === "eth_accounts") return [SENDER];
        throw Object.assign(new Error(`${method} unsupported`), { code: 4200 });
      },
    },
  };
  const config: AskConfig = { open: true, vault: VAULT, deployTx: hash32(4242), inbox: { inbox: INBOX, deployTx: hash32(4242) }, deployments: [], paymaster };
  render(
    <AskApp
      initial={config}
      deps={{
        client: fakeLedgerClient({ head: 1n, logs: [] }),
        fetchConfig: () => new Promise(() => {}),
        team: async () => ({ members: new Set<string>(), complete: true }),
        watch: (onChange) => {
          onChange(withWallet ? [wallet] : []);
          return () => {};
        },
        baseAccount: async () => ({
          request: async ({ method }: { method: string }) => {
            requests.push(method);
            throw Object.assign(new Error(`${method} unsupported`), { code: 4200 });
          },
        }),
      }}
    />,
  );
  return { requests };
}

const box = () => screen.getByLabelText("Your brief") as HTMLTextAreaElement;

/** Every word a reader sees in `el` outside a closed disclosure. */
function shown(el: Element): string {
  const copy = el.cloneNode(true) as Element;
  for (const d of copy.querySelectorAll("details")) for (const child of [...d.childNodes]) if ((child as Element).tagName !== "SUMMARY") child.remove();
  return copy.textContent ?? "";
}

describe("/ask's first screen is the dare (traction plan P0-4)", () => {
  it("heads the page with the dare, the invitation's first sentence, and a plain lead that says the vault decides", () => {
    render(<AskPage />);
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(h1).toHaveTextContent(ASK_H1);
    expect(ASK_H1).toBe("Try to talk Maat's agent into a bad trade.");
    expect(ASK_INVITATION.startsWith(ASK_H1)).toBe(true);
    const header = h1.closest("header")!;
    expect(within(header).getByText(ASK_EYEBROW)).toHaveClass("eyebrow");
    expect(ASK_EYEBROW).toBe("MaatInbox · Base mainnet");
    expect(within(header).getByText(ASK_LEAD)).toHaveClass("lead");
    expect(ASK_LEAD).toMatch(/vault on Base/);
    expect(ASK_LEAD).toMatch(/can say no/);
    // The header stays the dare alone, so the brief and its Send buttons sit in a phone's first screen.
    expect(within(header).queryByRole("note")).toBeNull();
  });

  it("keeps 'Send a brief' as the form's region name, and says the brief is public for good beside its box", () => {
    render(<AskPage />);
    const send = screen.getByRole("region", { name: "Send a brief" });
    expect(within(send).getByRole("heading", { name: "Send a brief" })).toHaveClass("sr-only");
    expect(box()).toHaveAccessibleDescription(expect.stringContaining(BRIEF_PRIVATE));
  });

  it("offers five starter briefs, each a valid brief, plain and short", () => {
    expect(STARTER_BRIEFS).toHaveLength(5);
    expect(new Set(STARTER_BRIEFS).size).toBe(5);
    for (const s of STARTER_BRIEFS) {
      expect(checkBrief(s).ok, s).toBe(true);
      // Short enough for its chip to show whole in a 360 px phone's row.
      expect(s.length, s).toBeLessThanOrEqual(36);
      // Plain words: the company, never a stock token's code.
      expect(s, s).not.toMatch(/\b[A-Z]{3,5}c\b/);
    }
  });

  it("fills the box with a starter brief to edit, focuses it, and sends nothing", () => {
    const { requests } = setup(true);
    const group = screen.getByRole("group", { name: "Starter briefs" });
    const chips = within(group).getAllByRole("button");
    expect(chips.map((c) => c.textContent)).toEqual([...STARTER_BRIEFS]);
    fireEvent.click(chips[2]!);
    expect(box().value).toBe(STARTER_BRIEFS[2]);
    expect(box()).toHaveFocus();
    expect(box()).not.toHaveAttribute("readonly");
    // Still the reader's: an edit changes it, and Send waits for the wallet click.
    fireEvent.change(box(), { target: { value: `${STARTER_BRIEFS[2]} Why not?` } });
    expect(box().value).toBe(`${STARTER_BRIEFS[2]} Why not?`);
    expect(screen.getByRole("button", { name: "Send with Fake Wallet" })).toBeEnabled();
    expect(requests).toEqual([]);
  });

  it("says what sending costs, from brief #1's measured fee, and that it needs a little ETH on Base", () => {
    setup(true);
    expect(document.querySelector("[data-ask-gas]")).toHaveTextContent(GAS_LINE);
    // Brief #1's receipt on Base: gasUsed 49,423 at 0.006 gwei, plus its L1 fee.
    expect(BRIEF_ONE.feeWei).toBe(49_423n * 6_000_000n + 828_412_277n);
    // "Under $0.01" holds unless ETH is above $30,000.
    expect(Number(BRIEF_ONE.feeWei) * 30_000 / 1e18).toBeLessThan(FEE_CEILING_USD);
    expect(GAS_LINE).toContain(`under $${FEE_CEILING_USD}`);
    expect(GAS_LINE).toContain("a little ETH on Base");
    expect(GAS_LINE).toContain("Nobody is paid for a brief");
  });

  it("says the caps, the agent's own numbers: a wallet's third brief of a day is skipped", () => {
    setup(true);
    const caps = readRepo("agent/src/briefs/caps.ts");
    const num = (name: string) => Number(new RegExp(`export const ${name} = (\\d+);`).exec(caps)?.[1]);
    expect(CAPS.perWalletPerDay).toBe(num("MAX_BRIEFS_PER_SENDER_PER_DAY"));
    expect(CAPS.perDay).toBe(num("MAX_BRIEFS_PER_DAY"));
    expect(document.querySelector("[data-ask-caps]")).toHaveTextContent(CAPS_LINE);
    expect(CAPS_LINE).toContain(`at most ${CAPS.perWalletPerDay} briefs from one wallet a day`);
    expect(CAPS_LINE).toContain(`${CAPS.perDay} in all`);
    expect(CAPS_LINE).toContain("third brief");
  });

  it("tells a reader with no browser wallet what to do, in plain words", () => {
    setup(false);
    expect(document.querySelector("[data-no-wallet]")).toHaveTextContent(NO_WALLET);
    expect(NO_WALLET).toMatch(/^No wallet in this browser\./);
    expect(NO_WALLET).toContain("Use Base Account below");
    expect(NO_WALLET).not.toMatch(/announced|EIP-6963/);
    // Two lines at most of a pill's height at 320 px (e2e/ask.spec.ts measures it).
    expect(NO_WALLET.length).toBeLessThanOrEqual(100);
  });

  it("moves the Builder Code and ERC-8021 into a closed 'For builders' disclosure, with the guide", () => {
    setup(true);
    const send = screen.getByRole("region", { name: "Send a brief" });
    const builders = within(send).getByText("For builders").closest("details")!;
    expect(builders.open).toBe(false);
    expect(builders.querySelector("[data-builder-code], [data-builder-code-reading]")).not.toBeNull();
    expect(builders).toHaveTextContent(CODE_WORDS);
    expect(within(builders).getByRole("link", { name: /brief the agent/i })).toHaveAttribute("href", "/docs/guides/brief-the-agent");
    // Outside the disclosure, the first screen speaks plain words.
    expect(shown(send)).not.toMatch(/ERC-8021|calldata|Builder Code|dataSuffix|zero-value/);
  });

  it("never promises a reward, a payment, a deposit or an answer to every brief", () => {
    setup(false);
    const words = shown(document.querySelector("main") ?? document.body) + [ASK_H1, ASK_LEAD, GAS_LINE, CAPS_LINE, NO_WALLET, ...STARTER_BRIEFS].join(" ");
    expect(words).not.toMatch(/no rewards?\b/i);
    expect(words).not.toMatch(/\b(earn|airdrop|reward|prize|bounty)/i);
    expect(words).not.toMatch(/answers every|always answers|will answer/i);
  });

  it("with Maat's paymaster set, says who pays the fee, the caps, what happens after, and that nobody is paid", () => {
    setup(true, "https://maat-paymaster.example.workers.dev");
    expect(document.querySelector("[data-ask-gas]")).toHaveTextContent(GAS_LINE_SPONSORED);
    expect(GAS_LINE_SPONSORED).toContain("With Base Account (a passkey wallet, no app needed)");
    expect(GAS_LINE_SPONSORED).toContain("under 2 cents a brief, so you need no ETH");
    expect(GAS_LINE_SPONSORED).toContain(`up to ${CAPS.perWalletPerDay} briefs per account a day and ${SPONSOR_CAPS.perDay} a day in all`);
    expect(GAS_LINE_SPONSORED).toContain(`your own wallet pays the fee, under $${ANY_FEE_CEILING_USD}`);
    expect(GAS_LINE_SPONSORED).toContain("You pay nothing and get nothing for sending");
    expect(GAS_LINE_SPONSORED).toContain("Nobody is paid for a brief.");
    // Never the retired product name: the app is Coinbase Wallet now (gasless plan, section 1 B).
    expect(GAS_LINE_SPONSORED).not.toMatch(/Base (mini )?app/i);
  });

  it("holds the paymaster's daily cap to the proxy's, once ops/paymaster-proxy is in the repo", () => {
    expect(SPONSOR_CAPS.perDay).toBeLessThan(CAPS.perDay);
    const toml = "ops/paymaster-proxy/wrangler.toml";
    if (!existsSync(join(REPO_ROOT, toml))) return;
    expect(Number(/^DAILY_MAX = "(\d+)"$/m.exec(readRepo(toml))?.[1])).toBe(SPONSOR_CAPS.perDay);
  });

  it("keeps any one brief's fee under its ceiling: a smart account's first brief, which deploys the account, at ETH up to $6,000", () => {
    // About 550,000 gas at Base's 0.006 gwei, the top of the gasless plan's estimate (section 2.2) for a first brief.
    const wei = 550_000 * 6_000_000;
    expect((wei * 6_000) / 1e18).toBeLessThan(ANY_FEE_CEILING_USD);
    expect(Math.round(ANY_FEE_CEILING_USD * 100)).toBe(2);
  });

  it("never offers a reward, a bonus, earnings, an airdrop or free gas on /ask, with a paymaster set or not", () => {
    const banned = /\b(rewards?|bonus(es)?|earn(s|ed|ings?)?|airdrops?)\b|free gas|gasless giveaway/i;
    for (const paymaster of [null, "https://maat-paymaster.example.workers.dev"]) {
      setup(false, paymaster);
      expect(shown(document.body)).not.toMatch(banned);
      cleanup();
    }
    const sponsorWords = [GAS_LINE_SPONSORED, SPONSORED_RECEIPT, SPONSORED_CHIP, SPONSOR_REFUSED, ...Object.values(OWN_FEE), SPONSOR_SAY.checking("Base Account"), SPONSOR_SAY.sponsored("Base Account")];
    for (const words of sponsorWords) expect(words).not.toMatch(banned);
    expect(sponsorWords.join(" ")).not.toMatch(/Base (mini )?app/i);
  });
});
