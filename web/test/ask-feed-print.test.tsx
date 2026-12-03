import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { Address, Hash } from "viem";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BriefFeed, SEND_TITLE } from "@/app/(site)/ask/BriefFeed";
import { BriefsPanel } from "@/app/(site)/ask/BriefsPanel";
import { traceTeamReader } from "@/app/(site)/ask/team-set";
import { proofConfig } from "@/app/(site)/proof/config";
import { countBriefs } from "@/app/(site)/proof/count";
import { ProofApp } from "@/app/(site)/proof/ProofApp";
import { ProofCounts } from "@/app/(site)/proof/ProofCounts";
import { CountDigits, READING } from "@/components/instrument/CountDigits";
import { HIDDEN_BRIEFS } from "@/content/ask-hidden";
import { PROOF_SENDS } from "@/content/proof-sends";
import { PROOF_STOPS } from "@/content/proof-stops";
import { PROOF_TEAM } from "@/content/proof-team";
import { weighings, type Brief, type WeighingSources } from "@/lib/chain/inbox";
import type { LedgerClient } from "@/lib/chain/load";
import { ROLL_KEYFRAMES } from "@/lib/motion/roll-digits";
import { docsData } from "@/lib/docs/generated";
import { hash32 } from "./helpers/fake-ledger";
import { plainSends, proofChainClient, type ProofChain } from "./helpers/fake-proof-chain";

// The feed and the counts in motion (redesign 2026-11-30): a brief that lands while the page is open prints in with
// the Tape's print (M3), the brief's text stands in a mono frame "Brief text, as sent" (M3), the empty feed is a dashed
// card with one way to the form (L4), and a count rolls from "…" to its number with rollDigits (M4).

const ALICE: Address = "0x00000000000000000000000000000000000A11cE";
const OWNER: Address = "0x3c3a66f713DAE7e4A03Bbd81dB79FF65F42C1D6a";
const INBOX: Address = "0x00000000000000000000000000000000000B0001";
const INBOX_TX: Hash = `0x${"d1".repeat(32)}`;
const DEPLOY = 62_000_000n;
const VAULT = docsData.deployments.find((r) => r.contract === "MandateVault")!.address as Address;
const DEPLOYMENTS = docsData.deployments.filter((r) => r.network === "Base mainnet").map(({ contract, address, tx }) => ({ contract, address, tx }));
const LISTS = { team: PROOF_TEAM, hidden: HIDDEN_BRIEFS, sends: PROOF_SENDS, stops: PROOF_STOPS };

const brief = (id: number, text: string): Brief => ({ id, from: ALICE, text, blockNumber: BigInt(100 + id), txHash: hash32(9000 + id), logIndex: 0 });
const sources = (list: readonly Brief[]): WeighingSources => ({
  briefs: list,
  hidden: [],
  journal: { state: "absent" },
  verdicts: { state: "read", byBrief: new Map(), complete: true },
  team: { state: "read", members: new Set(), complete: true },
});

/** Element.animate, which jsdom lacks, recording each element it animates; and a visitor who allows motion. */
let animated: Element[] = [];
beforeEach(() => {
  animated = [];
  Element.prototype.animate = vi.fn(function (this: Element) {
    animated.push(this);
    return { cancel() {}, finished: Promise.resolve() } as unknown as Animation;
  });
  window.matchMedia = vi.fn((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList);
});
afterEach(() => {
  delete (Element.prototype as Partial<Element>).animate;
  delete (window as Partial<Window>).matchMedia;
});

describe("the brief's text, as sent", () => {
  it("stands in its own frame, named, in the machine's mono, as one text node with dir=auto", () => {
    const hostile = '<img src=x onerror="alert(1)"> [click](https://evil.example)';
    render(<BriefFeed items={weighings(sources([brief(1, hostile)]))} />);
    const frame = screen.getByText("Brief text, as sent").closest("figure")!;
    expect(screen.getByText("Brief text, as sent").tagName).toBe("FIGCAPTION");
    const text = within(frame).getByText(hostile);
    expect(text).toHaveAttribute("data-brief-text");
    expect(text).toHaveAttribute("dir", "auto");
    expect(text).toHaveClass("font-mono");
    expect(text.closest("blockquote")).not.toBeNull();
    expect([...text.childNodes].map((n) => n.nodeType)).toEqual([Node.TEXT_NODE]);
    expect(frame.querySelectorAll("a, img")).toHaveLength(0);
  });
});

describe("the empty feed", () => {
  it("is a dashed card with a level Balance, the words, and one way to the form that puts the caret in its box", () => {
    render(
      <>
        <section aria-labelledby={SEND_TITLE}>
          <h2 id={SEND_TITLE}>Send a brief</h2>
          <textarea aria-label="Your brief" />
        </section>
        <BriefFeed items={[]} />
      </>,
    );
    const card = document.querySelector<HTMLElement>("[data-feed-empty]")!;
    expect(card).toHaveClass("border-dashed");
    expect(card).toHaveTextContent("No brief yet.Write the first one");
    // The Balance is drawn level, every check unlit, and hidden from a screen reader.
    const balance = card.querySelector("svg.balance")!;
    expect(balance).toHaveAttribute("data-verdict", "reading");
    expect(balance).toHaveAttribute("aria-hidden", "true");
    expect([...balance.querySelectorAll("[data-tick]")].every((t) => t.getAttribute("data-tick") === "SKIP")).toBe(true);
    const links = within(card).getAllByRole("link");
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAccessibleName("Write the first one");
    expect(links[0]).toHaveAttribute("href", `#${SEND_TITLE}`);
    fireEvent.click(links[0]!);
    expect(screen.getByLabelText("Your brief")).toHaveFocus();
  });
});

describe("a brief that lands while the page is open", () => {
  it("prints in with the Tape's print, without the Tape's rule, and stops being fresh when its print ends", () => {
    const printed: number[] = [];
    render(<BriefFeed items={weighings(sources([brief(1, "old"), brief(2, "new")]))} fresh={new Set([2])} onPrinted={(id) => printed.push(id)} />);
    const row = (id: number) => document.querySelector<HTMLElement>(`[data-brief-id="${id}"]`)!;
    expect(row(2)).toHaveAttribute("data-fresh");
    expect(row(2)).toHaveClass("tape-row");
    expect(row(2).style.borderLeftStyle).toBe("none");
    expect(row(2).style.paddingLeft).toBe("0px");
    expect(row(1)).not.toHaveAttribute("data-fresh");
    expect(row(1)).not.toHaveClass("tape-row");
    // An animation inside the row is not its print.
    row(2).querySelector("p")!.dispatchEvent(new Event("animationend", { bubbles: true }));
    expect(printed).toEqual([]);
    row(2).dispatchEvent(new Event("animationend"));
    expect(printed).toEqual([2]);
  });

  it("is one the panel had not read before: none on the first read, then only the new brief", async () => {
    const chain: ProofChain = {
      chainId: 8453,
      head: DEPLOY + 1_000n,
      headTime: 1_795_619_778n,
      inbox: INBOX,
      deployTx: INBOX_TX,
      deployBlock: DEPLOY,
      briefs: [{ id: 1, from: ALICE, text: "first", block: DEPLOY + 1n }],
      uids: {},
      attestations: {},
      vault: { address: VAULT, owner: OWNER, executor: OWNER, payees: [OWNER] },
      txs: plainSends(PROOF_SENDS, DEPLOY),
    };
    const client = proofChainClient(chain);
    const panel = (reloadKey: number) => (
      <BriefsPanel
        inbox={{ inbox: INBOX, deployTx: INBOX_TX }}
        vault={VAULT}
        deployments={DEPLOYMENTS}
        client={client as LedgerClient}
        reloadKey={reloadKey}
        journal={async () => ({ state: "absent" })}
        team={traceTeamReader(client, DEPLOYMENTS, () => ({ snapshot: null, storage: null }))}
        briefsSnapshot={async () => null}
      />
    );
    const { rerender } = render(panel(0));
    await waitFor(() => expect(document.querySelector('[data-brief-id="1"]')).not.toBeNull(), { timeout: 10_000 });
    expect(document.querySelectorAll("[data-fresh]")).toHaveLength(0);

    // Brief #2 lands, and the page reads the inbox again, as it does once a brief it sent is included.
    chain.briefs = [...chain.briefs, { id: 2, from: ALICE, text: "second", block: DEPLOY + 2n }];
    rerender(panel(1));
    await waitFor(() => expect(document.querySelector('[data-brief-id="2"]')).toHaveAttribute("data-fresh"), { timeout: 10_000 });
    expect(document.querySelector('[data-brief-id="1"]')).not.toHaveAttribute("data-fresh");
    act(() => {
      document.querySelector('[data-brief-id="2"]')!.dispatchEvent(new Event("animationend"));
    });
    expect(document.querySelectorAll("[data-fresh]")).toHaveLength(0);
  });

  it("prints none when the first read is partial and the next reads them in full, and the partial read asks for no first brief", async () => {
    const chain: ProofChain = {
      chainId: 8453,
      head: DEPLOY + 1_000n,
      headTime: 1_795_619_778n,
      inbox: INBOX,
      deployTx: INBOX_TX,
      deployBlock: DEPLOY,
      briefs: [
        { id: 1, from: ALICE, text: "first", block: DEPLOY + 1n },
        { id: 2, from: ALICE, text: "second", block: DEPLOY + 2n },
      ],
      uids: {},
      attestations: {},
      vault: { address: VAULT, owner: OWNER, executor: OWNER, payees: [OWNER] },
      txs: plainSends(PROOF_SENDS, DEPLOY),
      // The blocks that hold both briefs fail, so the first read is partial and finds none.
      failLogs: [{ from: DEPLOY + 1n, to: DEPLOY + 2n, address: INBOX }],
    };
    const client = proofChainClient(chain);
    render(
      <BriefsPanel
        inbox={{ inbox: INBOX, deployTx: INBOX_TX }}
        vault={VAULT}
        deployments={DEPLOYMENTS}
        client={client as LedgerClient}
        reloadKey={0}
        journal={async () => ({ state: "absent" })}
        team={traceTeamReader(client, DEPLOYMENTS, () => ({ snapshot: null, storage: null }))}
        briefsSnapshot={async () => null}
      />,
    );
    await waitFor(() => expect(screen.getByText("Some blocks could not be read, so briefs may be missing.")).toBeInTheDocument(), { timeout: 10_000 });
    // Briefs may be missing, so the feed does not say there is none, nor ask for the first one.
    expect(document.querySelector("[data-feed-empty]")).toBeNull();
    expect(screen.queryByText("No brief yet.")).toBeNull();
    expect(screen.queryByRole("link", { name: "Write the first one" })).toBeNull();

    chain.failLogs = [];
    fireEvent.click(screen.getByRole("button", { name: "Read again" }));
    await waitFor(() => expect(document.querySelectorAll("[data-brief-id]")).toHaveLength(2), { timeout: 10_000 });
    // Both were on Base before the page opened: neither prints in.
    expect(document.querySelectorAll("[data-fresh]")).toHaveLength(0);
  });
});

describe("a count rolls from … to its number", () => {
  it("rolls every character of the first number after the placeholder, and only the changed ones after", () => {
    const { rerender, container } = render(<CountDigits value={READING} />);
    expect(animated).toHaveLength(0);
    rerender(<CountDigits value="1,204" />);
    const cells = [...container.querySelectorAll("[data-digits] > span")];
    expect(cells.map((c) => c.textContent).join("")).toBe("1,204");
    expect(animated).toEqual(cells);
    expect(vi.mocked(Element.prototype.animate).mock.calls[0]![0]).toEqual([...ROLL_KEYFRAMES]);
    animated = [];
    rerender(<CountDigits value="1,205" />);
    expect(animated).toEqual([cells[4]]);
  });

  it("only writes the number under reduced motion", () => {
    window.matchMedia = vi.fn((query: string) => ({ matches: true, media: query }) as unknown as MediaQueryList);
    const { rerender } = render(<CountDigits value={READING} />);
    rerender(<CountDigits value="12" />);
    expect(animated).toHaveLength(0);
    expect(document.querySelector("[data-digits]")).toHaveTextContent("12");
  });

  it("rolls /proof's lines from … to their numbers, and leaves the words of a line with no number as text", () => {
    const { rerender } = render(<ProofCounts count={null} verified={null} state="reading" />);
    const cell = () => screen.getByTestId("proof-owner-decisions").querySelector("[data-digits]");
    const before = cell();
    expect(before).toHaveTextContent(READING);
    const decisions = {
      tally: {
        "owner, by hand": { allowed: 1, refused: 0 },
        agent: { allowed: 0, refused: 0 },
        probe: { allowed: 0, refused: 0 },
        "brief-driven": { allowed: 0, refused: 0 },
      },
      rows: [],
    };
    rerender(<ProofCounts count={countBriefs([], LISTS)} verified={new Map()} state="not-deployed" decisions={decisions} />);
    // The same cells, now holding the number: a Decision line, from the vault's Decision logs, keeps its own with no inbox.
    expect(cell()).toBe(before);
    expect(cell()).toHaveTextContent(/^\d+$/);
    expect(animated.length).toBeGreaterThan(0);
    // A brief line says why it has no number, in words, which do not roll.
    expect(screen.getByTestId("proof-outside-briefs").querySelector("[data-digits]")).toBeNull();
  });

  it("keeps /proof's counts in place from the read to its result, so they roll on the page too", async () => {
    const rows = [
      ...docsData.deployments.filter((r) => r.contract !== "MaatInbox"),
      { network: "Base mainnet", contract: "MaatInbox", address: INBOX, tx: INBOX_TX, date: "2026-11-30" },
    ];
    const chain: ProofChain = {
      chainId: 8453,
      head: DEPLOY + 1_000n,
      headTime: 1_795_619_778n,
      inbox: INBOX,
      deployTx: INBOX_TX,
      deployBlock: DEPLOY,
      briefs: [{ id: 1, from: ALICE, text: "buy", block: DEPLOY + 1n }],
      uids: {},
      attestations: {},
      vault: { address: VAULT, owner: OWNER, executor: OWNER, payees: [OWNER] },
      txs: plainSends(PROOF_SENDS, DEPLOY),
    };
    render(<ProofApp initial={proofConfig(rows)} deps={{ client: proofChainClient(chain), fetchConfig: () => new Promise(() => {}), storage: null }} />);
    const cell = () => screen.getByTestId("proof-outside-briefs").querySelector("[data-digits]");
    const before = cell();
    expect(before).toHaveTextContent(READING);
    await waitFor(() => expect(cell()).toHaveTextContent(/^1$/), { timeout: 10_000 });
    expect(cell()).toBe(before);
    expect(animated).toContain(before!.firstElementChild);
  });
});
