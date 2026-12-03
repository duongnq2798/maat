// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Read by path: Vitest runs in web/.
const src = (rel: string) => readFileSync(rel, "utf8");

/** The parts only `/` renders: their night form is written in (spec 2026-12-03 section 2.2, the exceptions table). */
const LANDING_ONLY = [
  "components/sections/Vault.tsx",
  "components/sections/HeroCard.tsx",
  "components/DecisionEngine.tsx",
  "components/Simulator.tsx",
  "components/RealVault.tsx",
  "components/ui/CodePanel.tsx",
  "components/sections/Mandate.tsx",
  "components/instrument/ThumbBar.tsx",
  "components/sections/Film.tsx",
  "components/sections/RefusalGroups.tsx",
  "components/charts/WeekChart.tsx",
] as const;

describe("the night exceptions (spec 2026-12-03 section 2.2)", () => {
  it.each(LANDING_ONLY)("%s keeps no white surface, no white text and no ink-tinted shadow", (file) => {
    const text = src(file);
    expect(text).not.toMatch(/\bbg-white\b/);
    expect(text).not.toMatch(/\btext-white\b/);
    expect(text).not.toMatch(/color-mix\(in_srgb,var\(--color-ink\)/);
  });

  it("sets the engine's and the simulator's verdict plates on night-2, the word lit and the border its lamp's", () => {
    for (const file of ["components/DecisionEngine.tsx", "components/Simulator.tsx"]) {
      const text = src(file);
      expect(text, file).not.toMatch(/"bg-(ink|accent|refuse)"/);
      expect(text, file).toContain('"border-lamp-pass" : "border-lamp-refuse"');
      expect(text, file).toContain('"text-pass-lit" : "text-refuse-lit"');
      expect(text, file).toContain('FAIL: "bg-night-2 text-refuse-lit ring-1 ring-inset ring-lamp-refuse"');
    }
  });

  it("rings the hot refusal on #reasons in lamp-refuse, refuse-lit on night-2", () => {
    const text = src("components/sections/RefusalGroups.tsx");
    expect(text).toContain('hot ? "bg-night-2 text-refuse-lit ring-1 ring-inset ring-lamp-refuse" : "bg-line-soft text-ink"');
    expect(text).toContain("[&>:first-child]:bg-night-2");
    expect(text).toContain("[&>:first-child]:ring-lamp-refuse");
  });

  it("gives the parts the light pages share a night form through the night: variant only", () => {
    expect(src("components/live/NavDock.tsx")).toContain('"nav-bar relative z-30 bg-white night:bg-night lg:sticky lg:top-0"');
    expect(src("components/sections/Nav.tsx")).toContain("bg-white night:bg-night-2");
    expect(src("components/sections/Nav.tsx")).toContain("night:shadow-[0_18px_40px_-18px_rgb(0_0_0/0.7)]");
    expect(src("components/ui/DataBadge.tsx")).toContain("bg-white night:bg-night-2");
  });

  it("lays the film's player on night, the page's own ground, never a white or an ink box", () => {
    expect(src("components/sections/Film.tsx")).toContain("rounded-[20px] border border-line bg-night lg:col-start-2");
  });

  it("sets the event panel on a night-2 plate with lcd words", () => {
    const text = src("components/ui/CodePanel.tsx");
    expect(text).toContain('"overflow-x-auto rounded-[20px] border border-night-line bg-night-2 p-7 text-lcd-2"');
    expect(text).toContain('<span className="text-lcd">Decision</span>');
  });

  it("rings the selected tab in pass-lit, so the state reads on its night-line track (the plan's ruling)", () => {
    for (const file of ["components/sections/HeroCard.tsx", "components/DecisionEngine.tsx"]) {
      const text = src(file);
      expect(text, file).toContain('? "bg-night-2 text-lcd ring-1 ring-inset ring-pass-lit"');
      expect(text, file).not.toContain("shadow-[0_1px_2px");
    }
  });

  it("draws the market-hours chart's feed bars in lamp-pass, never the night-2 the remap would give them", () => {
    const text = src("components/charts/WeekChart.tsx");
    expect(text).not.toContain("fill-accent-soft");
    expect(text.match(/data-part="feed"/g)).toHaveLength(2);
    expect(text.match(/className="fill-lamp-pass"/g)).toHaveLength(2);
  });

  it("lets the hall's glow read through the live strip's window on night, its bezel kept", () => {
    expect(src("components/live/LiveStrip.tsx")).toContain('className="weigh-grid relative pt-2 pb-2 text-[13px] leading-5 night:bg-transparent"');
  });

  it("sets the Mandate chips in a night well on the night-2 section", () => {
    expect(src("components/sections/Mandate.tsx")).toContain('className="rounded-full border border-line bg-night px-3 py-2 font-mono text-xs"');
  });
});
