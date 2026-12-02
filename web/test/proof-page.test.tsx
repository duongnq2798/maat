import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createPublicClient, custom, HttpRequestError, type Address, type Hash, type Hex } from "viem";
import { base } from "viem/chains";
import { describe, expect, it } from "vitest";
import { COUNTS_START_NOTE, ProofApp } from "@/app/(site)/proof/ProofApp";
import ProofPage, { metadata } from "@/app/(site)/proof/page";
import { proofConfig, sameProofConfig, type ProofConfig } from "@/app/(site)/proof/config";
import { readProof, type ProofClient } from "@/app/(site)/proof/load";
import { DECISION_NOTE, TEAM_SET_NOTE } from "@/app/(site)/proof/team";
import { COINBASE_INDEXER, VERIFIED_ACCOUNT_SCHEMA, type Attestation } from "@/app/(site)/proof/verified";
import { HIDDEN_BRIEFS } from "@/content/ask-hidden";
import { PROOF_BOUNTY } from "@/content/proof-bounty";
import { PROOF_SENDS } from "@/content/proof-sends";
import { PROOF_STOPS } from "@/content/proof-stops";
import { PROOF_TEAM } from "@/content/proof-team";
import { memoryStorage, saveCache } from "@/lib/chain/cache";
import { inboxDeployment } from "@/lib/chain/inbox";
import { takeBriefsSnapshot } from "@/lib/chain/load";
import { DECISION_PAGES } from "@/content/decision-pages";
import { ProofLamp } from "@/app/(site)/proof/ProofLamp";
import tally from "@/content/generated/journal-tally.json" with { type: "json" };
import { docsData } from "@/lib/docs/generated";
import { answer, decisionLog, executorSetLog, newRpcLog, plainSends, proofChainClient, RpcError, vaultSnapshot, type ProofChain } from "./helpers/fake-proof-chain";

const INBOX: Address = "0x00000000000000000000000000000000000B0001";
const DEPLOY_TX: Hash = `0x${"d1".repeat(32)}`;
const DEPLOY = 62_000_000n;
const OWNER: Address = "0x3c3a66f713DAE7e4A03Bbd81dB79FF65F42C1D6a";
const EXECUTOR: Address = "0x9bC6E49d42e0659f3ef667B09B67506B348e115A";
const ALICE: Address = "0x00000000000000000000000000000000000A11cE";
const BOB: Address = "0x0000000000000000000000000000000000000B0b";
const UID: Hex = `0x${"a1".repeat(32)}`;
const ZERO32: Hex = `0x${"0".repeat(64)}`;
const ROWS = (inbox: boolean) => [
  ...docsData.deployments.filter((r) => r.contract !== "MaatInbox"),
  ...(inbox ? [{ network: "Base mainnet", contract: "MaatInbox", address: INBOX, tx: DEPLOY_TX, date: "2026-11-30" }] : []),
];
const never = () => new Promise<never>(() => {});

const ALICE_VA: Attestation = {
  uid: UID,
  schema: VERIFIED_ACCOUNT_SCHEMA,
  time: 1_795_000_000n,
  expirationTime: 0n,
  revocationTime: 0n,
  refUID: ZERO32,
  recipient: ALICE,
  attester: "0x357458739F90461b99789350868CD7CF330Dd7EE",
  revocable: true,
  data: `0x${"0".repeat(63)}1`,
};

const VAULT = docsData.deployments.find((r) => r.contract === "MandateVault")!.address as Address;
const VAULT_TX = docsData.deployments.find((r) => r.contract === "MandateVault")!.tx;

/**
 * The committed lists as the chain's own record: the owner's committed transactions are its only ones, so its nonce
 * matches its list, and the vault gives the owner as owner(), executor() and its one payee, as it did at block
 * 62,146,556. The test inbox's deploy tx is not among them, so the fake chain has the zero address send it.
 */
const CHAIN: ProofChain = {
  chainId: 8453,
  head: DEPLOY + 1_000n,
  headTime: 1_795_619_778n,
  inbox: INBOX,
  deployTx: DEPLOY_TX,
  deployBlock: DEPLOY,
  briefs: [
    { id: 1, from: ALICE, text: "buy", block: DEPLOY + 1n },
    { id: 2, from: OWNER, text: "test", block: DEPLOY + 2n },
    { id: 3, from: BOB, text: "sell", block: DEPLOY + 3n },
    { id: 4, from: ALICE, text: "again", block: DEPLOY + 4n },
  ],
  uids: { [ALICE.toLowerCase()]: UID },
  attestations: { [UID]: ALICE_VA },
  vault: { address: VAULT, owner: OWNER, executor: OWNER, payees: [OWNER] },
  txs: plainSends(PROOF_SENDS, DEPLOY),
};
/** How many sends the owner's committed list holds: in CHAIN, its nonces 0 to OWNER_SENDS - 1, all before the deploy block. */
const OWNER_SENDS = PROOF_SENDS.find((s) => s.wallet.toLowerCase() === OWNER.toLowerCase())!.txs.length;
const LISTS = { team: PROOF_TEAM, hidden: HIDDEN_BRIEFS, bounty: PROOF_BOUNTY, sends: PROOF_SENDS, stops: PROOF_STOPS };
const BRIEF_LINES = ["outside-briefs", "outside-wallets", "verified", "team-briefs", "hidden-briefs"];
const DECISION_LINES = ["owner-decisions", "agent-decisions", "probe-decisions", "brief-decisions"];

const value = (label: string) => screen.getByTestId(`proof-${label}`).textContent;

describe("/proof while deployments/README.md records no MaatInbox", () => {
  it("shows the rule, says counting starts when the inbox is recorded, and gives no number on a brief line", () => {
    render(<ProofApp initial={proofConfig(ROWS(false))} deps={{ fetchConfig: never }} />);
    expect(screen.getByRole("heading", { level: 1, name: "Proof" })).toBeInTheDocument();
    const state = document.querySelector('[data-proof-state="not-recorded"]');
    expect(state?.textContent).toContain("Counting starts when the inbox is recorded.");
    for (const key of BRIEF_LINES) expect(value(key)).toBe("not deployed");
    // The bounty line comes from its committed list, which needs no inbox.
    expect(value("bounty-claimants")).toBe(String(PROOF_BOUNTY.length));
    // No chain read runs without an inbox, so no Decision is read.
    for (const key of DECISION_LINES) expect(value(key)).toBe("not read");
    expect(document.querySelector('[data-testid$="-split"]')).toBeNull();
    expect(screen.queryByRole("table", { name: "Outside wallets" })).toBeNull();
    expect(screen.queryByRole("table", { name: "Team set" })).toBeNull();
    expect(screen.getByRole("heading", { name: "The counting rule" })).toBeInTheDocument();
    expect(screen.getByText(/No line is ever added to another\./)).toBeInTheDocument();
    expect(screen.getByText("node scripts/recount.mjs")).toBeInTheDocument();
  });

  it("puts the team-set note and the Decision note right before the lines, whose first is a Decision line", () => {
    render(<ProofApp initial={proofConfig(ROWS(false))} deps={{ fetchConfig: never }} />);
    const notes = document.querySelector("[data-proof-notes]");
    expect([...notes!.querySelectorAll("p")].map((p) => p.textContent)).toEqual([TEAM_SET_NOTE, DECISION_NOTE]);
    const first = document.querySelector('[data-testid^="proof-"]');
    expect(first?.getAttribute("data-testid")).toBe("proof-owner-decisions");
    expect(notes!.compareDocumentPosition(first!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("builds its static state from the committed deployments table", () => {
    render(<ProofPage />);
    const recorded = inboxDeployment(docsData.deployments) !== null;
    expect(document.querySelector(`[data-proof-state="${recorded ? "reading" : "not-recorded"}"]`)).not.toBeNull();
  });

  it("leads with the Weighbook right under its H1, its row 2 lamp fed by the page's own count", () => {
    render(<ProofPage />);
    const h1 = screen.getByRole("heading", { level: 1, name: "Proof" });
    // The header holds the eyebrow and the H1 only; the Weighbook is its sibling, not inside it.
    const header = h1.closest("header")!;
    expect(header.querySelector("[data-weighbook]")).toBeNull();
    const book = header.nextElementSibling;
    expect(book?.hasAttribute("data-weighbook")).toBe(true);
    expect(document.querySelectorAll("[data-weighbook]")).toHaveLength(1);
    expect([...book!.querySelectorAll("[data-wb-row]")].map((r) => r.getAttribute("data-wb-row"))).toEqual(["rounds", "decisions", "red-team", "fuzz"]);
    // The rows' numbers are the journal tally's and the recorded Decisions', recounted here from the committed files.
    expect(book!.querySelector('[data-wb-row="rounds"] .wb-big')?.textContent).toBe(
      `Weighed ${tally.runs.n.toLocaleString("en-US")} times. Chose not to trade ${tally.runs.holds.toLocaleString("en-US")}.`,
    );
    const refused = DECISION_PAGES.filter((p) => !p.row.allowed).length;
    expect(book!.querySelector('[data-wb-row="decisions"] .wb-big')?.textContent).toBe(
      `${refused} of ${DECISION_PAGES.length} refused on Base · ${DECISION_PAGES.length - refused} allowed`,
    );
    // Before the page's count lands (and in the static HTML) the lamp says the counts are this build's, being read; with
    // no inbox recorded nothing is read, and it says they are this build's.
    const recorded = inboxDeployment(docsData.deployments) !== null;
    const lamp = book!.querySelector('[data-wb-row="decisions"] [data-wb-plate] [data-wb-lamp]');
    expect(lamp?.getAttribute("data-wb-lamp")).toBe(recorded ? "reading" : "build");
    expect(lamp?.firstElementChild?.textContent).toBe(recorded ? "Base · recorded in this build, reading…" : "Base · recorded in this build");
    // The stamp scopes itself to the journal; row 2's freshness is its lamp's.
    expect(book!.querySelector("[data-wb-stamp]")?.textContent).toMatch(/^journal to /);
    // The foot leaves the brief counts to the live count below.
    expect(book!.querySelector(".wb-foot")?.textContent).toBe("What this does not prove: unaudited · a small treasury of our own, on purpose →");
    // The rounds line is the page's own size: `.wb-page` draws it 64 px tall at the column's full width.
    expect(book!.classList.contains("wb-page")).toBe(true);
    // The page's lead and the counts follow it.
    const lead = book!.nextElementSibling?.querySelector(".lead");
    expect(lead?.textContent).toMatch(/^How many wallets outside the team have briefed Maat's agent/);
  });

  it("is a public page: its canonical URL, no robots rule, and a description of 50 to 160 characters", () => {
    expect(metadata.alternates?.canonical).toBe("/proof");
    expect(metadata.robots).toBeUndefined();
    expect(String(metadata.title)).toBe("Proof · Maat");
    const d = String(metadata.description);
    expect(d.length).toBeGreaterThanOrEqual(50);
    expect(d.length).toBeLessThanOrEqual(160);
  });
});

describe("/proof with a MaatInbox recorded", () => {
  it("says above the counts that no page sends a brief until /ask opens and that a direct brief counts now, while the switch keeps it closed, and not once it is open", () => {
    const { unmount } = render(<ProofApp initial={proofConfig(ROWS(true))} deps={{ client: proofChainClient(CHAIN), fetchConfig: never }} askOpen={false} />);
    const note = document.querySelector("[data-proof-closed]")!;
    expect(note.textContent).toBe(COUNTS_START_NOTE);
    expect(note.textContent).toMatch(/^No brief yet: no page on this site sends one until \/ask opens\./);
    expect(note.textContent).toContain("sent to MaatInbox directly is counted now");
    // The rule has no start date: it counts every Brief log from the inbox's deployment on.
    expect(note.textContent).not.toMatch(/counts? start/i);
    expect(note.compareDocumentPosition(document.querySelector("[data-proof-notes]")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    unmount();
    render(<ProofApp initial={proofConfig(ROWS(true))} deps={{ client: proofChainClient(CHAIN), fetchConfig: never }} askOpen />);
    expect(document.querySelector("[data-proof-closed]")).toBeNull();
  });

  it("says in its lead that the rule was published before /ask opens, and before it opened once the switch is on", () => {
    const { unmount } = render(<ProofApp initial={proofConfig(ROWS(true))} deps={{ client: proofChainClient(CHAIN), fetchConfig: never }} askOpen={false} />);
    expect(document.querySelector(".lead")!.textContent).toContain("by a rule published before /ask opens.");
    unmount();
    render(<ProofApp initial={proofConfig(ROWS(true))} deps={{ client: proofChainClient(CHAIN), fetchConfig: never }} askOpen />);
    expect(document.querySelector(".lead")!.textContent).toContain("by a rule published before /ask opened.");
  });

  it("counts the inbox's Brief logs by the rule and fills the Verified Account column", async () => {
    render(<ProofApp initial={proofConfig(ROWS(true))} deps={{ client: proofChainClient(CHAIN), fetchConfig: never }} />);
    expect(document.querySelector('[data-proof-state="reading"]')).not.toBeNull();
    await waitFor(() => expect(value("outside-briefs")).toBe("3"), { timeout: 10_000 });
    expect(value("outside-wallets")).toBe("2");
    expect(value("verified")).toBe("1");
    expect(value("team-briefs")).toBe("1");
    expect(value("hidden-briefs")).toBe("0");
    expect(value("bounty-claimants")).toBe("0");
    expect(screen.getByText(/Counted to block 62,001,000/)).toBeInTheDocument();

    const table = screen.getByRole("table", { name: "Outside wallets" });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows.map((r) => [...r.querySelectorAll("td")].map((c) => c.textContent))).toEqual([
      [ALICE.toLowerCase(), "2", UID],
      [BOB.toLowerCase(), "1", "none"],
    ]);
    expect(table.querySelectorAll("a")).toHaveLength(0);
    expect(within(screen.getByRole("table", { name: "Team wallets" })).getAllByRole("row")).toHaveLength(2);

    // The team set the trace found, with why, and the stops with their source.
    const team = within(screen.getByRole("table", { name: "Team set" })).getAllByRole("row").slice(1);
    expect(team.map((r) => r.querySelector("td")?.textContent)).toEqual([OWNER.toLowerCase(), "0x9bc6e49d42e0659f3ef667b09b67506b348e115a"]);
    expect(team[0]?.textContent).toContain("the vault's payees()");
    expect(team[0]?.textContent).toContain("deployer of MandateVault");
    const stops = within(screen.getByRole("table", { name: "Hop stops" })).getAllByRole("row").slice(1);
    expect(stops.map((r) => r.querySelector("td")?.textContent)).toEqual(["0x0000000000000000000000000000000000000000", VAULT.toLowerCase()]);
  });

  it("gives no brief number and no 'Counted to block' when a chunk of the log scan fails", async () => {
    // Three outside briefs over three 50,000-block chunks; every read of the inbox's middle chunk fails.
    const head = DEPLOY + 120_000n;
    const chain: ProofChain = {
      ...CHAIN,
      head,
      briefs: [
        { id: 1, from: ALICE, text: "a", block: DEPLOY + 10n },
        { id: 2, from: BOB, text: "b", block: DEPLOY + 60_000n },
        { id: 3, from: "0x000000000000000000000000000000000000ca01", text: "c", block: DEPLOY + 70_000n },
      ],
      failLogs: [{ from: DEPLOY + 50_000n, to: DEPLOY + 99_999n, address: INBOX }],
    };
    render(<ProofApp initial={proofConfig(ROWS(true))} deps={{ client: proofChainClient(chain), fetchConfig: never }} />);
    await waitFor(() => expect(document.querySelector('[data-proof-state="incomplete"]')).not.toBeNull(), { timeout: 15_000 });
    for (const key of BRIEF_LINES) expect(value(key)).toBe("incomplete");
    expect(value("bounty-claimants")).toBe("0");
    expect(screen.queryByText(/Counted to block/)).toBeNull();
    // The Decision lines keep their number, and say the block and the vault they were counted from.
    for (const key of DECISION_LINES) expect(value(key)).toBe("0");
    expect(document.querySelector("[data-proof-decisions-head]")?.textContent).toBe(
      `The Decision lines are counted to block 62,120,000 of Base mainnet, from the Decision logs of MandateVault ${VAULT.toLowerCase()}.`,
    );
    expect(screen.getByText("Some blocks of the Brief logs could not be read, so briefs may be missing.")).toBeInTheDocument();
    expect(screen.queryByRole("table", { name: "Outside wallets" })).toBeNull();
    expect(screen.getByRole("button", { name: "Read again" })).toBeInTheDocument();
  });

  it("says a missing team send may be a brief in a chunk of the Brief logs that could not be read", async () => {
    // The owner's brief, its first send after its committed list, is in the inbox's middle chunk, which every read fails.
    const chain: ProofChain = {
      ...CHAIN,
      head: DEPLOY + 120_000n,
      briefs: [
        { id: 1, from: ALICE, text: "a", block: DEPLOY + 10n },
        { id: 2, from: OWNER, text: "b", block: DEPLOY + 60_000n },
      ],
      failLogs: [{ from: DEPLOY + 50_000n, to: DEPLOY + 99_999n, address: INBOX }],
    };
    render(<ProofApp initial={proofConfig(ROWS(true))} deps={{ client: proofChainClient(chain), fetchConfig: never }} />);
    await waitFor(() => expect(document.querySelector('[data-proof-state="incomplete"]')).not.toBeNull(), { timeout: 15_000 });
    const items = [...document.querySelectorAll('[data-proof-state="incomplete"] li')].map((li) => li.textContent);
    expect(items).toEqual([
      "Some blocks of the Brief logs could not be read, so briefs may be missing.",
      `0x3c3a66f713dae7e4a03bbd81db79ff65f42c1d6a sent ${OWNER_SENDS + 1} transactions by block 62,120,000, and 1 is missing: in no vault log the trace reads, in no Brief log that could be read, and not in web/content/proof-sends.ts. It may be a brief in the blocks that could not be read; node scripts/recount.mjs --sends 0x3c3a66f713dae7e4a03bbd81db79ff65f42c1d6a --rpc https://mainnet.base.org --logs-rpc https://base-rpc.publicnode.com reads every Brief log and prints any send the list needs.`,
    ]);
  });

  it("reads the vault's logs while it reads the Brief logs, not after them", async () => {
    // Each read of the Brief logs waits until the vault's logs are asked for, and fails after a second without.
    let asked: () => void = () => {};
    const vaultAsked = new Promise<void>((resolve) => (asked = resolve));
    const seen = newRpcLog();
    const client = createPublicClient({
      chain: base,
      transport: custom(
        {
          request: async ({ method, params }: { method: string; params?: unknown }) => {
            const p = (params as unknown[] | undefined) ?? [];
            if (method === "eth_getLogs") {
              const address = String((p[0] as { address?: unknown }).address).toLowerCase();
              if (address === VAULT.toLowerCase()) asked();
              if (address === INBOX.toLowerCase()) {
                const late = new Promise<"late">((resolve) => setTimeout(() => resolve("late"), 1_000));
                if ((await Promise.race([vaultAsked, late])) === "late") throw new Error("the vault's logs were not asked for while the Brief logs were read");
              }
            }
            return answer(CHAIN, seen, method, p);
          },
        },
        { retryCount: 0 },
      ),
    }) as unknown as ProofClient;
    const proof = await readProof(client, { inbox: { inbox: INBOX, deployTx: DEPLOY_TX }, deployments: ROWS(true) }, LISTS);
    expect(proof.problems).toEqual([]);
    expect(proof.count.outsideBriefs).toBe(3);
  }, 20_000);

  it("reads the Brief logs and the vault's logs 16 windows at a time each, both at once", async () => {
    // 40 windows of the inbox and more of the vault; each eth_getLogs answer is held a little, so the reads overlap.
    const chain: ProofChain = { ...CHAIN, head: DEPLOY + 40n * 50_000n - 1n };
    const now: Record<string, number> = {};
    const most: Record<string, number> = {};
    const seen = newRpcLog();
    const client = createPublicClient({
      chain: base,
      transport: custom(
        {
          request: async ({ method, params }: { method: string; params?: unknown }) => {
            const p = (params as unknown[] | undefined) ?? [];
            if (method !== "eth_getLogs") return answer(chain, seen, method, p);
            const address = String((p[0] as { address?: unknown }).address).toLowerCase();
            now[address] = (now[address] ?? 0) + 1;
            most[address] = Math.max(most[address] ?? 0, now[address]);
            await new Promise((r) => setTimeout(r, 5));
            now[address] -= 1;
            return answer(chain, seen, method, p);
          },
        },
        { retryCount: 0 },
      ),
    }) as unknown as ProofClient;
    const proof = await readProof(client, { inbox: { inbox: INBOX, deployTx: DEPLOY_TX }, deployments: ROWS(true) }, LISTS);
    expect(proof.problems).toEqual([]);
    expect(most[INBOX.toLowerCase()]).toBe(16);
    expect(most[VAULT.toLowerCase()]).toBe(16);
  }, 20_000);

  it("counts with today's committed lists while the executor sends Decisions and the owner sent setExecutor", async () => {
    // The owner's brief (id 2) is its first send after its committed list; setExecutor the next. The executor's three
    // Decisions follow, the second refused (MARKET_CLOSED).
    const chain: ProofChain = {
      ...CHAIN,
      vault: { ...CHAIN.vault!, executor: EXECUTOR },
      txs: [
        ...CHAIN.txs!,
        { hash: `0x${"e1".repeat(32)}`, from: OWNER, nonce: OWNER_SENDS + 1, to: VAULT, block: DEPLOY + 10n, logs: [executorSetLog(VAULT, EXECUTOR)] },
        ...[0, 1, 2].map((i) => ({
          hash: `0x${(0xe2 + i).toString(16).repeat(32)}` as Hash,
          from: EXECUTOR,
          nonce: i,
          to: VAULT,
          block: DEPLOY + 20n + BigInt(i),
          logs: [decisionLog(VAULT, i + 1, undefined, i === 1 ? { allowed: false, reason: 6 } : {})],
        })),
      ],
    };
    render(<ProofApp initial={proofConfig(ROWS(true))} deps={{ client: proofChainClient(chain), fetchConfig: never }} />);
    await waitFor(() => expect(document.querySelector('[data-proof-state="read"]')).not.toBeNull(), { timeout: 15_000 });
    expect(value("outside-briefs")).toBe("3");
    expect(value("team-briefs")).toBe("1");
    expect(screen.getByText(/Counted to block 62,001,000/)).toBeInTheDocument();
    expect(screen.getByText(/Counted to block 62,001,000/).textContent).toContain(`and the Decision logs of MandateVault ${VAULT.toLowerCase()}.`);
    // The executor's Decisions carry no blob, so each is an agent Decision; each Decision line gives its split.
    expect(value("agent-decisions")).toBe("3");
    expect(value("agent-decisions-split")).toBe("2 allowed, 1 refused");
    for (const key of ["owner-decisions", "probe-decisions", "brief-decisions"]) {
      expect(value(key)).toBe("0");
      expect(value(`${key}-split`)).toBe("0 allowed, 0 refused");
    }
    // In the order of the rule's table: the three Decision lines, the outside lines, brief-driven, then the rest.
    expect([...document.querySelectorAll("dl dt")].map((dt) => dt.textContent)).toEqual([
      "Owner by hand Decisions",
      "Agent Decisions",
      "Probe Decisions",
      "Outside briefs",
      "Outside wallets",
      "Outside wallets with a Verified Account",
      "Brief-driven Decisions",
      "Team briefs",
      "Hidden briefs",
      "Bounty claimants",
    ]);
    const team = within(screen.getByRole("table", { name: "Team set" })).getAllByRole("row").slice(1);
    expect(team.map((r) => r.querySelector("td")?.textContent)).toEqual([OWNER.toLowerCase(), EXECUTOR.toLowerCase()]);
    expect(team[1]?.textContent).toContain("the vault's executor()");
  });

  it("feeds the Weighbook's row 2 lamp from the same read: the block, and the Decisions on Base beyond this build's", async () => {
    // Three agent Decisions on the fake Base; a build that records two of them shows "+1 since build".
    const chain: ProofChain = {
      ...CHAIN,
      vault: { ...CHAIN.vault!, executor: EXECUTOR },
      txs: [
        ...CHAIN.txs!,
        { hash: `0x${"e1".repeat(32)}`, from: OWNER, nonce: OWNER_SENDS + 1, to: VAULT, block: DEPLOY + 10n, logs: [executorSetLog(VAULT, EXECUTOR)] },
        ...[0, 1, 2].map((i) => ({
          hash: `0x${(0xe2 + i).toString(16).repeat(32)}` as Hash,
          from: EXECUTOR,
          nonce: i,
          to: VAULT,
          block: DEPLOY + 20n + BigInt(i),
          logs: [decisionLog(VAULT, i + 1)],
        })),
      ],
    };
    const lamp = () => document.querySelector("[data-wb-lamp]")!;
    const { unmount } = render(
      <ProofApp initial={proofConfig(ROWS(true))} deps={{ client: proofChainClient(chain), fetchConfig: never }} top={<ProofLamp recorded={2} />} />,
    );
    expect(lamp()).toHaveAttribute("data-wb-lamp", "reading");
    expect(lamp().firstElementChild).toHaveTextContent(/^Base · recorded in this build, reading…$/);
    await waitFor(() => expect(lamp()).toHaveAttribute("data-wb-lamp", "live"), { timeout: 15_000 });
    expect(lamp().firstElementChild).toHaveTextContent(/^Base · live to block 62,001,000 · \+1 since build$/);
    expect(value("agent-decisions")).toBe("3");
    unmount();
    // A build that records all three adds nothing.
    render(<ProofApp initial={proofConfig(ROWS(true))} deps={{ client: proofChainClient(chain), fetchConfig: never }} top={<ProofLamp recorded={3} />} />);
    await waitFor(() => expect(lamp()).toHaveAttribute("data-wb-lamp", "live"), { timeout: 15_000 });
    expect(lamp().firstElementChild).toHaveTextContent(/^Base · live to block 62,001,000$/);
  });

  it("says on row 2's lamp that Base could not be read when the count's read fails, and that the counts are this build's with no inbox", async () => {
    const lamp = () => document.querySelector("[data-wb-lamp]")!;
    const { unmount } = render(
      <ProofApp initial={proofConfig(ROWS(true))} deps={{ client: proofChainClient(CHAIN, { fail: true }), fetchConfig: never }} top={<ProofLamp recorded={2} />} />,
    );
    await waitFor(() => expect(lamp()).toHaveAttribute("data-wb-lamp", "recorded"), { timeout: 15_000 });
    expect(lamp().firstElementChild).toHaveTextContent(/^Base unreachable · recorded counts$/);
    unmount();
    render(<ProofApp initial={proofConfig(ROWS(false))} deps={{ fetchConfig: never }} top={<ProofLamp recorded={2} />} />);
    expect(lamp()).toHaveAttribute("data-wb-lamp", "build");
    expect(lamp().firstElementChild).toHaveTextContent(/^Base · recorded in this build$/);
  });

  it("gives no brief number when a team wallet sent a transaction that no vault or inbox log gives and its committed list does not hold", async () => {
    const lists = { ...LISTS, sends: PROOF_SENDS.map((s) => ({ ...s, txs: s.txs.slice(0, -1) })) };
    render(<ProofApp initial={proofConfig(ROWS(true))} deps={{ client: proofChainClient(CHAIN), fetchConfig: never, lists }} />);
    await waitFor(() => expect(document.querySelector('[data-proof-state="incomplete"]')).not.toBeNull(), { timeout: 15_000 });
    for (const key of BRIEF_LINES) expect(value(key)).toBe("incomplete");
    // The vault's logs were all read, so the Decision lines keep their number: CHAIN has no Decision.
    for (const key of DECISION_LINES) expect(value(key)).toBe("0");
    // The committed plain sends and the owner's brief; the brief is in the inbox's logs, the last plain send nowhere.
    expect(
      screen.getByText(
        `0x3c3a66f713dae7e4a03bbd81db79ff65f42c1d6a sent ${OWNER_SENDS + 1} transactions by block 62,001,000, and 1 is missing: in no vault or MaatInbox log the trace reads, and not in web/content/proof-sends.ts. node scripts/recount.mjs --sends 0x3c3a66f713dae7e4a03bbd81db79ff65f42c1d6a --rpc https://mainnet.base.org --logs-rpc https://base-rpc.publicnode.com prints it.`,
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Counted to block/)).toBeNull();
  });

  describe("with the vault's logs from the committed snapshot or the ledger's cache", () => {
    // The owner hands the executor the role, after its committed sends and its brief, and the executor sends three
    // Decisions, all below the snapshot's block.
    const chain: ProofChain = {
      ...CHAIN,
      vault: { ...CHAIN.vault!, executor: EXECUTOR },
      txs: [
        ...CHAIN.txs!,
        { hash: `0x${"e1".repeat(32)}`, from: OWNER, nonce: OWNER_SENDS + 1, to: VAULT, block: DEPLOY + 10n, logs: [executorSetLog(VAULT, EXECUTOR)] },
        ...[0, 1, 2].map((i) => ({ hash: `0x${(0xe2 + i).toString(16).repeat(32)}` as Hash, from: EXECUTOR, nonce: i, to: VAULT, block: DEPLOY + 20n + BigInt(i), logs: [decisionLog(VAULT, i + 1)] })),
      ],
    };
    const N = DEPLOY + 900n;
    const snapshot = vaultSnapshot(chain, VAULT, DEPLOY - 100n, N);
    /** The vault's deploy block in the fixture: plainSends puts its deploy tx, the owner's fourth send, before DEPLOY. */
    const vaultDeploy = chain.txs!.find((t) => t.hash.toLowerCase() === VAULT_TX.toLowerCase())!.block;
    const vaultScans = (seen: { logRanges: { from: bigint; address: string }[] }) => seen.logRanges.filter((r) => r.address === VAULT.toLowerCase());

    it("takes the vault's logs from the snapshot it fetches once Base holds each one, scans above it, and says so", async () => {
      const client = proofChainClient(chain);
      render(<ProofApp initial={proofConfig(ROWS(true))} deps={{ client, fetchConfig: never, fetchSnapshot: async () => snapshot, storage: null }} />);
      await waitFor(() => expect(document.querySelector('[data-proof-state="read"]')).not.toBeNull(), { timeout: 15_000 });
      expect(value("outside-briefs")).toBe("3");
      expect(screen.getByText(/Counted to block 62,001,000/)).toBeInTheDocument();
      expect(
        screen.getByText(
          "The vault's logs to block 62,000,749 are from the committed snapshot of block 62,000,900: Base gave that block the same hash, and each log's transaction receipt holds it. The rest were read from Base.",
        ),
      ).toBeInTheDocument();
      expect(vaultScans(client.seen).map((r) => r.from)).toEqual([N - 150n]);
    });

    it("reads the vault's logs from its deploy block, and says nothing of a snapshot, when the fetch fails", async () => {
      const client = proofChainClient(chain);
      render(<ProofApp initial={proofConfig(ROWS(true))} deps={{ client, fetchConfig: never, fetchSnapshot: async () => Promise.reject(new Error("offline")), storage: null }} />);
      await waitFor(() => expect(document.querySelector('[data-proof-state="read"]')).not.toBeNull(), { timeout: 15_000 });
      expect(screen.queryByText(/^The vault's logs to block/)).toBeNull();
      expect(vaultScans(client.seen).map((r) => r.from)).toEqual([vaultDeploy]);
    });

    it("takes them from the ledger's cache in this browser when it reaches higher, checked the same way", async () => {
      const storage = memoryStorage();
      saveCache({ v: 1, vault: VAULT, from: String(vaultDeploy), to: String(DEPLOY + 950n), logs: vaultSnapshot(chain, VAULT, vaultDeploy, DEPLOY + 950n).logs, blockTimes: {}, gasUsed: {} }, storage);
      const client = proofChainClient(chain);
      render(<ProofApp initial={proofConfig(ROWS(true))} deps={{ client, fetchConfig: never, fetchSnapshot: async () => snapshot, storage }} />);
      await waitFor(() => expect(document.querySelector('[data-proof-state="read"]')).not.toBeNull(), { timeout: 15_000 });
      expect(
        screen.getByText("The vault's logs to block 62,000,950 are from this browser's ledger cache, and each log's transaction receipt on Base holds it. The rest were read from Base."),
      ).toBeInTheDocument();
      expect(vaultScans(client.seen).map((r) => r.from)).toEqual([DEPLOY + 951n]);
    });

    it("reads the snapshot's blocks from Base, and counts, when the snapshot leaves out a team send's vault log", async () => {
      const omitted = { ...snapshot, logs: snapshot.logs.filter((l) => l.transactionHash !== `0x${"e1".repeat(32)}`) };
      const client = proofChainClient(chain);
      render(<ProofApp initial={proofConfig(ROWS(true))} deps={{ client, fetchConfig: never, fetchSnapshot: async () => omitted, storage: null }} />);
      await waitFor(() => expect(document.querySelector('[data-proof-state="read"]')).not.toBeNull(), { timeout: 15_000 });
      expect(value("outside-briefs")).toBe("3");
      expect(screen.queryByText(/^The vault's logs to block/)).toBeNull();
      expect(screen.queryByText(/is missing/)).toBeNull();
      expect(vaultScans(client.seen).map((r) => r.from)).toEqual([N - 150n, vaultDeploy]);
    });

    it("gives no brief number when a team send is in no log and no committed list, with the snapshot in use", async () => {
      const lists = { ...LISTS, sends: PROOF_SENDS.map((s) => ({ ...s, txs: s.txs.slice(0, -1) })) };
      render(<ProofApp initial={proofConfig(ROWS(true))} deps={{ client: proofChainClient(chain), fetchConfig: never, fetchSnapshot: async () => snapshot, storage: null, lists }} />);
      await waitFor(() => expect(document.querySelector('[data-proof-state="incomplete"]')).not.toBeNull(), { timeout: 15_000 });
      for (const key of BRIEF_LINES) expect(value(key)).toBe("incomplete");
      expect(screen.getByText(new RegExp(`^0x3c3a66f713dae7e4a03bbd81db79ff65f42c1d6a sent ${OWNER_SENDS + 2} transactions by block 62,001,000, and 1 is missing`))).toBeInTheDocument();
    });

    it("gives no brief number when a window of the Brief logs cannot be read, with the snapshot in use", async () => {
      const failing: ProofChain = { ...chain, failLogs: [{ from: DEPLOY, to: DEPLOY + 49_999n, address: INBOX }] };
      render(<ProofApp initial={proofConfig(ROWS(true))} deps={{ client: proofChainClient(failing), fetchConfig: never, fetchSnapshot: async () => snapshot, storage: null }} />);
      await waitFor(() => expect(document.querySelector('[data-proof-state="incomplete"]')).not.toBeNull(), { timeout: 15_000 });
      for (const key of BRIEF_LINES) expect(value(key)).toBe("incomplete");
      expect(screen.getByText("Some blocks of the Brief logs could not be read, so briefs may be missing.")).toBeInTheDocument();
      // The owner's brief in that window is a send the trace cannot see, so it reads the snapshot's blocks from Base too.
      expect(screen.getByText(new RegExp(`^0x3c3a66f713dae7e4a03bbd81db79ff65f42c1d6a sent ${OWNER_SENDS + 2} transactions by block 62,001,000, and 1 is missing`))).toBeInTheDocument();
      expect(screen.queryByText(/^The vault's logs to block/)).toBeNull();
    });

    it("says the briefs could not be read, and shows no number, when a window of the vault's logs above the snapshot cannot be read", async () => {
      const failing: ProofChain = { ...chain, failLogs: [{ from: N - 150n, to: chain.head, address: VAULT }] };
      render(<ProofApp initial={proofConfig(ROWS(true))} deps={{ client: proofChainClient(failing), fetchConfig: never, fetchSnapshot: async () => snapshot, storage: null }} />);
      await waitFor(() => expect(screen.getByText(/The briefs could not be read/)).toBeInTheDocument(), { timeout: 15_000 });
      for (const key of BRIEF_LINES) expect(value(key)).not.toMatch(/^\d/);
    });
  });

  describe("with the Brief logs from the committed Brief snapshot", () => {
    const N = DEPLOY + 900n;
    /** The Brief snapshot npm run snapshot would write for CHAIN at block N, taken by the script's own code. */
    const briefsFile = async () => {
      const client = proofChainClient(CHAIN);
      const at = await client.getBlock({ blockNumber: N });
      return takeBriefsSnapshot({ client, inbox: INBOX, deployTx: DEPLOY_TX, block: { number: N, hash: at.hash } });
    };
    const inboxScans = (seen: { logRanges: { from: bigint; address: string }[] }) => seen.logRanges.filter((r) => r.address === INBOX.toLowerCase());

    it("takes the Brief logs below the file's window once Base holds each one, scans above it, counts the same, and says so", async () => {
      const file = await briefsFile();
      expect(file.logs).toHaveLength(4);
      const client = proofChainClient(CHAIN);
      render(<ProofApp initial={proofConfig(ROWS(true))} deps={{ client, fetchConfig: never, fetchBriefsSnapshot: async () => file, storage: null }} />);
      await waitFor(() => expect(document.querySelector('[data-proof-state="read"]')).not.toBeNull(), { timeout: 15_000 });
      expect(value("outside-briefs")).toBe("3");
      expect(document.querySelector("[data-proof-briefs-snapshot]")).toHaveTextContent(
        "The Brief logs to block 62,000,749 are from the committed Brief snapshot of block 62,000,900: Base gave that block the same hash, and each log's transaction receipt holds it. The rest were read from Base.",
      );
      expect(inboxScans(client.seen).map((r) => r.from)).toEqual([N - 150n]);
    });

    it("reads the Brief logs from the inbox's deploy block, and says nothing of the file, when its fetch fails", async () => {
      const client = proofChainClient(CHAIN);
      render(
        <ProofApp initial={proofConfig(ROWS(true))} deps={{ client, fetchConfig: never, fetchBriefsSnapshot: async () => Promise.reject(new Error("offline")), storage: null }} />,
      );
      await waitFor(() => expect(document.querySelector('[data-proof-state="read"]')).not.toBeNull(), { timeout: 15_000 });
      expect(value("outside-briefs")).toBe("3");
      expect(document.querySelector("[data-proof-briefs-snapshot]")).toBeNull();
      expect(inboxScans(client.seen).map((r) => r.from)).toEqual([DEPLOY]);
    });
  });

  it("switches to the table /data/deployments.json serves at runtime", async () => {
    render(<ProofApp initial={proofConfig(ROWS(false))} deps={{ client: proofChainClient(CHAIN), fetchConfig: async () => proofConfig(ROWS(true)) }} />);
    await waitFor(() => expect(value("outside-briefs")).toBe("3"), { timeout: 10_000 });
    expect(document.querySelector('[data-proof-state="not-recorded"]')).toBeNull();
  });

  describe("when /data/deployments.json arrives during the read", () => {
    /**
     * The page with `initial`, whose runtime table `runtime` is served once the first read has started. Each read
     * fetches the snapshot once, so `reads()` is how many reads started; this one fails, so the vault is read from Base.
     */
    function renderServed(initial: ProofConfig, runtime: ProofConfig) {
      let reads = 0;
      let started = () => {};
      const firstRead = new Promise<void>((resolve) => (started = resolve));
      let served = false;
      const client = proofChainClient(CHAIN);
      const fetchSnapshot = async () => {
        reads += 1;
        started();
        throw new Error("no snapshot in this test");
      };
      const fetchConfig = () =>
        firstRead.then(() => {
          served = true;
          return runtime;
        });
      render(<ProofApp initial={initial} deps={{ client, fetchConfig, fetchSnapshot, storage: null }} />);
      const ownerCalls = () => client.seen.calls.filter((c) => c.to === VAULT.toLowerCase() && c.functionName === "owner").length;
      return { reads: () => reads, served: () => served, ownerCalls };
    }

    it("keeps its one read of Base when the table is the build's", async () => {
      // A new object with the same rows, as the runtime file is parsed into.
      const page = renderServed(proofConfig(ROWS(true)), proofConfig(ROWS(true)));
      await waitFor(() => expect(value("outside-briefs")).toBe("3"), { timeout: 10_000 });
      expect(page.served()).toBe(true);
      // Time for a restart to start, had the runtime table caused one.
      await new Promise((r) => setTimeout(r, 200));
      expect(page.reads()).toBe(1);
      expect(page.ownerCalls()).toBe(1);
      expect(value("outside-briefs")).toBe("3");
    });

    it("reads Base again with the runtime table when it records another inbox", async () => {
      const OTHER: Address = "0x00000000000000000000000000000000000B0002";
      const page = renderServed({ ...proofConfig(ROWS(true)), inbox: { inbox: OTHER, deployTx: DEPLOY_TX } }, proofConfig(ROWS(true)));
      await waitFor(() => expect(value("outside-briefs")).toBe("3"), { timeout: 10_000 });
      expect(page.served()).toBe(true);
      expect(page.reads()).toBe(2);
      expect(screen.getByText(/^Counted to block/)).toHaveTextContent(INBOX.toLowerCase());
    });

    it("takes a table with the same inbox and rows, in any hex case, as the same", () => {
      const c = proofConfig(ROWS(true));
      const lower = { inbox: { inbox: INBOX.toLowerCase() as Address, deployTx: DEPLOY_TX }, deployments: c.deployments.map((r) => ({ ...r, address: r.address.toLowerCase() })) };
      expect(sameProofConfig(c, structuredClone(c))).toBe(true);
      expect(sameProofConfig(c, lower)).toBe(true);
      expect(sameProofConfig(c, { ...c, inbox: null })).toBe(false);
      expect(sameProofConfig(proofConfig(ROWS(false)), proofConfig(ROWS(false)))).toBe(true);
      expect(sameProofConfig(c, { ...c, inbox: { inbox: INBOX, deployTx: null } })).toBe(false);
      expect(sameProofConfig(c, { ...c, deployments: c.deployments.map((r) => (r.contract === "MandateVault" ? { ...r, address: INBOX } : r)) })).toBe(false);
      expect(sameProofConfig(c, { ...c, deployments: c.deployments.slice(1) })).toBe(false);
    });
  });

  it("names a rate limit on the Verified Account read RATE_LIMITED, with its docs link and the status, and every other line stands", async () => {
    // Only the Verified Account read fails, with HTTP 429: the last call after the whole trace, so the likeliest to.
    const seen = newRpcLog();
    const client = createPublicClient({
      chain: base,
      transport: custom(
        {
          request: async ({ method, params }: { method: string; params?: unknown }) => {
            const args = (params as unknown[] | undefined) ?? [];
            if (method === "eth_call" && String((args[0] as { to?: string }).to).toLowerCase() === COINBASE_INDEXER.toLowerCase()) {
              throw new HttpRequestError({ url: "https://mainnet.base.org", status: 429, details: "Too Many Requests" });
            }
            try {
              return answer(CHAIN, seen, method, args);
            } catch (e) {
              if (e instanceof RpcError) throw Object.assign(new Error(e.message), { code: e.code });
              throw e;
            }
          },
        },
        { retryCount: 0 },
      ),
    }) as unknown as ProofClient;
    render(<ProofApp initial={proofConfig(ROWS(true))} deps={{ client, fetchConfig: never }} />);
    await waitFor(() => expect(document.querySelector("[data-proof-verified-error]")).not.toBeNull(), { timeout: 15_000 });
    const card = document.querySelector<HTMLElement>("[data-proof-verified-error]")!;
    expect(card).toHaveAttribute("data-rpc-error", "RATE_LIMITED");
    expect(within(card).getByRole("alert")).toHaveTextContent("The Verified Account column could not be read from Base.");
    expect(within(card).getByRole("link", { name: "What RATE_LIMITED means" })).toHaveAttribute("href", "/docs/help/troubleshooting#rate_limited");
    expect(card.querySelector("[data-rpc-upstream] bdi")).toHaveTextContent(/Status 429\./);
    expect(value("outside-briefs")).toBe("3");
    expect(value("verified")).not.toMatch(/^\d/);
  });

  it("says when the briefs cannot be read on the RPC error card, and shows a dash, never an endless ellipsis", async () => {
    render(<ProofApp initial={proofConfig(ROWS(true))} deps={{ client: proofChainClient(CHAIN, { fail: true }), fetchConfig: never }} />);
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("The briefs could not be read from Base."), { timeout: 15_000 });
    expect(document.querySelector("[data-proof-state]")).toHaveAttribute("data-proof-state", "error");
    // Every line, the Decision lines included, shows "—" to the eye and says "not read" to a screen reader.
    for (const dd of document.querySelectorAll<HTMLElement>('[data-testid^="proof-"]')) {
      expect(dd.querySelector('[aria-hidden="true"]')).toHaveTextContent(/^—$/);
      expect(dd.querySelector(".sr-only")).toHaveTextContent(/^not read$/);
      expect(dd).not.toHaveTextContent("…");
    }
    expect(value("outside-briefs")).toBe("—not read");
    for (const key of DECISION_LINES) expect(value(key)).toBe("—not read");
    expect(document.querySelector('[data-testid$="-split"]')).toBeNull();
    // Retry takes its own button away: the box of the counts, the same element in every state, takes focus.
    const box = document.querySelector<HTMLElement>("[data-proof-state]")!;
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(document.activeElement).toBe(box);
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("The briefs could not be read from Base."), { timeout: 15_000 });
    expect(document.querySelector("[data-proof-state]")).toBe(box);
    expect(document.activeElement).toBe(box);
  });
});
