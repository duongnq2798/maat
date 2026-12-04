import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import DecisionPageView from "@/app/(site)/ledger/[n]/page";
import ProofPage from "@/app/(site)/proof/page";
import { HeroCard } from "@/components/sections/HeroCard";
import { HERO_EVIDENCE } from "@/components/sections/ProofEngine";
import { TryIt } from "@/components/sections/TryIt";
import { Weighbook } from "@/components/sections/Weighbook";
import { EvidenceChip } from "@/components/ui/EvidenceChip";
import { DECISION_PAGES } from "@/content/decision-pages";
import {
  EVIDENCE,
  type Evidence,
  evidenceOf,
  SURFACE_EVIDENCE,
  type Surface,
} from "@/content/evidence";
import forkEvals from "@/content/generated/fork-evals.json";
import fuzz from "@/content/generated/fuzz.json";
import { FINDING_PAIR } from "@/content/hero-finding";
import { MAINNET_DECISIONS } from "@/content/recorded-decisions";
import { SUMMARY_REAL, SUMMARY_REHEARSAL } from "@/content/proof-summary";
import { FUZZ, RED_TEAM } from "@/content/weighbook";

/** The text a reader gets, with every no-break space as a space. */
const text = (el: Element) =>
  (el.textContent ?? "").replace(/ /g, " ").replace(/\s+/g, " ").trim();
const chips = (root: ParentNode) => [
  ...root.querySelectorAll<HTMLElement>("[data-evidence]"),
];
const kinds = (root: ParentNode) =>
  chips(root).map((c) => c.getAttribute("data-evidence"));

describe("the evidence key (story plan P0-6): one source of truth for which surface is which", () => {
  it("names three kinds, each a word and a plain gloss, in the plan's words", () => {
    expect(EVIDENCE).toEqual({
      real: { word: "Real", gloss: "on Base, real money" },
      rehearsal: { word: "Rehearsal", gloss: "a copy of Base, no real money" },
      simulation: { word: "Simulation", gloss: "in your browser, not sent" },
    });
  });

  it("maps every surface that carries a chip to its kind", () => {
    expect(SURFACE_EVIDENCE).toEqual({
      "weighbook-red-team": "rehearsal",
      "weighbook-fuzz": "rehearsal",
      "hero-key-real": "real",
      "hero-key-rehearsal": "rehearsal",
      "hero-stage": "real",
      "hero-mainnet": "real",
      "hero-fork": "rehearsal",
      try: "simulation",
      "rehearsal-replay": "rehearsal",
      "rehearsal-fuzz": "rehearsal",
      proof: "real",
      "proof-summary-real": "real",
      "proof-summary-rehearsal": "rehearsal",
      "ledger-decision": "real",
    });
    for (const s of Object.keys(SURFACE_EVIDENCE) as Surface[])
      expect(evidenceOf(s)).toBe(SURFACE_EVIDENCE[s]);
  });

  it("calls a surface a rehearsal only where its own source says fork, and real only where it is Base mainnet", () => {
    // The Weighbook's fork rows: their files' labels say fork and not a live Decision.
    for (const label of [forkEvals.label, fuzz.label]) {
      expect(label).toMatch(/^fork /);
      expect(label).toMatch(/not a live Decision$/);
    }
    expect([RED_TEAM.label, FUZZ.label]).toEqual([forkEvals.label, fuzz.label]);
    // /proof's summary: its rehearsal line is the fork evals' headline, its real line the vault's mainnet Decisions.
    expect(SUMMARY_REHEARSAL.label).toBe(forkEvals.label);
    expect(SUMMARY_REAL.total).toBe(MAINNET_DECISIONS.value.length);
    // Every /ledger/n page is a Decision this build recorded from Base mainnet, never a fork row.
    expect(DECISION_PAGES.map((p) => p.log.transactionHash)).toEqual(
      expect.arrayContaining(
        MAINNET_DECISIONS.value.map((l) => l.transactionHash),
      ),
    );
    expect(DECISION_PAGES).toHaveLength(MAINNET_DECISIONS.value.length);
    // The hero's finding is two of them.
    const mainnet = new Set(
      MAINNET_DECISIONS.value.map((l) => l.transactionHash.toLowerCase()),
    );
    for (const s of FINDING_PAIR)
      expect(mainnet.has(s.sigil.hash.toLowerCase()), `Decision ${s.n}`).toBe(
        true,
      );
  });

  it("is used by every surface it maps, and nowhere writes a kind by hand", () => {
    const files = [
      "components/sections/Weighbook.tsx",
      "components/sections/ProofEngine.tsx",
      "components/sections/HeroStage.tsx",
      "components/sections/TryIt.tsx",
      "components/sections/Rehearsal.tsx",
      "app/(site)/proof/ProofApp.tsx",
      "app/(site)/proof/ProofSummary.tsx",
      "app/(site)/ledger/[n]/page.tsx",
    ].map((f) => readFileSync(join(__dirname, "..", f), "utf8"));
    const all = files.join("\n");
    for (const s of Object.keys(SURFACE_EVIDENCE))
      expect(all, s).toContain(`"${s}"`);
    expect(all).not.toMatch(/data-evidence/);
  });
});

describe("EvidenceChip", () => {
  it.each(Object.keys(EVIDENCE) as Evidence[])(
    "says %s in words, with its gloss, and carries its kind",
    (kind) => {
      const surface = (Object.keys(SURFACE_EVIDENCE) as Surface[]).find(
        (s) => SURFACE_EVIDENCE[s] === kind,
      )!;
      const { container } = render(<EvidenceChip surface={surface} />);
      const [chip] = chips(container);
      expect(chip).toHaveAttribute("data-evidence", kind);
      expect(chip).toHaveClass("ev");
      expect(text(chip!)).toBe(
        `${EVIDENCE[kind].word} · ${EVIDENCE[kind].gloss}`,
      );
      expect(chip).not.toHaveAttribute("aria-hidden");
    },
  );

  it("can say only its word, where a label beside it says the rest", () => {
    const { container } = render(
      <EvidenceChip surface="weighbook-fuzz" gloss={false} />,
    );
    const [chip] = chips(container);
    expect(chip).toHaveAttribute("data-evidence", "rehearsal");
    expect(text(chip!)).toBe("Rehearsal");
  });
});

describe("the chip's style: words first, shape second, semantic tokens so the night remap applies", () => {
  const css = readFileSync(join(__dirname, "../app/globals.css"), "utf8");
  const rule = (sel: string) => {
    const at = css.indexOf(`${sel} {`);
    expect(at, sel).toBeGreaterThan(-1);
    return css.slice(at, css.indexOf("}", at));
  };
  const tok = (name: string) =>
    new RegExp(`--color-${name}:\\s*(#[0-9A-Fa-f]{6})\\s*;`).exec(css)![1]!;
  const lum = (hex: string) => {
    const c = [1, 3, 5]
      .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
  };
  const ratio = (a: string, b: string) => {
    const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
    return (x! + 0.05) / (y! + 0.05);
  };

  it("draws its text in ink and its ring in ink-2, by token only, never a hex", () => {
    const ev = rule(".ev");
    expect(ev).toMatch(/color: var\(--color-ink\);/);
    expect(ev).toMatch(/border: 1px solid var\(--color-ink-2\);/);
    expect(ev).not.toMatch(/#[0-9A-Fa-f]{3,6}\b/);
    // Each kind differs by shape as well as by word: a filled dot, a hollow one, a dashed ring.
    expect(rule('.ev[data-evidence="real"]::before')).toMatch(
      /background: currentColor;/,
    );
    expect(rule('.ev[data-evidence="simulation"]')).toMatch(
      /border-style: dashed;/,
    );
  });

  it("holds AA on paper and inside the night band", () => {
    // Text (10 px, so 4.5:1) on every ground a chip sits on; the ring is a graphic (3:1).
    for (const ground of ["bg", "surface-soft"]) {
      expect(
        ratio(tok("ink"), tok(ground)),
        `ink on ${ground}`,
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        ratio(tok("ink-2"), tok(ground)),
        `ink-2 on ${ground}`,
      ).toBeGreaterThanOrEqual(3);
    }
    // In [data-world="night"] ink is lcd and ink-2 lcd-2.
    for (const ground of ["night", "night-2"]) {
      expect(
        ratio(tok("lcd"), tok(ground)),
        `lcd on ${ground}`,
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        ratio(tok("lcd-2"), tok(ground)),
        `lcd-2 on ${ground}`,
      ).toBeGreaterThanOrEqual(3);
    }
    const night = css.slice(css.indexOf('[data-world="night"] {'));
    expect(night).toMatch(/--color-ink: var\(--color-lcd\);/);
    expect(night).toMatch(/--color-ink-2: var\(--color-lcd-2\);/);
  });
});

describe("where the chips stand", () => {
  it("Weighbook rows 3 and 4 say Rehearsal beside their fork labels, which stay word for word; rows 1 and 2 carry none", () => {
    const { container } = render(<Weighbook />);
    const row = (id: string) =>
      container.querySelector<HTMLElement>(`[data-wb-row="${id}"]`)!;
    for (const [id, label] of [
      ["red-team", RED_TEAM.label],
      ["fuzz", FUZZ.label],
    ] as const) {
      const plate = row(id).querySelector("[data-wb-plate]")!;
      expect(text(plate)).toBe(label);
      const [chip] = chips(row(id));
      expect(chip).toHaveAttribute("data-evidence", "rehearsal");
      expect(text(chip!)).toBe("Rehearsal");
      // Beside the label: on the plate's line, right after it.
      expect(chip!.parentElement).toBe(plate.parentElement);
      expect(plate.nextElementSibling).toBe(chip);
    }
    expect(kinds(row("rounds"))).toEqual([]);
    expect(kinds(row("decisions"))).toEqual([]);
  });

  it("the hero card's chip follows its tab: Real on the mainnet face, Rehearsal on the fork run, the tab names unchanged", () => {
    const { container } = render(<HeroCard evidence={HERO_EVIDENCE} />);
    const tabs = within(
      screen.getByRole("tablist", { name: "Decision engine" }),
    ).getAllByRole("tab");
    expect(tabs.map((t) => t.textContent)).toEqual([
      "Base mainnet",
      "Before mainnet (fork test)",
    ]);
    // Outside the tabs, so each tab's name stays its label.
    for (const t of tabs) expect(chips(t)).toEqual([]);
    expect(kinds(container)).toEqual(["real"]);
    expect(text(chips(container)[0]!)).toBe("Real · on Base, real money");
    fireEvent.click(tabs[1]!);
    expect(kinds(container)).toEqual(["rehearsal"]);
    expect(text(chips(container)[0]!)).toBe(
      "Rehearsal · a copy of Base, no real money",
    );
  });

  it("Try it says Simulation in its lead", () => {
    const { container } = render(<TryIt />);
    const lead = container.querySelector("#try .lead")!;
    expect(kinds(lead)).toEqual(["simulation"]);
    // On a line of its own, before the lead's words.
    expect(lead.firstElementChild).toBe(chips(lead)[0]);
    expect(lead.firstElementChild!.nextElementSibling?.tagName).toBe("BR");
    expect(text(lead)).toMatch(
      /^Simulation · in your browser, not sentA simulation of the default mandate/,
    );
    expect(kinds(container)).toEqual(["simulation"]);
  });

  it("/proof says Real beside its Base mainnet eyebrow, Rehearsal on the Weighbook's fork rows, and both in its summary", () => {
    render(<ProofPage />);
    const header = screen
      .getByRole("heading", { level: 1, name: "Proof" })
      .closest("header")!;
    expect(kinds(header)).toEqual(["real"]);
    const chip = chips(header)[0]!;
    expect(text(chip)).toBe("Real · on Base, real money");
    expect(chip.previousElementSibling).toHaveTextContent(/^Base mainnet$/);
    const book = document.querySelector("[data-weighbook]")!;
    expect(kinds(book)).toEqual(["rehearsal", "rehearsal"]);
    // The summary: each chip with its gloss, on top of its line; the rehearsal's fork label stays in its foot, word for word.
    const summary = document.querySelector("[data-proof-summary]")!;
    expect(kinds(summary)).toEqual(["real", "rehearsal"]);
    const line = (id: string) =>
      summary.querySelector<HTMLElement>(`[data-proof-summary-line="${id}"]`)!;
    expect(text(chips(line("real"))[0]!)).toBe("Real · on Base, real money");
    expect(text(chips(line("rehearsal"))[0]!)).toBe(
      "Rehearsal · a copy of Base, no real money",
    );
    for (const id of ["real", "rehearsal"])
      expect(line(id).firstElementChild).toBe(chips(line(id))[0]);
    expect(text(line("rehearsal").lastElementChild!)).toContain(
      forkEvals.label,
    );
    expect(kinds(line("not-proven"))).toEqual([]);
  });

  it.each(DECISION_PAGES.map((p) => p.n))(
    "/ledger/%i says Real beside its eyebrow",
    async (n) => {
      const { container } = render(
        await DecisionPageView({ params: Promise.resolve({ n: String(n) }) }),
      );
      const header = container.querySelector("article header")!;
      expect(kinds(container)).toEqual(["real"]);
      expect(kinds(header)).toEqual(["real"]);
      const chip = chips(header)[0]!;
      expect(text(chip)).toBe("Real · on Base, real money");
      expect(text(chip.previousElementSibling!)).toBe(
        `Mainnet ledger · Recorded Decision ${n} of ${DECISION_PAGES.length}`,
      );
    },
  );
});
