import { render, waitFor, within } from "@testing-library/react";
import { keccak256, toBytes } from "viem";
import { describe, expect, it } from "vitest";
import type { LedgerDeps } from "@/components/ledger/useLedger";
import { Mandate } from "@/components/sections/Mandate";
import { VaultCard } from "@/components/sections/Vault";
import { RECORDED_VIEW, VaultDecisionsProvider, type VaultView } from "@/components/sections/VaultDecisions";
import { WeightCap } from "@/components/sections/WeightCap";
import { DECISION_PAGES } from "@/content/decision-pages";
import { FACTS } from "@/content/facts";
import deployments from "@/content/generated/deployments.json";
import snapshot from "@/content/generated/decisions-snapshot.json";
import { mandateRows } from "@/content/mandate";
import { MAINNET_DECISIONS } from "@/content/recorded-decisions";
import { CAP_BAR, CAP_CHANGE, LENDING_ROWS, RECORD_LINES, RULE_LINES, capChange, ruleLines } from "@/content/rulebook";
import { deploymentConfig } from "@/lib/chain/config";
import type { CachedLog } from "@/lib/chain/cache";
import { decodeVaultLogs, type VaultEvent } from "@/lib/chain/events";
import type { RationaleSource } from "@/lib/chain/rationale";
import { readFileSync } from "node:fs";
import txs from "./fixtures/decision-txs.json";
import { fakeLedgerClient, hash32, memoryStorage, type FakeChain } from "./helpers/fake-ledger";

// The rulebook (Night Hall amendment 1, section 4 L12, chart C5; story plan P1-4 and P1-7). Every figure is worked out
// here again from its committed source (the deployed mandate, the keyless reads, the agent's policy, the vault's logs
// in the snapshot and the Decisions' calldata), never copied from the page or the spec.

// Read by path: Vitest runs in web/.
const readRepo = (rel: string) => readFileSync(`../${rel}`, "utf8");
const m = FACTS.mandate.value;
const caps = txs.caps;
const pct = (bps: number) => `${bps / 100}%`;
const events = decodeVaultLogs(snapshot.logs as readonly CachedLog[]);
const section = () => render(<Mandate />).container.querySelector<HTMLElement>("#mandate")!;

describe("the rule lines", () => {
  it("say the story plan's rules in plain words, each value from its source and the cap from the live vault", () => {
    expect(RULE_LINES.map((r) => r.text)).toEqual([
      "Only three stocks: NVIDIA, Alphabet and Apple.",
      `At most $${m.perTradeCapUsd} a trade, $${m.dailyCapUsd} a day.`,
      `No buy may take one stock past ${pct(caps.after)} of the vault.`,
      "Only while NYSE (the New York Stock Exchange) is open.",
      `The official price must be under ${m.maxStalenessSec / 3600} hours old.`,
      `The trading price must be within ${pct(m.maxPremiumBps)} of the official price, averaged over ${m.twapWindowSec / 60} minutes.`,
      `Each swap must get back at least ${pct(10_000 - m.maxSlippageBps)} of what the official price says it is worth.`,
      `A ${m.multiplierCooldownSec / 3600}-hour pause after a stock split.`,
      "Bills are paid only to an approved address (today, the owner's).",
      `Any rule change waits ${FACTS.timelockHours.value} hours in public, even for the owner.`,
      "The owner can still pause the vault or take its money out at once.",
    ]);
    // The deployed values the sentences hold: $50 and $100, 25 h, 1%, 30 min, 98.5%, 24 h.
    expect(RULE_LINES[1]!.text).toBe("At most $50 a trade, $100 a day.");
    expect(RULE_LINES[4]!.text).toContain("under 25 hours");
    expect(RULE_LINES[6]!.text).toContain("at least 98.5%");
  });

  it("put every field of the sheet on the card: in a rule line, or in the folded lending rows", () => {
    const onCard = [...RULE_LINES.flatMap((r) => r.fields), ...LENDING_ROWS.map((r) => r.k)].sort();
    expect(onCard).toEqual(mandateRows(m).map((r) => r.k).sort());
    expect(LENDING_ROWS.map((r) => r.k)).toEqual(["minHealthFactor", "targetHealthFactor", "deriskWindow"]);
  });

  it("name only what the contract has", () => {
    const vault = readRepo("contracts/src/MandateVault.sol");
    for (const name of ["TIMELOCK", "allowedPayee", "function setPaused", "function withdraw", "tokenConfig"]) expect(vault).toContain(name);
    // The pause and the withdrawal are owner-only and wait for no timelock; the cap checks buys only.
    expect(vault).toMatch(/function setPaused\(bool p\) external onlyOwner/);
    expect(vault).toMatch(/function withdraw\(address token, uint256 amount\) external onlyOwner/);
    expect(vault).toMatch(/if \(isBuy && _weightAfterBuyBps\(/);
    // The swap floor: what the official price says the trade is worth, less maxSlippageBps.
    expect(vault).toMatch(/floorOut = expectedOut \* \(BPS - _mandate\.maxSlippageBps\) \/ BPS/);
  });

  it("refuse to say a sentence the values no longer make", () => {
    expect(() => ruleLines({ ...m, sessionMode: "FEED_24_5" })).toThrow(/NYSE/);
    expect(() => ruleLines({ ...m, maxStalenessSec: 5400 })).toThrow(/hours/);
    expect(() => ruleLines(m, caps.after, [...FACTS.basket.value, "MSFTc", "TSLAc", "SNDKc", "SPCXc", "AMZNc", "NFLXc", "METAc"])).toThrow();
  });

  it("hold the basket and the one approved payee to the vault's own logs", () => {
    const stocks = new Set(events.filter((e) => e.name === "TokenConfigApplied").map((e) => (e.name === "TokenConfigApplied" ? e.token.toLowerCase() : "")));
    expect([...stocks].sort()).toEqual([...caps.stocks].sort());
    const payees = events.filter((e): e is Extract<VaultEvent, { name: "PayeeApplied" }> => e.name === "PayeeApplied");
    expect(payees).toHaveLength(1);
    expect(payees[0]!.allowed).toBe(true);
    const bill = DECISION_PAGES.find((p) => p.log.bill)!.log.bill!;
    expect(payees[0]!.payee.toLowerCase()).toBe(bill.owner.toLowerCase());
  });

  it("render on one card, each followed by its names in grey, with no count of rules typed", () => {
    const s = section();
    expect(within(s).getByRole("heading", { level: 2 })).toHaveTextContent("The rulebook fits on one card.");
    // The rule lines, then the lending fold as the list's last item.
    const items = [...s.querySelectorAll("[data-rules] > li:not([data-lending-line])")];
    expect(items).toHaveLength(RULE_LINES.length);
    expect(s.querySelector("[data-rules] > li:last-child")).toHaveAttribute("data-lending-line");
    items.forEach((li, i) => {
      expect(li).toHaveTextContent(RULE_LINES[i]!.text);
      if (!RULE_LINES[i]!.fields.includes("maxWeightBps")) expect(li.querySelector("code")).toHaveTextContent(RULE_LINES[i]!.code);
    });
    expect(s.textContent).not.toMatch(/\b(?:\d+|seven|ten|eleven|twelve) rules\b/i);
    expect(within(s).getByText("The agent's wallet can only ask; it can't change the rules.")).toBeInTheDocument();
    // The lending rows sit in a fold that is closed by default.
    const fold = s.querySelector<HTMLDetailsElement>("details[data-lending]")!;
    expect(fold.open).toBe(false);
    expect(fold.querySelector("summary")).toHaveTextContent("Lending rules: built and tested on a copy of Base, not switched on.");
    expect(fold.querySelectorAll("dl > div")).toHaveLength(3);
  });

  it("carry the vault's mandateHash, its last MandateApplied in the snapshot", () => {
    const applied = keccak256(toBytes("MandateApplied(bytes32)"));
    const hash = snapshot.logs.filter((l) => l.topics[0] === applied).at(-1)!.topics[1]!;
    expect(section()).toHaveTextContent(`mandateHash ${hash.slice(0, 8)}…${hash.slice(-4)}`);
  });
});

describe("chart C5, the plan against the limit", () => {
  it("draws the plan from the agent's cash reserve, the wall at the live cap and Apple from Claude's words in Decision 8", () => {
    const policy = readRepo("agent/src/policy.ts");
    const reserve = Number(/cashReserveBps:\s*([\d_]+)/.exec(policy)![1]!.replaceAll("_", ""));
    const planBps = Math.floor((10_000 - reserve) / FACTS.basket.value.length);
    expect(CAP_BAR.planPct).toBe(Math.round(planBps / 10) / 10);
    expect(CAP_BAR.planPct).toBe(23.3);
    expect(CAP_BAR.capPct).toBe(caps.after / 100);
    const d8 = DECISION_PAGES.find((p) => p.n === 8)!;
    expect(d8.row.action).toBe("SELL");
    expect(d8.row.symbol).toBe("AAPLc");
    expect(d8.claude!.text).toContain(`AAPLc is the most overweight at ${CAP_BAR.apple.pct}%`);
    expect(CAP_BAR.apple).toEqual({ pct: 27.4, decision: 8 });
    // The plan sits under the wall, Apple past it: a stock can stand past the cap, as the cap checks buys only.
    expect(CAP_BAR.planPct).toBeLessThan(CAP_BAR.capPct);
    expect(CAP_BAR.apple.pct).toBeGreaterThan(CAP_BAR.capPct);
    expect(CAP_BAR.apple.pct).toBeLessThanOrEqual(CAP_BAR.max);
  });

  it("is a figure whose sentence names the chart, its marks placed by percent, with no 40% tick", () => {
    const fig = section().querySelector("figure[data-cap-bar]")!;
    const caption = fig.querySelector("figcaption")!;
    expect(caption).toHaveTextContent(`The agent aims for 23.3% per stock. The vault refuses any buy that would take a stock past ${pct(caps.after)}.`);
    const svg = fig.querySelector("svg")!;
    expect(svg).toHaveAttribute("role", "img");
    expect(svg).toHaveAttribute("aria-labelledby", caption.id);
    const left = (mark: string) => (fig.querySelector(`[data-cap-mark="${mark}"]`) as HTMLElement).style.left;
    expect(parseFloat(left("plan"))).toBeCloseTo((23.3 / 30) * 100, 6);
    expect(parseFloat(left("limit"))).toBeCloseTo((caps.after / 100 / 30) * 100, 6);
    expect(parseFloat(left("apple"))).toBeCloseTo((27.4 / 30) * 100, 6);
    expect([...fig.querySelectorAll("[data-cap-axis]")].map((a) => a.textContent)).toEqual(["0%", "10%", "20%", "30%"]);
    expect(fig.textContent).not.toContain(pct(caps.before));
    const key = fig.querySelector("[data-cap-key]")!;
    expect(key).toHaveTextContent("The agent's plan: 23.3% per stock");
    expect(key).toHaveTextContent(`Limit: no buy past ${pct(caps.after)}`);
    expect(key).toHaveTextContent("Apple before Decision 8, by price moves; Claude's own count: 27.4%");
    const note = fig.querySelector("[data-cap-note]")!;
    expect(note).toHaveTextContent("The plan: keep 30% in cash and split the rest evenly across NVIDIA, Alphabet and Apple.");
    expect(within(note as HTMLElement).getByRole("link", { name: "Decision 8" })).toHaveAttribute("href", "/ledger/8");
  });

  it("keeps the key's marks their own size beside a long label (a narrow phone squeezed Apple's ring to an oval)", () => {
    const marks = [...section().querySelectorAll("[data-cap-key] > li > i")];
    expect(marks).toHaveLength(3);
    for (const i of marks) expect(i.className).toMatch(/\bflex-none\b/);
  });

  it("draws the chart's marks with inline styles, so the stylesheet /ask and /ledger share carries none of them", () => {
    expect(readFileSync("app/globals.css", "utf8")).not.toMatch(/\.cb-/);
    const s = section();
    for (const mark of ["plan", "limit", "apple"]) {
      const el = s.querySelector<HTMLElement>(`[data-cap-mark="${mark}"]`)!;
      expect(el.style.position).toBe("absolute");
    }
  });
});

describe("the rulebook's wrapping", () => {
  it("never breaks a hyphenated compound (24-hour, per-stock) across lines", () => {
    const s = section();
    const words = [...RULE_LINES.map((l) => l.text), ...RECORD_LINES.map((l) => l.text)].flatMap((t) => t.match(/\S+-\S+/g) ?? []);
    expect(words.length).toBeGreaterThan(0);
    const kept = [...s.querySelectorAll(".whitespace-nowrap")].map((el) => el.textContent);
    for (const w of words) expect(kept).toContain(w);
  });
});

describe("what 'on the public record' means", () => {
  const queued = events.filter((e): e is Extract<VaultEvent, { name: "TokenConfigChangeQueued" }> => e.name === "TokenConfigChangeQueued");
  const applied = events.filter((e): e is Extract<VaultEvent, { name: "TokenConfigApplied" }> => e.name === "TokenConfigApplied");
  const capOf = (k: string) => Number(k.split("|").at(-1));

  it("reads the cap's change from the vault's logs: 3 queued at the live cap tie to 3 applied, after 3 at deploy at the default", () => {
    expect(queued.map((e) => capOf(e.configKey))).toEqual([caps.after, caps.after, caps.after]);
    expect(applied.map((e) => capOf(e.configKey))).toEqual([caps.before, caps.before, caps.before, caps.after, caps.after, caps.after]);
    for (const q of queued) {
      const a = applied.find((x) => x.blockNumber > q.blockNumber && x.token === q.token && x.configKey === q.configKey);
      expect(a, q.token).toBeDefined();
      expect(q.eta).toBeLessThanOrEqual(caps.blockTime);
    }
    expect(applied.at(-1)!.blockNumber).toBe(BigInt(caps.block));
    expect(CAP_CHANGE).toEqual({ fromBps: caps.before, toBps: caps.after, public: true });
  });

  it("drops 'that way' when a change did not come through the timelock", () => {
    const noQueue = events.filter((e) => e.name !== "TokenConfigChangeQueued");
    expect(capChange(noQueue).public).toBe(false);
    const late = events.map((e) => (e.name === "TokenConfigChangeQueued" ? { ...e, eta: caps.blockTime + 1 } : e));
    expect(capChange(late).public).toBe(false);
  });

  it("counts the fingerprints and the no's, and links to /proof", () => {
    const claude = DECISION_PAGES.filter((p) => p.claude !== null && p.sender === "agent");
    const refused = DECISION_PAGES.filter((p) => !p.row.allowed).length;
    expect(RECORD_LINES.map((l) => l.figure)).toEqual([`${claude.length} of ${claude.length}`, `${refused} of ${DECISION_PAGES.length}`, `${pct(caps.before)} → ${pct(caps.after)}`]);
    expect(RECORD_LINES.map((l) => l.text)).toEqual([
      `Nobody can edit it later, us included: ${claude.length} of ${claude.length} of Claude's reasons still match their stored fingerprint.`,
      `The no's are kept too: ${refused} of ${DECISION_PAGES.length}.`,
      `Even the owner waits ${FACTS.timelockHours.value} hours, in public, to change a rule: the per-stock cap went from ${pct(caps.before)} to ${pct(caps.after)} that way.`,
    ]);
    const band = section().querySelector<HTMLElement>("[data-record-band]")!;
    expect(within(band).getByRole("heading", { level: 3 })).toHaveTextContent("What “on the public record” means");
    expect(within(band).getByRole("link", { name: "Check it without trusting us" })).toHaveAttribute("href", "/proof");
    // The fourth line of story plan 2.6 is a rule line here; no sentence is said twice.
    expect(band).not.toHaveTextContent("The owner can still pause");
  });

  it("holds the funding the record shows: one Funded log, of 20,000,000 units (20 USDC)", () => {
    const funded = events.filter((e): e is Extract<VaultEvent, { name: "Funded" }> => e.name === "Funded");
    expect(funded.map((e) => e.amount)).toEqual([20_000_000n]);
  });
});

describe("the cap line's live read", () => {
  const view = (cap: number | null): VaultView => ({ ...RECORDED_VIEW, status: cap === null ? "recorded" : "live", cap });
  const row = (v: VaultView) => render(<WeightCap recorded={caps.after} view={v} />).container;

  it("is the live read's when it has one, under a live plate", () => {
    for (const bps of [caps.after, 3000]) {
      const c = row(view(bps));
      expect(c.querySelector("[data-weight-value]")).toHaveTextContent(`${pct(bps)} (${bps} bps)`);
      expect(c.querySelector("[data-weight-source]")).toHaveAttribute("data-plate", "live");
      expect(c.querySelector("[data-weight-source]")).toHaveTextContent(/^live$/);
    }
  });

  it("is the recorded one, said so, before a read lands and when it fails", () => {
    for (const v of [RECORDED_VIEW, view(null)]) {
      const c = row(v);
      expect(c.querySelector("[data-weight-value]")).toHaveTextContent(`${pct(caps.after)} (${caps.after} bps)`);
      expect(c.querySelector("[data-weight-source]")).toHaveAttribute("data-plate", "edition");
      expect(c.querySelector("[data-weight-source]")).toHaveTextContent(/^recorded$/);
    }
  });
});

describe("the landing's one read of the vault", () => {
  const RECORDED = MAINNET_DECISIONS.value;
  const newest = RECORDED.reduce((a, b) => (BigInt(a.blockNumber) > BigInt(b.blockNumber) ? a : b));
  const head = BigInt(newest.blockNumber) + 1_000n;
  const noRationales: RationaleSource = { name: "none", lookup: async () => new Map() };

  function deps(c: FakeChain): LedgerDeps {
    return {
      fetchDeployments: async () => ({ vault: deploymentConfig(deployments)!.vault, deployTx: hash32(42) }),
      client: fakeLedgerClient(c),
      endpoints: ["https://rpc.test"],
      rationaleSource: noRationales,
      storage: memoryStorage(),
      now: () => (newest.blockTime + 3600) * 1000,
    };
  }
  const chain = (maxWeightBps?: number): FakeChain => ({
    head,
    logs: RECORDED.map(({ blockNumber, logIndex, transactionHash, topics, data }) => ({ blockNumber, logIndex, transactionHash, topics: [...topics], data })),
    times: { ...Object.fromEntries(RECORDED.map((l) => [l.blockNumber, l.blockTime])), [String(head)]: newest.blockTime + 2000 },
    gas: Object.fromEntries(RECORDED.map((l) => [l.transactionHash, BigInt(l.gasUsed)])),
    deployTx: { hash: hash32(42), block: 61_698_517n },
    maxWeightBps,
  });
  const plate = (c: HTMLElement) => c.querySelector("#mandate [data-weight-source]");

  it("gives the rulebook's cap line the stocks' cap from the vault's tokenConfig once it lands", async () => {
    const { container } = render(
      <VaultDecisionsProvider deps={deps(chain(3000))}>
        <Mandate />
      </VaultDecisionsProvider>,
    );
    expect(plate(container)).toHaveTextContent(/^recorded$/);
    await waitFor(() => expect(plate(container)).toHaveTextContent(/^live$/), { timeout: 15_000 });
    expect(container.querySelector("#mandate [data-weight-value]")).toHaveTextContent("30% (3000 bps)");
  }, 40_000);

  it("keeps the recorded cap, said so, when the read lists no stock to read a cap from", async () => {
    const { container } = render(
      <VaultDecisionsProvider deps={deps(chain())}>
        <VaultCard />
        <Mandate />
      </VaultDecisionsProvider>,
    );
    await waitFor(() => expect(container.querySelector("[data-vault-card]")).toHaveAttribute("data-vault-card", "live"), { timeout: 15_000 });
    expect(plate(container)).toHaveTextContent(/^recorded$/);
    expect(container.querySelector("#mandate [data-weight-value]")).toHaveTextContent(`${pct(caps.after)} (${caps.after} bps)`);
  }, 40_000);
});
