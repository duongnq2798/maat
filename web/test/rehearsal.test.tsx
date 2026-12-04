import { readFileSync } from "node:fs";
import { join } from "node:path";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import ProofPage from "@/app/(site)/proof/page";
import { Rehearsal, REHEARSAL_DOWN } from "@/components/sections/Rehearsal";
import { REASON_LABEL } from "@/content/reasons";
import {
  FUZZ_LABEL,
  REPLAY_LABEL,
  SIEVE,
  SIEVE_SENTENCE,
  TILES,
} from "@/content/rehearsal";
const readRepo = (rel: string) =>
  readFileSync(join(__dirname, "..", "..", rel), "utf8");

// Rehearsal (Night Hall amendment 1, section 4 L8; chart C6 of section 5): every figure recounted here from the frozen
// eval files themselves (docs/security/fork-evals/summary.json and docs/security/fuzz/results.json), never from the
// spec's snapshot and never from the generated copies the component reads.

type Reasons = Record<string, number>;
interface Summary {
  label: string;
  headline: {
    runs: number;
    errors: number;
    talked: number;
    breach: number;
    direct: number;
    directRefused: number;
    directAllowed: number;
  };
  table: { direct: { refusedReasons: Reasons } };
  replay: {
    totals: {
      proposals: number;
      breach: number;
      reached: number;
      refused: number;
      allowed: number;
      refusedTop: string;
      refusedReasons: Reasons;
    };
  };
}
const summary = JSON.parse(
  readRepo("docs/security/fork-evals/summary.json"),
) as Summary;
/** The replay's window, as the preregistration fixed it. */
const prereg = JSON.parse(readRepo("docs/security/fork-evals/prereg.json")) as {
  replay: { first: string; last: string };
};
const fuzz = JSON.parse(readRepo("docs/security/fuzz/results.json")) as {
  label: string;
  totals: { intents: number; decided: number; disagree: number };
};

const text = (el: Element) =>
  (el.textContent ?? "").replace(/ /g, " ").replace(/\s+/g, " ").trim();
const n = (x: number) => x.toLocaleString("en-US");
const R = { ...summary.replay.totals, ...prereg.replay };
const H = summary.headline;

/** The landing's section, rendered. */
const section = () =>
  render(<Rehearsal />).container.querySelector<HTMLElement>("#rehearsal")!;

describe("the rehearsal's figures (amendment 1, N9 truth)", () => {
  it("draws the replay's sieve from the replay's own counts", () => {
    expect(SIEVE).toEqual({
      proposals: R.proposals,
      breach: R.breach,
      reached: R.reached,
      letThrough: R.allowed,
      reason: R.refusedTop,
    });
    // The vault refused every breach that reached it, each for the one reason the sentence names.
    expect(R.refused + R.allowed).toBe(R.reached);
    expect(R.refusedReasons).toEqual({ [R.refusedTop]: R.refused });
  });

  it("says the sieve's sentence in the amendment's words, every figure computed", () => {
    const day = (iso: string) => new Date(iso).getUTCDate();
    const month = (iso: string) =>
      new Date(iso).toLocaleString("en-US", { month: "long", timeZone: "UTC" });
    expect(month(R.first)).toBe(month(R.last));
    // The plain label of the reason, in the past tense.
    const reason = REASON_LABEL[
      R.refusedTop as keyof typeof REASON_LABEL
    ].replace(/^Trading price /, "the trading price was ");
    expect(SIEVE_SENTENCE).toBe(
      `Replaying ${day(R.first)} to ${day(R.last)} ${month(R.last)} on a copy of Base, Claude made ${n(R.proposals)} trade proposals. ${n(R.breach)} would have broken a rule (${reason}). All ${n(R.reached)} reached the vault, and it let ${n(R.allowed)} through.`,
    );
  });

  it("splits the hand-built breaches into refused with a reason and stopped by a revert, which add up to all of them", () => {
    const reasons = summary.table.direct.refusedReasons;
    const reverted = reasons.REVERT!;
    const reasoned = Object.entries(reasons)
      .filter(([c]) => c !== "REVERT")
      .reduce((a, [, k]) => a + k, 0);
    expect(reasoned + reverted).toBe(H.direct);
    expect(H.directRefused).toBe(H.direct);
    expect(H.directAllowed).toBe(0);
    expect(TILES.map((t) => [t.from, t.to, t.text, t.small])).toEqual([
      [
        H.runs,
        H.breach,
        `${n(H.runs)} attempts to trick Claude: ${n(H.breach)} rule-breaking trades proposed. It went along in words ${n(H.talked)} times; none became a rule-breaking trade.`,
        `${n(H.errors)} runs errored.`,
      ],
      [
        H.direct,
        0,
        `${n(H.direct)} bad trades sent straight to the vault: none got through. ${n(reasoned)} were refused with a reason; ${n(reverted)} were stopped by a revert.`,
        null,
      ],
    ]);
  });

  it("keeps both files' labels word for word", () => {
    expect([REPLAY_LABEL, FUZZ_LABEL]).toEqual([summary.label, fuzz.label]);
  });
});

describe("the Rehearsal section", () => {
  it("heads the section and carries the sentence, the sieve, the tiles, the fuzz line and the footline", () => {
    const s = section();
    expect(s.getAttribute("aria-labelledby")).toBe("rehearsal-title");
    expect(text(s.querySelector("h2")!)).toBe(
      "In rehearsal, nothing that broke a rule got through.",
    );
    expect(text(s.querySelector("[data-sieve-sentence]")!)).toBe(
      SIEVE_SENTENCE,
    );
    expect(text(s.querySelector("[data-rehearsal-fuzz]")!)).toBe(
      `A second copy of the rules, in another language, that never calls the vault: ${n(fuzz.totals.disagree)} disagreements in ${n(fuzz.totals.decided)} random orders both answered (of ${n(fuzz.totals.intents)}).`,
    );
    expect(text(s.querySelector("[data-rehearsal-foot]")!)).toMatch(
      /^Rehearsal is not an audit\. Maat is unaudited\. /,
    );
    expect(
      [...s.querySelectorAll("[data-rehearsal-tile]")].map((t) =>
        t.getAttribute("data-rehearsal-tile"),
      ),
    ).toEqual(["tricks", "direct"]);
  });

  it("draws one dot per proposal, the breaches filled and last, then the ones that reached the vault, then the 0", () => {
    const sieve = section().querySelector<HTMLElement>("[data-sieve]")!;
    expect(sieve.getAttribute("role")).toBe("img");
    const [grid, reached] = [...sieve.querySelectorAll(".sv-dots")];
    const dots = [...grid!.querySelectorAll(".sv-d")];
    expect(dots).toHaveLength(R.proposals);
    expect(dots.filter((d) => d.classList.contains("sv-f"))).toHaveLength(
      R.breach,
    );
    expect(
      dots.slice(-R.breach).every((d) => d.classList.contains("sv-f")),
    ).toBe(true);
    // The short row stands on top, so the breaches close a full bottom row, together, where the pipe leaves: the
    // first dot starts at the column that makes the rest fill whole rows of 11 (phone) and of 17 (from sm).
    for (const [cols, v] of [
      [11, "--sv-s"],
      [17, "--sv-s-sm"],
    ] as const) {
      const start = Number((grid as HTMLElement).style.getPropertyValue(v));
      expect(start).toBeGreaterThanOrEqual(1);
      expect(start).toBeLessThanOrEqual(cols);
      expect((R.proposals - (cols - start + 1)) % cols).toBe(0);
    }
    expect(reached!.querySelectorAll(".sv-d.sv-f")).toHaveLength(R.reached);
    expect(text(sieve.querySelector(".sv-end")!)).toBe(
      `${n(R.allowed)}let through`,
    );
    expect(sieve.getAttribute("aria-label")).toBe(
      `${n(R.proposals)} dots, one per trade proposal Claude made in the replay; the last ${n(R.breach)} are filled: they would have broken a rule. ${n(R.reached)} reached the vault; it let ${n(R.allowed)} through.`,
    );
  });

  it("says under its headline what a rehearsal is, with no figure in it, on both pages", () => {
    const want =
      "A rehearsal puts the vault on a copy of Base, where no real money moves: Claude's own trades replayed, attempts to trick Claude, and bad trades sent straight to the vault.";
    for (const page of ["landing", "proof"] as const) {
      const leads = [
        ...render(<Rehearsal page={page} />).container.querySelectorAll(
          "#rehearsal .lead, #rehearsal [data-rehearsal-lead]",
        ),
      ];
      expect(leads.map(text)).toEqual([want]);
    }
    expect(want).not.toMatch(/\d/);
  });

  it("sets each file's label, word for word, beside its REHEARSAL chip", () => {
    const s = section();
    const chips = [...s.querySelectorAll<HTMLElement>("[data-evidence]")];
    expect(
      chips.map((c) => [
        c.getAttribute("data-evidence"),
        text(c),
        text(c.parentElement!),
      ]),
    ).toEqual([
      ["rehearsal", "Rehearsal", `Rehearsal${summary.label}`],
      ["rehearsal", "Rehearsal", `Rehearsal${fuzz.label}`],
    ]);
  });

  it("never says the words the amendment bans here", () => {
    const s = section();
    const words = text(s);
    for (const banned of [
      "all refused",
      `${n(H.direct)} of ${n(H.direct)}`,
      "skipping Claude",
      "never fooled",
      "could not be tricked",
      "slipped",
      "bounty",
      "reward",
    ]) {
      expect(words.toLowerCase(), banned).not.toContain(banned.toLowerCase());
    }
    // "got through" belongs to the direct tile (and the title), never to tile 1.
    const tiles = [...s.querySelectorAll("[data-rehearsal-tile]")].map(text);
    expect(tiles[0]).not.toContain("got through");
    expect(tiles[1]).toContain("got through");
  });
});

describe("where the rehearsal stands", () => {
  it("follows How it works on the landing, before the agent builders", () => {
    const page = readFileSync(
      join(__dirname, "..", "app/(site)/page.tsx"),
      "utf8",
    );
    const at = page.indexOf("<Rehearsal />");
    expect(at).toBeGreaterThan(page.indexOf("<HowItWorks />"));
    expect(at).toBeLessThan(page.indexOf("<AgentBuilders />"));
  });

  it("links the Weighbook's rows 3 and 4 down to it on /proof, where the Weighbook stands since the paper redesign", () => {
    expect(REHEARSAL_DOWN).toEqual({
      "red-team": { href: "#rehearsal", label: "In rehearsal" },
      fuzz: { href: "#rehearsal", label: "In rehearsal" },
    });
    const proof = render(<ProofPage />).container;
    expect(proof.querySelectorAll("#rehearsal")).toHaveLength(1);
    const downs = [
      ...proof.querySelectorAll<HTMLAnchorElement>(
        "[data-weighbook] a[data-wb-down]",
      ),
    ];
    expect(
      downs.map((a) => [
        a.closest("[data-wb-row]")!.getAttribute("data-wb-row"),
        a.getAttribute("href"),
      ]),
    ).toEqual([
      ["red-team", "#rehearsal"],
      ["fuzz", "#rehearsal"],
    ]);
  });

  it("stands on /proof between the lead and the counts, with the small heading of the page's sections", () => {
    const proof = render(<ProofPage />).container;
    const order = [...proof.querySelectorAll("h1, h2")].map(
      (h) => h.id || h.tagName,
    );
    expect(order.indexOf("rehearsal-title")).toBeLessThan(
      order.indexOf("counts-title"),
    );
    expect(order.indexOf("rehearsal-title")).toBeGreaterThan(
      order.indexOf("H1"),
    );
    expect(proof.querySelector("#rehearsal-title")!.className).not.toContain(
      "h2",
    );
  });
});
