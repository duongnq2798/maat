import { readFileSync } from "node:fs";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Hero } from "@/components/sections/Hero";
import { HeroNote, type RecordedNote } from "@/components/sections/HeroNote";
import type { VaultStatus, VaultView } from "@/components/sections/VaultDecisions";
import { CLAUDE_WORDS, quoted } from "@/components/ui/ClaudeWords";
import { RECORDED_ROWS } from "@/components/sections/vault-rows";
import agentNote from "@/content/generated/agent-note.json";
import { ASK_CTA, FILM_CTA, HERO_DEFINITION, heroCtas, TRY_LINK } from "@/content/hero";
import { etLabel } from "@/lib/chain/ledger";
import { NOTE_ROUND_SEC, noteSuperseded } from "@/lib/live/hero-note";
import { SITE } from "@/lib/site";

const css = readFileSync("app/globals.css", "utf8");
const hero = () => document.getElementById("top")!;
const classes = (el: Element) => el.getAttribute("class")!.split(" ");

describe("the hero (spec 2026-11-23 sections 6.1, 6.2 and 9.1)", () => {
  it("draws the tick ruler where the masked grid was", () => {
    render(<Hero />);
    const ruler = hero().querySelector(":scope > [data-ruler]");
    expect(ruler).not.toBeNull();
    expect(ruler).toHaveAttribute("aria-hidden", "true");
    expect(hero().querySelector(".grid-bg")).toBeNull();
    // The desktop glow meant nothing, so the landing's second pass took it out (redesign "One balance", Q8).
    expect(hero().querySelector(".hero-glow")).toBeNull();
  });

  it("sets the H1 at clamp(44px,5.4vw,78px), line-height .96 and -0.055em, balanced, with its words unchanged", () => {
    render(<Hero />);
    const h1 = screen.getByRole("heading", { level: 1 });
    // Balanced so no width leaves "trade." alone on the last line (review finding #36 of 2026-11-28).
    expect(classes(h1)).toEqual(
      expect.arrayContaining([
        "text-[clamp(44px,5.4vw,78px)]",
        "leading-[0.96]",
        "tracking-[-0.055em]",
        "font-semibold",
        "[text-wrap:balance]",
      ]),
    );
    expect(h1).toHaveTextContent("The AI agent that knows when not to trade.");
  });

  it("says what Maat is right under the H1, who it is for, then the CTAs, the Weighbook, the live strip and the text links", () => {
    render(<Hero />);
    // Spec 2026-11-27 section 1, reordered by spec 2026-11-30 (landing "brief the agent first"): the definition, the
    // audience, the CTAs, then (since 2026-12-02) the Weighbook and the one live line.
    const h1 = screen.getByRole("heading", { level: 1 });
    const definition = h1.nextElementSibling!;
    expect(definition).toHaveAttribute("data-hero-definition");
    expect(definition.tagName).toBe("P");
    expect(definition).toHaveTextContent(HERO_DEFINITION);
    // Cold read of 2026-11-28, gap 1: who Maat is for, as the definition's second half, its builders linked.
    const audience = definition.nextElementSibling!;
    expect(audience.tagName).toBe("P");
    expect(audience).toHaveAttribute("data-hero-audience");
    expect(audience.textContent).toBe("For agent builders, not investors: only the owner can fund the vault.");
    const audienceLinks = [...audience.querySelectorAll("a")];
    expect(audienceLinks).toHaveLength(1);
    expect(audienceLinks[0]).toHaveAttribute("href", "#agents");
    expect(classes(audienceLinks[0]!)).toContain("tap");
    const ctas = audience.nextElementSibling!;
    expect(ctas.querySelectorAll("[data-hero-cta]")).toHaveLength(2);
    // The CTAs end the H1's block. Since 2026-12-02 (plan "First glance", PR C) the Weighbook comes next, in place of
    // the three steps, then the live strip and the text links.
    expect(ctas.nextElementSibling).toBeNull();
    const weighbook = ctas.parentElement!.nextElementSibling!;
    expect(weighbook).toHaveAttribute("data-weighbook");
    expect(hero().querySelector("[data-hero-steps]")).toBeNull();
    const strip = weighbook.nextElementSibling!.firstElementChild!;
    expect(strip).toHaveAttribute("data-live-strip");
    // The text links end the strip's block.
    const row = strip.nextElementSibling!;
    expect(row.querySelector('a[href="#try"]')).not.toBeNull();
    expect(row.nextElementSibling).toBeNull();
    // The site's description stays the meta description; the hero no longer repeats it.
    expect(hero()).not.toHaveTextContent(SITE.description);
  });

  it("ends the H1's block on both CTAs, 48 px and side by side on phones where both fit, 44 px from sm, the Weighbook next", () => {
    render(<Hero />);
    const ctas = [...hero().querySelectorAll<HTMLAnchorElement>("[data-hero-cta]")];
    expect(ctas.map((a) => a.getAttribute("href"))).toEqual(heroCtas().map((c) => c.href));
    expect(ctas.map((a) => a.className.split(" ")[0])).toEqual(["pill-dark", "pill-line"]);
    // The arrow is drawn, not read: each link's name is its label, and "Brief the agent" is /ask's own H1.
    expect(screen.getByRole("link", { name: ASK_CTA.label })).toBe(ctas[0]);
    expect(screen.getByRole("link", { name: FILM_CTA.label })).toBe(ctas[1]);
    expect(ctas[0]!.querySelector('[aria-hidden="true"]')).toHaveTextContent("→");
    expect(ctas[1]!.querySelector('[aria-hidden="true"]')).toBeNull();
    // Since 2026-12-02 side by side wherever both fit, each growing to fill a phone's row, so the Weighbook's rounds
    // and row 2 reach the 390x844 first screen (e2e/weighbook.spec.ts); stacked where they do not fit (360 px).
    const group = ctas[0]!.parentElement!;
    expect(classes(group)).toEqual(expect.arrayContaining(["flex", "flex-wrap", "gap-3"]));
    expect(classes(group)).not.toContain("flex-col");
    for (const a of ctas) expect(classes(a)).toEqual(expect.arrayContaining(["min-h-12", "grow", "sm:min-h-11", "sm:grow-0", "justify-center"]));
    expect(group.parentElement!.nextElementSibling).toHaveAttribute("data-weighbook");
  });

  it("opens /ask with the first CTA and the film band with the second, and the simulator from a text link (spec 2026-11-30)", () => {
    expect(heroCtas(true)).toEqual([
      { label: "Brief the agent", href: "/ask", arrow: "→" },
      { label: "Watch the film (1:40)", href: "#film" },
    ]);
    // While the owner's switch keeps /ask closed the nav does not link it (test/top.test.tsx), and nor does the hero.
    expect(heroCtas(false)).toEqual([FILM_CTA]);
    // The simulator runs in the browser, not on the vault, and its link says so.
    expect(TRY_LINK).toEqual({ label: "Try to make it say no in the simulator", href: "#try", arrow: "↓" });
    render(<Hero />);
    const row = hero().querySelector('a[href="#try"]')!.parentElement!;
    expect([...row.querySelectorAll("a")].map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      ["Try to make it say no in the simulator ↓", "#try"],
      ["Run the tests in 5 minutes →", SITE.quickstartUrl],
    ]);
    for (const a of row.querySelectorAll("a")) expect(classes(a)).toEqual(["tap"]);
    // 24 px between wrapped rows, so neither link's 44 px tap area reaches the other.
    expect(classes(row)).toEqual(expect.arrayContaining(["flex", "flex-wrap", "gap-6"]));
    expect(screen.getByRole("link", { name: TRY_LINK.label })).toHaveAttribute("href", "#try");
  });

  it("puts the agent's last recorded round under the engine card, copied from the journal with its line", () => {
    render(<Hero />);
    const card = hero().querySelector("[data-hero-card]")!;
    const note = card.nextElementSibling!;
    // The note is newer than every Decision recorded in this build, so the static page quotes it.
    expect(note).toHaveAttribute("data-hero-note", "recorded");
    expect(note).toHaveTextContent(`Maat's agent, last round recorded in this build · ${agentNote.note.when}`);
    expect(note.querySelector("blockquote")!.textContent).toBe(quoted(agentNote.note.summary));
    // Claude's summary in Claude's words, the one look it has on every page.
    expect(note.querySelector("blockquote")).toHaveClass(...CLAUDE_WORDS.split(" "));
    const line = within(note as HTMLElement).getByRole("link", { name: `journal/${agentNote.note.file} line ${agentNote.note.line}` });
    expect(line).toHaveAttribute("href", `${SITE.repoUrl}/blob/agent-journal/journal/${agentNote.note.file}#L${agentNote.note.line}`);
    expect(within(note as HTMLElement).getByRole("link", { name: "Newer rounds on /now" })).toHaveAttribute("href", "/now");
  });

  it("records a note that npm run agent-note wrote: a verified round's summary, its New York time and its journal line", () => {
    expect(agentNote.head).toMatch(/^0x[0-9a-f]{64}$/);
    expect(agentNote.rows).toBeGreaterThanOrEqual(agentNote.note.line);
    expect(agentNote.note.file).toMatch(/^\d{4}-\d{2}-\d{2}\.jsonl$/);
    expect(agentNote.note.when).toBe(`${etLabel(Math.floor(agentNote.note.ts))} ET`);
    expect(agentNote.note.summary.length).toBeGreaterThan(0);
  });

  it("shows a note as text, never as markup, and nothing at all when the build records none", () => {
    const { container, unmount } = render(
      // No Decision newer than the note, so the quote shows whatever the build records.
      <HeroNote
        recorded={{ summary: "<b>no</b> trade", ts: 1_795_788_934.097, when: "Fri 27 Nov 09:15 ET", file: "2026-11-27.jsonl", line: 3 }}
        view={{ status: "reading", decisions: [], total: 0, head: null, cap: null, retry: null }}
      />,
    );
    expect(container.querySelector("b")).toBeNull();
    expect(container.querySelector("blockquote")!.textContent).toBe(quoted("<b>no</b> trade"));
    unmount();
    expect(render(<HeroNote recorded={null} />).container).toBeEmptyDOMElement();
  });

  it("drops a note once the vault's latest Decision is newer than its round, never for a Decision of that round", () => {
    // The review of PR #105: the note of journal/2026-11-27.jsonl line 19 (14:15:34 UTC, "I proposed nothing this
    // round") beside the buy the next round sent, at 15:15:43 UTC.
    const line19 = 1_795_788_934.097;
    expect(noteSuperseded(line19, 1_795_792_543)).toBe(true);
    // Line 20, the round that proposed that buy: its run row is written before the intents it sends.
    const line20 = 1_795_792_539.35;
    expect(noteSuperseded(line20, 1_795_792_543)).toBe(false);
    expect(noteSuperseded(line20, Math.floor(line20) + NOTE_ROUND_SEC)).toBe(false);
    expect(noteSuperseded(line20, Math.ceil(line20) + NOTE_ROUND_SEC)).toBe(true);
    // An older Decision, and one whose time was not read, never drop it.
    expect(noteSuperseded(line19, line19 - 3600)).toBe(false);
    expect(noteSuperseded(line19, null)).toBe(false);
  });

  describe("beside the vault card's latest Decision, live or recorded", () => {
    const recorded: RecordedNote = {
      summary: "Market is closed, so I proposed nothing this round.",
      ts: 1_795_788_934.097,
      when: "Fri 27 Nov 09:15 ET",
      file: "2026-11-27.jsonl",
      line: 19,
    };
    const view = (status: VaultStatus, timestamp: number | null): VaultView => ({
      status,
      decisions: [{ ...RECORDED_ROWS[0]!, timestamp }, ...RECORDED_ROWS.slice(1)],
      total: RECORDED_ROWS.length,
      head: status === "live" ? "63010853" : null,
      cap: null,
      retry: null,
    });
    const STATUSES: readonly VaultStatus[] = ["live", "recorded", "reading"];

    it.each(STATUSES)("quotes the note while the %s Decision is older than its round", (status) => {
      for (const t of [recorded.ts - 3600, recorded.ts + 8, null]) {
        const { container, unmount } = render(<HeroNote recorded={recorded} view={view(status, t)} />);
        const note = container.querySelector("[data-hero-note]")!;
        expect(note).toHaveAttribute("data-hero-note", "recorded");
        expect(note.querySelector("blockquote")!.textContent).toBe(quoted(recorded.summary));
        unmount();
      }
    });

    it.each(STATUSES)("gives way to one dated line that points to /now once the %s Decision is newer", (status) => {
      const { container } = render(<HeroNote recorded={recorded} view={view(status, 1_795_792_543)} />);
      const note = container.querySelector<HTMLElement>("[data-hero-note]")!;
      expect(note).toHaveAttribute("data-hero-note", "superseded");
      expect(note.querySelector("blockquote")).toBeNull();
      expect(note).not.toHaveTextContent("proposed nothing");
      expect(note.textContent).toBe(
        "The vault's latest Decision is newer than the last note from Maat's agent in this build (Fri 27 Nov 09:15 ET). Newer rounds on /now →",
      );
      expect(within(note).getByRole("link", { name: "Newer rounds on /now" })).toHaveAttribute("href", "/now");
    });
  });

  it("sets .h2 at clamp(32px, 3.6vw, 52px) and -0.045em, balanced", () => {
    expect(css).toMatch(
      /\.h2\s*\{\s*margin:\s*0;\s*font-size:\s*clamp\(32px, 3\.6vw, 52px\);\s*line-height:\s*1\.02;\s*letter-spacing:\s*-0\.045em;\s*font-weight:\s*600;\s*text-wrap:\s*balance;\s*\}/,
    );
  });
});
