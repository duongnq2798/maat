import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { LimitExceededRpcError, TimeoutError, type Address, type Hash } from "viem";
import { describe, expect, it } from "vitest";
import { BriefsPanel } from "@/app/(site)/ask/BriefsPanel";
import { countNotice, notCountedText, PROOF_WHY } from "@/app/(site)/ask/CountNotice";
import { teamRole, traceTeamReader, type TeamReader } from "@/app/(site)/ask/team-set";
import type { ProofClient } from "@/app/(site)/proof/load";
import { PROOF_SENDS } from "@/content/proof-sends";
import { PROOF_TEAM } from "@/content/proof-team";
import type { TeamSource } from "@/lib/chain/inbox";
import type { LedgerClient } from "@/lib/chain/load";
import { docsData } from "@/lib/docs/generated";
import { plainSends, proofChainClient, txHash, type FakeTx, type ProofChain } from "./helpers/fake-proof-chain";

// /ask's counters while /proof's count is not complete (redesign 2026-11-30, L1): one notice in place of the ten
// counters, never the word "paused", with a link to /proof's explanation; and, when a read of Base fails, a dash and a
// way to read again, never an endless "…". The chain is test/helpers/fake-proof-chain.ts, the one /proof's tests read,
// with the committed lists as its own record (plainSends), so the team set /ask reads is /proof's own trace of it.

const INBOX: Address = "0x00000000000000000000000000000000000B0001";
const INBOX_TX: Hash = `0x${"d1".repeat(32)}`;
const DEPLOY = 62_000_000n;
const OWNER: Address = "0x3c3a66f713DAE7e4A03Bbd81dB79FF65F42C1D6a";
const ALICE: Address = "0x00000000000000000000000000000000000A11cE";
const EAS: Address = "0x4200000000000000000000000000000000000021";
const VAULT = docsData.deployments.find((r) => r.contract === "MandateVault")!.address as Address;
const DEPLOYMENTS = docsData.deployments.filter((r) => r.network === "Base mainnet").map(({ contract, address, tx }) => ({ contract, address, tx }));
const OWNER_SENDS = PROOF_SENDS.find((s) => s.wallet.toLowerCase() === OWNER.toLowerCase())!.txs.length;

/**
 * Two briefs, one the owner's, and the committed lists as the chain's own record. `stamps` adds owner transactions that
 * leave no log the trace reads and that the committed list does not hold, as the prereg EAS stamp did before #149.
 */
function chain(stamps = 0): ProofChain {
  // The owner's brief takes the nonce after its committed sends; each stamp the next one, after the brief.
  const extra: FakeTx[] = Array.from({ length: stamps }, (_, i) => ({ hash: txHash(0x5a00 + i), from: OWNER, nonce: OWNER_SENDS + 1 + i, to: EAS, block: DEPLOY + 10n + BigInt(i) }));
  return {
    chainId: 8453,
    head: DEPLOY + 1_000n,
    headTime: 1_795_619_778n,
    inbox: INBOX,
    deployTx: INBOX_TX,
    deployBlock: DEPLOY,
    briefs: [
      { id: 1, from: ALICE, text: "Buy 40 USD of NVDAc now.", block: DEPLOY + 1n },
      { id: 2, from: OWNER, text: "test from the team", block: DEPLOY + 2n },
    ],
    uids: {},
    attestations: {},
    vault: { address: VAULT, owner: OWNER, executor: OWNER, payees: [OWNER] },
    txs: [...plainSends(PROOF_SENDS, DEPLOY), ...extra],
  };
}

/** The panel over `client`, with /proof's own team trace (no snapshot, no cache) unless `team` is given. */
function panel(client: ProofClient, team?: TeamReader) {
  return render(
    <BriefsPanel
      inbox={{ inbox: INBOX, deployTx: INBOX_TX }}
      vault={VAULT}
      deployments={DEPLOYMENTS}
      client={client as LedgerClient}
      reloadKey={0}
      journal={async () => ({ state: "absent" })}
      team={team ?? traceTeamReader(client, DEPLOYMENTS, () => ({ snapshot: null, storage: null }))}
      briefsSnapshot={async () => null}
    />,
  );
}

const cells = () => screen.queryAllByTestId(/^count-/);
const notice = () => document.querySelector<HTMLElement>("[data-count-notice]");

describe("the notice's words", () => {
  const owner = (count: number) => ({ wallet: OWNER.toLowerCase(), role: "owner", count });

  it("names how many team transactions /proof's list is missing, by role, and never says paused", () => {
    expect(notCountedText({ missing: [owner(1)], other: false })).toBe("Not counted yet: 1 owner transaction is missing from /proof's list");
    expect(notCountedText({ missing: [owner(3)], other: false })).toBe("Not counted yet: 3 owner transactions are missing from /proof's list");
    expect(notCountedText({ missing: [owner(1), { wallet: "0x01", role: "agent executor", count: 1 }], other: false })).toBe(
      "Not counted yet: 2 team transactions are missing from /proof's list",
    );
    // A gap of another kind beside the missing sends is named too, so the sends do not read as the whole reason.
    expect(notCountedText({ missing: [owner(1), { wallet: "0x01", role: "agent executor", count: 1 }], other: true })).toBe(
      "Not counted yet: 2 team transactions are missing from /proof's list, and its team set has another gap",
    );
    // A gap of another kind, such as a deployer not known, has no transaction to count.
    expect(notCountedText({ missing: [], other: true })).toBe("Not counted yet: /proof's team set is not complete at this block");
    expect(notCountedText(undefined)).toBe("Not counted yet: /proof's team set is not complete at this block");
  });

  it("gives a wallet the role the vault's owner() or the committed team list gives it, and team otherwise", () => {
    expect(teamRole(OWNER, OWNER.toLowerCase())).toBe("owner");
    const executor = PROOF_TEAM.find((t) => t.role === "agent executor")!.address;
    expect(teamRole(executor.toLowerCase(), OWNER)).toBe("agent executor");
    expect(teamRole("0x00000000000000000000000000000000000f00d5", OWNER)).toBe("team");
  });

  it("stands in for the counters only while the team set has a gap or could not be read, and never with no brief", () => {
    const read = (complete: boolean): TeamSource => ({ state: "read", members: new Set(), complete });
    expect(countNotice(read(true), 2)).toBeNull();
    expect(countNotice({ state: "reading" }, 2)).toBeNull();
    expect(countNotice(read(false), 2)).toEqual({ kind: "incomplete" });
    expect(countNotice({ state: "error", message: "Request exceeds defined limit." }, 2)).toEqual({ kind: "unread", message: "Request exceeds defined limit." });
    expect(countNotice(read(false), 0)).toBeNull();
    expect(countNotice({ state: "error", message: "x" }, 0)).toBeNull();
  });
});

describe("/ask's counters against /proof's own team trace", () => {
  it("shows ten numbers and marks the owner's brief team when /proof's list holds every team send", async () => {
    panel(proofChainClient(chain()));
    await waitFor(() => expect(screen.getByTestId("count-team-briefs")).toHaveTextContent(/^1$/), { timeout: 10_000 });
    expect(cells()).toHaveLength(10);
    expect(screen.getByTestId("count-briefs")).toHaveTextContent(/^1$/);
    expect(notice()).toBeNull();
    expect(document.querySelector('[data-brief-id="2"] [data-team]')).toHaveTextContent("team");
  });

  it("shows one notice in place of the ten counters when an owner transaction is missing from /proof's list", async () => {
    const stamps = 1;
    panel(proofChainClient(chain(stamps)));
    await waitFor(() => expect(notice()).not.toBeNull(), { timeout: 10_000 });
    expect(notice()).toHaveAttribute("data-count-notice", "incomplete");
    expect(cells()).toHaveLength(0);
    // The number is the fixture's: one owner transaction that no log shows and the committed list does not hold.
    expect(notice()!.textContent).toContain(`Not counted yet: ${stamps} owner transaction is missing from /proof's list`);
    const why = screen.getByRole("link", { name: "Why it is not counted yet, on /proof" });
    expect(why).toHaveAttribute("href", PROOF_WHY);
    expect(PROOF_WHY).toBe("/proof#counts-title");
    // What the logs give needs no team set, so it keeps its number; no brief is marked team.
    expect(notice()!.textContent).toContain("2 briefs from 2 wallets read from the inbox's logs, team included.");
    expect(document.querySelectorAll("[data-team]")).toHaveLength(0);
    expect(document.querySelectorAll("[data-brief-id]")).toHaveLength(2);
    expect(document.body.textContent).not.toMatch(/paused/i);
    expect(document.body.textContent).not.toMatch(/\bincomplete\b/);
  });

  it("counts every missing owner transaction", async () => {
    panel(proofChainClient(chain(2)));
    await waitFor(() => expect(notice()).not.toBeNull(), { timeout: 10_000 });
    expect(notice()!.textContent).toContain("Not counted yet: 2 owner transactions are missing from /proof's list");
  });

  it("shows one notice with the RPC error card, bare, when the team set cannot be read, then the numbers", async () => {
    const client = proofChainClient(chain());
    const trace = traceTeamReader(client, DEPLOYMENTS, () => ({ snapshot: null, storage: null }));
    let calls = 0;
    panel(client, (briefs, opts) => (++calls === 1 ? Promise.reject(new LimitExceededRpcError(new Error("limit"))) : trace(briefs, opts)));
    await waitFor(() => expect(notice()).toHaveAttribute("data-count-notice", "unread"), { timeout: 10_000 });
    expect(cells()).toHaveLength(0);
    expect(notice()!.textContent).toContain("Not counted yet: /proof's team set could not be read from Base.");
    // The notice says what failed, so the card inside it is bare: no title and no alert of its own, only the code, its
    // docs link, the RPC's words in the machine's mono, apart from the page's own, and Retry.
    const card = notice()!.querySelector<HTMLElement>("[data-count-upstream]")!;
    expect(card).toHaveAttribute("data-rpc-bare");
    expect(card).toHaveAttribute("data-rpc-error", "RATE_LIMITED");
    expect(card.querySelector("[role=alert]")).toBeNull();
    expect(card.querySelector("[data-rpc-upstream]")).toHaveClass("font-mono");
    expect(card.querySelector("[data-rpc-upstream] bdi")).toHaveTextContent(/^Request exceeds defined limit\./);
    expect(card.querySelector("a")).toHaveAttribute("href", "/docs/help/troubleshooting#rate_limited");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(screen.getByTestId("count-team-briefs")).toHaveTextContent(/^1$/), { timeout: 10_000 });
    expect(calls).toBe(2);
    expect(notice()).toBeNull();
  });

  it("says in one notice, with one Retry and one docs link, when the team set and the vault's Decisions both cannot be read", async () => {
    const base = proofChainClient(chain());
    let down = true;
    const limited = () => new LimitExceededRpcError(new Error("limit"));
    // The verdicts start from the vault's owner(); the team set is the trace. A rate limit fails both, as on W1.
    const client = {
      ...base,
      readContract: async (args: { functionName: string }) => {
        if (down && args.functionName === "owner") throw limited();
        return base.readContract(args as never);
      },
    } as unknown as ProofClient;
    const trace = traceTeamReader(base, DEPLOYMENTS, () => ({ snapshot: null, storage: null }));
    panel(client, (briefs, opts) => (down ? Promise.reject(limited()) : trace(briefs, opts)));
    await waitFor(() => expect(notice()?.textContent).toContain("The vault's Decisions could not be read either, so no verdict is shown."), { timeout: 10_000 });
    expect(notice()!.textContent).toContain("Not counted yet: /proof's team set could not be read from Base.");
    expect(document.querySelector("[data-verdicts-error]")).toBeNull();
    expect(document.querySelectorAll("[data-rpc-error]")).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "Retry" })).toHaveLength(1);
    expect(screen.getAllByRole("link", { name: /^What [A-Z_]+ means$/ })).toHaveLength(1);
    down = false;
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    // Retry takes its own button away: the panel takes focus, so a keyboard is not left on <body>.
    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement).toHaveAttribute("tabindex", "-1");
    await waitFor(() => expect(screen.getByTestId("count-team-briefs")).toHaveTextContent(/^1$/), { timeout: 10_000 });
    expect(notice()).toBeNull();
    expect(document.querySelectorAll("[data-rpc-error]")).toHaveLength(0);
  });

  it("shows a dash in every counter and the RPC error card when the briefs cannot be read, never an endless ellipsis", async () => {
    const base = proofChainClient(chain());
    let down = true;
    const client = {
      ...base,
      getBlockNumber: async () => {
        if (down) throw new TimeoutError({ body: {}, url: "https://base-rpc.publicnode.com" });
        return base.getBlockNumber();
      },
    } as unknown as ProofClient;
    panel(client, traceTeamReader(base, DEPLOYMENTS, () => ({ snapshot: null, storage: null })));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("The briefs could not be read from Base."), { timeout: 10_000 });
    expect(document.querySelector("[data-briefs-error]")).toHaveAttribute("data-rpc-error", "TIMEOUT");
    expect(cells()).toHaveLength(10);
    for (const cell of cells()) {
      expect(cell).toHaveAttribute("data-count-failed");
      expect(cell).not.toHaveTextContent("…");
    }
    down = false;
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(screen.getByTestId("count-briefs")).toHaveTextContent(/^1$/), { timeout: 10_000 });
    expect(document.querySelectorAll("[data-count-failed]")).toHaveLength(0);
  });

  it("shows a dash in every counter, not a floor, when the Brief logs come back partial, then the numbers once read in full", async () => {
    const c = chain();
    // Every block with a brief fails, so the read is partial and finds none.
    c.failLogs = [{ from: DEPLOY + 1n, to: DEPLOY + 2n, address: INBOX }];
    panel(proofChainClient(c));
    await waitFor(() => expect(screen.getByText("Some blocks could not be read, so briefs may be missing.")).toBeInTheDocument(), { timeout: 10_000 });
    expect(cells()).toHaveLength(10);
    for (const cell of cells()) {
      expect(cell).toHaveAttribute("data-count-failed");
      expect(cell).toHaveTextContent(/^—incomplete$/);
    }
    c.failLogs = [];
    fireEvent.click(screen.getByRole("button", { name: "Read again" }));
    await waitFor(() => expect(screen.getByTestId("count-team-briefs")).toHaveTextContent(/^1$/), { timeout: 10_000 });
    expect(document.querySelectorAll("[data-count-failed]")).toHaveLength(0);
  });
});
