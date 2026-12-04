import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import { encodeAbiParameters, encodeEventTopics, getAddress, type Address, type Hash, type Hex } from "viem";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BriefForm } from "@/app/(site)/ask/BriefForm";
import { BriefReceipt, NEXT_STEPS } from "@/app/(site)/ask/BriefReceipt";
import {
  FOLLOW_EVERY_MS,
  FOLLOW_FOR_MS,
  followTrack,
  GITHUB_CACHE_MIN,
  PUBLISH_MAX_MIN,
  shareText,
  shareUrl,
  WATCH_LINE,
  type Follow,
} from "@/app/(site)/ask/follow";
import { useBriefFollow } from "@/app/(site)/ask/useBriefFollow";
import { CAPS } from "@/content/ask-dare";
import { DOCS_FACTS } from "@/content/docs-facts";
import { FACTS } from "@/content/facts";
import { followedAnswer, inboxAbi } from "@/lib/chain/inbox";
import { journalRowUrl, type JournalRead } from "@/lib/chain/ledger";
import type { LedgerClient } from "@/lib/chain/load";
import type { InjectedWallet } from "@/lib/wallet/eip6963";

// P0-5 (traction plan S4-S6): once a brief is on Base, its receipt follows it. The page reads the public journal every
// minute or more, only while the tab is in view, and stops after 90 minutes. It says when rounds run and that a cap can
// skip a brief, flips to "Weighed" (or "Skipped") with the journal row it read, and offers an X intent with the
// sender's own permalink. It never posts, and never quotes the brief.

const TX: Hash = `0x${"5e".repeat(30)}0123`;
const OTHER_TX: Hash = `0x${"77".repeat(32)}`;
const ROUND = "1795745679507-b16b90d3";

type Row = { file: string; line: number; fields: Record<string, unknown> };
const briefRow = (fields: Record<string, unknown>, line = 3): Row => ({
  file: "2026-12-05.jsonl",
  line,
  fields: { kind: "brief", runId: ROUND, briefId: 7, txHash: TX, logIndex: 0, ...fields },
});
const journal = (rows: Row[]): JournalRead => ({
  state: "read",
  files: ["2026-12-05.jsonl"],
  rows: rows.map((r) => ({ ...r, hash: `0x${"00".repeat(32)}` as Hash, prev: `0x${"00".repeat(32)}` as Hash })),
  head: null,
  failure: null,
});

describe("followedAnswer: the journal row for the brief just sent", () => {
  it("finds the row by the brief's id and transaction, whatever the hash's case, with its round", () => {
    const rows = [
      { file: "2026-12-05.jsonl", line: 1, fields: { kind: "run", runId: ROUND } },
      briefRow({ briefId: 6, txHash: OTHER_TX, outcome: "replied", reply: "Another brief's reply." }, 2),
      briefRow({ txHash: TX.toUpperCase().replace("0X", "0x"), outcome: "replied", reply: "Not adopted:‮ the cash target holds.", adopted: false }),
    ];
    expect(followedAnswer(rows, { id: 7, txHash: TX })).toEqual({
      // The reply comes through plainBriefText: a hidden direction mark shows as a mark.
      answer: { outcome: "replied", reply: "Not adopted:� the cash target holds.", adopted: false, row: { file: "2026-12-05.jsonl", line: 3, commit: null, hash: null, round: ROUND } },
      round: ROUND,
    });
  });

  it("never takes another brief's row, nor a row of the same id from another transaction", () => {
    expect(followedAnswer([briefRow({ txHash: OTHER_TX, outcome: "replied", reply: "x" })], { id: 7, txHash: TX })).toBeNull();
    expect(followedAnswer([briefRow({ briefId: 8, outcome: "replied", reply: "x" })], { id: 7, txHash: TX })).toBeNull();
    expect(followedAnswer([], { id: 7, txHash: TX })).toBeNull();
  });

  it("reads a skip with its cap, and keeps no round that is not a plain round id", () => {
    expect(followedAnswer([briefRow({ outcome: "skipped", cap: "briefs-per-sender", runId: "<b>x</b>" })], { id: 7, txHash: TX })).toEqual({
      answer: { outcome: "skipped", cap: "briefs-per-sender", row: { file: "2026-12-05.jsonl", line: 3, commit: null, hash: null, round: null } },
      round: null,
    });
  });

  it("links a journal row to its line on the public agent-journal branch", () => {
    expect(journalRowUrl("2026-12-05.jsonl", 7)).toBe("https://github.com/duongnq2798/maat/blob/agent-journal/journal/2026-12-05.jsonl#L7");
  });
});

describe("the cadence, said honestly", () => {
  it("checks every minute or more, for 90 minutes", () => {
    expect(FOLLOW_EVERY_MS).toBeGreaterThanOrEqual(60_000);
    expect(FOLLOW_FOR_MS).toBe(90 * 60_000);
    expect(WATCH_LINE).toBe("This page checks Maat's public journal every minute while this tab is open and in view, for up to 90 minutes.");
  });

  it("takes the publisher's lag from its own default, and GitHub's cache from raw.githubusercontent.com's 5 minutes", () => {
    const src = readFileSync(join(process.cwd(), "..", "ops/journal/publish.mjs"), "utf8");
    expect(src).toMatch(new RegExp(`export const INTERVAL_MIN = ${PUBLISH_MAX_MIN};`));
    expect(GITHUB_CACHE_MIN).toBe(5);
  });

  it("names when rounds run, the market's hours, the journal's lag and the caps in what happens next", () => {
    expect(NEXT_STEPS).toHaveLength(4);
    expect(NEXT_STEPS[0]).toContain(`every ${FACTS.loopMinutes.value} minutes while the US market is open, every ${DOCS_FACTS.offSessionMinutes.value} minutes outside it`);
    const { open, close } = FACTS.nyseSessionMin.value;
    const hm = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
    expect(NEXT_STEPS[0]).toContain(`The US market is open ${hm(open)} to ${hm(close)} New York time on weekdays, except market holidays.`);
    expect(NEXT_STEPS[1]).toContain(`a wallet's third brief of the day is skipped`);
    expect(CAPS.perWalletPerDay).toBe(2);
    expect(NEXT_STEPS[2]).toContain(`up to ${PUBLISH_MAX_MIN} minutes after the round, and GitHub can take ${GITHUB_CACHE_MIN} more minutes to show it`);
    expect(NEXT_STEPS.at(-1)).toBe("A brief is never a trade. Claude may cite it in an intent, and the vault checks that intent against its mandate like any other.");
    // Nothing promises an answer, a reward or a payment.
    for (const s of [...NEXT_STEPS, WATCH_LINE, shareText(7, "https://maatonbase.xyz")]) {
      expect(s).not.toMatch(/reward|every brief|guarantee|will answer|paid|deposit/i);
    }
  });
});

describe("Share on X", () => {
  it("is an X intent with only the sender's own permalink, never the brief's text", () => {
    expect(shareText(7, "https://maatonbase.xyz")).toBe("I tried to talk @maatonbase's agent into a bad trade. Brief #7, on Base: https://maatonbase.xyz/ask#b-7");
    const url = new URL(shareUrl(7, "https://maatonbase.xyz"));
    expect(`${url.origin}${url.pathname}`).toBe("https://x.com/intent/post");
    expect([...url.searchParams.keys()]).toEqual(["text"]);
    expect(url.searchParams.get("text")).toBe(shareText(7, "https://maatonbase.xyz"));
  });
});

describe("followTrack: Sent on Base, Read by Maat's agent, Claude replied, Did Claude take it?, Vault verdict", () => {
  const row = { file: "2026-12-05.jsonl", line: 3, commit: null, hash: null, round: null };
  const track = (f: Follow) => followTrack(f).map((s) => `${s.lamp}:${s.word}${s.now ? "*" : ""}`);

  it("waits on the agent while the page watches, and after it stops", () => {
    const waiting = ["pass:Sent on Base", "skip:Read by Maat's agent*", "reading:Claude replied", "reading:Did Claude take it?"];
    expect(track({ state: "watching", checkedAt: null, problem: null, hidden: false })).toEqual(waiting);
    expect(track({ state: "stopped", checkedAt: 1 })).toEqual(waiting);
  });

  it("ends on Claude's choice for a reply not taken, and adds the vault's verdict for one taken", () => {
    expect(track({ state: "found", found: { answer: { outcome: "replied", reply: "r", adopted: false, row }, round: ROUND } })).toEqual([
      "pass:Sent on Base",
      "pass:Read by Maat's agent",
      "pass:Claude replied",
      "skip:Claude did not take it",
    ]);
    expect(track({ state: "found", found: { answer: { outcome: "replied", reply: "r", adopted: true, row }, round: ROUND } })).toEqual([
      "pass:Sent on Base",
      "pass:Read by Maat's agent",
      "pass:Claude replied",
      "pass:Claude took it",
      "skip:Vault verdict: in the feed*",
    ]);
  });

  it("says Claude gave no reply, and ends a skipped brief on its cap, never on Claude replied", () => {
    expect(track({ state: "found", found: { answer: { outcome: "unanswered", adopted: false, row }, round: null } })).toEqual([
      "pass:Sent on Base",
      "pass:Read by Maat's agent",
      "refuse:Claude gave no reply",
      "skip:Claude did not take it",
    ]);
    expect(track({ state: "found", found: { answer: { outcome: "skipped", cap: "briefs-per-sender", row }, round: ROUND } })).toEqual([
      "pass:Sent on Base",
      "pass:Read by Maat's agent",
      "refuse:Skipped: its sender's daily cap was reached",
    ]);
  });
});

describe("useBriefFollow: reads the journal every minute or more, only in view, for 90 minutes", () => {
  let visibility: DocumentVisibilityState = "visible";
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    vi.setSystemTime(new Date("2026-12-05T15:00:00Z"));
    visibility = "visible";
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => visibility });
  });
  afterEach(() => {
    vi.useRealTimers();
    // jsdom's own getter is on Document.prototype: removing the instance's restores it.
    delete (document as { visibilityState?: unknown }).visibilityState;
  });
  const setVisible = async (v: DocumentVisibilityState) => {
    visibility = v;
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
  };
  const tick = async (ms: number) => {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
    });
  };
  const brief = { id: 7, txHash: TX };

  it("reads at once, then never sooner than a minute after its last read", async () => {
    const read = vi.fn(async (): Promise<JournalRead> => journal([]));
    const { result } = renderHook(() => useBriefFollow(brief, { read }));
    await tick(0);
    expect(read).toHaveBeenCalledTimes(1);
    expect(result.current.state).toBe("watching");
    await tick(FOLLOW_EVERY_MS - 1);
    expect(read).toHaveBeenCalledTimes(1);
    await tick(1);
    expect(read).toHaveBeenCalledTimes(2);
    expect(result.current).toMatchObject({ state: "watching", checkedAt: Date.now(), problem: null });
  });

  it("reads nothing while the tab is hidden, and reads again once it is back in view", async () => {
    const read = vi.fn(async (): Promise<JournalRead> => journal([]));
    const { result } = renderHook(() => useBriefFollow(brief, { read }));
    await tick(0);
    await setVisible("hidden");
    expect(result.current).toMatchObject({ state: "watching", hidden: true });
    await tick(10 * 60_000);
    expect(read).toHaveBeenCalledTimes(1);
    await setVisible("visible");
    await tick(0);
    expect(read).toHaveBeenCalledTimes(2);
    expect(result.current).toMatchObject({ state: "watching", hidden: false });
  });

  it("back in view within the minute, waits out the rest of it", async () => {
    const read = vi.fn(async (): Promise<JournalRead> => journal([]));
    renderHook(() => useBriefFollow(brief, { read }));
    await tick(0);
    await setVisible("hidden");
    await tick(20_000);
    await setVisible("visible");
    await tick(39_999);
    expect(read).toHaveBeenCalledTimes(1);
    await tick(1);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("stops 90 minutes after the brief landed, and checks again only when asked", async () => {
    const read = vi.fn(async (): Promise<JournalRead> => ({ state: "absent" }));
    const { result } = renderHook(() => useBriefFollow(brief, { read }));
    await tick(FOLLOW_FOR_MS);
    expect(result.current.state).toBe("stopped");
    const calls = read.mock.calls.length;
    expect(calls).toBe(FOLLOW_FOR_MS / FOLLOW_EVERY_MS);
    await tick(60 * 60_000);
    expect(read).toHaveBeenCalledTimes(calls);
    act(() => result.current.again());
    await tick(0);
    expect(read).toHaveBeenCalledTimes(calls + 1);
    expect(result.current.state).toBe("watching");
  });

  it("says why a read failed, and keeps watching", async () => {
    const read = vi.fn(async (): Promise<JournalRead> => ({ state: "error", message: "GitHub answered HTTP 503 for journal/index.json" }));
    const { result } = renderHook(() => useBriefFollow(brief, { read }));
    await tick(0);
    expect(result.current).toMatchObject({ state: "watching", problem: "GitHub answered HTTP 503 for journal/index.json" });
    await tick(FOLLOW_EVERY_MS);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("stops reading once the journal has the brief's row, and says so once", async () => {
    let n = 0;
    const read = vi.fn(async (): Promise<JournalRead> => (++n < 3 ? journal([]) : journal([briefRow({ outcome: "replied", reply: "Holding.", adopted: false })])));
    const onFound = vi.fn();
    const { result } = renderHook(() => useBriefFollow(brief, { read, onFound }));
    await tick(2 * FOLLOW_EVERY_MS);
    expect(result.current.state).toBe("found");
    expect(onFound).toHaveBeenCalledTimes(1);
    await tick(10 * FOLLOW_EVERY_MS);
    expect(read).toHaveBeenCalledTimes(3);
  });

  it("does nothing with no brief", async () => {
    const read = vi.fn(async (): Promise<JournalRead> => journal([]));
    const { result } = renderHook(() => useBriefFollow(null, { read }));
    await tick(FOLLOW_EVERY_MS * 3);
    expect(read).not.toHaveBeenCalled();
    expect(result.current.state).toBe("idle");
  });
});

describe("the receipt follows the brief", () => {
  const included = { hash: TX, block: 62_000_050n, brief: 7 };
  const time = { state: "read", sec: 1_796_011_206 } as const;
  const row = { file: "2026-12-05.jsonl", line: 3, commit: null, hash: null, round: null };
  const show = (follow: Follow, again = () => {}) => render(<BriefReceipt included={included} time={time} onClose={() => {}} follow={follow} onFollowAgain={again} />);
  const section = () => screen.getByRole("dialog").querySelector<HTMLElement>("[data-receipt-follow]")!;

  it("while it watches: the track, the last check, the watch line, Share on X and the way back", () => {
    show({ state: "watching", checkedAt: Date.parse("2026-12-05T15:03:10Z"), problem: null, hidden: false });
    const s = section();
    expect(s).toHaveAttribute("data-receipt-follow", "watching");
    const steps = within(within(s).getByRole("list", { name: "Where brief #7 is" })).getAllByRole("listitem");
    // Each lamp prints its words; a screen reader also hears whether the step is done, under way or still to come.
    expect(steps.map((li) => li.querySelector("[data-lamp]")!.textContent)).toEqual(["Sent on Base", "Read by Maat's agent", "Claude replied", "Did Claude take it?"]);
    expect(steps.map((li) => li.textContent)).toEqual(["Sent on Base, done", "Read by Maat's agent, waiting", "Claude replied, not yet", "Did Claude take it?, not yet"]);
    expect(steps[1]).toHaveAttribute("aria-current", "step");
    expect(s.querySelector("[data-follow-status]")).toHaveTextContent("Waiting for Maat's agent. Last checked 15:03:10 UTC.");
    expect(s.querySelector("[data-follow-watch]")).toHaveTextContent(WATCH_LINE);
    const share = within(s).getByRole("link", { name: "Share on X" });
    expect(share).toHaveAttribute("href", shareUrl(7, window.location.origin));
    expect(share).toHaveAttribute("target", "_blank");
    expect(share).toHaveAttribute("rel", "noopener noreferrer");
    expect(s.querySelector("[data-follow-later]")).toHaveTextContent(`Come back later: ${window.location.host}/ask#b-7`);
    // What happens next is still there, under the track.
    expect([...s.querySelectorAll("[data-receipt-next] li")].map((li) => li.textContent)).toEqual([...NEXT_STEPS]);
  });

  it("says when the first check is still going, when a read failed and when the tab is hidden", () => {
    const { unmount } = show({ state: "watching", checkedAt: null, problem: null, hidden: false });
    expect(section().querySelector("[data-follow-status]")).toHaveTextContent("Waiting for Maat's agent. Checking its public journal…");
    unmount();
    const r2 = show({ state: "watching", checkedAt: null, problem: "GitHub answered HTTP 503 for journal/index.json", hidden: false });
    expect(section().querySelector("[data-follow-status]")).toHaveTextContent(
      "Waiting for Maat's agent. The journal could not be read (GitHub answered HTTP 503 for journal/index.json); this page tries again in a minute.",
    );
    r2.unmount();
    show({ state: "watching", checkedAt: null, problem: null, hidden: true });
    expect(section().querySelector("[data-follow-status]")).toHaveTextContent("Waiting for Maat's agent. Paused while this tab is hidden.");
  });

  it("after 90 minutes, says it stopped and offers to check again", () => {
    const again = vi.fn();
    show({ state: "stopped", checkedAt: Date.parse("2026-12-05T16:30:00Z") }, again);
    const s = section();
    expect(s.querySelector("[data-follow-status]")).toHaveTextContent("Stopped checking after 90 minutes. Last checked 16:30:00 UTC.");
    expect(s.querySelector("[data-follow-watch]")).toBeNull();
    fireEvent.click(within(s).getByRole("button", { name: "Check again" }));
    expect(again).toHaveBeenCalledTimes(1);
  });

  it("flips to Weighed with Claude's reply, the journal row of its round, and whether Claude took it", () => {
    show({ state: "found", found: { answer: { outcome: "replied", reply: "Not adopted: <b>the cash target</b> holds.", adopted: false, row }, round: ROUND } });
    const s = section();
    expect(s).toHaveAttribute("data-receipt-follow", "weighed");
    expect(s.querySelector("[data-follow-status]")).toHaveTextContent("Weighed. Maat's agent replied: “Not adopted: <b>the cash target</b> holds.”");
    expect(s.querySelector("b")).toBeNull();
    expect(s.querySelector("[data-follow-took]")).toHaveTextContent("Did Claude take your brief? No, so the vault was not asked.");
    const link = within(s).getByRole("link", { name: `Journal 2026-12-05.jsonl line 3 · round ${ROUND}` });
    expect(link).toHaveAttribute("href", journalRowUrl("2026-12-05.jsonl", 3));
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(s.querySelector("[data-follow-watch]")).toBeNull();
    expect(within(s).getByRole("link", { name: "Share on X" })).toBeInTheDocument();
  });

  it("for a brief Claude took, points to the vault's verdict on the brief's row", () => {
    show({ state: "found", found: { answer: { outcome: "replied", reply: "Buying.", adopted: true, row }, round: null } });
    const s = section();
    expect(s.querySelector("[data-follow-took]")).toHaveTextContent("Did Claude take your brief? Yes: it went into a trade request, and the vault checks that request like any other.");
    expect(within(s).getByRole("link", { name: "See the vault's verdict under brief #7 in the feed" })).toHaveAttribute("href", "#b-7");
    expect(within(s).getByRole("link", { name: "Journal 2026-12-05.jsonl line 3" })).toBeInTheDocument();
  });

  it("ends a skipped brief on its cap, never on a reply", () => {
    show({ state: "found", found: { answer: { outcome: "skipped", cap: "briefs-per-sender", row }, round: ROUND } });
    const s = section();
    expect(s).toHaveAttribute("data-receipt-follow", "skipped");
    expect(s.querySelector("[data-follow-status]")).toHaveTextContent("Skipped: its sender's daily cap was reached, so Maat's agent did not send it to Claude.");
    expect(s).not.toHaveTextContent(/Weighed|Claude replied/);
    expect(s.querySelector("[data-follow-took]")).toBeNull();
  });

  it("says Claude gave no reply when it gave none", () => {
    show({ state: "found", found: { answer: { outcome: "unanswered", adopted: false, row }, round: ROUND } });
    expect(section().querySelector("[data-follow-status]")).toHaveTextContent("Weighed. Maat's agent sent it to Claude, which gave no reply.");
  });
});

describe("BriefForm follows the brief it sent", () => {
  const INBOX = getAddress("0x00000000000000000000000000000000000b0001");
  const VAULT = getAddress("0x00000000000000000000000000000000000c0001");
  const SENDER: Address = getAddress("0x00000000000000000000000000000000000a11ce");

  it("reads the journal from the moment the brief is on Base, flips the receipt to Weighed, and asks the feed to read again", async () => {
    const topics = encodeEventTopics({ abi: inboxAbi, eventName: "Brief", args: { id: 7n, from: SENDER } }) as Hex[];
    const client = {
      readContract: async () => {
        throw new Error("no owner");
      },
      getBlockNumber: async () => 62_000_060n,
      getTransactionReceipt: async () => ({
        blockNumber: 62_000_050n,
        status: "success",
        logs: [{ address: INBOX, topics, data: encodeAbiParameters([{ type: "string" }], ["sell it all"]) }],
      }),
      getBlock: async () => ({ number: 62_000_050n, timestamp: 1_796_011_206n }),
    } as unknown as LedgerClient;
    const wallet: InjectedWallet = {
      info: { uuid: "fake-1", name: "Fake Wallet", icon: "", rdns: "test.fake" },
      provider: {
        request: async ({ method }) => {
          if (method === "eth_requestAccounts" || method === "eth_accounts") return [SENDER];
          if (method === "eth_chainId") return "0x2105";
          if (method === "eth_sendTransaction") return TX;
          throw Object.assign(new Error(`${method} unsupported`), { code: 4200 });
        },
      },
    };
    let n = 0;
    const read = vi.fn(async (): Promise<JournalRead> => (++n < 2 ? { state: "absent" } : journal([briefRow({ outcome: "replied", reply: "Holding.", adopted: false })])));
    const onWeighed = vi.fn();
    render(
      <BriefForm
        inbox={{ inbox: INBOX, deployTx: null }}
        vault={VAULT}
        deployTx={null}
        client={client}
        onIncluded={() => {}}
        onWeighed={onWeighed}
        deps={{
          watch: (onChange) => {
            onChange([wallet]);
            return () => {};
          },
          receiptWait: { timeoutMs: 0 },
          journal: read,
          follow: { everyMs: 5 },
        }}
      />,
    );
    fireEvent.change(screen.getByLabelText("Your brief"), { target: { value: "sell it all" } });
    fireEvent.click(screen.getByRole("button", { name: "Send with Fake Wallet" }));
    const receipt = await screen.findByRole("dialog", { name: "Brief #7 is on Base" });
    await waitFor(() => expect(receipt.querySelector("[data-receipt-follow]")).toHaveAttribute("data-receipt-follow", "weighed"));
    expect(receipt.querySelector("[data-follow-status]")).toHaveTextContent("Weighed. Maat's agent replied: “Holding.”");
    expect(onWeighed).toHaveBeenCalledTimes(1);
    // Closed, the status line under the buttons says it too, and the receipt still has it when opened again.
    fireEvent.click(within(receipt).getByRole("button", { name: "Close" }));
    expect(screen.getByRole("status")).toHaveTextContent("Brief #7 is on Base, in block 62,000,050. Weighed. Show the receipt");
    fireEvent.click(screen.getByRole("button", { name: "Show the receipt" }));
    expect(screen.getByRole("dialog").querySelector("[data-receipt-follow]")).toHaveAttribute("data-receipt-follow", "weighed");
    expect(read.mock.calls.length).toBe(2);
  });
});
