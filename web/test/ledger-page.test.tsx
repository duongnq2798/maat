import { fireEvent, render, screen, within } from "@testing-library/react";
import { keccak256, toBytes, type Hex } from "viem";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import LedgerPage from "@/app/(site)/ledger/page";
import { HowWeRead } from "@/components/ledger/HowWeRead";
import { REVERT_WHY } from "@/components/ledger/LatestDecision";
import { LedgerApp } from "@/components/ledger/LedgerApp";
import { RECORDED_NEWEST_BLOCK, RECORDED_ROWS } from "@/components/ledger/recorded";
import { BASE_CODES } from "@/components/ledger/StatusStrip";
import type { LedgerState } from "@/components/ledger/useLedger";
import { FACTS } from "@/content/facts";
import { mandateRows } from "@/content/mandate";
import { MAINNET_DECISIONS } from "@/content/recorded-decisions";
import { formatInt } from "@/content/format";
import { SCAN_FLOOR_BLOCK } from "@/lib/chain/config";
import { decisionIntent } from "@/lib/chain/ledger";
import { loadLedger, type LedgerSnapshot } from "@/lib/chain/load";
import { basescanRefusalNote } from "@/lib/live/basescan";
import type { Treasury } from "@/lib/chain/treasury";
import { decisionLog, FAKE_USDC, FAKE_VAULT, fakeLedgerClient, hash32, memoryStorage, NVDAC } from "./helpers/fake-ledger";

/** Text queries that skip what the page lays out invisible to hold a place (the strip's place, StripPlace). */
const SHOWN = { ignore: "script, style, [aria-hidden=true] *" } as const;

const hook = vi.hoisted(() => ({ state: { mode: "waiting" } as LedgerState, retry: vi.fn() }));
vi.mock("@/components/ledger/useLedger", () => ({ useLedger: () => ({ ...hook.state, retry: hook.retry }) }));

const DEPLOY = SCAN_FLOOR_BLOCK + 10_000n;
const HEAD = DEPLOY + 120_000n;
const T0 = 1_795_707_000; // Thu 26 Nov 2026 15:30 UTC
const VERIFIED_TEXT = "NVDAc is 12 points under target; buying $20 in session.";
const ok = <T,>(value: T) => ({ ok: true as const, value });
const NO = { ok: false as const };

const treasury: Treasury = {
  blockNumber: HEAD,
  timestamp: T0 + 7300,
  owner: "0x0000000000000000000000000000000000000001",
  executor: "0x0000000000000000000000000000000000000002",
  paused: false,
  mandate: {
    sessionMode: 0,
    maxPremiumBps: 100,
    maxSlippageBps: 100,
    maxStaleness: 3600,
    multiplierCooldown: 86_400,
    twapWindow: 1800,
    perTradeCapUsd: 60_000_000n,
    dailyCapUsd: 100_000_000n,
    calendar: "0x0000000000000000000000000000000000000c01",
    swapAdapter: "0x0000000000000000000000000000000000000c02",
    creditAdapter: "0x0000000000000000000000000000000000000c03",
    minHealthFactor: 1_500_000_000_000_000_000n,
    targetHealthFactor: 2_000_000_000_000_000_000n,
    deriskWindow: 28_800,
  },
  mandateHash: hash32(77),
  usdcAddress: FAKE_USDC,
  usdc: ok(30_000_000n),
  tokens: [
    {
      address: NVDAC,
      symbol: "NVDAc",
      decimals: ok(18),
      raw: ok(81_000_000_000_000_000n),
      ui: ok(81_043_570_000_000_000n),
      supplied: ok(0n),
      price8: ok(18_512_000_000n),
      feedAgeSec: ok(14),
      maxWeightBps: ok(4000),
      valueUsd6: ok(14_994_720n),
      weightBps: 3332,
    },
    {
      address: "0xb20000000000000000000000000000000000600D",
      symbol: "GOOGLc",
      decimals: ok(18),
      raw: ok(10n ** 17n),
      ui: ok(10n ** 17n),
      supplied: ok(0n),
      price8: NO,
      feedAgeSec: NO,
      maxWeightBps: ok(4000),
      valueUsd6: NO,
      weightBps: null,
    },
  ],
  credit: { debt: ok(5_000_000n), healthFactor: ok(2_400_000_000_000_000_000n) },
  equityUsd6: NO,
};

let snapshot: LedgerSnapshot;
beforeAll(async () => {
  const client = fakeLedgerClient({
    head: HEAD,
    logs: [
      decisionLog(1, DEPLOY + 5n, { rationaleHash: keccak256(toBytes(VERIFIED_TEXT)) }),
      decisionLog(2, DEPLOY + 60_000n, { reason: "MARKET_CLOSED", amount: 10_000_000n }),
      decisionLog(3, HEAD - 10n, { reason: "SIZE_LIMIT", amount: 90_000_000n }),
    ],
    times: { [String(DEPLOY + 5n)]: T0, [String(DEPLOY + 60_000n)]: T0 + 3600, [String(HEAD - 10n)]: T0 + 7200, [String(HEAD)]: T0 + 7300 },
    deployTx: { hash: hash32(42), block: DEPLOY },
  });
  const texts = new Map<Hex, string>([
    [hash32(1001), VERIFIED_TEXT],
    [hash32(1002), "This text was edited after the fact."],
  ]);
  const loaded = await loadLedger({
    client,
    vault: FAKE_VAULT,
    deployTx: hash32(42),
    storage: memoryStorage(),
    rationaleSource: { name: "test", lookup: async (ids) => new Map(ids.flatMap((id) => (texts.has(id) ? [[id, texts.get(id)!] as const] : []))) },
    now: () => (T0 + 7300) * 1000,
  });
  snapshot = {
    ...loaded,
    treasury,
    summary: { ...loaded.summary, pending: [{ kind: "mandate", changeHash: hash32(9), eta: T0 + 86_400, status: "waiting" }] },
  };
});

beforeEach(() => {
  hook.retry.mockReset();
});

/** The level of every heading in document order, so a test can say none skips a level on the way down. */
const headingLevels = (root: HTMLElement) => [...root.querySelectorAll("h1, h2, h3, h4, h5, h6")].map((h) => Number(h.tagName[1]));
const skipsALevel = (levels: number[]) => levels.some((l, i) => i > 0 && l > levels[i - 1]! + 1);

const mainnet = (): LedgerState => ({
  mode: "mainnet",
  snapshot,
  endpoints: ["https://base-rpc.publicnode.com", "https://mainnet.base.org"],
  loading: false,
  refreshError: null,
});

describe("/ledger as the build exports it", () => {
  it("connects instead of waiting, because the committed deployments table records the vault", () => {
    hook.state = { mode: "loading-config" };
    render(<LedgerPage />);
    expect(screen.getByText(/Connecting to Base/, SHOWN)).toBeInTheDocument();
    expect(screen.queryByText("Waiting for the mainnet deploy")).toBeNull();
  });
});

describe("/ledger while the deployments file has no vault", () => {
  beforeEach(() => {
    hook.state = { mode: "waiting" };
  });

  it("says it is waiting, and never calls anything live", () => {
    const { container } = render(<LedgerApp initial="waiting" />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Mainnet ledger");
    expect(screen.getByText("Waiting for the mainnet deploy")).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/\blive\b/i);
  });

  it("shows the configured mandate, labeled as configured", () => {
    render(<LedgerApp initial="waiting" />);
    const mandate = screen.getByRole("region", { name: "Mandate" });
    const row = within(mandate).getByText("Per-trade cap").closest("tr")!;
    expect(row).toHaveTextContent("$50");
    expect(within(mandate).getAllByText("configured").length).toBeGreaterThan(0);
  });

  it("shows every chart's empty state", () => {
    render(<LedgerApp initial="waiting" />);
    expect(screen.getByText("No decisions yet.")).toBeInTheDocument();
    expect(screen.getByText("No refusals yet.")).toBeInTheDocument();
  });

  it("renders the waiting view while the deployments file loads, so the static HTML matches the build", () => {
    hook.state = { mode: "loading-config" };
    render(<LedgerApp initial="waiting" />);
    expect(screen.getByText("Waiting for the mainnet deploy")).toBeInTheDocument();
  });

  it("says it is connecting when the build recorded a vault", () => {
    hook.state = { mode: "loading-config" };
    render(<LedgerApp initial="loading" />);
    expect(screen.getByText(/Connecting to Base/, SHOWN)).toBeInTheDocument();
  });

  it("keeps the fork ledger on the page, and the nav points back to the landing", () => {
    render(<LedgerPage />);
    expect(screen.getByRole("region", { name: "Decision ledger" })).toBeInTheDocument();
    const nav = screen.getByRole("navigation", { name: "Main" });
    expect(within(nav).getByRole("link", { name: "Maat home" })).toHaveAttribute("href", "/");
    // The bar's link and the phone menu's (components/sections/Nav.tsx); CSS shows one of the two at any width.
    const ledger = within(nav).getAllByRole("link", { name: "Ledger" });
    expect(ledger.map((a) => a.getAttribute("href"))).toEqual(["/ledger", "/ledger"]);
  });
});

describe("/ledger reading mainnet", () => {
  beforeEach(() => {
    hook.state = mainnet();
  });

  it("names the block it read and links the vault on Basescan", () => {
    const { container } = render(<LedgerApp initial="loading" />);
    expect(screen.getByText("Reading Base mainnet")).toBeInTheDocument();
    expect(container.querySelector("[data-ledger-strip] [data-strip-head]")).toHaveTextContent(`Head block ${formatInt(Number(HEAD))}`);
    expect(screen.getByRole("link", { name: /vault on Basescan/ })).toHaveAttribute("href", `https://basescan.org/address/${FAKE_VAULT}`);
  });

  it("lists every decision newest first, each linking its transaction", () => {
    render(<LedgerApp initial="loading" />);
    const items = within(screen.getByRole("list", { name: "Mainnet decisions" })).getAllByRole("listitem");
    expect(items).toHaveLength(3);
    expect(within(items[0]!).getByRole("link", { name: /Basescan/ })).toHaveAttribute("href", `https://basescan.org/tx/${hash32(3)}#eventlog`);
    expect(items[0]).toHaveTextContent("SIZE_LIMIT");
  });

  it("names each verdict in plain words, with the onchain code beside it", () => {
    render(<LedgerApp initial="loading" />);
    const items = within(screen.getByRole("list", { name: "Mainnet decisions" })).getAllByRole("listitem");
    expect(within(items[0]!).getByText("Refused · Over the size limit")).toBeInTheDocument();
    expect(within(items[0]!).getByText("SIZE_LIMIT", { selector: "code" })).toBeInTheDocument();
    expect(within(items[2]!).getByText("Allowed · All checks passed")).toBeInTheDocument();
    fireEvent.click(within(screen.getByRole("group", { name: /Refusals by reason/ })).getByRole("button", { name: /Market closed/ }));
    expect(screen.getByRole("button", { name: /Market closed\s*MARKET_CLOSED.*clear the reason filter/ })).toBeInTheDocument();
  });

  it("checks each rationale against its onchain hash", () => {
    render(<LedgerApp initial="loading" />);
    expect(screen.getByText("Hash verified")).toBeInTheDocument();
    expect(screen.getByText("Hash mismatch")).toBeInTheDocument();
    expect(screen.getByText("Rationale not exported yet")).toBeInTheDocument();
    expect(screen.getByText(VERIFIED_TEXT)).toBeInTheDocument();
  });

  it("does not call a rationale unexported while it is still being checked, or when the text could not be read", () => {
    hook.state = { ...mainnet(), snapshot: { ...snapshot, rationales: new Map(), rationaleState: "checking" }, loading: true } as LedgerState;
    const { unmount } = render(<LedgerApp initial="loading" />);
    expect(screen.getAllByText("Checking rationale…")).toHaveLength(3);
    expect(screen.queryByText("Rationale not exported yet")).toBeNull();
    unmount();

    hook.state = { ...mainnet(), snapshot: { ...snapshot, rationales: new Map(), rationaleState: "unavailable" } } as LedgerState;
    render(<LedgerApp initial="loading" />);
    expect(screen.getAllByText("Rationale text unavailable")).toHaveLength(3);
    expect(screen.queryByText("Rationale not exported yet")).toBeNull();
  });

  it("filters the timeline to the refusal reason picked in the chart", () => {
    render(<LedgerApp initial="loading" />);
    const list = () => within(screen.getByRole("list", { name: "Mainnet decisions" })).getAllByRole("listitem");
    const bar = within(screen.getByRole("group", { name: /Refusals by reason/ })).getByRole("button", { name: /MARKET_CLOSED/ });
    fireEvent.click(bar);
    expect(list()).toHaveLength(1);
    expect(list()[0]).toHaveTextContent("MARKET_CLOSED");
    fireEvent.click(bar);
    expect(list()).toHaveLength(3);
  });

  it("shows the quantity a holder sees, and 'unavailable' for a read that failed", () => {
    render(<LedgerApp initial="loading" />);
    const table = screen.getByRole("table", { name: "Treasury" });
    expect(within(table).getByText("NVDAc").closest("tr")).toHaveTextContent("0.081");
    expect(within(table).getByText("GOOGLc").closest("tr")).toHaveTextContent("unavailable");
    expect(screen.getByText("Net equity").parentElement).toHaveTextContent("unavailable");
  });

  it("flags a mandate value that differs from the configured default, and lists a pending change", () => {
    render(<LedgerApp initial="loading" />);
    const mandate = screen.getByRole("region", { name: "Mandate" });
    const row = within(mandate).getByText("Per-trade cap").closest("tr")!;
    expect(row).toHaveTextContent("$60");
    expect(row).toHaveTextContent("default $50");
    expect(within(mandate).getByText("Mandate change")).toBeInTheDocument();
  });

  it("says who sent the intents only as far as the chain shows it", () => {
    // The vault records the executor's address, not who runs it, and the owner can be the executor (as at the deploy).
    const { container, unmount } = render(<LedgerApp initial="loading" />);
    expect(screen.getByText(/Every intent sent to the vault/)).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/the agent sends|Executor \(the agent\)/);
    const who = screen.getByRole("heading", { name: "Who and what" }).parentElement!;
    expect(within(who).getByText("Executor")).toBeInTheDocument();
    expect(who).not.toHaveTextContent("same address as the owner");
    unmount();

    hook.state = { ...mainnet(), snapshot: { ...snapshot, treasury: { ...treasury, executor: treasury.owner } } } as LedgerState;
    render(<LedgerApp initial="loading" />);
    const same = screen.getByRole("heading", { name: "Who and what" }).parentElement!;
    expect(within(same).getByText("Executor · same address as the owner")).toBeInTheDocument();
  });

  it("does not name the agent's journal as the missing source of a rationale", () => {
    render(<LedgerApp initial="loading" />);
    const badge = screen.getByText("Rationale not exported yet");
    expect(badge.getAttribute("title")).not.toMatch(/agent/);
    expect(badge.getAttribute("title")).toMatch(/hash onchain still commits to its text/);
  });

  it("says the health factor is unavailable, not waiting for the deploy, when the treasury read failed", () => {
    hook.state = { ...mainnet(), snapshot: { ...snapshot, treasury: null, treasuryError: "multicall failed" } } as LedgerState;
    render(<LedgerApp initial="loading" />);
    expect(screen.queryByText(/once the vault is deployed/)).toBeNull();
    expect(screen.getByText("Health factor unavailable: the vault's balances could not be read.")).toBeInTheDocument();
  });

  it("draws the health factor from the credit adapter", () => {
    render(<LedgerApp initial="loading" />);
    expect(screen.getByRole("img", { name: /Health factor 2.40/ })).toBeInTheDocument();
  });

  it("holds the error card's place under the strip, invisible, so a failed read moves nothing under it", () => {
    const { container } = render(<LedgerApp initial="loading" />);
    const [sizer, shown] = [...container.querySelector("[data-strip-place]")!.children] as [HTMLElement, HTMLElement];
    expect(sizer).toHaveAttribute("aria-hidden", "true");
    expect(sizer).toHaveAttribute("inert");
    expect(sizer).toHaveAttribute("data-nosnippet");
    expect(sizer.style.visibility).toBe("hidden");
    expect(sizer.querySelector("[data-ledger-error], [data-ledger-strip], [role=alert], [role=status]")).toBeNull();
    expect([...sizer.querySelectorAll("[data-sizer-code]")].map((e) => e.getAttribute("data-sizer-code"))).toEqual([...BASE_CODES]);
    expect(sizer).not.toHaveTextContent("Connecting to Base…");
    expect(shown.querySelector("[data-ledger-strip]")).not.toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("reports a refresh that failed without dropping the data", () => {
    hook.state = { ...mainnet(), refreshError: "rpc down" } as LedgerState;
    render(<LedgerApp initial="loading" />);
    expect(screen.getByText(/rpc down/)).toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "Mainnet decisions" })).getAllByRole("listitem")).toHaveLength(3);
  });
});

describe("/ledger when Base cannot be read", () => {
  beforeEach(() => {
    hook.state = { mode: "error", message: `${FAKE_VAULT} has no contract on Base mainnet.`, vault: FAKE_VAULT };
  });

  it("shows the error, a retry and the vault's events on Basescan", () => {
    render(<LedgerApp initial="loading" />);
    expect(screen.getByText("Base could not be read.", SHOWN)).toBeInTheDocument();
    expect(screen.getByText(`${FAKE_VAULT} has no contract on Base mainnet.`)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(hook.retry).toHaveBeenCalledOnce();
    expect(screen.getByRole("link", { name: /events on Basescan/ })).toHaveAttribute("href", `https://basescan.org/address/${FAKE_VAULT}#events`);
  });

  it("lays the strip out under the card, invisible, never announced and never focused, so nothing under them moves", () => {
    const { container } = render(<LedgerApp initial="loading" />);
    const [sizer, shown] = [...container.querySelector("[data-strip-place]")!.children] as [HTMLElement, HTMLElement];
    expect(sizer).toHaveAttribute("aria-hidden", "true");
    expect(sizer).toHaveAttribute("inert");
    expect(sizer.style.visibility).toBe("hidden");
    expect(sizer).toHaveTextContent("Connecting to Base…");
    expect(sizer.querySelector("[data-ledger-strip], [data-ledger-error], [role=status], [role=alert]")).toBeNull();
    expect([...sizer.querySelectorAll("[data-sizer-code]")].map((e) => e.getAttribute("data-sizer-code"))).toEqual([...BASE_CODES]);
    expect(shown.querySelector("[data-ledger-error]")).toHaveTextContent("Base could not be read.");
    expect(screen.getAllByRole("alert")).toHaveLength(1);
  });

  it("shows the Decisions this build records, each marked as recorded, and never as read now", () => {
    const { container } = render(<LedgerApp initial="loading" />);
    const newest = formatInt(Math.max(...MAINNET_DECISIONS.value.map((l) => Number(l.blockNumber))));
    expect(formatInt(RECORDED_NEWEST_BLOCK)).toBe(newest);
    expect(container.querySelector("[data-ledger-error]")).toHaveTextContent(
      `Below are the Decisions this build recorded, up to block ${newest}, each marked as recorded.`,
    );
    const items = within(screen.getByRole("list", { name: "Mainnet decisions" })).getAllByRole("listitem");
    expect(items).toHaveLength(MAINNET_DECISIONS.value.length);
    for (const item of items) expect(within(item).getByText("Recorded")).toBeInTheDocument();
    expect(container.querySelector("[data-recorded]")).toHaveTextContent(`Recorded with this build, the newest in block ${newest} · not read from Base now`);
    // Newest first, each linking its own transaction, with the sender the record holds.
    const newestFirst = [...MAINNET_DECISIONS.value].reverse();
    items.forEach((item, i) =>
      expect(within(item).getByRole("link", { name: /Basescan/ })).toHaveAttribute("href", `https://basescan.org/tx/${newestFirst[i]!.transactionHash}#eventlog`),
    );
    expect(items.map((item) => item.querySelector("[data-sender-label]")?.getAttribute("data-sender-label"))).toEqual(newestFirst.map((l) => l.sender));
    const card = container.querySelector<HTMLElement>("[data-latest-decision]")!;
    expect(card).toHaveAttribute("data-latest-decision", "recorded");
    expect(card).toHaveTextContent("Newest recorded");
    expect(card).toHaveTextContent("As recorded, not read from Base now");
    // Its token named once: the newest recorded Decision is a sell, whose amount in the stock's units already names it.
    expect(card).toHaveTextContent(decisionIntent(RECORDED_ROWS[0]!));
    // Nothing claims a read of Base: no reading line, no calldata, no balances.
    expect(screen.queryByText(/Reading Base mainnet/)).toBeNull();
    expect(screen.queryByText("Reading the calldata…")).toBeNull();
    expect(screen.queryByRole("table", { name: "Treasury" })).toBeNull();
    expect(screen.getByText("Net equity").parentElement).toHaveTextContent("not read");
    const decisions = screen.getByText("Decisions", { selector: "dt" }).parentElement!;
    expect(decisions).toHaveTextContent(formatInt(MAINNET_DECISIONS.value.length));
    expect(decisions).toHaveTextContent("as recorded");
  });

  it("announces the failure, and after Retry puts focus on the strip that follows, which says it is connecting", () => {
    const { container, rerender } = render(<LedgerApp initial="loading" />);
    expect(screen.getByRole("alert")).toHaveTextContent("Base could not be read");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    hook.state = { mode: "loading-config" };
    rerender(<LedgerApp initial="loading" />);
    const strip = container.querySelector<HTMLElement>("[data-ledger-strip]")!;
    expect(document.activeElement).toBe(strip);
    expect(within(strip).getByRole("status")).toHaveTextContent("Connecting to Base…");
    hook.state = mainnet();
    rerender(<LedgerApp initial="loading" />);
    expect(within(strip).getByRole("status")).toHaveTextContent("Reading Base mainnet");
  });

  it("keeps focus through a Retry while Base is still down: on the strip while it connects, then on the new card", () => {
    const { container, rerender } = render(<LedgerApp initial="loading" />);
    const button = screen.getByRole("button", { name: "Retry" });
    button.focus();
    fireEvent.click(button);
    // The card is still there for one render after the press: it must not take the focus meant for what follows it.
    rerender(<LedgerApp initial="loading" />);
    hook.state = { mode: "loading-config" };
    rerender(<LedgerApp initial="loading" />);
    expect(document.activeElement).toBe(container.querySelector("[data-ledger-strip]"));
    hook.state = { mode: "error", message: "HTTP request failed. Status 503.", code: "RPC_ERROR", vault: FAKE_VAULT };
    rerender(<LedgerApp initial="loading" />);
    const card = container.querySelector<HTMLElement>("[data-ledger-error]")!;
    expect(card).not.toBeNull();
    expect(document.activeElement).toBe(card);
    // Settled: a later re-render moves nothing.
    screen.getByRole("link", { name: /events on Basescan/ }).focus();
    rerender(<LedgerApp initial="loading" />);
    expect(document.activeElement).toHaveAttribute("href", `https://basescan.org/address/${FAKE_VAULT}#events`);
  });

  it("never draws the deploy's defaults as the mandate: each value says not read, and its default says it is one", () => {
    render(<LedgerApp initial="loading" />);
    const table = screen.getByRole("table", { name: "The mandate onchain: not read" });
    const defaults = mandateRows(FACTS.mandate.value);
    const cells = within(table).getAllByRole("cell");
    expect(cells).toHaveLength(defaults.length);
    cells.forEach((td, i) => expect(td.textContent).toBe(`not read default ${defaults[i]!.v}`));
    const mandate = screen.getByRole("region", { name: "Mandate" });
    expect(within(mandate).queryByText("configured")).toBeNull();
    expect(mandate).toHaveTextContent("Each default is from MaatConfig.sol, not read from Base now.");
  });
});

describe("/ledger before Base answers, as the static HTML draws it", () => {
  beforeEach(() => {
    hook.state = { mode: "loading-config" };
  });

  it("draws every block in its final place, each value a placeholder, and claims no read", () => {
    const { container } = render(<LedgerApp initial="loading" />);
    expect(container.querySelector("[data-ledger-strip]")).toHaveAttribute("data-ledger-strip", "connecting");
    expect(container.querySelector("[data-latest-placeholder]")).not.toBeNull();
    expect(container.querySelector("[data-latest-decision]")).toBeNull();
    // The four tiles and each mandate value.
    expect(screen.getAllByText("not read yet")).toHaveLength(4 + mandateRows(FACTS.mandate.value).length);
    expect(container.querySelectorAll("[data-chart-reading]")).toHaveLength(4);
    expect(container.querySelector("[data-treasury-placeholder]")).not.toBeNull();
    expect(container.querySelectorAll("[data-pending-row]")).toHaveLength(MAINNET_DECISIONS.value.length);
    // Placeholders are no text: nothing they draw is read out, and no number is claimed.
    for (const el of container.querySelectorAll("[data-shim], [data-latest-placeholder], [data-pending-row], [data-treasury-placeholder]")) {
      expect(el.closest('[aria-hidden="true"]')).not.toBeNull();
    }
    expect(screen.queryByText(/Reading Base mainnet/)).toBeNull();
    expect(screen.queryByText("No decisions yet.")).toBeNull();
    expect(screen.queryByText("The vault has recorded no decision yet.")).toBeNull();
    expect(container).toHaveTextContent("Shown once Base is read.");
  });

  it("holds each mandate value's place with no number in it, and never calls a default the mandate", () => {
    render(<LedgerApp initial="loading" />);
    const table = screen.getByRole("table", { name: "The mandate onchain" });
    const cells = within(table).getAllByRole("cell");
    expect(cells).toHaveLength(mandateRows(FACTS.mandate.value).length);
    for (const td of cells) {
      expect(td).toHaveTextContent("not read yet");
      expect(td.textContent).not.toMatch(/\d/);
      expect(td.querySelector("[data-shim]")?.closest('[aria-hidden="true"]')).not.toBeNull();
    }
    expect(within(screen.getByRole("region", { name: "Mandate" })).queryByText("configured")).toBeNull();
  });

  it("keeps the heading order in every state: the charts' titles sit under a Summary heading", () => {
    for (const s of [{ mode: "loading-config" }, mainnet(), { mode: "error", message: "down" }, { mode: "waiting" }] as LedgerState[]) {
      hook.state = s;
      const { container, unmount } = render(<LedgerApp initial={s.mode === "waiting" ? "waiting" : "loading"} />);
      const levels = headingLevels(container);
      expect(levels.slice(0, 2)).toEqual([1, 2]);
      expect(skipsALevel(levels)).toBe(false);
      expect(screen.getByRole("heading", { level: 2, name: "Summary" })).toBeInTheDocument();
      unmount();
    }
  });
});

describe("the fork run's ledger", () => {
  // Spec 2026-11-27, landing "explain in 10 seconds", section 3: the fork ledger leaves the landing (test/page.test.tsx)
  // and stays here, under the mainnet ledger, with the fork badge every fork number carries.
  it("is on /ledger, under the mainnet ledger, badged as the fork test of 5-7 Nov", () => {
    render(<LedgerPage />);
    const fork = document.getElementById("fork")!;
    expect(within(fork).getByRole("heading", { level: 2 })).toHaveTextContent("The fork run");
    expect(fork.querySelector('[data-badge="fork"]')).toHaveTextContent("fork · 5-7 Nov");
    expect(within(fork).getByRole("region", { name: "Decision ledger" })).toBeInTheDocument();
  });
});

describe("how the page reads Base", () => {
  it("names the RPCs the page tries, NEXT_PUBLIC_BASE_RPC_URL first, and does not claim a single multicall", () => {
    vi.stubEnv("NEXT_PUBLIC_BASE_RPC_URL", "https://rpc.example/some-key");
    try {
      const { container } = render(<HowWeRead />);
      expect(container).toHaveTextContent("rpc.example, falling back to base-rpc.publicnode.com, falling back to mainnet.base.org");
      expect(container.textContent).not.toMatch(/one multicall/);
      expect(container.textContent).not.toContain("some-key");
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("says a blob's text is read from the transaction, and a Decision with no blob gets its text from the export", () => {
    // Both Decisions on the recorded vault were sent from the owner's address with no blob (spec §1).
    const { container } = render(<HowWeRead />);
    expect(container.textContent).not.toMatch(/agent's journal export/);
    expect(container).toHaveTextContent("When a Decision's calldata carries a maat:v1 blob, the text is in the transaction itself");
    expect(container).toHaveTextContent("A Decision with no blob gets its text from /data/rationales.json, which the operator exports, and the page hashes that text the same way.");
    expect(screen.getByRole("link", { name: "blob spec" })).toHaveAttribute(
      "href",
      "https://github.com/duongnq2798/maat/blob/main/docs/superpowers/specs/2026-11-25-maat-v1-rationale-blob-design.md",
    );
  });

  it("says where the sender label, the Builder Code and the rounds come from", () => {
    const { container } = render(<HowWeRead />);
    expect(container).toHaveTextContent("The sender label compares the transaction's sender with the vault's owner.");
    expect(container).toHaveTextContent("compared with the code on the vault's first Decision, which the owner sent by hand.");
    expect(container).toHaveTextContent("The Rounds tab reads the agent's journal from the repository's public agent-journal branch through raw.githubusercontent.com");
  });
});

describe("/ledger's latest Decision, near the top", () => {
  it("shows the newest Decision above the tiles, with its Basescan Logs tab, why Basescan says Success, and a jump to the list", () => {
    hook.state = mainnet();
    const { container } = render(<LedgerApp initial="loading" />);
    const card = container.querySelector<HTMLElement>("[data-latest-decision]")!;
    expect(card).toHaveAttribute("data-latest-decision", "read");
    expect(card).toHaveTextContent("Latest Decision");
    expect(card).toHaveTextContent(`Read from Base at block ${formatInt(Number(HEAD))}`);
    expect(card).toHaveTextContent("BUY · NVDAc · $90.00");
    expect(card).toHaveTextContent("Refused · Over the size limit");
    expect(within(card).getByRole("link", { name: /Basescan/ })).toHaveAttribute("href", `https://basescan.org/tx/${hash32(3)}#eventlog`);
    // One line says why: the Basescan line every refusal carries, then why the vault does not revert (X4). Never a second note.
    const note = card.querySelector<HTMLElement>("[data-latest-basescan-note]")!;
    expect(note.textContent).toBe(
      "Basescan says 'Success' even though the answer was no: the vault wrote its refusal down on purpose instead of cancelling the transaction (allowed=false, reason 11 = SIZE_LIMIT). Cancelling it would leave no Decision log.",
    );
    expect(note.textContent).toBe(`${basescanRefusalNote("SIZE_LIMIT")} ${REVERT_WHY}`);
    expect(card.querySelectorAll("[data-latest-basescan-note]")).toHaveLength(1);
    // The added sentence starts its own line, so the line above wraps as it did before (a font swap moves nothing more).
    expect(note.querySelectorAll("br")).toHaveLength(1);
    expect(note.lastChild!.textContent).toBe(REVERT_WHY);
    expect(card.textContent!.split("Basescan says 'Success'")).toHaveLength(2);
    const jump = within(card).getByRole("link", { name: /All 3 Decisions/ });
    expect(jump).toHaveAttribute("href", "#decisions");
    const list = container.querySelector("#decisions")!;
    expect(within(list as HTMLElement).getByRole("heading", { name: "Decisions and rounds" })).toBeInTheDocument();
    // On the first screen: before the tiles, the charts and the treasury.
    expect(card.compareDocumentPosition(screen.getByRole("heading", { name: "Treasury" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(card.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("says it is still reading newer blocks while the scan has not reached the head", () => {
    hook.state = { ...mainnet(), loading: true, snapshot: { ...snapshot, scan: { ...snapshot.scan, done: false } } } as LedgerState;
    const { container } = render(<LedgerApp initial="loading" />);
    expect(container.querySelector("[data-latest-decision]")).toHaveAttribute("data-latest-decision", "reading");
    expect(container.querySelector("[data-latest-decision]")).toHaveTextContent("Read from Base, reading newer blocks…");
  });

  it("holds the per-day chart's place, and never says no decisions, while the first read has not read the block times", () => {
    // The first read lists the Decisions before it reads their block times (lib/chain/load.ts), and the per-day counts
    // leave out a Decision with no block time.
    const timeless = snapshot.decisions.map((d) => ({ ...d, timestamp: null, timeLabel: `block ${d.blockNumber}`, etDay: null }));
    const partial = { ...snapshot, decisions: timeless, txState: "checking" as const, summary: { ...snapshot.summary, perDay: [] } };
    hook.state = { ...mainnet(), loading: true, snapshot: partial } as LedgerState;
    const { container, unmount } = render(<LedgerApp initial="loading" />);
    const chart = () => screen.getByRole("heading", { name: "Decisions per day" }).closest("figure")!;
    expect(chart().querySelector("[data-chart-reading]")).not.toBeNull();
    expect(chart()).not.toHaveTextContent("No decisions yet.");
    // The card's link sits at the end of its line, so the time turning from "block N" into a clock moves nothing.
    expect(container.querySelector("[data-latest-decision]")).toHaveTextContent(`block ${timeless[0]!.blockNumber}`);
    unmount();

    hook.state = mainnet();
    render(<LedgerApp initial="loading" />);
    expect(chart().querySelector("[data-chart-reading]")).toBeNull();
  });

  it("shows the committed snapshot's Decisions at once, labelled as confirming, while Base is read", () => {
    hook.state = { mode: "loading-config", preview: { block: HEAD - 5n, decisions: [...snapshot.decisions] } };
    const { container } = render(<LedgerApp initial="loading" />);
    expect(screen.getByText("Connecting to Base…", SHOWN)).toBeInTheDocument();
    const card = container.querySelector<HTMLElement>("[data-latest-decision]")!;
    expect(card).toHaveAttribute("data-latest-decision", "confirming");
    expect(card).toHaveTextContent("Committed snapshot, confirming on Base…");
    expect(card).toHaveTextContent("BUY · NVDAc · $90.00");
    const list = container.querySelector<HTMLElement>("#decisions")!;
    expect(within(list).getByRole("heading", { name: "Decisions and rounds" })).toBeInTheDocument();
    expect(list.querySelector("[data-confirming]")).toHaveTextContent(`From the committed snapshot of block ${formatInt(Number(HEAD - 5n))} · confirming on Base…`);
    const items = within(within(list).getByRole("list", { name: "Mainnet decisions" })).getAllByRole("listitem");
    expect(items).toHaveLength(3);
    // No reading of Base is claimed: the calldata and the rationale are still to be read.
    expect(items[0]).toHaveTextContent("Reading the calldata…");
    expect(screen.queryByText(/Reading Base mainnet/)).toBeNull();
  });
});
