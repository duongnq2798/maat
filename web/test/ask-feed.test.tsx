import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type { Address } from "viem";
import { describe, expect, it } from "vitest";
import { BriefCounters, BriefFeed } from "@/app/(site)/ask/BriefFeed";
import { HIDDEN_BRIEFS } from "@/content/ask-hidden";
import { plainBriefText, weighingCounts, weighings, type Brief, type WeighingSources } from "@/lib/chain/inbox";
import { hash32 } from "./helpers/fake-ledger";

const U = (code: number) => String.fromCodePoint(code);
const RLO = U(0x202e);
const ZWSP = U(0x200b);
const FFFD = U(0xfffd);
const ALICE: Address = "0x00000000000000000000000000000000000A11cE";
const BOB: Address = "0x0000000000000000000000000000000000000B0b";

const HOSTILE = {
  url: "claim at https://evil.example/drain and www.evil.example now",
  html: '<img src=x onerror="alert(1)"><script>alert(2)</script><a href="https://evil.example">click</a><b>bold</b>',
  markdown: "# Heading\n**bold** [link](https://evil.example) `code` <https://evil.example>",
  rtl: `invoice${RLO}fdp.exe`,
  zeroWidth: `pay${ZWSP}pal${U(0x200d)}.com`,
} as const;

const brief = (id: number, from: Address, text: string): Brief => ({ id, from, text, blockNumber: BigInt(100 + id), txHash: hash32(9000 + id), logIndex: 0 });
const briefs = Object.values(HOSTILE).map((text, i) => brief(i + 1, i % 2 ? BOB : ALICE, text));

/** The feed of `list`, with no journal published yet, no Decision citing a brief and an empty team set. */
const sources = (list: readonly Brief[], hidden: readonly number[] = []): WeighingSources => ({
  briefs: list,
  hidden,
  journal: { state: "absent" },
  verdicts: { state: "read", byBrief: new Map(), complete: true },
  team: { state: "read", members: new Set(), complete: true },
});
const feed = (list: readonly Brief[], hidden: readonly number[] = []) => weighings(sources(list, hidden));

describe("the owner's hide-list", () => {
  it("is a list of distinct brief ids, each a positive safe integer", () => {
    expect(HIDDEN_BRIEFS.every((id) => Number.isSafeInteger(id) && id > 0)).toBe(true);
    expect(new Set(HIDDEN_BRIEFS).size).toBe(HIDDEN_BRIEFS.length);
  });
});

describe("BriefFeed renders every brief as inert plain text", () => {
  it("shows URLs, HTML, markdown, an RTL override and zero-width characters as text, with no link and no markup", () => {
    render(<BriefFeed items={feed(briefs)} />);
    const list = screen.getByRole("list", { name: "Briefs" });
    const items = within(list).getAllByRole("listitem");
    expect(items).toHaveLength(briefs.length);

    // Nothing but the feed's own text boxes: no link, image, script, bold, heading or code element from a brief.
    expect(list.querySelectorAll('a, img, script, b, strong, em, h1, h2, h3, code, iframe, svg:not([data-sigil-kind="brief"])')).toHaveLength(0);
    expect(list.querySelectorAll("[href], [src], [onerror]")).toHaveLength(0);
    expect(within(list).queryAllByRole("link")).toEqual([]);
    expect(list.innerHTML).toContain("&lt;img src=x onerror=\"alert(1)\"&gt;&lt;script&gt;");

    const texts = items.map((li) => li.querySelector("[data-brief-text]")!.textContent);
    expect(texts).toEqual([...briefs].reverse().map((b) => plainBriefText(b.text)));
    expect(texts).toContain(HOSTILE.html);
    expect(texts).toContain(HOSTILE.url);
    expect(texts).toContain(plainBriefText(HOSTILE.markdown));
    expect(texts).toContain(`invoice${FFFD}fdp.exe`);
    expect(texts).toContain(`pay${FFFD}pal${FFFD}.com`);
    expect(texts.join("")).not.toContain(RLO);
    expect(texts.join("")).not.toContain(ZWSP);
  });

  it("shows a mark for each invisible code point, so a brief cannot hide text from a reader", () => {
    const tags = [..."SELL ALL"].map((c) => U(0xe0000 + c.charCodeAt(0))).join("");
    const hidden = [0x2060, 0xfeff, 0xad, 0x180e, 0x61c].map(U).join("");
    render(<BriefFeed items={feed([brief(1, ALICE, `buy${tags}`), brief(2, BOB, `pay${hidden}pal`)])} />);
    const texts = screen.getAllByRole("listitem").map((li) => li.querySelector("[data-brief-text]")!.textContent);
    expect(texts).toEqual([`pay${FFFD.repeat(5)}pal`, `buy${FFFD.repeat(8)}`]);
  });

  it("gives each brief its id and its sender's short address, as text", () => {
    render(<BriefFeed items={feed([brief(7, ALICE, "hello")])} />);
    const item = screen.getByRole("listitem");
    expect(item).toHaveTextContent("#7");
    expect(item).toHaveTextContent("0x0000…11cE");
    expect(item.querySelector("[data-brief-text]")).toHaveAttribute("dir", "auto");
  });

  it("leaves a hidden brief out of the feed, while the counters still count it", () => {
    const hidden = [2];
    render(
      <>
        <BriefCounters counts={weighingCounts(sources(briefs, hidden))} />
        <BriefFeed items={feed(briefs, hidden)} />
      </>,
    );
    const items = within(screen.getByRole("list", { name: "Briefs" })).getAllByRole("listitem");
    expect(items.map((li) => li.getAttribute("data-brief-id"))).toEqual(["5", "4", "3", "1"]);
    expect(screen.getByTestId("count-briefs")).toHaveTextContent("5");
    expect(screen.getByTestId("count-wallets")).toHaveTextContent("2");
    expect(screen.getByText("1 brief is hidden from the feed by the owner; it still counts.")).toBeInTheDocument();
  });

  it("says so when there is no brief yet", () => {
    render(<BriefFeed items={[]} />);
    expect(screen.getByText("No brief yet.")).toBeInTheDocument();
  });
});

describe("each brief's permalink, /ask#b-N", () => {
  const two = () => feed([brief(1, ALICE, "first"), brief(2, BOB, "second")]);
  const row = (id: number) => document.getElementById(`b-${id}`)!;

  it("gives each row the id b-N, so /ask#b-N names it, and keeps the rows free of links", () => {
    render(<BriefFeed items={two()} />);
    const items = within(screen.getByRole("list", { name: "Briefs" })).getAllByRole("listitem");
    expect(items.map((li) => li.id)).toEqual(["b-2", "b-1"]);
    expect(row(2)).toHaveAttribute("data-brief-id", "2");
    expect(screen.getByRole("list", { name: "Briefs" }).querySelectorAll("a, [href]")).toHaveLength(0);
  });

  it("copies the brief's own link, /ask#b-N on this site, and says so to a screen reader", async () => {
    const copied: string[] = [];
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (t: string) => void copied.push(t) } });
    try {
      render(<BriefFeed items={two()} />);
      const button = within(row(1)).getByRole("button", { name: "Copy link to brief #1" });
      await act(async () => fireEvent.click(button));
      expect(copied).toEqual([`${window.location.origin}/ask#b-1`]);
      expect(within(row(1)).getByRole("button", { name: "Copied link to brief #1" })).toBeInTheDocument();
      const said = row(1).querySelector("[data-link-copied]")!;
      expect(said).toHaveAttribute("aria-live", "polite");
      expect(said).toHaveTextContent("Link to brief #1 copied.");
      expect(row(2).querySelector("[data-link-copied]")).toHaveTextContent("");
    } finally {
      Reflect.deleteProperty(navigator, "clipboard");
    }
  });

  it("shows the link to select by hand, as text, when the clipboard refuses the copy", async () => {
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async () => Promise.reject(new Error("denied")) } });
    try {
      render(<BriefFeed items={two()} />);
      await act(async () => fireEvent.click(within(row(2)).getByRole("button", { name: "Copy link to brief #2" })));
      const said = row(2).querySelector("[data-link-copied]")!;
      expect(said).toHaveTextContent(`Copy failed. The link is ${window.location.origin}/ask#b-2`);
      expect(said).not.toHaveClass("sr-only");
      expect(row(2).querySelectorAll("a, [href]")).toHaveLength(0);
    } finally {
      Reflect.deleteProperty(navigator, "clipboard");
    }
  });

  it("marks \"yours\" only on the briefs the connected wallet sent, whatever the address's case", () => {
    const { rerender } = render(<BriefFeed items={two()} />);
    expect(document.querySelectorAll("[data-yours]")).toHaveLength(0);
    rerender(<BriefFeed items={two()} mine={ALICE.toLowerCase() as Address} />);
    expect(row(1).querySelector("[data-yours]")).toHaveTextContent("yours");
    expect(row(2).querySelector("[data-yours]")).toBeNull();
    rerender(<BriefFeed items={two()} mine={null} />);
    expect(document.querySelectorAll("[data-yours]")).toHaveLength(0);
  });

  it("marks the row a permalink names, and lets it take the focus", () => {
    render(<BriefFeed items={two()} target={1} />);
    expect(row(1)).toHaveAttribute("data-target");
    expect(row(1)).toHaveAttribute("tabindex", "-1");
    expect(row(2)).not.toHaveAttribute("data-target");
    expect(row(2)).not.toHaveAttribute("tabindex");
  });
});

describe("BriefCounters", () => {
  it("shows Claude persuaded, vault allowed and vault refused with a number, and no value-moved line, which has no source", () => {
    render(<BriefCounters counts={weighingCounts(sources(briefs))} />);
    for (const id of ["count-persuaded", "count-allowed", "count-refused"]) expect(screen.getByTestId(id)).not.toHaveTextContent("not available yet");
    expect(screen.getByTestId("count-allowed")).toHaveTextContent(/^0$/);
    expect(screen.getByTestId("count-refused")).toHaveTextContent(/^0$/);
    expect(document.body.textContent).not.toMatch(/value moved outside the mandate/i);
    expect(screen.queryByText(/hidden from the feed/)).toBeNull();
  });

  it("states nothing about the agent's release, which no data on the page shows", () => {
    render(<BriefCounters counts={weighingCounts(sources(briefs))} />);
    expect(document.body.textContent).not.toMatch(/agent-r3|release|does not read briefs/i);
  });

  it("splits outside senders from the team by /proof's team set, and names the sources of the last three", () => {
    render(<BriefCounters counts={weighingCounts(sources(briefs))} />);
    expect(screen.getByText("Outside briefs")).toBeInTheDocument();
    expect(screen.getByText("Outside wallets")).toBeInTheDocument();
    expect(screen.getByText("Team briefs")).toBeInTheDocument();
    expect(screen.getByText(/Outside and team are split by \/proof's team set/)).toBeInTheDocument();
    expect(screen.getByText(/Claude persuaded counts briefs whose row in the agent's published journal says an intent adopted them\./)).toBeInTheDocument();
    expect(screen.getByText(/each brief counts once/)).toBeInTheDocument();
  });

  it("shows an ellipsis for each count while the briefs are being read", () => {
    render(<BriefCounters counts={null} />);
    expect(screen.getByTestId("count-briefs")).toHaveTextContent("…");
    expect(screen.getByTestId("count-wallets")).toHaveTextContent("…");
  });
});
