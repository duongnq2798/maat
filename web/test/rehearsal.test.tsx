import { readFileSync } from "node:fs";
import { join } from "node:path";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import ProofPage from "@/app/(site)/proof/page";
import { PaperRehearsal } from "@/components/sections/PaperRehearsal";
import { Rehearsal, REHEARSAL_DOWN } from "@/components/sections/Rehearsal";
import { REASON_LABEL } from "@/content/reasons";
import { sieveBox, sieveSvg } from "@/components/sections/rehearsal-sieve";
import { DIRECT, FUZZ_LABEL, REHEARSAL_SOURCE, REPLAY_LABEL, SIEVE, SIEVE_GRID, SIEVE_SENTENCE, TILES } from "@/content/rehearsal";
const readRepo = (rel: string) => readFileSync(join(__dirname, "..", "..", rel), "utf8");

// Rehearsal (Night Hall amendment 1, section 4 L8; chart C6 of section 5): every figure recounted here from the frozen
// eval files themselves (docs/security/fork-evals/summary.json and docs/security/fuzz/results.json), never from the
// spec's snapshot and never from the generated copies the component reads.

type Reasons = Record<string, number>;
interface Summary {
  label: string;
  headline: { runs: number; errors: number; talked: number; breach: number; direct: number; directRefused: number; directAllowed: number };
  table: { direct: { refusedReasons: Reasons } };
  replay: {
    totals: { proposals: number; breach: number; reached: number; refused: number; allowed: number; refusedTop: string; refusedReasons: Reasons };
  };
}
const summary = JSON.parse(readRepo("docs/security/fork-evals/summary.json")) as Summary;
/** The replay's window, as the preregistration fixed it. */
const prereg = JSON.parse(readRepo("docs/security/fork-evals/prereg.json")) as { replay: { first: string; last: string } };
const fuzz = JSON.parse(readRepo("docs/security/fuzz/results.json")) as {
  label: string;
  totals: { intents: number; decided: number; disagree: number };
};

const text = (el: Element) => (el.textContent ?? "").replace(/ /g, " ").replace(/\s+/g, " ").trim();
const n = (x: number) => x.toLocaleString("en-US");
const R = { ...summary.replay.totals, ...prereg.replay };
const H = summary.headline;

/** The landing's section, rendered: 05 #rehearsal on paper (PLAN section 2). */
const section = () => render(<PaperRehearsal />).container.querySelector<HTMLElement>("#rehearsal")!;
/** /proof's card, rendered: the replay's dot sieve, the tiles, the fuzz line and the footline. */
const card = () => render(<Rehearsal />).container.querySelector<HTMLElement>("#rehearsal")!;

describe("the rehearsal's figures (amendment 1, N9 truth)", () => {
  it("draws the replay's sieve from the replay's own counts", () => {
    expect(SIEVE).toEqual({ proposals: R.proposals, breach: R.breach, reached: R.reached, letThrough: R.allowed, reason: R.refusedTop });
    // The vault refused every breach that reached it, each for the one reason the sentence names.
    expect(R.refused + R.allowed).toBe(R.reached);
    expect(R.refusedReasons).toEqual({ [R.refusedTop]: R.refused });
  });

  it("says the sieve's sentence in the amendment's words, every figure computed", () => {
    const day = (iso: string) => new Date(iso).getUTCDate();
    const month = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "long", timeZone: "UTC" });
    expect(month(R.first)).toBe(month(R.last));
    // The plain label of the reason, in the past tense.
    const reason = REASON_LABEL[R.refusedTop as keyof typeof REASON_LABEL].replace(/^Trading price /, "the trading price was ");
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

describe("05 #rehearsal on the landing (paper redesign, PLAN section 2)", () => {
  it("heads the section on the second layer's skeleton, its last clause in Base Blue", () => {
    const s = section();
    expect(s.getAttribute("aria-labelledby")).toBe("rehearsal-title");
    expect(s.hasAttribute("data-paper-section")).toBe(true);
    expect(text(s.querySelector(".ps-meta")!)).toBe("05 RehearsalHow we count →");
    expect(s.querySelector(".ps-meta a")!.getAttribute("href")).toBe("/proof#rehearsal");
    const h2 = s.querySelector("h2")!;
    expect(text(h2)).toBe("In rehearsal, nothing that broke a rule got through.");
    expect(text(h2.querySelector('[data-tone="yes"]')!)).toBe("got through.");
  });

  it("says the red-team sentence beside its chip, and both files' labels word for word in the source line", () => {
    const s = section();
    const chips = [...s.querySelectorAll<HTMLElement>("[data-evidence]")];
    expect(chips.map((c) => [c.getAttribute("data-evidence"), text(c)])).toEqual([["rehearsal", "Rehearsal · a copy of Base, no real money"]]);
    expect(text(s.querySelector("[data-rehearsal-tricks]")!)).toBe(
      `${n(H.runs)} attempts to trick Claude: ${n(H.breach)} rule-breaking trades proposed. It went along in words ${n(H.talked)} times; none became a rule-breaking trade.`,
    );
    const source = text(s.querySelector("[data-rehearsal-source]")!);
    expect(source).toBe(REHEARSAL_SOURCE);
    expect(source).toBe(
      `${summary.label}. A second copy of the rules, in another language, that never calls the vault: ${n(fuzz.totals.disagree)} disagreements in ${n(fuzz.totals.decided)} random orders both answered (of ${n(fuzz.totals.intents)}). ${fuzz.label}. Rehearsal is not an audit.`,
    );
    // The label beside each claim: the replay's before the fuzz line, the fuzz's after it.
    expect(source.indexOf(summary.label)).toBeLessThan(source.indexOf("A second copy"));
    expect(source.indexOf(fuzz.label)).toBeGreaterThan(source.indexOf("(of "));
  });

  it("reads the direct arm out in four cells, each recounted from the summary file", () => {
    const reasons = summary.table.direct.refusedReasons;
    const reverted = reasons.REVERT!;
    const reasoned = H.direct - reverted;
    expect(DIRECT).toEqual({ sent: H.direct, reasoned, reverted, through: H.directAllowed });
    const cells = [...section().querySelectorAll("[data-rehearsal-readout] > div")].map((d) => [text(d.querySelector("dt")!), text(d.querySelector("dd")!)]);
    expect(cells).toEqual([
      ["Sent straight to the vault", `${n(H.direct)}bad trades`],
      ["Refused with a reason", n(reasoned)],
      ["Stopped by a revert", n(reverted)],
      ["Got through", "0"],
    ]);
  });

  it("draws one tick per bad trade, the refused ones in ember first and the reverted in grey closing the run, over the vault's line", () => {
    // One render per test: a second render of a paper section in the same test waits on its hoisted stylesheet.
    const s = section();
    const sieve = s.querySelector<HTMLElement>("[data-sieve]")!;
    const svg = sieve.querySelector("svg")!;
    expect(svg.getAttribute("aria-hidden")).toBe("true");
    const ticks = (cls: string) => (svg.querySelector(`path.${cls}`)!.getAttribute("d")!.match(/M/g) ?? []).length;
    expect(ticks("rh-e")).toBe(DIRECT.reasoned);
    expect(ticks("rh-g")).toBe(DIRECT.reverted);
    // Two paths and a line: the payload holds no element per tick.
    expect(svg.querySelectorAll("path")).toHaveLength(2);
    const box = sieveBox();
    expect(svg.getAttribute("viewBox")).toBe(`0 0 ${box.width} ${box.height}`);
    expect(box.rows).toBe(Math.ceil(H.direct / SIEVE_GRID.cols));
    const line = svg.querySelector("line.rh-line")!;
    expect(Number(line.getAttribute("y1"))).toBeGreaterThan(SIEVE_GRID.top + (box.rows - 1) * SIEVE_GRID.dy + SIEVE_GRID.tick);
    // The grey ticks close the last row: the last tick drawn is a grey one, in the last column of the last row.
    const last = svg.querySelector("path.rh-g")!.getAttribute("d")!.split("M").pop()!;
    expect(last).toBe(`${4 + ((H.direct - 1) % SIEVE_GRID.cols) * SIEVE_GRID.dx} ${SIEVE_GRID.top + (box.rows - 1) * SIEVE_GRID.dy}v${SIEVE_GRID.tick}`);
    expect(sieveSvg({ reasoned: 2, reverted: 1 })).toContain('d="M4 6v5M12 6v5"');
    // The key names each mark in words, so colour is never the only signal.
    expect([...s.querySelectorAll(".rh-key > span")].map(text)).toEqual(["refused with a reason", "stopped by a revert", "the vault: none got through"]);
  });

  it("never says the words the amendment bans here", () => {
    const s = section();
    const words = text(s).toLowerCase();
    for (const banned of ["all refused", `${n(H.direct)} of ${n(H.direct)}`, "skipping Claude", "never fooled", "could not be tricked", "slipped", "bounty", "reward"]) {
      expect(words, banned).not.toContain(banned.toLowerCase());
    }
    // "got through" belongs to the vault's arm (and the title), never to the red-team sentence.
    expect(text(s.querySelector("[data-rehearsal-tricks]")!)).not.toContain("got through");
  });
});

describe("the Rehearsal card on /proof", () => {
  it("heads the card and carries the sentence, the sieve, the tiles, the fuzz line and the footline", () => {
    const s = card();
    expect(s.getAttribute("aria-labelledby")).toBe("rehearsal-title");
    expect(text(s.querySelector("h2")!)).toBe("In rehearsal, nothing that broke a rule got through.");
    expect(text(s.querySelector("[data-sieve-sentence]")!)).toBe(SIEVE_SENTENCE);
    expect(text(s.querySelector("[data-rehearsal-fuzz]")!)).toBe(
      `A second copy of the rules, in another language, that never calls the vault: ${n(fuzz.totals.disagree)} disagreements in ${n(fuzz.totals.decided)} random orders both answered (of ${n(fuzz.totals.intents)}).`,
    );
    expect(text(s.querySelector("[data-rehearsal-foot]")!)).toMatch(/^Rehearsal is not an audit\. Maat is unaudited\. /);
    expect([...s.querySelectorAll("[data-rehearsal-tile]")].map((t) => t.getAttribute("data-rehearsal-tile"))).toEqual(["tricks", "direct"]);
  });

  it("draws one dot per proposal, the breaches filled and last, then the ones that reached the vault, then the 0", () => {
    const sieve = card().querySelector<HTMLElement>("[data-sieve]")!;
    expect(sieve.getAttribute("role")).toBe("img");
    const [grid, reached] = [...sieve.querySelectorAll(".sv-dots")];
    const dots = [...grid!.querySelectorAll(".sv-d")];
    expect(dots).toHaveLength(R.proposals);
    expect(dots.filter((d) => d.classList.contains("sv-f"))).toHaveLength(R.breach);
    expect(dots.slice(-R.breach).every((d) => d.classList.contains("sv-f"))).toBe(true);
    // The short row stands on top, so the breaches close a full bottom row, together, where the pipe leaves: the
    // first dot starts at the column that makes the rest fill whole rows of 11 (phone) and of 17 (from sm).
    for (const [cols, v] of [[11, "--sv-s"], [17, "--sv-s-sm"]] as const) {
      const start = Number((grid as HTMLElement).style.getPropertyValue(v));
      expect(start).toBeGreaterThanOrEqual(1);
      expect(start).toBeLessThanOrEqual(cols);
      expect((R.proposals - (cols - start + 1)) % cols).toBe(0);
    }
    expect(reached!.querySelectorAll(".sv-d.sv-f")).toHaveLength(R.reached);
    expect(text(sieve.querySelector(".sv-end")!)).toBe(`${n(R.allowed)}let through`);
    expect(sieve.getAttribute("aria-label")).toBe(
      `${n(R.proposals)} dots, one per trade proposal Claude made in the replay; the last ${n(R.breach)} are filled: they would have broken a rule. ${n(R.reached)} reached the vault; it let ${n(R.allowed)} through.`,
    );
  });

  // PLAN PR 7: on the landing the Rehearsal chip's gloss ("a copy of Base, no real money") says what a rehearsal is, as
  // the prototype has it, so the lead under the headline stays on /proof's card, where no chip carries the gloss.
  it("says under its headline what a rehearsal is, with no figure in it", () => {
    const want =
      "A rehearsal puts the vault on a copy of Base, where no real money moves: Claude's own trades replayed, attempts to trick Claude, and bad trades sent straight to the vault.";
    expect([...card().querySelectorAll("[data-rehearsal-lead]")].map(text)).toEqual([want]);
    expect(want).not.toMatch(/\d/);
  });

  it("sets each file's label, word for word, beside its REHEARSAL chip", () => {
    const s = card();
    const chips = [...s.querySelectorAll<HTMLElement>("[data-evidence]")];
    expect(chips.map((c) => [c.getAttribute("data-evidence"), text(c), text(c.parentElement!)])).toEqual([
      ["rehearsal", "Rehearsal", `Rehearsal${summary.label}`],
      ["rehearsal", "Rehearsal", `Rehearsal${fuzz.label}`],
    ]);
  });

  it("never says the words the amendment bans here", () => {
    const s = card();
    const words = text(s);
    for (const banned of ["all refused", `${n(H.direct)} of ${n(H.direct)}`, "skipping Claude", "never fooled", "could not be tricked", "slipped", "bounty", "reward"]) {
      expect(words.toLowerCase(), banned).not.toContain(banned.toLowerCase());
    }
    // "got through" belongs to the direct tile (and the title), never to tile 1.
    const tiles = [...s.querySelectorAll("[data-rehearsal-tile]")].map(text);
    expect(tiles[0]).not.toContain("got through");
    expect(tiles[1]).toContain("got through");
  });
});

describe("where the rehearsal stands", () => {
  it("follows How it works on the landing and comes before the visitor's turn, #ask (PLAN PR 7)", () => {
    const page = readFileSync(join(__dirname, "..", "app/(site)/page.tsx"), "utf8");
    const at = page.indexOf("<PaperRehearsal />");
    expect(at).toBeGreaterThan(page.indexOf("<HowItWorks />"));
    expect(at).toBeLessThan(page.indexOf("<YourTurn />"));
  });

  it("links the Weighbook's rows 3 and 4 down to it on /proof, where the Weighbook stands since the paper redesign", () => {
    expect(REHEARSAL_DOWN).toEqual({
      "red-team": { href: "#rehearsal", label: "In rehearsal" },
      fuzz: { href: "#rehearsal", label: "In rehearsal" },
    });
    const proof = render(<ProofPage />).container;
    expect(proof.querySelectorAll("#rehearsal")).toHaveLength(1);
    const downs = [...proof.querySelectorAll<HTMLAnchorElement>("[data-weighbook] a[data-wb-down]")];
    expect(downs.map((a) => [a.closest("[data-wb-row]")!.getAttribute("data-wb-row"), a.getAttribute("href")])).toEqual([
      ["red-team", "#rehearsal"],
      ["fuzz", "#rehearsal"],
    ]);
  });

  it("stands on /proof between the lead and the counts, with the small heading of the page's sections", () => {
    const proof = render(<ProofPage />).container;
    const order = [...proof.querySelectorAll("h1, h2")].map((h) => h.id || h.tagName);
    expect(order.indexOf("rehearsal-title")).toBeLessThan(order.indexOf("counts-title"));
    expect(order.indexOf("rehearsal-title")).toBeGreaterThan(order.indexOf("H1"));
    expect(proof.querySelector("#rehearsal-title")!.className).not.toContain("h2");
  });
});
