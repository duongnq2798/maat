import { readFileSync } from "node:fs";
import { join } from "node:path";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import DecisionPageView from "@/app/(site)/ledger/[n]/page";
import LedgerPage from "@/app/(site)/ledger/page";
import { DecisionTimeline } from "@/components/ledger/DecisionTimeline";
import { DecisionBand, RecordBand, timelineMarks } from "@/components/ledger/HallBand";
import { isoOfDay, localTime } from "@/content/calendar";
import { DECISION_PAGES, decisionHeading } from "@/content/decision-pages";
import { formatInt } from "@/content/format";
import { senderKind } from "@/content/weighbook";
import { decisionIntent } from "@/lib/chain/ledger";
import { verdictText } from "@/lib/docs/fork-evals-table";
import { BAND_LEGEND, decisionBand, RECORD_BAND_DAYS } from "@/lib/sigil/band";
import { RECORDED_SIGILS, SENDER_PHRASE } from "@/lib/sigil/record";
import { TILE_SENDER, WALL_LEAD } from "@/lib/sigil/wall";
import { RECORD_LEAD } from "@/content/record";

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

// The hall bands of the light pages (spec 2026-12-03, the Night Hall, section 5; amendment 1, section 1.2): a night
// strip on /ledger/<n> with that Decision's mark, and one on /ledger with every recorded mark, each a link to its page.

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

describe("the band's words come from the record, never typed", () => {
  it.each(DECISION_PAGES.map((p) => p.n))("Decision %i's band says where it sits, its verdict in the grammar and who sent it", (n) => {
    const p = DECISION_PAGES[n - 1]!;
    const band = decisionBand(p);
    expect(band.recorded).toBe(`Recorded Decision\u00a0${formatInt(n)}\u00a0of\u00a0${formatInt(DECISION_PAGES.length)}`);
    const kind = !p.row.allowed ? "refused" : p.bill !== null ? "bill" : "allowed";
    expect(band.sigil.kind).toBe(kind);
    const grammar = kind === "bill" ? verdictText("OK").replace(/^Allowed/, "Paid") : verdictText(p.row.reason);
    expect(`${band.verdict.word} · ${band.verdict.reason} ${band.verdict.code}`).toBe(grammar);
    expect(band.sender).toBe(capital(SENDER_PHRASE[senderKind(p)]));
    // A compute bill is paid, never allowed: it is no trade.
    if (kind === "bill") expect(band.verdict.word).toBe("Paid");
    // Claude is never the sender of an owner's Decision, a probe or the bill.
    if (senderKind(p) !== "claude") expect(band.sender).not.toMatch(/Claude/);
  });

  it("groups every recorded Decision once, in order, under the New York day its block was made", () => {
    const marks = RECORD_BAND_DAYS.flatMap((d) => d.marks);
    expect(marks.map((m) => m.n)).toEqual(DECISION_PAGES.map((p) => p.n));
    for (const day of RECORD_BAND_DAYS) {
      for (const m of day.marks) {
        const p = DECISION_PAGES[m.n - 1]!;
        expect(isoOfDay(localTime(Number(p.log.blockTime)).etDay)).toBe(day.iso);
        expect(m.href).toBe(`/ledger/${m.n}`);
        expect(m.name).toBe(RECORDED_SIGILS[m.n - 1]!.name);
      }
    }
    // Days are distinct and oldest first.
    expect(new Set(RECORD_BAND_DAYS.map((d) => d.iso)).size).toBe(RECORD_BAND_DAYS.length);
    expect([...RECORD_BAND_DAYS.map((d) => d.iso)].sort()).toEqual(RECORD_BAND_DAYS.map((d) => d.iso));
    expect(RECORD_BAND_DAYS[0]!.label).toMatch(/^(Sun|Mon|Tue|Wed|Thu|Fri|Sat) \d{1,2} [A-Z][a-z]{2}$/);
  });
});

describe("Decision n's band, on /ledger/<n>", () => {
  it.each(DECISION_PAGES.map((p) => p.n))("Decision %i: a night band with its 160 px mark and its words, the mark hidden from assistive technology", (n) => {
    const p = DECISION_PAGES[n - 1]!;
    const band = decisionBand(p);
    const { container } = render(<DecisionBand page={p} />);
    const section = container.querySelector("[data-hall-band='decision']")!;
    expect(section).toHaveAttribute("data-world", "night");
    const mark = section.querySelector("svg[data-sigil-kind]")!;
    expect(mark).toHaveAttribute("aria-hidden", "true");
    expect(mark).toHaveAttribute("data-sigil-kind", band.sigil.kind);
    // The full grammar: drawn at 160 px, so its ticks and runes are there.
    expect(mark).toHaveAttribute("width", "160");
    expect(mark.querySelector("[data-part='runes']")).not.toBeNull();
    expect(section.querySelector("[data-band-recorded]")!.textContent).toBe(band.recorded);
    expect(section.querySelector("[data-band-verdict]")).toHaveTextContent(`${band.verdict.word} · ${band.verdict.reason}`);
    expect(section.querySelector("[data-band-code]")).toHaveTextContent(band.verdict.code);
    expect(section.querySelector("[data-band-sender]")).toHaveTextContent(band.sender);
    // A narrow column never starts a line with the middle dot: it is held to the verdict's word.
    const word = section.querySelector("[data-band-verdict] [data-band-word]")!;
    expect(word.textContent).toBe(`${band.verdict.word} ·`);
    expect(word).toHaveClass("whitespace-nowrap");
    expect(section.querySelector("[data-band-verdict] [data-band-reason]")).toHaveClass("inline-block");
    expect(section.querySelector("[data-band-reason]")!.textContent).toBe(band.verdict.reason);
    // The code breaks only after an underscore, never before its closing bracket.
    expect(section.querySelectorAll("[data-band-code] wbr")).toHaveLength(band.verdict.code.split("_").length - 1);
    expect(section.querySelector("[data-band-code]")).not.toHaveStyle({ overflowWrap: "anywhere" });
    // Its words are not a heading: the page's h1 stays the first heading, and the band names itself.
    expect(section.querySelector("h1, h2, h3")).toBeNull();
    expect(section).toHaveAccessibleName(`Decision ${n}'s mark`);
    // Its glow is the verdict's lamp: the record is past, so the band may say it; a bill is never blue.
    const glow = section.querySelector("[data-band-glow]")!;
    expect(glow.getAttribute("data-kind")).toBe(band.sigil.kind);
    // No link: the mark is this page's own.
    expect(section.querySelector("a")).toBeNull();
  });

  it("stands first in the page's main, above its header, h1 and facts, which follow unchanged", async () => {
    const p = DECISION_PAGES[2]!;
    const { container } = render(await DecisionPageView({ params: Promise.resolve({ n: String(p.n) }) }));
    const main = container.querySelector("main")!;
    expect(main.firstElementChild).toHaveAttribute("data-hall-band", "decision");
    expect(main.querySelectorAll("[data-world='night']")).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(decisionHeading(p));
    // The band comes before the header in reading order.
    const band = main.querySelector("[data-hall-band]")!;
    const header = main.querySelector("article header")!;
    expect(band.compareDocumentPosition(header) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe("the record's band, on /ledger", () => {
  it("holds every recorded mark as a link to its page, named as a mark that shows no verdict words, under its day", () => {
    const { container } = render(<RecordBand />);
    const section = container.querySelector("[data-hall-band='record']")!;
    expect(section).toHaveAttribute("data-world", "night");
    expect(section.querySelector("h1")).toBeNull();
    const links = within(section as HTMLElement).getAllByRole("link");
    expect(links).toHaveLength(DECISION_PAGES.length);
    links.forEach((a, i) => {
      const s = RECORDED_SIGILS[i]!;
      expect(a).toHaveAttribute("href", `/ledger/${s.n}`);
      expect(a).toHaveAccessibleName(s.name);
      // The number it shows is inside its name (WCAG 2.5.3).
      expect(s.name).toContain(a.textContent!.trim());
      expect(a.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    });
    const days = section.querySelectorAll("[data-band-day]");
    expect([...days].map((d) => d.getAttribute("data-band-day"))).toEqual(RECORD_BAND_DAYS.map((d) => d.iso));
    days.forEach((d, i) => {
      expect(d.querySelector("[data-band-day-label]")).toHaveTextContent(RECORD_BAND_DAYS[i]!.label);
      expect(d.querySelectorAll("a")).toHaveLength(RECORD_BAND_DAYS[i]!.marks.length);
    });
    expect(section).toHaveTextContent(BAND_LEGEND);
    // The wall's lead, its counts computed: every recorded Decision, and how many the vault refused.
    expect(section.querySelector("[data-band-lead]")).toHaveTextContent(
      `${WALL_LEAD.decisions}${RECORD_LEAD.afterN}${WALL_LEAD.refused}${RECORD_LEAD.end}`,
    );
    expect(section.querySelector("[data-record='decisions']")).toHaveTextContent(WALL_LEAD.decisions);
    // Internal links only: /ledger's static HTML carries no Basescan transaction link (lib/check-out.ts).
    expect(section.innerHTML).not.toContain("basescan.org/tx/");
  });

  it("stands first in /ledger's main, above its header", () => {
    const { container } = render(<LedgerPage />);
    const main = container.querySelector("main")!;
    expect(main.firstElementChild).toHaveAttribute("data-hall-band", "record");
    expect(main.querySelectorAll("[data-world='night']")).toHaveLength(1);
  });

  it("names each sender as the wall's tiles do, and the band's legend calls a bill silver, never blue", () => {
    for (const s of RECORDED_SIGILS) expect(TILE_SENDER[s.sender]).toBeTruthy();
    expect(BAND_LEGEND).toMatch(/Silver, with a square heart: a bill paid\./);
  });
});

describe("the bands add nothing to the site's shared stylesheet that only they use", () => {
  it("keeps the band's own sizes and paint in inline styles, so the landing's CSS does not grow for them", () => {
    const src = readFileSync(join(process.cwd(), "components", "ledger", "HallBand.tsx"), "utf8");
    // No arbitrary-value utilities ("w-[…]", "h-[…]" and the like): each would be a rule in globals.css's output.
    expect(src.match(/className="[^"]*\[[^"]*"/g) ?? []).toEqual([]);
  });
});

describe("/ledger's timeline rows carry a recorded Decision's mark", () => {
  const marks = timelineMarks();

  it("draws one 28 px paper mark per recorded Decision, keyed by its transaction and log index", () => {
    expect(Object.keys(marks)).toEqual(RECORDED_SIGILS.map((s) => `${s.hash.toLowerCase()}:${s.logIndex}`));
  });

  it("puts the mark before the row's intent in a recorded Decision's row, and none in a row read after the record", () => {
    const recorded = DECISION_PAGES[2]!.row;
    const live = { ...recorded, key: `0x${"ab".repeat(32)}:1`, txHash: `0x${"ab".repeat(32)}` as const };
    render(<DecisionTimeline decisions={[live, recorded]} rationales={new Map()} rationaleState="read" reason={null} onReason={() => {}} scanning={false} marks={marks} />);
    const [liveRow, recordedRow] = within(screen.getByRole("list", { name: "Mainnet decisions" })).getAllByRole("listitem");
    const slot = recordedRow!.querySelector("[data-row-mark]")!;
    const svg = slot.querySelector("svg")!;
    expect(svg).toHaveAttribute("width", "28");
    expect(svg).toHaveAttribute("aria-hidden", "true");
    expect(svg).toHaveAttribute("data-sigil-kind", RECORDED_SIGILS[2]!.kind);
    // The reduced grammar: ring, gap and heart, no runes.
    expect(svg.querySelector("[data-part='runes']")).toBeNull();
    // Before the intent, in the same line.
    expect(slot.nextElementSibling).toHaveTextContent(decisionIntent(recorded));
    expect(liveRow!.querySelector("[data-row-mark]")).toBeNull();
  });

  it("keeps a 28 x 28 slot for the mark in each placeholder row, so the first paint holds the row's shape", () => {
    const { container } = render(<DecisionTimeline decisions={[]} rationales={new Map()} rationaleState="checking" reason={null} onReason={() => {}} scanning={false} pending={3} />);
    const slots = container.querySelectorAll("[data-pending-row] [data-row-mark-slot]");
    expect(slots).toHaveLength(3);
    for (const s of slots) expect(s.className).toMatch(/\bsize-7\b/);
  });

  it("is handed to the ledger by /ledger's page, from the server", () => {
    const src = readFileSync(join(process.cwd(), "app", "(site)", "ledger", "page.tsx"), "utf8");
    expect(src).toMatch(/<LedgerApp[^>]*marks=\{timelineMarks\(\)\}/);
  });
});
