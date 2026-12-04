// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Read by path: Vitest runs in web/.
const src = (rel: string) => readFileSync(rel, "utf8");

/**
 * The parts of `/` outside the night band (spec 2026-12-03 amendment 1, section 1.3): the hero and its card, the film,
 * the sections after the band, the nav and the ThumbBar. Each keeps its light form, as it stood before the whole landing
 * went night at 24f5ee5f (section 1.4, item 4).
 */
const PAPER = [
  "components/sections/Hero.tsx",
  "components/sections/Vault.tsx",
  "components/sections/HeroCard.tsx",
  "components/DecisionEngine.tsx",
  "components/Simulator.tsx",
  "components/RealVault.tsx",
  "components/ui/CodePanel.tsx",
  "components/ui/DataBadge.tsx",
  "components/sections/Mandate.tsx",
  "components/instrument/ThumbBar.tsx",
  "components/sections/Film.tsx",
  "components/sections/FilmPoster.tsx",
  "components/sections/RefusalGroups.tsx",
  "components/charts/WeekChart.tsx",
  "components/live/NavDock.tsx",
  "components/sections/Nav.tsx",
] as const;

/**
 * A night class: a night ground, a lit word, a lamp, or the night: variant. The instrument's lcd text stays allowed: it
 * is how a dark panel on paper (the event panel's ink plate) writes, where amendment 1 section 2.1 bans ink-3.
 */
const NIGHT_CLASS = /\b(night:|bg-night|text-(pass|refuse)-lit|ring-(pass|refuse)-lit|(bg|border|ring|fill|stroke)-lamp-)/;

describe("the theme split (spec 2026-12-03 amendment 1, section 1)", () => {
  it.each(PAPER)("%s keeps its paper form: no night ground, lit word, lamp or night: variant", (file) => {
    expect(src(file)).not.toMatch(NIGHT_CLASS);
  });

  it("restores the light verdict plates: a refusal white on ink, an allowed one the accent tint, a bill neutral", () => {
    const vault = src("components/sections/Vault.tsx");
    expect(vault).toContain('refused: { box: "bg-ink text-white"');
    expect(vault).toContain('allowed: { box: "border border-accent-soft bg-accent-tint text-ink"');
    expect(vault).toContain('bill: { box: "border border-line bg-surface-soft text-ink"');
    for (const file of ["components/DecisionEngine.tsx", "components/Simulator.tsx"]) {
      const text = src(file);
      expect(text, file).toContain('FAIL: "bg-refuse text-white"');
      expect(text, file).toContain('? "bg-accent" : "bg-ink"');
    }
  });

  it("restores the light selected tab, the hot refusal chip, the feed bars, the event panel and the film's ink box", () => {
    for (const file of ["components/sections/HeroCard.tsx", "components/DecisionEngine.tsx"]) {
      expect(src(file), file).toContain('? "bg-white text-ink shadow-[0_1px_2px_color-mix(in_srgb,var(--color-ink)_12%,transparent)]"');
    }
    expect(src("components/sections/RefusalGroups.tsx")).toContain('hot ? "bg-refuse text-white" : "bg-line-soft text-ink"');
    expect(src("components/charts/WeekChart.tsx").match(/className="fill-accent-soft"/g)).toHaveLength(2);
    expect(src("components/ui/CodePanel.tsx")).toContain('className="overflow-x-auto rounded-[20px] bg-ink p-7 text-line"');
    expect(src("components/sections/Film.tsx")).toContain("rounded-[20px] border border-line bg-ink lg:col-start-2");
  });

  it("keeps the nav opaque white on paper, sticky from lg, with no translucency or blur (section 1.4, item 5)", () => {
    const dock = src("components/live/NavDock.tsx");
    expect(dock).toContain('className="nav-bar relative z-30 bg-white lg:sticky lg:top-0"');
    expect(dock).not.toMatch(/backdrop-|bg-white\/|bg-bg\/|opacity-/);
    // The live strip is a dark instrument on paper too: its window keeps its chassis ground, not the band's see-through one.
    expect(src("components/live/LiveStrip.tsx")).not.toContain("night:");
  });

  it("drops the film poster's night print: the poster shows as posted", () => {
    expect(src("app/globals.css")).not.toContain("hue-rotate");
    expect(src("components/sections/FilmPoster.tsx")).not.toContain("data-played");
  });

  it("draws the record under the hero on paper, in Base Blue and ember, with no night token (amendment 2, ruling M1)", () => {
    const record = src("components/sections/Record.tsx") + src("components/sections/section-css.ts");
    expect(record).not.toMatch(/data-world=|tone="night"|color-night|lcd|pass-lit|refuse-lit/);
    expect(record).toContain("var(--color-accent)");
    expect(record).toContain("var(--color-refuse)");
  });
});
