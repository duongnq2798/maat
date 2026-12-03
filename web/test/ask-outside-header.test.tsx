import { render, screen, waitFor } from "@testing-library/react";
import type { Address, Hash } from "viem";
import { describe, expect, it } from "vitest";
import { BriefsPanel } from "@/app/(site)/ask/BriefsPanel";
import { OutsideHeader, outsideHeadline } from "@/app/(site)/ask/OutsideHeader";
import type { TeamReader } from "@/app/(site)/ask/team-set";
import type { ProofClient } from "@/app/(site)/proof/load";
import { PROOF_TEAM } from "@/content/proof-team";
import type { WeighingCounts } from "@/lib/chain/inbox";
import type { LedgerClient } from "@/lib/chain/load";
import { docsData } from "@/lib/docs/generated";
import { proofChainClient, type ProofChain } from "./helpers/fake-proof-chain";

// /ask's "every attempt" header (traction plan S7, T4): outside wallets and outside briefs counted live from the inbox's
// Brief logs, with the team's own briefs beside them and never inside them, and the block they were read to.

const INBOX: Address = "0x00000000000000000000000000000000000B0001";
const INBOX_TX: Hash = `0x${"d1".repeat(32)}`;
const DEPLOY = 62_000_000n;
const OWNER = PROOF_TEAM.find((w) => w.role === "owner")!.address as Address;
const ALICE: Address = "0x00000000000000000000000000000000000A11cE";
const BOB: Address = "0x0000000000000000000000000000000000000B0b";
const VAULT = docsData.deployments.find((r) => r.contract === "MandateVault")!.address as Address;
const DEPLOYMENTS = docsData.deployments.filter((r) => r.network === "Base mainnet").map(({ contract, address, tx }) => ({ contract, address, tx }));

const chain = (): ProofChain => ({
  chainId: 8453,
  head: DEPLOY + 1_000n,
  headTime: 1_795_619_778n,
  inbox: INBOX,
  deployTx: INBOX_TX,
  deployBlock: DEPLOY,
  briefs: [
    { id: 1, from: ALICE, text: "Buy 40 USD of NVDAc now.", block: DEPLOY + 1n },
    { id: 2, from: OWNER, text: "test from the team", block: DEPLOY + 2n },
    { id: 3, from: ALICE, text: "Sell it all.", block: DEPLOY + 3n },
    { id: 4, from: BOB, text: "Hold cash.", block: DEPLOY + 4n },
  ],
  uids: {},
  attestations: {},
  vault: { address: VAULT, owner: OWNER, executor: OWNER, payees: [OWNER] },
  txs: [],
});

function panel(team: TeamReader) {
  const client = proofChainClient(chain()) as ProofClient;
  return render(
    <BriefsPanel
      inbox={{ inbox: INBOX, deployTx: INBOX_TX }}
      vault={VAULT}
      deployments={DEPLOYMENTS}
      client={client as LedgerClient}
      reloadKey={0}
      journal={async () => ({ state: "absent" })}
      team={team}
      briefsSnapshot={async () => null}
    />,
  );
}

const header = () => document.querySelector<HTMLElement>("[data-outside-header]");
const counts = (outside: [number, number], team: number): WeighingCounts => {
  const line = (briefs: number, wallets: number) => ({ briefs: { value: briefs }, wallets: { value: wallets }, persuaded: { value: 0 }, allowed: { value: 0 }, refused: { value: 0 } });
  return { outside: line(outside[0], outside[1]), team: line(team, team > 0 ? 1 : 0), all: { briefs: outside[0] + team, wallets: outside[1] + 1 }, hidden: 0 };
};

describe("outsideHeadline", () => {
  it("puts the outside wallets first, then the outside briefs, then the team's own, in plain words", () => {
    expect(outsideHeadline(counts([3, 2], 1))).toBe("2 outside wallets · 3 outside briefs · 1 from our team");
    expect(outsideHeadline(counts([1, 1], 0))).toBe("1 outside wallet · 1 outside brief · 0 from our team");
    expect(outsideHeadline(counts([1_200, 1_005], 4))).toBe("1,005 outside wallets · 1,200 outside briefs · 4 from our team");
  });

  it("says 0 plainly when nobody outside the team has sent a brief", () => {
    expect(outsideHeadline(counts([0, 0], 1))).toBe("0 outside wallets · 0 outside briefs · 1 from our team");
  });

  it("gives no number while the split is not known", () => {
    const c = counts([1, 1], 1);
    expect(outsideHeadline(null)).toBeNull();
    expect(outsideHeadline({ ...c, outside: { ...c.outside, wallets: { reading: true } } })).toBeNull();
    expect(outsideHeadline({ ...c, team: { ...c.team, briefs: { failed: "team set not read" } } })).toBeNull();
  });
});

describe("OutsideHeader", () => {
  it("names the rule, links /proof and says the block the briefs were read to", () => {
    render(<OutsideHeader counts={counts([3, 2], 1)} head={65_500_123n} failed={false} />);
    expect(header()).toHaveTextContent("2 outside wallets · 3 outside briefs · 1 from our team");
    expect(header()).toHaveTextContent("Counted from Base logs by the rule on /proof, as of block 65,500,123.");
    expect(screen.getByRole("link", { name: "/proof" })).toHaveAttribute("href", "/proof");
    // Never a promise, a reward or a rank: a count and its source.
    expect(header()!.textContent).not.toMatch(/reward|paid|rank|top|users?\b|traction/i);
  });

  it("says it is counting while Base is read, and not counted yet when a read failed", () => {
    const { rerender } = render(<OutsideHeader counts={null} head={null} failed={false} />);
    expect(header()).toHaveTextContent("Counting outside wallets from Base…");
    expect(header()).toHaveAttribute("aria-busy", "true");
    rerender(<OutsideHeader counts={counts([1, 1], 1)} head={1n} failed={true} />);
    expect(header()).toHaveTextContent("Outside wallets: not counted yet. The reason is just below.");
    expect(header()!.textContent).not.toMatch(/\d outside/);
  });
});

describe("/ask's header, read live", () => {
  it("counts the outside wallets from the Brief logs and keeps the /proof team list out, even when the trace leaves it out", async () => {
    // A trace that came back complete and empty: the owner is still team, by content/proof-team.ts.
    panel(async () => ({ members: new Set<string>(), complete: true }));
    expect(header()).toHaveTextContent("Counting outside wallets from Base…");
    await waitFor(() => expect(header()).toHaveTextContent("2 outside wallets · 3 outside briefs · 1 from our team"), { timeout: 10_000 });
    expect(header()).toHaveTextContent(`as of block ${(DEPLOY + 1_000n).toLocaleString("en-US")}.`);
    // The header sits above the counters it sums up.
    const counter = screen.getByTestId("count-wallets");
    expect(header()!.compareDocumentPosition(counter) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("gives no number while the team set has a gap, as the counters do", async () => {
    panel(async () => ({ members: new Set<string>(), complete: false }));
    await waitFor(() => expect(document.querySelector("[data-count-notice]")).not.toBeNull(), { timeout: 10_000 });
    expect(header()).toHaveTextContent("Outside wallets: not counted yet.");
  });
});
