# Night Hall PR 2: The Night World and the Wall of Marks Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn `/` night through one wrapper and one token remap, give every part that used ink as a dark surface its
own night form, stand the hall (`HallArt`, `HallGlow`) behind the hero, and replace OnTheRecord's three tabs with
`SigilWall`: one mark per recorded Decision, a featured line, a reserved row and the spec plate. Every other page stays
light.

**Architecture:**
- `app/(site)/page.tsx` wraps everything it renders in one `<div data-world="night">` and exports its own `viewport`.
- `app/globals.css` gains one appended "Night Hall" section:
  - the `night:` custom variant;
  - the remap of the light tokens inside the wrapper, by `var()` only (`line-strong` by a `color-mix()` of two
    tokens, so control borders keep 3:1);
  - the body ground under `:root:has(...)`;
  - the ruler and Balance overrides on night, and the simulator time slider's session band;
  - the glow's hooks;
  - the wall's tile and featured-line CSS.
- Landing-only components get their night form written in. Shared components (Nav menu, NavDock, DataBadge) get it
  through `night:`.
- `components/sections/HallArt.tsx` holds two `aria-hidden` parts. Each is absolutely placed in the hero grid's own
  areas, behind the content. The arch's pillars stand in the gutter, outside the text, at every width.
- `lib/sigil/wall.ts` turns `DECISION_PAGES` into tiles.
- `components/sections/SigilWall.tsx` (server) renders the wall. Two small client islands sit inside it:
  - `components/sections/WallNewer.tsx` fills the reserved row from the landing's one vault read;
  - `components/sections/WallFeature.tsx` keeps the featured line on the last early-close probe pointed at or focused.

**Tech Stack:** TypeScript, React 19, Next 16 static export (`next build --webpack`), Tailwind v4 (`@theme`,
`@custom-variant`), vitest + Testing Library, Playwright + axe.

**Spec:** `docs/superpowers/specs/2026-12-03-maat-night-hall-sigils-design.md`. This plan covers sections 2.2, 2.3,
2.4, 4.1 (colour only), 4.2, 4.3 (colour only), 9, 10 and 11, as far as section 12 gives them to PR 2.

## Scope: what is PR 2 and what is PR 3

The plan follows spec section 12's split exactly.

PR 2 is `feat/night-hall-world`, stacked on PR 1 `feat/sigil-engine`:
- the wrapper and the remap;
- the exceptions;
- `HallArt`, with the neutral glow as its base style;
- `SigilWall` replacing OnTheRecord, with:
  - the featured line;
  - the reserved row;
  - the spec plate;
  - the film-promo move;
- the contrast and colour pins.

PR 3 is `feat/night-hall-motion`. It keeps:
- the first-screen strip of marks in the Weighbook (4.1);
- the three motion beats (6), including the wall's draw (Beat 3) and its unit test;
- the glow's crossfade on the live answer (2.3). This PR only exposes its two hooks, `--hall-glow` and
  `--hall-glow-opacity`;
- How it works' figure and its lighting (4.3).

Nothing in this plan animates. The only transitions are the tile's border and outline colour, over `--t-tick`.

The night tokens themselves (`--color-night`, `--color-night-2`, `--color-night-line`) shipped in PR 1 (its Task 1).
Section 12's "night tokens" for PR 2 is therefore read as the remap that puts them to use. No token is declared here.

## Global Constraints

- **Commits:**
  - Every committed file is in English.
  - Commit with `git -c user.email=59973311+duongnq2798@users.noreply.github.com commit ...` and never change git
    config.
  - Each commit message ends with the line `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
  - Never push. Never `git add` an untracked `playwright.local-*.config.ts`.
- **Working rules:**
  - Work only in `E:/APP2028/wt-night-world` (branch `feat/night-hall-world`). Every command below runs in
    `E:/APP2028/wt-night-world/web` unless it says otherwise.
  - Every commit block starts with `cd /e/APP2028/wt-night-world`, because its paths are relative to the repo root.
    Deletions and renames are staged by `git rm` and `git mv` themselves; no commit block runs `git add -u` on them.
  - Never read `.env` or `.superpowers/secrets`.
  - Never use ports 8571-8579, 4173, 4185 or 4188.
- **Builds:**
  - `next build --webpack`, under the shared lock `/e/APP2028/.next-build-lock-a` (or `-b`), taken with `mkdir` and
    released with `rmdir`.
  - `check:out` needs `NEXT_PUBLIC_SITE_URL=https://maatonbase.xyz`.
- **Imports:**
  - No new dependency.
  - Imports in `lib/sigil/*` are only `@/content/*`, `@/brand/mark`, `@/lib/docs/fork-evals-table`, or relative paths.
  - JSON imports use `with { type: "json" }` in `lib/` and `e2e/`.
- **Only `/` is night (2.2):**
  - `/ask`, `/now`, `/gap-index`, `/ledger`, `/ledger/<n>`, `/proof`, the 404 and the docs stay on the light faceplate,
    byte for byte in their markup.
  - Parts they share with `/` (Nav, NavDock, DataBadge, Footer, Weighbook) change only through the remap or the
    `night:` variant.
- **The remap (2.2):**
  - It is plain CSS inside `[data-world="night"]`, `var()` only, never a hex. The token tests read each token's first
    hex declaration, which must stay the light one.
  - The table:
    - `bg` and `surface-head` → `night`;
    - `surface-soft` → `night-2`;
    - `ink` → `lcd`;
    - `ink-body`, `ink-2`, `ink-3` and `label` → `lcd-2`;
    - `line`, `line-soft` and `grid` → `night-line`;
    - `line-strong` → `color-mix(in srgb, var(--color-lcd-2) 50%, var(--color-night-2))` (#626777: 3.48:1 on night,
      3.24:1 on night-2), a ruling below;
    - `accent` → `pass-lit`;
    - `accent-tint` and `accent-soft` → `night-2`;
    - `refuse` → `refuse-lit`;
    - `refuse-tint` → `night-2`.
  - Two light tokens that fall onto one night tone are checked wherever they carry meaning: a selected state on its
    track, a chart's bars on their card, the time slider's session on its track, a control's border on its ground.
    Each has a night form (Tasks 1 and 2) and a 3:1 pin (Task 3).
- **Theme colour:** the landing's page-level `viewport` is `{ themeColor: "#080B18" }`. `app/(site)/layout.tsx` keeps
  `themeColor: "white"`.
- **Type (2.4):**
  - No new font or weight.
  - The H1 keeps its words and its classes `text-[clamp(44px,5.4vw,78px)] font-semibold leading-[0.96] tracking-[-0.055em] [text-wrap:balance]`.
  - Only its span changes, from `text-accent` to `text-pass-lit`.
- **Copy (4.2):**
  - H2: "Every Decision leaves a mark."
  - Lead: "{N} Decisions on Base mainnet, each drawn from its own transaction hash. The vault refused {R}." N and R are
    written in words when 12 or less. Both carry `data-record`.
  - Reserved row: "k newer since this record → the ledger" (k carries `data-live`), or "Recorded at block 64,939,215".
  - Tile senders: "Claude", "Owner, by hand", "Probe", "Compute bill" (and "Agent's code" for the `code` kind).
- **Record size:** nothing is typed as nine. Every count, tile and row maps over `DECISION_PAGES`.
- **Motion rules held (6):**
  - The base style is the final frame.
  - No `opacity: 0` outside `@keyframes`.
  - No new reduced-motion block; the global one stays byte-pinned.
  - CLS 0 on `/`.
- **Contrast (2.1, 9):**
  - Text: 7:1 at 12 px or less, 4.5:1 above.
  - Graphics that carry meaning: 3:1.
  - No `text-(accent|refuse|ink-2|ink|ink-body|ink-3|label)` in a class list that sets
    `bg-(ink|chassis-2|night|night-2)` in `components` (its root files), `components/charts`,
    `components/instrument`, `components/live`, `components/sections` or `components/ui`. A one-line template is
    judged once per branch: its literal classes plus each quoted branch.
- **Weight (10):**
  - A gate or ratchet may rise only by the measured need plus at most 2%: new = ceil(measured / 500) × 500 + 500,
    which must be ≤ measured × 1.02.
  - A gate whose measured figure falls is lowered by the same rule, when that gives less than the gate today.
  - Before and after are CI figures: main's latest green CI weight log, and this PR's. A local build only sets a
    provisional figure, which is re-checked against the PR's CI weight log before merge.
  - The rise or fall is written with a comment in `e2e/weight.spec.ts` and pinned in `test/banner-guard.test.ts`.
  - The PR body states the bytes.
- **Bar (11):** a screenshot matrix at 320, 360, 390, 768 and 1440 from a production build, then the premium-product-ui
  three-lens review, with each finding adversarially verified and at most 2 fix rounds.

## Review Focus

1. **A browser without `:has()`.** Body and overscroll stay white there, so the wrapper must paint its own night ground
   and lcd text. Otherwise lcd text lands on white. Pinned by Task 1's CSS test, and by Task 7's e2e reading the
   wrapper's computed background.
2. **Leaving `/` for a light page through the night Nav.** The light page must be white again: `/ledger` keeps
   `rgb(255, 255, 255)` and has no `[data-world]`. Tested in Task 7.
3. **A newer recorded Decision with a reason other than `MARKET_CLOSED` or `OK`.** It would make the tile's first line,
   "word · reason", longer than the 208 px it is fitted to from md. Task 5 adds a unit tripwire on the set of codes,
   and Task 7 checks that no tile's words spill at 320, 390, 768 and 1440.
4. **Keyboard and pointer on the featured line.**
   - Focus or hover on tile 6 or 7 from md swaps the line. The choice stays while the pointer crosses the gap between
     tiles, moves down to read the story or leaves the wall (WCAG 1.4.13). Only Decision 3's tile brings Decision 3
     back.
   - Below md, hover never swaps.
   - With JS off, Decision 3 stays.
   Unit-tested in Task 6 and e2e-tested in Task 7.
5. **The live read finding newer Decisions while `#record` is on screen.** The reserved row fills with no shift. A
   failed or still-reading read keeps the block label. Unit-tested in Task 6 (`newerCount`) and e2e-tested with CLS in
   Task 7.
6. **Two light tokens that collapse onto one night tone.** The remap sends several light tokens to `night-2` or
   `night-line`, and a part that told two of them apart loses its meaning. The known cases each get a night form and
   a 3:1 pin:
   - the engine card's selected tab on its track (Task 2);
   - the market-hours chart's feed bars on their card (Task 2);
   - the time slider's session band on its track (Task 1);
   - control borders on night and night-2 (Task 1).
   A source scan cannot know a part's ground, so the review's contrast lens (Task 8 Step 7) looks for any other case.

---

### Task 1: The night world (wrapper, remap, body, variant, theme colour)

**Files:**
- Modify: `web/app/globals.css` (append a section at the very end of the file)
- Modify: `web/app/(site)/page.tsx`
- Create: `web/test/night-world.test.tsx`

**Interfaces:**
- Produces:
  - the CSS custom variant `night:` (Tailwind), true inside `[data-world="night"]`;
  - the attribute `data-world="night"` on one div;
  - `export const viewport: Viewport` in `app/(site)/page.tsx`.
  - The night CSS section starts with the comment line `/* Night Hall (spec 2026-12-03 section 2.2)`. Later tasks
    append their rules inside its `@layer components` block.

- [ ] **Step 1: Write the failing test** `web/test/night-world.test.tsx`

```tsx
import { readFileSync } from "node:fs";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import Page, { viewport } from "@/app/(site)/page";

// Read by path: Vitest runs in web/.
const css = readFileSync("app/globals.css", "utf8");
/** The Night Hall section: from its opening comment to the end of the sheet. */
const night = css.slice(css.indexOf("/* Night Hall (spec 2026-12-03 section 2.2)"));

/** Spec 2026-12-03 section 2.2: each light token and what it points at inside the wrapper. */
const REMAP: Readonly<Record<string, string>> = {
  bg: "var(--color-night)",
  "surface-head": "var(--color-night)",
  "surface-soft": "var(--color-night-2)",
  ink: "var(--color-lcd)",
  "ink-body": "var(--color-lcd-2)",
  "ink-2": "var(--color-lcd-2)",
  "ink-3": "var(--color-lcd-2)",
  label: "var(--color-lcd-2)",
  line: "var(--color-night-line)",
  "line-soft": "var(--color-night-line)",
  // The plan's ruling: control borders (the second CTA, the simulator's inputs) keep 3:1 on night and night-2.
  "line-strong": "color-mix(in srgb, var(--color-lcd-2) 50%, var(--color-night-2))",
  grid: "var(--color-night-line)",
  accent: "var(--color-pass-lit)",
  "accent-tint": "var(--color-night-2)",
  "accent-soft": "var(--color-night-2)",
  refuse: "var(--color-refuse-lit)",
  "refuse-tint": "var(--color-night-2)",
};

describe("the night world (spec 2026-12-03 section 2.2)", () => {
  it("appends one Night Hall section after everything the sheet held", () => {
    expect(css.indexOf("/* Night Hall (spec 2026-12-03 section 2.2)")).toBeGreaterThan(css.indexOf(".wb-page .wb-row:first-child"));
    expect(css.split("/* Night Hall (spec 2026-12-03 section 2.2)")).toHaveLength(2);
  });

  it("remaps every light token inside the wrapper to its night token, by var() only and never a hex", () => {
    const rule = /\[data-world="night"\]\s*\{([^}]*)\}/.exec(night)![1]!;
    for (const [light, value] of Object.entries(REMAP)) {
      expect(rule, light).toContain(`--color-${light}: ${value};`);
    }
    expect([...rule.matchAll(/--color-[a-z0-9-]+:/g)]).toHaveLength(Object.keys(REMAP).length);
    expect(rule).not.toMatch(/#[0-9A-Fa-f]{3,8}\b/);
  });

  it("paints the wrapper's own ground, so a browser without :has() still reads lcd on night (Review Focus 1)", () => {
    const rule = /\[data-world="night"\]\s*\{([^}]*)\}/.exec(night)![1]!;
    expect(rule).toMatch(/\bbackground:\s*var\(--color-night\);/);
    expect(rule).toMatch(/(^|[^-])color:\s*var\(--color-lcd\);/);
  });

  it("makes the body under the landing night too, and tells the browser its scheme is dark", () => {
    expect(night).toMatch(/:root:has\(\[data-world="night"\]\)\s*\{\s*color-scheme:\s*dark;\s*\}/);
    expect(night).toMatch(
      /:root:has\(\[data-world="night"\]\) body\s*\{\s*background:\s*var\(--color-night\);\s*color:\s*var\(--color-lcd\);\s*\}/,
    );
  });

  it("declares the night variant once, for the parts the light pages share", () => {
    expect(css.split('@custom-variant night (&:where([data-world="night"] *));')).toHaveLength(2);
  });

  it("wraps everything the landing renders in one night world, skip link first", () => {
    const { container } = render(<Page />);
    const worlds = container.querySelectorAll("[data-world]");
    expect(worlds).toHaveLength(1);
    const world = worlds[0]!;
    expect(world).toHaveAttribute("data-world", "night");
    expect(world.firstElementChild).toHaveClass("skip-link");
    for (const sel of ["[data-nav-bar]", "#main", "#top", "#record", "footer", "[data-thumb-bar]"]) {
      expect(world.querySelector(sel), sel).not.toBeNull();
    }
  });

  it("gives the browser the landing's ground as its theme colour; every other page keeps the layout's white", () => {
    expect(viewport).toEqual({ themeColor: "#080B18" });
    expect(readFileSync("app/(site)/layout.tsx", "utf8")).toContain('export const viewport: Viewport = { themeColor: "white" };');
  });

  it("hides the hero's light tick ruler on night, keeps its node, and draws any other ruler in the hall's line", () => {
    expect(night).toMatch(/\[data-world="night"\] #top > \[data-ruler\]\s*\{\s*display:\s*none;\s*\}/);
    expect(night).toMatch(/\[data-world="night"\] \[data-ruler\]\s*\{\s*--color-tick:\s*var\(--color-night-line\);\s*\}/);
  });

  it("draws every Balance on the night landing as the inverse tone does: lcd strokes and dark unlit ticks", () => {
    expect(night).toMatch(/\[data-world="night"\] \.balance\s*\{\s*--tick-off:\s*var\(--color-chassis-line\);\s*\}/);
    expect(night).toMatch(/\[data-world="night"\] \.balance > path,[\s\S]*?\{\s*stroke:\s*var\(--color-lcd\);\s*\}/);
    expect(night).toMatch(/\[data-world="night"\] \.balance rect\s*\{\s*fill:\s*var\(--color-lcd\);\s*\}/);
  });

  it("shades the time slider's NYSE session in lamp-pass over a night-line track, never night-2 under night-line", () => {
    for (const track of ["::-webkit-slider-runnable-track", "::-moz-range-track"]) {
      const rule = new RegExp(`\\[data-world="night"\\] \\.time-range${track}\\s*\\{([^}]*)\\}`).exec(night);
      expect(rule, track).not.toBeNull();
      expect(rule![1]!.replace(/\s+/g, " ")).toContain(
        "background: linear-gradient( to right, var(--color-night-line) var(--open), var(--color-lamp-pass) var(--open) var(--close), var(--color-night-line) var(--close) );",
      );
    }
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run test/night-world.test.tsx`
Expected: FAIL. `viewport` is not exported, and the Night Hall section is missing.

- [ ] **Step 3: Append the Night Hall section to `web/app/globals.css`**

Append this at the very end of the file, after the closing `}` of the `.wb-page` block:

```css

/* Night Hall (spec 2026-12-03 section 2.2): the landing, and only the landing, is night. app/(site)/page.tsx wraps
   everything it renders in one [data-world="night"]. Inside it the light tokens point at night ones, so every token
   class and the global a, .eyebrow, .lead, .card, .navlink, .wb-* and .time-range rules follow with no per-class edit,
   and :focus-visible rings in pass-lit. The remap is plain CSS with var() only, never a hex: the token tests read each
   token's first hex declaration, which stays the light one. line-strong, the control border, is a color-mix of two
   tokens instead of night-line, so the second CTA's and the simulator's borders keep 3:1 on night and night-2
   (night-line measures 1.34:1 and 1.25:1). The wrapper paints its own ground too, so a browser without :has() still
   reads lcd on night. Parts the light pages share take a night form through the night: variant; the landing's own
   parts have theirs written in (the exceptions table of section 2.2). */
@custom-variant night (&:where([data-world="night"] *));

@layer base {
  [data-world="night"] {
    --color-bg: var(--color-night);
    --color-surface-head: var(--color-night);
    --color-surface-soft: var(--color-night-2);
    --color-ink: var(--color-lcd);
    --color-ink-body: var(--color-lcd-2);
    --color-ink-2: var(--color-lcd-2);
    --color-ink-3: var(--color-lcd-2);
    --color-label: var(--color-lcd-2);
    --color-line: var(--color-night-line);
    --color-line-soft: var(--color-night-line);
    --color-line-strong: color-mix(in srgb, var(--color-lcd-2) 50%, var(--color-night-2));
    --color-grid: var(--color-night-line);
    --color-accent: var(--color-pass-lit);
    --color-accent-tint: var(--color-night-2);
    --color-accent-soft: var(--color-night-2);
    --color-refuse: var(--color-refuse-lit);
    --color-refuse-tint: var(--color-night-2);
    background: var(--color-night);
    color: var(--color-lcd);
  }
  /* The ground under the wrapper (overscroll, the gap under the ThumbBar) and the browser's own controls. */
  :root:has([data-world="night"]) {
    color-scheme: dark;
  }
  :root:has([data-world="night"]) body {
    background: var(--color-night);
    color: var(--color-lcd);
  }
}

@layer components {
  /* The hero's light tick ruler gives way to the hall's faint grid (HallArt, section 2.3). Its node stays, as
     test/instrument-hero.test.tsx pins it. Any other ruler on the landing (the Weighbook's) is drawn in the hall's
     line. */
  [data-world="night"] #top > [data-ruler] {
    display: none;
  }
  [data-world="night"] [data-ruler] {
    --color-tick: var(--color-night-line);
  }
  /* Every Balance on the night landing is drawn as tone="inverse" draws one: lcd strokes, and an unlit tick a dark
     notch. Without this, the engine card's and the fork engine's light Balances would keep MARK's ink, which their
     attributes set. */
  [data-world="night"] .balance {
    --tick-off: var(--color-chassis-line);
  }
  [data-world="night"] .balance > path,
  [data-world="night"] .balance .balance-pan > path:first-child,
  [data-world="night"] .balance .balance-beam > path:first-child {
    stroke: var(--color-lcd);
  }
  [data-world="night"] .balance rect {
    fill: var(--color-lcd);
  }
  /* The simulator's time slider shades the NYSE session of the chosen day. Through the remap alone the session would be
     night-2 against closed hours in night-line: darker than them, and 1.25:1 apart. On night the session is lamp-pass,
     3.40:1 above the track's night-line, so the window that explains a refusal reads as before. The thumb stays the
     remap's lcd. */
  [data-world="night"] .time-range::-webkit-slider-runnable-track {
    background: linear-gradient(
      to right,
      var(--color-night-line) var(--open),
      var(--color-lamp-pass) var(--open) var(--close),
      var(--color-night-line) var(--close)
    );
  }
  [data-world="night"] .time-range::-moz-range-track {
    background: linear-gradient(
      to right,
      var(--color-night-line) var(--open),
      var(--color-lamp-pass) var(--open) var(--close),
      var(--color-night-line) var(--close)
    );
  }
}
```

The two `.time-range` rules sit in `@layer components`, as the light `.time-range` rules do, and come after them in
the sheet. `[data-world="night"] .time-range::…` is the more specific selector, so it wins either way.

- [ ] **Step 4: Wrap the landing and export its viewport** in `web/app/(site)/page.tsx`

Replace the whole file with:

```tsx
import type { Viewport } from "next";
import { ThumbBar } from "@/components/instrument/ThumbBar";
import { LiveSnapshotProvider } from "@/components/live/LiveSnapshotProvider";
import { AgentBuilders } from "@/components/sections/AgentBuilders";
import { AnnouncementBar } from "@/components/sections/AnnouncementBar";
import { Film } from "@/components/sections/Film";
import { Footer } from "@/components/sections/Footer";
import { Hero } from "@/components/sections/Hero";
import { HowItWorks } from "@/components/sections/HowItWorks";
import { Mandate } from "@/components/sections/Mandate";
import { Nav } from "@/components/sections/Nav";
import { OnTheRecord } from "@/components/sections/OnTheRecord";
import { Problem } from "@/components/sections/Problem";
import { Refusals } from "@/components/sections/Refusals";
import { TreasuryLoop } from "@/components/sections/TreasuryLoop";
import { TryIt } from "@/components/sections/TryIt";
import { VaultDecisionsProvider } from "@/components/sections/VaultDecisions";
import { ASK_OPEN } from "@/content/ask-open";
import { THUMB_TRY } from "@/content/hero";

/** The night landing's ground, for the browser's own chrome (spec 2026-12-03 section 2.2). Every other page keeps the layout's white. */
export const viewport: Viewport = { themeColor: "#080B18" };

// The landing reads Base twice, each once for the whole page. LiveSnapshotProvider reads the market (spec 2026-11-23
// section 3.8): the strip, its Pause key and the ThumbBar's lamp read it. VaultDecisionsProvider reads the mainnet
// vault's Decisions with /ledger's loader once the page has hydrated: the bar and the engine card read it.
//
// The order explains before it proves (spec 2026-11-27, landing "explain in 10 seconds", section 3): what Maat is, then
// (since spec 2026-11-28, landing "a calmer first screen", section 2) three real answers of the vault to pick from, the
// film, why it matters, how it works and who can reuse it, then the simulator and the reference (the refusals, the
// mandate, the treasury loop). The stack it is built on closes the treasury loop's section, the last above the footer
// (redesign "One balance", Q8). The fork test's ledger is on /ledger, under the mainnet one.
//
// Since spec 2026-12-03 (the Night Hall, section 2.2) everything the landing renders sits in one night world, inside
// the two providers: app/globals.css remaps the light tokens inside [data-world="night"], so only `/` is night.
export default function Page() {
  return (
    <LiveSnapshotProvider>
      <VaultDecisionsProvider>
        <div data-world="night">
          <a href="#main" className="skip-link">
            Skip to content
          </a>
          <AnnouncementBar />
          <Nav />
          <main id="main" tabIndex={-1} className="outline-none">
            <Hero />
            <OnTheRecord />
            <Film />
            <Problem />
            <HowItWorks />
            <AgentBuilders />
            <TryIt />
            <Refusals />
            <Mandate />
            <TreasuryLoop />
          </main>
          <Footer onLanding />
          {/* The bar links /ask, as the hero's first CTA does, unless the owner's switch keeps /ask closed: then the simulator. */}
          <ThumbBar {...(ASK_OPEN ? {} : THUMB_TRY)} />
        </div>
      </VaultDecisionsProvider>
    </LiveSnapshotProvider>
  );
}
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npx vitest run test/night-world.test.tsx test/page.test.tsx test/tokens.test.ts test/instrument-tokens.test.ts test/night-tokens.test.ts test/instrument-meter-ruler.test.tsx test/instrument-hero.test.tsx`
Expected: PASS. If one file fails from load (vitest flakes under load), rerun only that file before suspecting the
change.

- [ ] **Step 6: Commit**

```bash
cd /e/APP2028/wt-night-world
git add web/app/globals.css "web/app/(site)/page.tsx" web/test/night-world.test.tsx
git -c user.email=59973311+duongnq2798@users.noreply.github.com commit -m "feat(web): wrap the landing in one night world that remaps the light tokens" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: The exceptions (night forms for every ink-as-surface and white part)

**Files:**
- Modify: `web/components/sections/Vault.tsx:93-102` (VERDICT_PLATE and its comment), `:153` (card shadow)
- Modify: `web/components/sections/HeroCard.tsx:70`
- Modify: `web/components/DecisionEngine.tsx:16, 93, 111, 150-156`
- Modify: `web/components/charts/WeekChart.tsx:32, 48` (only Problem renders it)
- Modify: `web/components/live/LiveStrip.tsx:255` (only the hero renders it)
- Modify: `web/components/Simulator.tsx:40, 61, 225, 288, 386-391, 413, 430, 451`
- Modify: `web/components/RealVault.tsx:113`
- Modify: `web/components/ui/CodePanel.tsx:13, 15, 20`
- Modify: `web/components/ui/DataBadge.tsx:35`
- Modify: `web/components/sections/Mandate.tsx:42`
- Modify: `web/components/sections/Nav.tsx:61`
- Modify: `web/components/live/NavDock.tsx:23`
- Modify: `web/components/instrument/ThumbBar.tsx:110`
- Modify: `web/components/sections/Film.tsx:42`
- Modify: `web/components/sections/RefusalGroups.tsx:11-12, 53, 78`
- Create: `web/test/night-exceptions.test.ts`
- Modify: `web/test/vault-bill.test.ts:14-15` (header comment) and `:183-224`, `web/test/vault-decisions.test.tsx:202-206`
- Modify: `web/e2e/smoke.spec.ts:219-237`, `web/e2e/instrument-nav.spec.ts:24-31`, `web/e2e/docs.spec.ts:1316`,
  `web/e2e/film.spec.ts:168-170, 185-190`, `web/e2e/landing-mainnet.spec.ts:331-334`

**Interfaces:**
- Consumes: the `night:` variant and the remap (Task 1).
- Produces: `VERDICT_PLATE` with the night shape below. Every plate's `tag` is now `"verdict"`.

```ts
export const VERDICT_PLATE: Readonly<Record<PlateKind, { box: string; label: string; word: string; tag: ReasonTagTone }>> = {
  refused: { box: "border border-lamp-refuse bg-night-2 text-lcd", label: "text-lcd-2", word: "text-refuse-lit", tag: "verdict" },
  allowed: { box: "border border-lamp-pass bg-night-2 text-lcd", label: "text-lcd-2", word: "text-pass-lit", tag: "verdict" },
  bill: { box: "border border-night-line bg-night-2 text-lcd", label: "text-lcd-2", word: "text-lcd", tag: "verdict" },
};
```

**The plate ruling.** On every plate, the body text is `lcd` and only the verdict word is lit.

The spec's "refuse-lit text on night-2" is kept for the word. Spreading it over the plate would not pass: the 11 px
labels and the ReasonTag code inherit the plate's colour at `opacity-80`, and refuse-lit at 80% on night-2 measures
6.0:1, under 7:1. lcd at 80% measures 10.81:1.

**The selected-tab ruling.** The spec gives the engine card's selected tab `night-2`. Its track is `bg-line-soft`,
which the remap makes `night-line`, and night-2 on night-line measures 1.25:1: the selected state would be a dent you
can barely see. The tab keeps night-2 and gains a 1 px inset ring in `pass-lit`, 6.94:1 on the track. The fork engine's
moment toggle does the same.

**The chart and window rulings.**
- The market-hours chart's "feed live" bars are `fill-accent-soft`, which the remap makes night-2: 1.07:1 on the
  card's night, so the bars that carry the chart's meaning would vanish. They are `fill-lamp-pass` on night (4.54:1),
  still apart from the session bars' pass-lit.
- The live strip's window is `READOUT_CLASS`'s chassis-2, an opaque panel. The hall's glow sits behind it and could
  never show behind the Balance it is centred on. chassis-2 on night measures 1.09:1, so the panel's ground adds
  nothing visible on night. The strip takes `night:bg-transparent`: the chassis-line bezel keeps the window, and the
  glow reads through it.
- The Mandate chips sit straight on the Mandate section, whose `bg-surface-soft` is night-2 on night. A night-2 chip
  there has no shape at all, so the chips are `bg-night`, a darker well, as white chips were on the light grey.

- [ ] **Step 1: Write the failing source test** `web/test/night-exceptions.test.ts`

```ts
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
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run test/night-exceptions.test.ts`
Expected: FAIL on every file.

- [ ] **Step 3: Vault's plates and card shadow** in `web/components/sections/Vault.tsx`

Replace:

```tsx
/**
 * The engine card's verdict plate, by kind (culture plan Q5; test/vault-bill.test.ts holds each text to its contrast).
 * Refused is the loud one, white on solid ink. Allowed is a quiet accent tint, and a paid bill a neutral plate, so
 * neither outshouts a refusal and a bill never reads as a trade or as Allowed.
 */
export const VERDICT_PLATE: Readonly<Record<PlateKind, { box: string; label: string; word: string; tag: ReasonTagTone }>> = {
  refused: { box: "bg-ink text-white", label: "opacity-80", word: "text-white", tag: "verdict" },
  allowed: { box: "border border-accent-soft bg-accent-tint text-ink", label: "text-label", word: "text-accent", tag: "neutral" },
  bill: { box: "border border-line bg-surface-soft text-ink", label: "text-label", word: "text-ink", tag: "neutral" },
};
```

with:

```tsx
/**
 * The engine card's verdict plate, by kind (culture plan Q5; test/vault-bill.test.ts holds each text to its contrast).
 * Since spec 2026-12-03 (the Night Hall, section 2.2) the card lives only on the night landing, so each plate is a
 * night-2 plate in lcd, its word lit and its border its lamp's. A refusal is refuse-lit inside lamp-refuse, an allowed
 * trade pass-lit inside lamp-pass, and a paid bill plain lcd inside the hall's line: never blue, so a bill never reads
 * as a trade or as Allowed. The ReasonTag takes the plate's lcd (tone "verdict"). Lighting the whole plate instead
 * would put its 11 px labels, at the tag's 80% opacity, under 7:1.
 */
export const VERDICT_PLATE: Readonly<Record<PlateKind, { box: string; label: string; word: string; tag: ReasonTagTone }>> = {
  refused: { box: "border border-lamp-refuse bg-night-2 text-lcd", label: "text-lcd-2", word: "text-refuse-lit", tag: "verdict" },
  allowed: { box: "border border-lamp-pass bg-night-2 text-lcd", label: "text-lcd-2", word: "text-pass-lit", tag: "verdict" },
  bill: { box: "border border-night-line bg-night-2 text-lcd", label: "text-lcd-2", word: "text-lcd", tag: "verdict" },
};
```

Replace:

```tsx
      className="card overflow-hidden shadow-[0_1px_0_var(--color-line),0_30px_80px_-30px_color-mix(in_srgb,var(--color-ink)_28%,transparent)]"
```

with:

```tsx
      className="card overflow-hidden shadow-[0_1px_0_var(--color-line),0_30px_80px_-30px_rgb(0_0_0/0.6)]"
```

- [ ] **Step 4: The engine card's selected tab** in `web/components/sections/HeroCard.tsx`

Replace:

```tsx
                  ? "bg-white text-ink shadow-[0_1px_2px_color-mix(in_srgb,var(--color-ink)_12%,transparent)]"
```

with:

```tsx
                  ? "bg-night-2 text-lcd ring-1 ring-inset ring-pass-lit"
```

The track at `:49` stays `bg-line-soft` (night-line on night); the ring is what marks the state (the selected-tab
ruling).

- [ ] **Step 5: The fork engine** in `web/components/DecisionEngine.tsx`

Replace `  FAIL: "bg-refuse text-white",` with:

```tsx
  FAIL: "bg-night-2 text-refuse-lit ring-1 ring-inset ring-lamp-refuse",
```

Replace:

```tsx
    <div className="card overflow-hidden shadow-[0_1px_0_var(--color-line),0_30px_80px_-30px_color-mix(in_srgb,var(--color-ink)_28%,transparent)]">
```

with:

```tsx
    <div className="card overflow-hidden shadow-[0_1px_0_var(--color-line),0_30px_80px_-30px_rgb(0_0_0/0.6)]">
```

Replace:

```tsx
                    ? "bg-white text-ink shadow-[0_1px_2px_color-mix(in_srgb,var(--color-ink)_12%,transparent)]"
```

with:

```tsx
                    ? "bg-night-2 text-lcd ring-1 ring-inset ring-pass-lit"
```

Replace:

```tsx
          className={`anim-stamp flex flex-wrap items-center justify-between gap-3 rounded-[14px] px-[18px] py-4 text-white ${
            moment.allowed ? "bg-accent" : "bg-ink"
          }`}
        >
          <div className="flex flex-col gap-0.5">
            <span className="font-mono text-[11px] opacity-80">VAULT DECISION</span>
            <span className="text-[26px] font-semibold tracking-[-0.03em]">{moment.allowed ? "Allowed" : "Refused"}</span>
```

with:

```tsx
          className={`anim-stamp flex flex-wrap items-center justify-between gap-3 rounded-[14px] border bg-night-2 px-[18px] py-4 text-lcd ${
            moment.allowed ? "border-lamp-pass" : "border-lamp-refuse"
          }`}
        >
          <div className="flex flex-col gap-0.5">
            <span className="font-mono text-[11px] opacity-80">VAULT DECISION</span>
            <span className={`text-[26px] font-semibold tracking-[-0.03em] ${moment.allowed ? "text-pass-lit" : "text-refuse-lit"}`}>
              {moment.allowed ? "Allowed" : "Refused"}
            </span>
```

- [ ] **Step 6: The simulator** in `web/components/Simulator.tsx`

Replace `  FAIL: "bg-refuse text-white",` with:

```tsx
  FAIL: "bg-night-2 text-refuse-lit ring-1 ring-inset ring-lamp-refuse",
```

Replace:

```tsx
        on ? "border-ink bg-ink text-white" : "border-line-strong bg-white text-ink hover:border-ink"
```

with:

```tsx
        on ? "border-ink bg-ink text-bg" : "border-line-strong bg-night-2 text-lcd hover:border-ink"
```

Replace:

```tsx
            <div className="flex min-h-10 items-center rounded-full border border-line-strong bg-white pl-3.5 pr-2 focus-within:border-ink">
```

with:

```tsx
            <div className="flex min-h-10 items-center rounded-full border border-line-strong bg-night-2 pl-3.5 pr-2 focus-within:border-ink">
```

Replace:

```tsx
              className="min-h-10 rounded-full border border-line-strong bg-white px-3.5 font-mono text-sm text-ink"
```

with:

```tsx
              className="min-h-10 rounded-full border border-line-strong bg-night-2 px-3.5 font-mono text-sm text-lcd"
```

Replace:

```tsx
            className={`flex flex-col gap-2 rounded-[14px] px-[18px] py-4 text-white ${result.allowed ? "bg-accent" : "bg-ink"}`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-col gap-0.5">
                <span className="font-mono text-[11px] opacity-80">IF EXECUTED NOW · SIMULATED</span>
                <span className="text-[26px] font-semibold tracking-[-0.03em]">{result.allowed ? "Allowed" : "Refused"}</span>
```

with:

```tsx
            className={`flex flex-col gap-2 rounded-[14px] border bg-night-2 px-[18px] py-4 text-lcd ${result.allowed ? "border-lamp-pass" : "border-lamp-refuse"}`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-col gap-0.5">
                <span className="font-mono text-[11px] opacity-80">IF EXECUTED NOW · SIMULATED</span>
                <span className={`text-[26px] font-semibold tracking-[-0.03em] ${result.allowed ? "text-pass-lit" : "text-refuse-lit"}`}>
                  {result.allowed ? "Allowed" : "Refused"}
                </span>
```

Replace:

```tsx
          <button type="button" onClick={copyLink} className="pill-line cursor-pointer bg-white">
```

with:

```tsx
          <button type="button" onClick={copyLink} className="pill-line cursor-pointer bg-night-2">
```

Replace:

```tsx
              className="min-h-10 w-full min-w-0 rounded-[10px] border border-line-strong bg-white px-3 font-mono text-xs text-ink"
```

with:

```tsx
              className="min-h-10 w-full min-w-0 rounded-[10px] border border-line-strong bg-night-2 px-3 font-mono text-xs text-lcd"
```

Replace:

```tsx
              className="min-h-9 cursor-pointer rounded-full border border-line-strong bg-white px-3.5 text-xs font-medium text-ink hover:border-ink disabled:cursor-not-allowed disabled:opacity-50"
```

with:

```tsx
              className="min-h-9 cursor-pointer rounded-full border border-line-strong bg-night-2 px-3.5 text-xs font-medium text-lcd hover:border-ink disabled:cursor-not-allowed disabled:opacity-50"
```

- [ ] **Step 7: The real vault's button** in `web/components/RealVault.tsx`

Replace:

```tsx
          className="min-h-9 cursor-pointer rounded-full border border-line-strong bg-white px-3.5 text-xs font-medium text-ink hover:border-ink disabled:cursor-not-allowed disabled:opacity-50"
```

with:

```tsx
          className="min-h-9 cursor-pointer rounded-full border border-line-strong bg-night-2 px-3.5 text-xs font-medium text-lcd hover:border-ink disabled:cursor-not-allowed disabled:opacity-50"
```

- [ ] **Step 8: The event panel** in `web/components/ui/CodePanel.tsx` (rendered only by How it works)

Replace `      className="overflow-x-auto rounded-[20px] bg-ink p-7 text-line"` with:

```tsx
      className="overflow-x-auto rounded-[20px] border border-night-line bg-night-2 p-7 text-lcd-2"
```

Replace `      <div className="mb-[18px] flex flex-wrap justify-between gap-x-4 gap-y-1 font-mono text-xs text-ink-3">` with:

```tsx
      <div className="mb-[18px] flex flex-wrap justify-between gap-x-4 gap-y-1 font-mono text-xs text-lcd-2">
```

Replace `<span className="text-white">Decision</span>` with `<span className="text-lcd">Decision</span>`.

The code colours keep their contrast on night-2: `code-key` measures 7.62:1 and `code-type` 10.40:1.

- [ ] **Step 9: The shared parts, through `night:`**

In `web/components/ui/DataBadge.tsx`, replace:

```tsx
      className={["shrink-0 whitespace-nowrap rounded-md border border-line bg-white px-1.5 py-0.5 leading-4 tracking-[0.08em]", className]
```

with:

```tsx
      className={["shrink-0 whitespace-nowrap rounded-md border border-line bg-white night:bg-night-2 px-1.5 py-0.5 leading-4 tracking-[0.08em]", className]
```

In `web/components/sections/Nav.tsx`, replace:

```tsx
            <div className="absolute right-0 top-full z-40 mt-2 flex w-52 flex-col gap-1 rounded-[14px] border border-line bg-white p-1.5 shadow-[0_18px_40px_-18px_color-mix(in_srgb,var(--color-ink)_35%,transparent)]">
```

with:

```tsx
            <div className="absolute right-0 top-full z-40 mt-2 flex w-52 flex-col gap-1 rounded-[14px] border border-line bg-white night:bg-night-2 p-1.5 shadow-[0_18px_40px_-18px_color-mix(in_srgb,var(--color-ink)_35%,transparent)] night:shadow-[0_18px_40px_-18px_rgb(0_0_0/0.7)]">
```

In `web/components/live/NavDock.tsx`, replace:

```tsx
    <div ref={bar} data-nav-bar="" className="nav-bar relative z-30 bg-white lg:sticky lg:top-0">
```

with:

```tsx
    <div ref={bar} data-nav-bar="" className="nav-bar relative z-30 bg-white night:bg-night lg:sticky lg:top-0">
```

- [ ] **Step 10: The landing's other white and ink parts**

In `web/components/sections/Mandate.tsx`, replace:

```tsx
              <li key={t} className="rounded-full border border-line bg-white px-3 py-2 font-mono text-xs">
```

with:

```tsx
              <li key={t} className="rounded-full border border-line bg-night px-3 py-2 font-mono text-xs">
```

In `web/components/charts/WeekChart.tsx`, replace `className="fill-accent-soft"` with `className="fill-lamp-pass"` in
both `data-part="feed"` rects (`:32` and `:48`). WeekChart is rendered only by `components/sections/Problem.tsx`, so
the night form is written in (the chart ruling). Its other parts follow the remap: the session bars' `fill-accent` is
pass-lit, the hatch's `refuse-tint` ground is night-2 under `refuse-hatch` strokes (10.48:1), and the labels are lcd-2
and refuse-lit.

In `web/components/live/LiveStrip.tsx`, replace:

```tsx
      className="weigh-grid relative pt-2 pb-2 text-[13px] leading-5"
```

with:

```tsx
      className="weigh-grid relative pt-2 pb-2 text-[13px] leading-5 night:bg-transparent"
```

and replace the one-line doc comment above `function Strip`,
`/** The strip itself, on the page's one snapshot, in its chassis window. */`, with:

```tsx
/**
 * The strip itself, on the page's one snapshot, in its chassis window. On the night landing the window's ground is
 * transparent (spec 2026-12-03 section 2.3, the Night Hall plan's window ruling): chassis-2 is 1.09:1 on night, so the
 * bezel keeps the window and the hall's glow reads through it behind the Balance.
 */
```
`READOUT_CLASS` is unchanged, so `test/instrument-readout.test.tsx` holds. The `night:` utility comes after the plain
`bg-chassis-2` in Tailwind's output, so it wins inside the wrapper, as the shared parts' `night:` forms do.

In `web/components/instrument/ThumbBar.tsx`, replace:

```tsx
      className="thumb-bar fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white md:hidden"
```

with:

```tsx
      className="thumb-bar fixed inset-x-0 bottom-0 z-40 border-t border-line bg-night-2 md:hidden"
```

In `web/components/sections/Film.tsx`, replace `rounded-[20px] border border-line bg-ink lg:col-start-2` with
`rounded-[20px] border border-line bg-night lg:col-start-2` (the rest of that class string is unchanged).

In `web/components/sections/RefusalGroups.tsx`, replace:

```tsx
 * The highlighted refusal keeps its filled red highlight, on its label. ReasonTag renders the label as its first child
 * and the code as its last, so these child selectors fill the label only and leave the code a muted tag.
 */
const HOT_LABEL =
  "[&>:first-child]:rounded-md [&>:first-child]:bg-refuse [&>:first-child]:px-2 [&>:first-child]:py-[3px] [&>:first-child]:text-white";
```

with:

```tsx
 * The highlighted refusal keeps its highlight, on its label: on the night landing (spec 2026-12-03 section 4.3) refuse-lit
 * on night-2, ringed in lamp-refuse. ReasonTag renders the label as its first child and the code as its last, so these
 * child selectors mark the label only and leave the code a muted tag.
 */
const HOT_LABEL =
  "[&>:first-child]:rounded-md [&>:first-child]:bg-night-2 [&>:first-child]:px-2 [&>:first-child]:py-[3px] [&>:first-child]:text-refuse-lit [&>:first-child]:ring-1 [&>:first-child]:ring-inset [&>:first-child]:ring-lamp-refuse";
```

Replace `        className="pill-line cursor-pointer scroll-mt-4 self-start bg-white"` with:

```tsx
        className="pill-line cursor-pointer scroll-mt-4 self-start bg-night-2"
```

Replace:

```tsx
                    className={`rounded-md px-2 py-[3px] text-sm font-medium ${hot ? "bg-refuse text-white" : "bg-line-soft text-ink"}`}
```

with:

```tsx
                    className={`rounded-md px-2 py-[3px] text-sm font-medium ${hot ? "bg-night-2 text-refuse-lit ring-1 ring-inset ring-lamp-refuse" : "bg-line-soft text-ink"}`}
```

- [ ] **Step 11: Move the unit colour pins** (spec section 9, "Light colour pins on `/`")

In `web/test/vault-bill.test.ts`, replace the header comment at `:14-15`:

```ts
// The landing's bill rows (culture plan Q5): a PAY_EXPENSE reads as a bill, in the Weighing card's words, on a neutral
// plate; the Allowed plate is a quiet accent tint; Refused keeps its solid ink plate.
```

with:

```ts
// The landing's bill rows (culture plan Q5): a PAY_EXPENSE reads as a bill, in the Weighing card's words, on a neutral
// plate. Since spec 2026-12-03 (the Night Hall, section 2.2) every plate is night-2 in lcd, its word lit and its border
// its lamp's; a bill's is the hall's line, never blue.
```

Then replace everything from the line `/** WCAG 2.2 contrast ratio of two tokens of app/globals.css. */` (`:183`) to
the end of the file (`:224`) with:

```ts
/** A token's hex, or a "#RRGGBB" colour as given. */
function hexOf(colour: string): string {
  if (colour.startsWith("#")) return colour.toUpperCase();
  const hex = TOKENS.get(colour);
  if (hex === undefined) throw new Error(`no --color-${colour} in app/globals.css`);
  return hex;
}

/** WCAG 2.2 contrast ratio of two colours: tokens of app/globals.css, or "#RRGGBB". */
function contrast(fg: string, bg: string): number {
  const lum = (colour: string) => {
    const n = Number.parseInt(hexOf(colour).slice(1), 16);
    const c = (v: number) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
    return 0.2126 * c((n >> 16) & 255) + 0.7152 * c((n >> 8) & 255) + 0.0722 * c(n & 255);
  };
  const [hi, lo] = [lum(fg), lum(bg)].sort((a, b) => b - a) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** `fg` at `alpha` over `bg`, as the browser composites it: "#RRGGBB". */
function over(fg: string, bg: string, alpha: number): string {
  const [f, b] = [Number.parseInt(hexOf(fg).slice(1), 16), Number.parseInt(hexOf(bg).slice(1), 16)];
  const channel = (shift: number) => Math.round(alpha * ((f >> shift) & 255) + (1 - alpha) * ((b >> shift) & 255));
  return `#${[16, 8, 0].map((s) => channel(s).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
}

/** The one token a class list sets with `prefix-`, as in "bg-night-2". */
function token(classes: string, prefix: "bg" | "text" | "border"): string {
  const found = [...classes.matchAll(new RegExp(`(?:^|\\s)${prefix}-([a-z][a-z0-9-]*)(?=\\s|$)`, "g"))].map((m) => m[1]!).filter((t) => TOKENS.has(t));
  expect(found, `${prefix}- in "${classes}"`).toHaveLength(1);
  return found[0]!;
}

describe("the verdict plates on the night landing (contrast, spec 2026-12-03 section 2.2)", () => {
  it("sets every plate on night-2 in lcd, lights only the word, and borders it with its lamp, a bill never blue", () => {
    for (const kind of ["refused", "allowed", "bill"] as const) {
      const p = VERDICT_PLATE[kind];
      expect(token(p.box, "bg"), kind).toBe("night-2");
      expect(token(p.box, "text"), kind).toBe("lcd");
      expect(token(p.label, "text"), kind).toBe("lcd-2");
      expect(p.tag, kind).toBe("verdict");
    }
    expect(token(VERDICT_PLATE.refused.word, "text")).toBe("refuse-lit");
    expect(token(VERDICT_PLATE.refused.box, "border")).toBe("lamp-refuse");
    expect(token(VERDICT_PLATE.allowed.word, "text")).toBe("pass-lit");
    expect(token(VERDICT_PLATE.allowed.box, "border")).toBe("lamp-pass");
    expect(token(VERDICT_PLATE.bill.word, "text")).toBe("lcd");
    expect(token(VERDICT_PLATE.bill.box, "border")).toBe("night-line");
    for (const kind of ["refused", "allowed", "bill"] as const) {
      expect(VERDICT_PLATE[kind].box).not.toMatch(/(^|\s)bg-(ink|accent|refuse|white)(\s|$)/);
    }
  });

  it.each(["refused", "allowed", "bill"] as const)("gives every text on the %s plate its minimum contrast", (kind) => {
    const p = VERDICT_PLATE[kind];
    const bg = token(p.box, "bg");
    // The verdict word, 26 px semibold: 4.5:1 or more.
    expect(contrast(token(p.word, "text"), bg)).toBeGreaterThanOrEqual(4.5);
    // The small mono labels (VAULT DECISION, the gas), at 11 px: 7:1 or more.
    expect(contrast(token(p.label, "text"), bg)).toBeGreaterThanOrEqual(7);
    // The ReasonTag in its "verdict" tone takes the plate's lcd; its 11 px code is that at 80%: 7:1 or more.
    expect(contrast(token(p.box, "text"), bg)).toBeGreaterThanOrEqual(7);
    expect(contrast(over(token(p.box, "text"), bg, 0.8), bg)).toBeGreaterThanOrEqual(7);
  });

  it("borders a verdict plate with a lamp that reads as a graphic, 3:1 or more on night-2", () => {
    expect(contrast("lamp-refuse", "night-2")).toBeGreaterThanOrEqual(3);
    expect(contrast("lamp-pass", "night-2")).toBeGreaterThanOrEqual(3);
  });

  it("would not pass with the whole plate lit: refuse-lit at 80% is under 7:1 on night-2", () => {
    expect(contrast(over("refuse-lit", "night-2", 0.8), "night-2")).toBeLessThan(7);
  });
});
```

In `web/test/vault-decisions.test.tsx`, replace:

```tsx
    expect(verdict.className).not.toMatch(/(^|\s)bg-(accent|refuse|ink)(-|\s|$)/);
    // An allowed one is the quiet accent tint, never the solid accent; a refusal sits on the loud plate, white on ink.
    expect(VERDICT_PLATE.allowed.box.split(" ")).toContain("bg-accent-tint");
    expect(VERDICT_PLATE.allowed.box.split(" ")).not.toContain("bg-accent");
    expect(VERDICT_PLATE.refused.box.split(" ")).toContain("bg-ink");
```

with:

```tsx
    expect(verdict.className).not.toMatch(/(^|\s)bg-(accent|refuse|ink)(-|\s|$)/);
    // On the night landing (spec 2026-12-03 section 2.2) every plate is night-2. A bill is bordered with the hall's line,
    // never a lamp; an allowed one with lamp-pass, and a refusal with lamp-refuse.
    expect(verdict.className.split(" ")).toEqual(expect.arrayContaining(["bg-night-2", "border-night-line"]));
    expect(verdict.className).not.toMatch(/(^|\s)border-lamp-/);
    expect(VERDICT_PLATE.allowed.box.split(" ")).toEqual(expect.arrayContaining(["bg-night-2", "border-lamp-pass"]));
    expect(VERDICT_PLATE.refused.box.split(" ")).toEqual(expect.arrayContaining(["bg-night-2", "border-lamp-refuse"]));
```

- [ ] **Step 12: Move the e2e colour pins**

In `web/e2e/smoke.spec.ts`, replace:

```ts
  // --color-refuse #C2410C, white text on it.
  await expect(chip).toHaveCSS("background-color", "rgb(194, 65, 12)");
  await expect(chip).toHaveCSS("color", "rgb(255, 255, 255)");
  await expect(section.locator('li[data-label="FEED_STALE"]')).not.toHaveCSS("background-color", "rgb(194, 65, 12)");
```

with:

```ts
  // On the night landing (spec 2026-12-03 section 4.3): refuse-lit #FF9B66 on night-2 #0F1427, ringed in lamp-refuse #FF5A1F.
  await expect(chip).toHaveCSS("background-color", "rgb(15, 20, 39)");
  await expect(chip).toHaveCSS("color", "rgb(255, 155, 102)");
  expect(await chip.evaluate((el) => getComputedStyle(el).boxShadow)).toContain("rgb(255, 90, 31)");
  await expect(section.locator('li[data-label="FEED_STALE"]')).not.toHaveCSS("background-color", "rgb(15, 20, 39)");
```

and replace:

```ts
  await expect(label).toHaveCSS("background-color", "rgb(194, 65, 12)");
  await expect(label).toHaveCSS("color", "rgb(255, 255, 255)");
  // The code beside it stays a muted tag: --color-ink-2 #5A6170, nothing filled.
  await expect(hot.locator("> :last-child")).toHaveCSS("color", "rgb(90, 97, 112)");
```

with:

```ts
  await expect(label).toHaveCSS("background-color", "rgb(15, 20, 39)");
  await expect(label).toHaveCSS("color", "rgb(255, 155, 102)");
  expect(await label.evaluate((el) => getComputedStyle(el).boxShadow)).toContain("rgb(255, 90, 31)");
  // The code beside it stays a muted tag: --color-ink-2, lcd-2 #B4BAC6 on the night landing, nothing filled.
  await expect(hot.locator("> :last-child")).toHaveCSS("color", "rgb(180, 186, 198)");
```

In `web/e2e/instrument-nav.spec.ts`, replace:

```ts
test("from lg the nav stays at the top, white, with a hairline once the page has scrolled", async ({ page }) => {
```

with:

```ts
test("from lg the nav stays at the top, on the landing's night, with a hairline once the page has scrolled", async ({ page }) => {
```

and replace `  expect(await navBar(page).evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgb(255, 255, 255)");` with:

```ts
  // night #080B18: the NavDock's night: form (spec 2026-12-03 section 2.2). Every other page keeps it white.
  expect(await navBar(page).evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgb(8, 11, 24)");
```

In `web/e2e/docs.spec.ts`, replace:

```ts
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe("rgb(255, 255, 255)");
```

with:

```ts
    // The landing is night (spec 2026-12-03 section 2.2), its own ground, never the docs' .dark palette.
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe("rgb(8, 11, 24)");
```

In `web/e2e/film.spec.ts`, replace:

```ts
// once. Until then the player is an ink box, the body text's colour, never a white one.
```

with:

```ts
// once. Until then the player is a night box, the page's own ground (spec 2026-12-03 section 2.2), never a white one.
```

and replace:

```ts
    const [box, ink] = await video.evaluate((el) => [
      getComputedStyle(el).backgroundColor,
      getComputedStyle(document.body).color,
    ]);
    expect(box).toBe(ink);
```

with:

```ts
    const [box, ground] = await video.evaluate((el) => [
      getComputedStyle(el).backgroundColor,
      getComputedStyle(document.body).backgroundColor,
    ]);
    expect(box).toBe(ground);
    expect(box).toBe("rgb(8, 11, 24)");
```

In `web/e2e/landing-mainnet.spec.ts`, replace:

```ts
    // A neutral plate: white or near-white behind ink, never the accent or the ink of a verdict.
    const { bg, color } = await verdict.evaluate((el) => ({ bg: getComputedStyle(el).backgroundColor, color: getComputedStyle(el).color }));
    expect(bg).toBe("rgb(246, 247, 249)");
    expect(color).toBe("rgb(11, 13, 18)");
```

with:

```ts
    // A neutral plate on the night landing (spec 2026-12-03 section 2.2): lcd #F3F4F6 on night-2 #0F1427, bordered with
    // the hall's line #1F2744, never a lamp.
    const { bg, color, border } = await verdict.evaluate((el) => ({
      bg: getComputedStyle(el).backgroundColor,
      color: getComputedStyle(el).color,
      border: getComputedStyle(el).borderTopColor,
    }));
    expect(bg).toBe("rgb(15, 20, 39)");
    expect(color).toBe("rgb(243, 244, 246)");
    expect(border).toBe("rgb(31, 39, 68)");
```

- [ ] **Step 13: Run the unit tests to verify they pass**

Run: `npx vitest run test/night-exceptions.test.ts test/vault-bill.test.ts test/vault-decisions.test.tsx test/simulator.test.tsx test/instrument-engine-balance.test.tsx test/instrument-readout.test.tsx test/page.test.tsx`
Expected: PASS. The e2e pins run in Task 8.

- [ ] **Step 14: Typecheck**

Run: `npm run typecheck`
Expected: clean.

- [ ] **Step 15: Commit**

```bash
cd /e/APP2028/wt-night-world
git add web/components/charts/WeekChart.tsx web/components/live/LiveStrip.tsx
git add web/components/sections/Vault.tsx web/components/sections/HeroCard.tsx web/components/DecisionEngine.tsx web/components/Simulator.tsx web/components/RealVault.tsx web/components/ui/CodePanel.tsx web/components/ui/DataBadge.tsx web/components/sections/Mandate.tsx web/components/sections/Nav.tsx web/components/live/NavDock.tsx web/components/instrument/ThumbBar.tsx web/components/sections/Film.tsx web/components/sections/RefusalGroups.tsx web/test/night-exceptions.test.ts web/test/vault-bill.test.ts web/test/vault-decisions.test.tsx web/e2e/smoke.spec.ts web/e2e/instrument-nav.spec.ts web/e2e/docs.spec.ts web/e2e/film.spec.ts web/e2e/landing-mainnet.spec.ts
git -c user.email=59973311+duongnq2798@users.noreply.github.com commit -m "feat(web): give every ink-as-surface and white part of the landing its night form" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: The contrast scan covers the night

**Files:**
- Modify: `web/test/instrument-contrast.test.ts`

**Interfaces:**
- Consumes: the class strings of Task 2, and Task 1's `line-strong` remap.
- Produces: no runtime code. The scan covers the root files of `components`, and `components/charts`,
  `components/instrument`, `components/live`, `components/sections` and `components/ui`.

**What the scan can and cannot see.** It reads class lists in source, so it catches a light-ground text set on a dark
surface in one list. It cannot know the ground a part is drawn on, so it cannot catch two light tokens that the remap
sends to one night tone (Review Focus 6). Those cases are pinned here by their resolved colours, under `GRAPHICS` and
two named tests, and their night forms are pinned in Tasks 1 and 2.

- [ ] **Step 1: Extend the test** (it is the test; there is no production code in this task)

In `web/test/instrument-contrast.test.ts`, make these edits.

Replace:

```ts
const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
const PARTS = new URL("../components/instrument/", import.meta.url);
```

with:

```ts
const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
const PARTS = new URL("../components/instrument/", import.meta.url);
/**
 * The folders whose class lists the dark-surface scan reads (spec 2026-12-03 section 9): "." is components' own root
 * files (the Simulator, the fork engine, the real vault), and charts and live hold the landing's chart and live strip.
 */
const SCANNED = [".", "charts", "instrument", "live", "sections", "ui"] as const;
```

Replace:

```ts
  { fg: "ink", bg: "bg", size: "text", use: "a lamp's 13 px label words, the ThumbBar's verdict, on the white bar (review of PR #120)" },
];
```

with:

```ts
  { fg: "ink", bg: "bg", size: "text", use: "a lamp's 13 px label words, the ThumbBar's verdict, on the white bar (review of PR #120)" },
  // The night landing (spec 2026-12-03 sections 2.1 and 2.2): the remap's text colours on its three grounds.
  { fg: "lcd", bg: "night", size: "small", use: "the night landing's body text and headings" },
  { fg: "lcd", bg: "night-2", size: "small", use: "text on the night landing's plates, chips and tiles" },
  { fg: "lcd", bg: "night-line", size: "small", use: "a quiet reason chip's words on night-line" },
  { fg: "lcd-2", bg: "night", size: "small", use: "secondary text, labels and codes on the night landing" },
  { fg: "lcd-2", bg: "night-2", size: "small", use: "the same on a night-2 plate or tile" },
  { fg: "lcd-2", bg: "night-line", size: "small", use: "a skipped check's mark on night-line" },
  { fg: "pass-lit", bg: "night", size: "small", use: "links, the H1's accent and an allowed word on night" },
  { fg: "pass-lit", bg: "night-2", size: "small", use: "an allowed word or a pass mark on a night-2 plate" },
  { fg: "refuse-lit", bg: "night", size: "small", use: "a refused word on night" },
  { fg: "refuse-lit", bg: "night-2", size: "small", use: "a refused word, a FAIL mark and the hot refusal chip on night-2" },
  { fg: "night", bg: "lcd", size: "text", use: "the first CTA's words on its lcd pill (.pill-dark)" },
  { fg: "night", bg: "pass-lit", size: "text", use: "the same pill under the pointer" },
];

/** Lamps, borders and rings that carry meaning on the night landing: 3:1 or more (WCAG 2.2, 1.4.11). */
const GRAPHICS: readonly { fg: string; bg: string; use: string }[] = [
  { fg: "lamp-pass", bg: "night", use: "an allowed lamp and border" },
  { fg: "lamp-pass", bg: "night-2", use: "an allowed plate's border" },
  { fg: "lamp-refuse", bg: "night", use: "a refused lamp, and the wall's featured outline" },
  { fg: "lamp-refuse", bg: "night-2", use: "a refused plate's border and the hot chip's ring" },
  { fg: "pass-lit", bg: "night", use: "the focus ring" },
  { fg: "pass-lit", bg: "night-2", use: "the focus ring on a plate or tile" },
  // Review Focus 6: the parts the remap alone would have collapsed onto their ground.
  { fg: "pass-lit", bg: "night-line", use: "the engine card's selected tab's ring on its night-line track" },
  { fg: "lamp-pass", bg: "night-line", use: "the time slider's NYSE session band on its night-line track" },
  { fg: "lamp-pass", bg: "night-2", use: "the market-hours chart's feed bars on a night-2 card" },
];
```

Replace:

```ts
/** The dark surfaces, and the colours never used as text on them (spec section 9.2). */
const DARK = ["ink", "chassis-2"];
const NEVER_ON_DARK = ["accent", "refuse", "ink-2"];
```

with:

```ts
/** The dark surfaces, and the colours never used as text on them (spec section 9.2; spec 2026-12-03 section 9). */
const DARK = ["ink", "chassis-2", "night", "night-2"];
const NEVER_ON_DARK = ["accent", "refuse", "ink-2", "ink", "ink-body", "ink-3", "label"];
/** A class list that sets a dark surface, and one that sets a never-on-dark text. `(?![\w-])` keeps text-refuse-lit apart from text-refuse. */
const DARK_SURFACE = new RegExp(`\\bbg-(${DARK.join("|")})(?![\\w-])`);
const LIGHT_TEXT = new RegExp(`\\btext-(${NEVER_ON_DARK.join("|")})(?![\\w-])`);
/** The class lists the scan flags: a dark surface and a light-ground text in one string. */
const flagged = (list: string) => DARK_SURFACE.test(list) && LIGHT_TEXT.test(list);

/**
 * The class lists in a source, as elements get them. A "..." string is one list. A one-line template is one list per
 * quoted branch: its literal text (every `${...}` taken out) plus that branch, since an element gets the literal classes
 * and one branch, never both branches. So `px-2 ${hot ? "bg-night-2 text-refuse-lit" : "bg-line-soft text-ink"}` is
 * two lists, and neither is flagged; `bg-night-2 ${on ? "text-ink" : "text-lcd"}` is flagged.
 */
function classLists(text: string): string[] {
  return [...text.matchAll(/"[^"\n]*"|`[^`\n]*`/g)].flatMap(([m]) => {
    if (!m.startsWith("`")) return [m];
    const literal = m.replace(/\$\{[^}]*\}/g, " ");
    const branches = [...m.matchAll(/"[^"\n]*"/g)].map(([q]) => q);
    return branches.length === 0 ? [literal] : branches.map((q) => `${literal} ${q}`);
  });
}

/** `a` mixed into `b` at `p` (0 to 1), as CSS color-mix(in srgb, a p, b) composites it: "#RRGGBB". */
function mixHex(a: string, b: string, p: number): string {
  const [x, y] = [Number.parseInt(a.slice(1), 16), Number.parseInt(b.slice(1), 16)];
  const channel = (shift: number) => Math.round(p * ((x >> shift) & 255) + (1 - p) * ((y >> shift) & 255));
  return `#${[16, 8, 0].map((s) => channel(s).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
}
```

Replace:

```ts
/** The source of every part in components/instrument (none yet is fine: the folder fills up task by task). */
function partSources(): { file: string; text: string }[] {
```

with:

```ts
/** The source of every file in the scanned folders, named "folder/File.tsx" ("./File.tsx" for components' root). */
function scannedSources(): { file: string; text: string }[] {
  return SCANNED.flatMap((dir) => {
    const url = new URL(`../components/${dir}/`, import.meta.url);
    if (!existsSync(url)) return [];
    return readdirSync(url)
      .filter((f) => /\.tsx?$/.test(f))
      .map((f) => ({ file: `${dir}/${f}`, text: readFileSync(new URL(f, url), "utf8") }));
  });
}

/** The source of every part in components/instrument (none yet is fine: the folder fills up task by task). */
function partSources(): { file: string; text: string }[] {
```

Add this helper after the `contrast` function:

```ts
/** A ratio rounded as the spec's tables give it. */
const ratio = (fg: string, bg: string) => Number(contrast(hex(fg), hex(bg)).toFixed(2));
```

In the first test, `"computes the ratios the spec gives"`, delete its local line
`const ratio = (fg: string, bg: string) => Number(contrast(hex(fg), hex(bg)).toFixed(2));`. The module-level `ratio`
replaces it.

Replace the last test, `"never puts accent, refuse or ink-2 text in a class list that sets a dark surface"`, through
the closing `});` of the `describe`, with:

```ts
  it("computes the night ratios spec 2026-12-03 section 2.1 gives", () => {
    expect(ratio("lcd", "night")).toBe(17.81);
    expect(ratio("lcd", "night-2")).toBe(16.6);
    expect(ratio("lcd-2", "night")).toBe(10.06);
    expect(ratio("lcd-2", "night-2")).toBe(9.38);
    expect(ratio("pass-lit", "night")).toBe(9.27);
    expect(ratio("pass-lit", "night-2")).toBe(8.64);
    expect(ratio("refuse-lit", "night")).toBe(9.46);
    expect(ratio("refuse-lit", "night-2")).toBe(8.81);
    expect(ratio("lamp-pass", "night")).toBe(4.54);
    expect(ratio("lamp-pass", "night-2")).toBe(4.23);
    expect(ratio("lamp-refuse", "night")).toBe(6.29);
    expect(ratio("lamp-refuse", "night-2")).toBe(5.86);
    expect(ratio("night", "lcd")).toBe(17.81);
    expect(ratio("night", "pass-lit")).toBe(9.27);
  });

  it.each(GRAPHICS.map((g) => [`${g.fg} on ${g.bg} (${g.use})`, g] as const))("%s reads as a graphic, 3:1 or more", (_, g) => {
    expect(contrast(hex(g.fg), hex(g.bg))).toBeGreaterThanOrEqual(3);
  });

  it("flags a light-ground text on a dark surface, and not a lit colour whose name starts like one", () => {
    expect(flagged('"bg-ink text-ink"')).toBe(true);
    expect(flagged('"bg-night-2 text-label"')).toBe(true);
    expect(flagged('"bg-night-2 text-refuse-lit ring-1"')).toBe(false);
    expect(flagged('"bg-ink-2 text-ink"')).toBe(false);
    expect(flagged('"border border-lamp-refuse bg-night-2 text-lcd"')).toBe(false);
  });

  it("judges a ternary template once per branch, as elements get it", () => {
    const hot = '`rounded-md px-2 ${hot ? "bg-night-2 text-refuse-lit ring-1 ring-inset ring-lamp-refuse" : "bg-line-soft text-ink"}`';
    expect(classLists(hot)).toHaveLength(2);
    expect(classLists(hot).some(flagged)).toBe(false);
    expect(classLists('`bg-night-2 ${on ? "text-ink" : "text-lcd"}`').some(flagged)).toBe(true);
    expect(classLists('`bg-night ${size} text-label`').some(flagged)).toBe(true);
    expect(classLists('"bg-night text-lcd"')).toEqual(['"bg-night text-lcd"']);
  });

  it("never puts a light-ground text colour in a class list that sets a dark or night surface", () => {
    const sources = scannedSources();
    // A scan that reads nothing passes nothing: every scanned folder holds files.
    for (const dir of SCANNED) expect(sources.some((s) => s.file.startsWith(`${dir}/`)), dir).toBe(true);
    for (const { file, text } of sources) {
      for (const list of classLists(text)) {
        expect(flagged(list), `${file}: ${list}`).toBe(false);
      }
    }
  });

  it("draws the night's control borders, line-strong, at 3:1 or more on night and night-2 (WCAG 1.4.11)", () => {
    const m = /\[data-world="night"\]\s*\{[^}]*--color-line-strong:\s*color-mix\(in srgb, var\(--color-lcd-2\) (\d+)%, var\(--color-night-2\)\);/.exec(css);
    expect(m, "the Night Hall remap's line-strong").not.toBeNull();
    const border = mixHex(hex("lcd-2"), hex("night-2"), Number(m![1]) / 100);
    expect(border).toBe("#626777");
    expect(contrast(border, hex("night"))).toBeGreaterThanOrEqual(3);
    expect(contrast(border, hex("night-2"))).toBeGreaterThanOrEqual(3);
    // night-line, which the spec's table gave it, would not: 1.34:1 and 1.25:1.
    expect(contrast(hex("night-line"), hex("night-2"))).toBeLessThan(3);
  });

  it("shades the time slider's session lighter than its closed hours on night, and 3:1 apart", () => {
    expect(luminance(hex("lamp-pass"))).toBeGreaterThan(luminance(hex("night-line")));
    expect(ratio("lamp-pass", "night-line")).toBe(3.4);
    // What the remap alone gave: a session in night-2, darker than the night-line hours around it.
    expect(luminance(hex("night-2"))).toBeLessThan(luminance(hex("night-line")));
  });
});
```

- [ ] **Step 2: Run the test**

Run: `npx vitest run test/instrument-contrast.test.ts`
Expected: PASS, with no file flagged.

A dry run of this scan over the six folders, with Task 2's edits in place, flags nothing. Two templates are judged per
branch and pass:
- `components/sections/RefusalGroups.tsx:78`: the hot chip's `bg-night-2 text-refuse-lit …` and the cold chip's
  `bg-line-soft text-ink` are two elements' classes;
- `components/sections/OnTheRecord.tsx` (deleted in Task 6): the refused card's `bg-ink text-white` and the allowed
  card's `… bg-accent-tint text-ink`.

If a file is flagged, it is a real finding: a light-ground text on a dark surface in one element's classes. Fix that
class list to a night form (`text-lcd`, `text-lcd-2`, `text-pass-lit`, `text-refuse-lit`), never the scan.

- [ ] **Step 3: Commit**

```bash
cd /e/APP2028/wt-night-world
git add web/test/instrument-contrast.test.ts
git -c user.email=59973311+duongnq2798@users.noreply.github.com commit -m "test(web): hold the night landing's pairs to their contrast and scan every landing folder for light text on dark" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: The hall behind the hero (`HallArt`, `HallGlow`, the H1's pass-lit)

**Files:**
- Create: `web/components/sections/HallArt.tsx`
- Modify: `web/components/sections/Hero.tsx` (imports, doc comment, grid class, first two grid children, H1 span)
- Modify: `web/app/globals.css` (two rules inside the Night Hall `@layer components` block)
- Create: `web/test/hall-art.test.tsx`
- Modify: `web/test/hero-reason.test.tsx:134` (the hero grid's child count)

**Interfaces:**
- Produces:
  - `HallArt(): JSX.Element`, an `aria-hidden` `div[data-hall-art]` holding `svg[data-hall-room]` (the grid and the
    floor) and two `svg[data-hall-arch="outer"|"inner"]`;
  - `HallGlow(): JSX.Element`, an `aria-hidden` `svg[data-hall-glow].hall-glow`.
  - CSS hooks for PR 3: `--hall-glow` (the glow's colour; base `var(--color-lcd-2)`) and `--hall-glow-opacity`
    (base `0.12`).
- Placement:
  - Both are absolutely positioned children of the hero grid, which gains `isolate`. They sit in the grid's own areas
    with `-z-10`, so they take no space (CLS 0) and paint behind the content.
  - They come first in the grid, so `test/instrument-hero.test.tsx`'s sibling pins (H1 block → Weighbook → live strip
    block) still hold.

**The glow ruling.** The spec says one SVG. The glow is split into its own part, `HallGlow`, for two reasons:
- one SVG stretched over the hero cannot keep a circle centred on the Balance at every breakpoint without JS or anchor
  positioning;
- `HallGlow` sits in the live strip block's own grid area: rows 3/4 below xl, rows 2/3 from xl.

Its centre is offset to the Balance's measured place in that block: (59, 41) px below sm, where the label column
pushes it right, and (49, 41) px from sm. The live strip's window is transparent on night (Task 2, the window
ruling), so the glow shows behind the Balance itself.

**The glow-base ruling.** The spec's neutral base, night-line at 0.18, composites to #0C1020 on night: 1.04:1, which
no screen shows. The base is lcd-2 at 0.12 instead, #1D202D at the centre (1.21:1). It is still neutral and claims no
verdict, and it is as strong as the verdict glow PR 3 crossfades to (a lamp at 0.16, about 1.2:1).

**The pillar ruling.** An arch drawn in one box stretched over the viewport puts its pillars at a share of the
viewport's width: 5% and 7.4%, inside the text column at every width under about 1,240 px (x = 19.5 and 28.9 at
390 px, where the text starts at 16 px). So:
- the grid and the floor bleed edge to edge, in their own `svg[data-hall-room]`;
- each arch line has its own box, anchored to the hero grid's content edges: the outer line 14 px outside them, the
  inner line 8 px outside. The gutter is 16 px at the least, so both pillars stand in it, clear of the text, at every
  width, and the crown spans the hero above the H1.
`e2e/night-world.spec.ts` holds each pillar at least 4 px outside the text at 320, 390, 768 and 1440.

- [ ] **Step 1: Write the failing test** `web/test/hall-art.test.tsx`

```tsx
import { readFileSync } from "node:fs";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { HallArt, HallGlow } from "@/components/sections/HallArt";
import { Hero } from "@/components/sections/Hero";

// Read by path: Vitest runs in web/.
const css = readFileSync("app/globals.css", "utf8");
const classes = (el: Element) => el.getAttribute("class")!.split(" ");

describe("the hall behind the hero (spec 2026-12-03 section 2.3)", () => {
  it("stands in the hero's grid as its first two children, behind the content and unseen by assistive tech", () => {
    render(<Hero />);
    const grid = document.querySelector("#top > .wrap")!;
    expect(classes(grid)).toEqual(expect.arrayContaining(["relative", "isolate", "grid"]));
    const [art, glow, first] = [grid.children[0]!, grid.children[1]!, grid.children[2]!];
    expect(art).toHaveAttribute("data-hall-art");
    expect(glow).toHaveAttribute("data-hall-glow");
    expect(first.querySelector("h1")).not.toBeNull();
    for (const el of [art, glow]) {
      expect(el).toHaveAttribute("aria-hidden", "true");
      expect(classes(el)).toEqual(expect.arrayContaining(["pointer-events-none", "absolute", "-z-10"]));
      expect(el.textContent).toBe("");
      expect(el.querySelector("title, text, desc")).toBeNull();
    }
  });

  it("spans the hero's grid from the header's top down to the live strip's block, below xl and from it", () => {
    const { container } = render(<HallArt />);
    const art = container.firstElementChild!;
    expect(classes(art)).toEqual(
      expect.arrayContaining([
        "inset-x-0",
        "-top-8",
        "sm:-top-10",
        "xl:-top-6",
        "bottom-0",
        "[grid-column:1/-1]",
        "[grid-row:1/4]",
        "xl:[grid-row:1/3]",
      ]),
    );
  });

  it("lays a faint grid that fades and a floor edge to edge, each line 1 px at any size", () => {
    const { container } = render(<HallArt />);
    const room = container.querySelector("[data-hall-room]")!;
    expect(classes(room)).toEqual(expect.arrayContaining(["absolute", "inset-y-0", "left-[calc(50%_-_50vw)]", "w-screen", "h-full"]));
    expect(room.querySelector("pattern#hall-grid")).toHaveAttribute("patternUnits", "userSpaceOnUse");
    expect(room.querySelector("mask#hall-fade")).not.toBeNull();
    const floor = room.querySelector("path[data-hall-floor]")!;
    expect(floor.closest("svg")).toHaveAttribute("preserveAspectRatio", "none");
    expect(floor).toHaveAttribute("vector-effect", "non-scaling-stroke");
    expect(floor).toHaveAttribute("stroke-width", "1");
    expect(classes(floor)).toContain("stroke-night-line");
  });

  it("draws an arch of two thin lines whose pillars stand in the gutter, 14 px and 8 px outside the text (the pillar ruling)", () => {
    const { container } = render(<HallArt />);
    const outer = container.querySelector('[data-hall-arch="outer"]')!;
    const inner = container.querySelector('[data-hall-arch="inner"]')!;
    expect(classes(outer)).toEqual(expect.arrayContaining(["absolute", "inset-y-0", "-left-3.5", "h-full", "w-[calc(100%_+_28px)]"]));
    expect(classes(inner)).toEqual(expect.arrayContaining(["absolute", "inset-y-0", "-left-2", "h-full", "w-[calc(100%_+_16px)]"]));
    for (const box of [outer, inner]) {
      expect(box).toHaveAttribute("viewBox", "0 0 1000 1000");
      expect(box).toHaveAttribute("preserveAspectRatio", "none");
      expect(box).toHaveAttribute("overflow", "visible");
      const paths = box.querySelectorAll("path");
      expect(paths).toHaveLength(1);
      const p = paths[0]!;
      // The pillars run down each box's edges, x = 0 and x = 1000, so they sit where the box's edges sit.
      expect(p.getAttribute("d")).toMatch(/^M0 1000V\d+A500 \d+ 0 0 1 1000 \d+V1000$/);
      expect(p).toHaveAttribute("vector-effect", "non-scaling-stroke");
      expect(p).toHaveAttribute("stroke-width", "1");
      expect(p).toHaveAttribute("fill", "none");
    }
    expect(classes(outer.querySelector("path")!)).toContain("stroke-night-line");
    expect(classes(inner.querySelector("path")!)).toContain("stroke-lamp-pass");
    expect(inner.querySelector("path")).toHaveAttribute("stroke-opacity", "0.35");
    // No gold, no hex: every colour is a token class (spec 2.3, "not used").
    expect(container.innerHTML).not.toMatch(/#[0-9a-fA-F]{6}\b/);
  });

  it("lays a neutral glow behind the live strip's Balance, which never claims a verdict in the static HTML", () => {
    const { container } = render(<HallGlow />);
    const glow = container.firstElementChild!;
    expect(classes(glow)).toEqual(
      expect.arrayContaining(["hall-glow", "left-[-101px]", "sm:left-[-111px]", "top-[-119px]", "[grid-column:1/2]", "[grid-row:3/4]", "xl:[grid-row:2/3]"]),
    );
    expect(glow).toHaveAttribute("width", "320");
    expect(glow).toHaveAttribute("height", "320");
    expect(glow.querySelector("circle")).toHaveAttribute("fill", "url(#hall-glow-fill)");
    expect(glow.outerHTML).not.toMatch(/lamp-(pass|refuse)/);
    // The glow-base ruling: neutral lcd-2 at 0.12, which shows on night; the spec's night-line at 0.18 measured 1.04:1.
    expect(css).toMatch(/\.hall-glow\s*\{\s*opacity:\s*var\(--hall-glow-opacity, 0\.12\);\s*\}/);
    expect(css).toMatch(/\.hall-glow stop\s*\{\s*stop-color:\s*var\(--hall-glow, var\(--color-lcd-2\)\);\s*\}/);
  });

  it("sets the H1's accent in pass-lit, its words and type unchanged (spec 2.4)", () => {
    render(<Hero />);
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(h1).toHaveTextContent("The AI agent that knows when not to trade.");
    const span = h1.querySelector("span")!;
    expect(classes(span)).toEqual(["text-pass-lit"]);
    expect(span).toHaveTextContent("when not to trade.");
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run test/hall-art.test.tsx`
Expected: FAIL, because `@/components/sections/HallArt` does not exist.

- [ ] **Step 3: Create `web/components/sections/HallArt.tsx`**

```tsx
/**
 * The hall behind the hero (spec 2026-12-03, the Night Hall, section 2.3): light, not ornament. Two parts, each
 * aria-hidden, absolutely placed in the hero grid's own areas with -z-10, so they take no space and nothing moves
 * (CLS 0). The grid is `isolate`, so they paint behind its content and never behind the page.
 *
 * HallArt fills the hero grid's own area, from the header's top to the live strip's block: below xl the grid's rows 1-3
 * (the H1's block, the Weighbook, the strip), from xl rows 1-2. It holds:
 * - the room (svg[data-hall-room]), which bleeds edge to edge (#top clips it, so the page never scrolls sideways):
 *   a faint 56 px grid in the hall's line, fading out downward, in place of the light tick ruler (hidden on night),
 *   and a floor line under the strip's block;
 * - an arch of two thin lines, the hall's line and an inner one in lamp-pass at 0.35. Each is drawn in its own
 *   1000-unit box anchored to the grid's content edges, 14 px and 8 px outside them, so the pillars stand in the
 *   gutter (16 px at the least) and never cross the text, at any width.
 * Every line is drawn in a stretched box and stays 1 px at any size.
 *
 * HallGlow is a neutral radial glow centred behind the live strip's Balance, in the strip block's own grid area. Its
 * colour and opacity are the hooks --hall-glow and --hall-glow-opacity (app/globals.css). PR 3's crossfade sets them
 * when the live answer lands, so the static HTML never claims a verdict.
 *
 * Not used: gold, papyrus, hieroglyphs, drawn gods, serif display type, twinkling stars, particles.
 */

/** One arch line in its own stretched box: pillars down the box's edges, a crown from y 30 to y 220 of 1000. */
const ARCH = "M0 1000V220A500 190 0 0 1 1000 220V1000";
/** The floor, along the bottom of the room. */
const FLOOR = "M0 999H1000";

export function HallArt() {
  return (
    <div
      aria-hidden="true"
      data-hall-art=""
      className="pointer-events-none absolute inset-x-0 -top-8 bottom-0 -z-10 [grid-column:1/-1] [grid-row:1/4] sm:-top-10 xl:-top-6 xl:[grid-row:1/3]"
    >
      <svg focusable="false" data-hall-room="" className="absolute inset-y-0 left-[calc(50%_-_50vw)] h-full w-screen">
        <defs>
          <pattern id="hall-grid" width="56" height="56" patternUnits="userSpaceOnUse">
            <path d="M0.5 0V56M0 0.5H56" fill="none" strokeWidth="1" className="stroke-night-line" />
          </pattern>
          <linearGradient id="hall-fade-ramp" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="white" stopOpacity="0.9" />
            <stop offset="0.85" stopColor="white" stopOpacity="0" />
          </linearGradient>
          <mask id="hall-fade" maskContentUnits="objectBoundingBox">
            <rect width="1" height="1" fill="url(#hall-fade-ramp)" />
          </mask>
        </defs>
        <rect width="100%" height="100%" fill="url(#hall-grid)" mask="url(#hall-fade)" />
        <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" overflow="visible" width="100%" height="100%">
          <path data-hall-floor="" d={FLOOR} fill="none" strokeWidth="1" vectorEffect="non-scaling-stroke" className="stroke-night-line" />
        </svg>
      </svg>
      <svg
        focusable="false"
        data-hall-arch="outer"
        viewBox="0 0 1000 1000"
        preserveAspectRatio="none"
        overflow="visible"
        className="absolute inset-y-0 -left-3.5 h-full w-[calc(100%_+_28px)]"
      >
        <path d={ARCH} fill="none" strokeWidth="1" vectorEffect="non-scaling-stroke" className="stroke-night-line" />
      </svg>
      <svg
        focusable="false"
        data-hall-arch="inner"
        viewBox="0 0 1000 1000"
        preserveAspectRatio="none"
        overflow="visible"
        className="absolute inset-y-0 -left-2 h-full w-[calc(100%_+_16px)]"
      >
        <path d={ARCH} fill="none" strokeWidth="1" strokeOpacity="0.35" vectorEffect="non-scaling-stroke" className="stroke-lamp-pass" />
      </svg>
    </div>
  );
}

/**
 * The glow behind the Balance: 320 px, centred 160 px in, so its offsets put the centre where the live strip draws the
 * Balance in its block. That is (59, 41) px below sm, where the strip's label column pushes the figure right, and
 * (49, 41) px from sm. e2e/night-world.spec.ts holds the centre within 12 px of the Balance's at 320, 390, 768 and 1440.
 */
export function HallGlow() {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      data-hall-glow=""
      width="320"
      height="320"
      viewBox="0 0 320 320"
      className="hall-glow pointer-events-none absolute -z-10 left-[-101px] top-[-119px] [grid-column:1/2] [grid-row:3/4] sm:left-[-111px] xl:[grid-row:2/3]"
    >
      <defs>
        <radialGradient id="hall-glow-fill">
          <stop offset="0" />
          <stop offset="1" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="160" cy="160" r="160" fill="url(#hall-glow-fill)" />
    </svg>
  );
}
```

- [ ] **Step 4: Put the hall in the hero** in `web/components/sections/Hero.tsx`

Replace `import { HeroCard } from "./HeroCard";` with:

```tsx
import { HallArt, HallGlow } from "./HallArt";
import { HeroCard } from "./HeroCard";
```

In the doc comment above `export function Hero()`, replace:

```tsx
 * Since 2026-12-02 (first-glance plan, PR B) the engine card stands alone: the agent's round note that sat
 * under it was the build's copy of one round, days old by the time a judge read it, and /now reads the newest round live.
 */
```

with:

```tsx
 * Since 2026-12-02 (first-glance plan, PR B) the engine card stands alone: the agent's round note that sat
 * under it was the build's copy of one round, days old by the time a judge read it, and /now reads the newest round live.
 *
 * Since 2026-12-03 (the Night Hall, spec section 2.3) the landing is night and the hall stands behind the hero.
 * HallArt (an arch, a floor under the live strip's block, and a faint grid in place of the light tick ruler, which
 * night hides) and HallGlow (a neutral glow behind the live strip's Balance) are the grid's first two children. Both
 * are aria-hidden and absolutely placed in the grid's own areas behind the content, so the order and every pin above
 * hold, and nothing moves. The H1's accent is pass-lit (section 2.4).
 */
```

Replace:

```tsx
      <div className="wrap relative grid grid-cols-1 items-start gap-y-5 pb-16 pt-8 sm:pb-24 sm:pt-10 xl:grid-cols-[minmax(0,1fr)_560px] xl:grid-rows-[auto_1fr_auto] xl:gap-x-12 xl:pt-6">
        <div className="flex min-w-0 flex-col gap-4 sm:gap-5 xl:col-start-1 xl:row-start-1">
          <h1 className="m-0 text-[clamp(44px,5.4vw,78px)] font-semibold leading-[0.96] tracking-[-0.055em] [text-wrap:balance]">
            The AI agent that knows <span className="text-accent">when not to trade.</span>
          </h1>
```

with:

```tsx
      <div className="wrap relative isolate grid grid-cols-1 items-start gap-y-5 pb-16 pt-8 sm:pb-24 sm:pt-10 xl:grid-cols-[minmax(0,1fr)_560px] xl:grid-rows-[auto_1fr_auto] xl:gap-x-12 xl:pt-6">
        <HallArt />
        <HallGlow />
        <div className="flex min-w-0 flex-col gap-4 sm:gap-5 xl:col-start-1 xl:row-start-1">
          <h1 className="m-0 text-[clamp(44px,5.4vw,78px)] font-semibold leading-[0.96] tracking-[-0.055em] [text-wrap:balance]">
            The AI agent that knows <span className="text-pass-lit">when not to trade.</span>
          </h1>
```

- [ ] **Step 5: Add the glow's hooks** to `web/app/globals.css`

Inside the Night Hall `@layer components` block (from Task 1), after the rule
`[data-world="night"] .balance rect { fill: var(--color-lcd); }`, add:

```css
  /* HallGlow (components/sections/HallArt.tsx): neutral lcd-2 at 0.12 until a live answer lands, faint but seen
     (night-line at 0.18 would measure 1.04:1). PR 3's crossfade sets --hall-glow to lamp-pass or lamp-refuse and
     --hall-glow-opacity to 0.16; the static HTML never claims a verdict. */
  .hall-glow {
    opacity: var(--hall-glow-opacity, 0.12);
  }
  .hall-glow stop {
    stop-color: var(--hall-glow, var(--color-lcd-2));
  }
```

- [ ] **Step 6: Count only the hero grid's content children** in `web/test/hero-reason.test.tsx`

The grid now starts with the two hall parts, so it holds 7 children. Replace:

```tsx
    expect(grid.children).toHaveLength(5);
```

with:

```tsx
    // The hall's two aria-hidden parts lead the grid since spec 2026-12-03 (the Night Hall, section 2.3); the content
    // is still five children, the reason's figure last.
    expect([...grid.children].filter((c) => !c.matches("[data-hall-art], [data-hall-glow]"))).toHaveLength(5);
```

`grid.lastElementChild` is still the figure, so the rest of that test holds.

- [ ] **Step 7: Run the tests to verify they pass**

Run: `npx vitest run test/hall-art.test.tsx test/hero-reason.test.tsx test/instrument-hero.test.tsx test/top.test.tsx test/tokens.test.ts`
Expected: PASS. `tokens.test.ts` still finds no `opacity: 0` outside keyframes, because the glow's end stop sets
`stopOpacity` as an attribute, not in CSS.

- [ ] **Step 8: Commit**

```bash
cd /e/APP2028/wt-night-world
git add web/components/sections/HallArt.tsx web/components/sections/Hero.tsx web/app/globals.css web/test/hall-art.test.tsx web/test/hero-reason.test.tsx
git -c user.email=59973311+duongnq2798@users.noreply.github.com commit -m "feat(web): stand the hall behind the hero, an arch, a floor and a neutral glow, and light the H1 in pass-lit" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: The wall's data (`lib/sigil/wall.ts`) and `recordWhen` in the content

**Files:**
- Create: `web/lib/sigil/wall.ts`
- Modify: `web/content/record.ts` (imports; add `recordWhen`)
- Modify: `web/components/sections/OnTheRecord.tsx` (import `recordWhen` instead of defining it; deleted in Task 6)
- Modify: `web/test/on-the-record.test.tsx:7` (import `recordWhen` from the content; renamed in Task 6)
- Create: `web/test/sigil-wall-data.test.ts`

**Interfaces:**
- Consumes:
  - `sigilOf(p: DecisionPage): RecordedSigil` and `RecordedSigil` (PR 1, `lib/sigil/record.ts`);
  - `DECISION_PAGES`, `decisionPath` (`content/decision-pages.ts`);
  - `senderKind`, `SenderKind`, `DECISIONS` (`content/weighbook.ts`);
  - `RECORD_MOMENTS`, `RecordMoment` (`content/record.ts`).
- Produces:
  - `recordWhen(ts: number): string` in `content/record.ts`, for example `"Thu 26 Nov 21:14 ET"`.
  - In `lib/sigil/wall.ts`:
    - `TILE_SENDER: Readonly<Record<SenderKind, string>>`
    - `interface VerdictParts { word: "Refused" | "Allowed" | "Paid"; reason: string; code: string }` (`code` keeps its brackets, `"(MARKET_CLOSED)"`)
    - `splitVerdict(verdict: string): VerdictParts`. It throws outside the grammar.
    - `countWords(n: number): string`: `"zero"`..`"twelve"`, else `formatInt(n)`.
    - `interface WallTile { n: number; href: string; name: string; kind: RecordedSigil["kind"]; word: VerdictParts["word"]; reason: string; code: string; sender: string; feature: RecordMoment["id"] | null; sigil: RecordedSigil }`
    - `WALL_TILES: readonly WallTile[]`
    - `FEATURED: readonly { moment: RecordMoment; n: number }[]`. It throws if a moment is not a recorded Decision.
    - `WALL_LEAD: { decisions: string; refused: string }`, with the first count capitalised.
    - `RECORD_BLOCK_LABEL: string`: `"Recorded at block 64,939,215"`.

- [ ] **Step 1: Write the failing test** `web/test/sigil-wall-data.test.ts`

```ts
import { describe, expect, it } from "vitest";
import { DECISION_PAGES } from "@/content/decision-pages";
import { formatInt } from "@/content/format";
import snapshot from "@/content/generated/decisions-snapshot.json";
import { RECORD_MOMENTS, recordWhen } from "@/content/record";
import { DECISIONS, senderKind } from "@/content/weighbook";
import { sigilOf } from "@/lib/sigil/record";
import { countWords, FEATURED, RECORD_BLOCK_LABEL, splitVerdict, TILE_SENDER, WALL_LEAD, WALL_TILES } from "@/lib/sigil/wall";

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

describe("the wall's data (spec 2026-12-03 section 4.2)", () => {
  it("splits a verdict in the site's grammar into its word, its reason and its code", () => {
    expect(splitVerdict("Refused · Market closed (MARKET_CLOSED)")).toEqual({ word: "Refused", reason: "Market closed", code: "(MARKET_CLOSED)" });
    expect(splitVerdict("Allowed · All checks passed (OK)")).toEqual({ word: "Allowed", reason: "All checks passed", code: "(OK)" });
    expect(splitVerdict("Paid · All checks passed (OK)")).toEqual({ word: "Paid", reason: "All checks passed", code: "(OK)" });
    expect(() => splitVerdict("Refused: market closed")).toThrow(/verdict grammar/);
    expect(() => splitVerdict("Refused · Market closed (market_closed)")).toThrow(/verdict grammar/);
  });

  it("writes a count in words while it is 12 or less, as the lexicon does, and in figures after", () => {
    expect([0, 1, 3, 12].map(countWords)).toEqual(["zero", "one", "three", "twelve"]);
    expect(countWords(13)).toBe("13");
    expect(countWords(1234)).toBe("1,234");
  });

  it("dates every recorded Decision in New York, as the engine card writes it", () => {
    expect(recordWhen(RECORD_MOMENTS[0].ts)).toBe("Thu 26 Nov 21:14 ET");
  });

  it("draws one tile per recorded Decision, in order, each linking its page and named with its verdict, sender and date", () => {
    expect(WALL_TILES).toHaveLength(DECISION_PAGES.length);
    WALL_TILES.forEach((t, i) => {
      const p = DECISION_PAGES[i]!;
      const sigil = sigilOf(p);
      expect(t.n).toBe(p.n);
      expect(t.href).toBe(`/ledger/${p.n}`);
      expect(t.name).toBe(`Decision ${p.n} · ${sigil.verdict} · ${TILE_SENDER[senderKind(p)]} · ${recordWhen(p.log.blockTime)}`);
      expect(t.name).toMatch(/ · [A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2} \d{2}:\d{2} ET$/);
      expect(t.kind).toBe(sigil.kind);
      expect(`${t.word} · ${t.reason} ${t.code}`).toBe(sigil.verdict);
      expect(t.sender).toBe(TILE_SENDER[senderKind(p)]);
      expect(t.sigil).toEqual(sigil);
    });
  });

  it("names each sender in a word or two", () => {
    expect(TILE_SENDER).toEqual({ claude: "Claude", owner: "Owner, by hand", probe: "Probe", bill: "Compute bill", code: "Agent's code" });
  });

  it("features the record's three moments on their own tiles, Thanksgiving first: the oldest refusal in Claude's words", () => {
    expect(FEATURED.map((f) => f.moment.id)).toEqual(RECORD_MOMENTS.map((m) => m.id));
    expect(FEATURED.map((f) => f.n)).toEqual([3, 6, 7]);
    expect(FEATURED[0]!.n).toBe(DECISIONS.refusal);
    expect(WALL_TILES.filter((t) => t.feature !== null).map((t) => [t.n, t.feature])).toEqual([
      [3, "holiday"],
      [6, "before-close"],
      [7, "after-close"],
    ]);
    for (const f of FEATURED) {
      expect(DECISION_PAGES.find((p) => p.n === f.n)!.log.transactionHash.toLowerCase()).toBe(f.moment.txHash.toLowerCase());
    }
  });

  it("counts the lead from the record, never from a typed number", () => {
    expect(WALL_LEAD).toEqual({
      decisions: capital(countWords(DECISION_PAGES.length)),
      refused: countWords(DECISION_PAGES.filter((p) => !p.row.allowed).length),
    });
    expect(RECORD_BLOCK_LABEL).toBe(`Recorded at block ${formatInt(Number(snapshot.block))}`);
  });

  it("stops a refusal reason the tiles have not been fitted for (Review Focus 3)", () => {
    // From md a tile's first line is "word · reason" at 15 px in 208 px. MARKET_CLOSED and OK are measured to fit
    // (e2e/sigil-wall.spec.ts). Before a newer recorded Decision brings another reason, check its tile there, then add it here.
    expect([...new Set(WALL_TILES.map((t) => t.code))].sort()).toEqual(["(MARKET_CLOSED)", "(OK)"]);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run test/sigil-wall-data.test.ts`
Expected: FAIL, because `@/lib/sigil/wall` does not exist and `recordWhen` is not exported by `@/content/record`.

- [ ] **Step 3: Move `recordWhen` into `web/content/record.ts`**

Replace the first four lines:

```ts
import { localTime, regularSession, type Session, sessionWindow } from "./calendar";
import { FACTS } from "./facts";
import { clockLabel } from "./format";
import type { ReasonCode } from "./reasons";
```

with:

```ts
import { isoOfDay, localTime, regularSession, type Session, sessionWindow } from "./calendar";
import { FACTS } from "./facts";
import { clockLabel, dayLabel } from "./format";
import type { ReasonCode } from "./reasons";
```

Append at the end of the file:

```ts

/** A moment's time in New York, as the engine card writes it: "Thu 26 Nov 21:14 ET". */
export function recordWhen(ts: number): string {
  const { etDay, minuteOfDay } = localTime(ts);
  return `${dayLabel(isoOfDay(etDay))} ${clockLabel(minuteOfDay)} ET`;
}
```

In `web/components/sections/OnTheRecord.tsx`, delete this block:

```tsx
/** The moment's time in New York, as the engine card writes it: "Thu 26 Nov 21:14 ET". */
export function recordWhen(ts: number): string {
  const { etDay, minuteOfDay } = localTime(ts);
  return `${dayLabel(isoOfDay(etDay))} ${clockLabel(minuteOfDay)} ET`;
}

```

Then add `recordWhen,` to its `@/content/record` import list, right after `recordDay,`.

In `web/test/on-the-record.test.tsx`, replace:

```tsx
import { OnTheRecord, recordTabTime, recordTimeLabel, recordWhen } from "@/components/sections/OnTheRecord";
```

with:

```tsx
import { OnTheRecord, recordTabTime, recordTimeLabel } from "@/components/sections/OnTheRecord";
```

and replace:

```tsx
import { RECORD_LINKS, RECORD_MOMENTS, RECORD_SENDER, RECORD_TITLE, recordDay } from "@/content/record";
```

with:

```tsx
import { RECORD_LINKS, RECORD_MOMENTS, RECORD_SENDER, RECORD_TITLE, recordDay, recordWhen } from "@/content/record";
```

- [ ] **Step 4: Create `web/lib/sigil/wall.ts`**

```ts
import { DECISION_PAGES, decisionPath } from "@/content/decision-pages";
import { formatInt } from "@/content/format";
import snapshot from "@/content/generated/decisions-snapshot.json" with { type: "json" };
import { RECORD_MOMENTS, type RecordMoment, recordWhen } from "@/content/record";
import { DECISIONS, type SenderKind } from "@/content/weighbook";
import { type RecordedSigil, sigilOf } from "./record";

/**
 * The wall of marks (spec 2026-12-03, the Night Hall, section 4.2): one tile per recorded Decision, mapped over
 * DECISION_PAGES and never a typed count. Each tile's words come from its sigil (lib/sigil/record.ts), so the mark, its
 * accessible name and the tile never disagree. The record that ships is the committed snapshot; newer Decisions stay
 * live-only, in the reserved row (components/sections/WallNewer.tsx).
 */

/** Who sent a Decision, in the tile's word or two: the weighbook's sender kinds. */
export const TILE_SENDER: Readonly<Record<SenderKind, string>> = {
  claude: "Claude",
  owner: "Owner, by hand",
  probe: "Probe",
  bill: "Compute bill",
  code: "Agent's code",
};

/** A verdict in the site's grammar, cut where the tile breaks it: "Refused", "Market closed", "(MARKET_CLOSED)". */
export interface VerdictParts {
  word: "Refused" | "Allowed" | "Paid";
  reason: string;
  /** The reason's code with its brackets, as the tile prints it. */
  code: string;
}

/** Splits "Refused · Market closed (MARKET_CLOSED)" (or a bill's "Paid · All checks passed (OK)"); throws outside the grammar. */
export function splitVerdict(verdict: string): VerdictParts {
  const m = /^(Refused|Allowed|Paid) · (.+) \(([A-Z_]+)\)$/.exec(verdict);
  if (m === null) throw new Error(`lib/sigil/wall.ts: "${verdict}" is not in the verdict grammar`);
  return { word: m[1] as VerdictParts["word"], reason: m[2]!, code: `(${m[3]!})` };
}

const WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"] as const;

/** A count as the lexicon writes it: in words while it is 12 or less, in figures after. */
export function countWords(n: number): string {
  return Number.isInteger(n) && n >= 0 && n < WORDS.length ? WORDS[n]! : formatInt(n);
}

/** One tile of the wall. */
export interface WallTile {
  n: number;
  /** The Decision's own page, /ledger/<n>. */
  href: string;
  /** The link's accessible name: "Decision n", the verdict, the tile's sender word and the date in New York (spec 3.4 and 4.2, as ruled below). */
  name: string;
  kind: RecordedSigil["kind"];
  word: VerdictParts["word"];
  reason: string;
  code: string;
  sender: string;
  /** The record moment this Decision is, when it is one: the featured line can tell its story. */
  feature: RecordMoment["id"] | null;
  sigil: RecordedSigil;
}

export const WALL_TILES: readonly WallTile[] = DECISION_PAGES.map((p) => {
  const sigil = sigilOf(p);
  const { word, reason, code } = splitVerdict(sigil.verdict);
  const moment = RECORD_MOMENTS.find((m) => m.txHash.toLowerCase() === p.log.transactionHash.toLowerCase());
  return {
    n: p.n,
    href: decisionPath(p.n),
    name: `Decision ${p.n} · ${sigil.verdict} · ${TILE_SENDER[sigil.sender]} · ${recordWhen(p.log.blockTime)}`,
    kind: sigil.kind,
    word,
    reason,
    code,
    sender: TILE_SENDER[sigil.sender],
    feature: moment?.id ?? null,
    sigil,
  };
});

/** The record's moments in their order, each with its Decision's number; the first is the featured line's default. */
export const FEATURED: readonly { moment: RecordMoment; n: number }[] = RECORD_MOMENTS.map((moment) => {
  const tile = WALL_TILES.find((t) => t.feature === moment.id);
  if (tile === undefined) throw new Error(`lib/sigil/wall.ts: the record's moment "${moment.id}" is not a recorded Decision`);
  return { moment, n: tile.n };
});

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The lead's two counts, in words while 12 or less: every recorded Decision, and how many the vault refused. */
export const WALL_LEAD = {
  decisions: capital(countWords(DECISION_PAGES.length)),
  refused: countWords(DECISIONS.refused),
} as const;

/** The reserved row's line while no newer Decision is read: the block the record was taken at. */
export const RECORD_BLOCK_LABEL = `Recorded at block ${formatInt(Number(snapshot.block))}`;
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npx vitest run test/sigil-wall-data.test.ts test/on-the-record.test.tsx test/sigil-record.test.ts`
Expected: PASS.

- [ ] **Step 6: Typecheck**

Run: `npm run typecheck`
Expected: clean.

- [ ] **Step 7: Commit**

```bash
cd /e/APP2028/wt-night-world
git add web/lib/sigil/wall.ts web/content/record.ts web/components/sections/OnTheRecord.tsx web/test/on-the-record.test.tsx web/test/sigil-wall-data.test.ts
git -c user.email=59973311+duongnq2798@users.noreply.github.com commit -m "feat(web): derive the wall's tiles, featured moments and lead from the recorded Decisions" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: `SigilWall` replaces OnTheRecord (with the featured line, the reserved row, the spec plate and the film-promo move)

**Files:**
- Create: `web/components/sections/SigilWall.tsx`, `web/components/sections/WallNewer.tsx`,
  `web/components/sections/WallFeature.tsx`
- Modify: `web/app/globals.css` (the wall's rules inside the Night Hall `@layer components` block)
- Modify: `web/app/(site)/page.tsx` (`OnTheRecord` → `SigilWall`)
- Modify: `web/content/record.ts` (doc comment, `tab` doc, `RECORD_TITLE`, `RECORD_LEAD`)
- Delete: `web/components/sections/OnTheRecord.tsx`
- Rename and rewrite: `web/test/on-the-record.test.tsx` → `web/test/sigil-wall.test.tsx`
- Modify: `web/test/film-promo.test.ts:136-141, 204`, `film/lib/promo.mjs:68-83`, `film/README.md:294`
- Modify: `web/test/top.test.tsx:194` (comment), `web/test/fixtures/record-inputs.json` (`source` text)

**Interfaces:**
- Consumes:
  - `WALL_TILES`, `FEATURED`, `WALL_LEAD`, `RECORD_BLOCK_LABEL`, `WallTile` (Task 5);
  - `RecordedSigilMark({ sigil, tone, size, className })` (PR 1);
  - `useVault(): VaultView` (`components/sections/VaultDecisions.tsx`);
  - `DECISIONS.total`.
- Produces:
  - `SigilWall(): JSX.Element`, a server component: `section#record[aria-labelledby=record-title][data-sigil-wall]`.
  - In `WallNewer.tsx` (client):
    - `newerCount(view: Pick<VaultView, "status" | "total">, recorded: number): number`
    - `WallNewerFace({ k, block }: { k: number; block: string })`
    - `WallNewer({ recorded, block }: { recorded: number; block: string })`
  - In `WallFeature.tsx` (client):
    - `featureOf(target: EventTarget | null): RecordMoment["id"] | null`
    - `WallFeature({ first, children }: { first: RecordMoment["id"]; children: ReactNode })`, a
      `div[data-featured-line][data-shown=<id>]`
  - DOM hooks the e2e and the film read:
    - `[data-sigil-tile][data-kind][data-feature]` and `[data-tile-verdict]`, `[data-tile-code]`, `[data-tile-sender]`;
    - `[data-featured-line][data-shown=<id>]`, holding the three stories;
    - `#record-featured-<id>[data-featured=<id>]`, which contains `[data-record-verdict][data-reason]`,
      `[data-record-sender]` and `[data-record-story]`;
    - `[data-wall-newer="newer"|"recorded"]`, with `[data-live]` inside;
    - `[data-record="decisions"|"refused"]`.
  - `RECORD_TITLE = "Every Decision leaves a mark."`
  - `RECORD_LEAD = { afterN: string; end: string }`

**The tile ruling.** The spec asks for an `auto-fill` grid of 104 px (132 px from sm) tiles with 13/15 px captions.
That grid cannot centre a short last row. Its widths cannot hold the caption on one line either: "Refused · Market
closed" is 146 px at 13 px, and "Allowed · All checks passed" is 202 px at 15 px semibold. So:
- The wall is a centred `flex-wrap` of fixed tiles: 104 × 192 px below md, and 224 × 212 px from md.
  - The width caps at 696 px from md (three a row) and 1,168 px from xl (five a row).
  - At 390 px this gives three rows of three. From xl it gives two rows, the short one centred.
- Every tile shows the whole verdict in the lexicon's grammar, at every width (spec 4.2 and section 9's "Unchanged":
  the plain label, then the code in parentheses). Below md, a tile shows:
  - the mark at 72 px;
  - "Decision n";
  - "Refused ·" (the word and its dot), then the reason on the next line, which may wrap to a second line ("All
    checks" / "passed"); two lines are reserved for it, so every tile's code and sender sit at one height;
  - the code in 10 px mono (90 px for `(MARKET_CLOSED)`; at 13 px it would be 117 px, wider than the tile);
  - the sender.
- From md, a tile shows the mark at 96 px and the full first line "word · reason" at 15 px.
- The switch is at md, not sm: at sm only two tiles of 224 px fit a row.

**The featured-line ruling.** The three moments' stories are stacked in one grid cell, so the cell is as tall as the
tallest and nothing moves.
- Only Decision 3's story is visible by default, with JS off too, and always below md.
- From md, a small client island (`WallFeature`) sets `data-shown` on the line to the last featured tile pointed at or
  focused, and CSS shows that story. The choice stays until another featured tile is pointed at or focused: the
  pointer can cross the 12 px gap from tile 6 to tile 7, move down to read the story, or leave the wall, and the story
  stays (WCAG 1.4.13, hoverable and persistent). A CSS `:hover` swap would flash Decision 3 back in each of those
  moves. Decision 3's tile brings Decision 3 back.
- The shown moment's tile is outlined in its lamp; Decision 3's outline steps back meanwhile.

- [ ] **Step 1: Rename the unit test file and rewrite its UI part (the failing test)**

Run: `git mv test/on-the-record.test.tsx test/sigil-wall.test.tsx`

In `web/test/sigil-wall.test.tsx`, replace its import block (lines 1-23, from `import { readFileSync } from "node:fs";`
to `import recordInputs from "./fixtures/record-inputs.json";`) with:

```tsx
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import type { Address, Hex } from "viem";
import { describe, expect, it, vi } from "vitest";
import { SigilWall } from "@/components/sections/SigilWall";
import { SpecPlate } from "@/components/sections/SpecPlate";
import { PROBE_GLOSS } from "@/components/sections/Vault";
import { newerCount, WallNewerFace } from "@/components/sections/WallNewer";
import { toVaultRow } from "@/components/sections/vault-rows";
import { localTime, regularSession } from "@/content/calendar";
import { DECISION_PAGES } from "@/content/decision-pages";
import { FACTS } from "@/content/facts";
import { MAINNET_DECISIONS } from "@/content/recorded-decisions";
import { clockLabel, formatInt } from "@/content/format";
import snapshot from "@/content/generated/decisions-snapshot.json";
import { REASON_LABEL } from "@/content/reasons";
import { RECORD_LINKS, RECORD_MOMENTS, RECORD_SENDER, RECORD_TITLE, recordDay, recordWhen } from "@/content/record";
import { snapshotPreview } from "@/lib/chain/load";
import { etLabel } from "@/lib/chain/ledger";
import { decodeExecuteInput, PROBE_TEXT_PREFIX } from "@/lib/chain/rationale";
import { FEATURED, RECORD_BLOCK_LABEL, WALL_LEAD, WALL_TILES } from "@/lib/sigil/wall";
import { readTxConfig } from "../../film/lib/tx.mjs";
import recordInputs from "./fixtures/record-inputs.json";
```

Keep everything from `const VAULT = "0x3F956072d18ddD20d5eFb74e9CCabf8Deade699b";` through the end of the first
`describe("On the record: every moment is a real Decision of the mainnet vault (spec 2026-11-28 section 2)", ...)`
block unchanged. That block ends with the test "names a probe as one, in the engine card's words, and Claude only
where Claude proposed the trade" and its closing `});`. These are the chain-truth checks against the snapshot.

Replace everything after that block, from `describe("the On the record block", () => {` to the end of the file, with:

```tsx
describe("the wall of marks (spec 2026-12-03 section 4.2)", () => {
  const wall = () => document.getElementById("record")!;

  it("keeps the section's id and heading, and counts the Decisions and the refusals in words, each marked", () => {
    render(<SigilWall />);
    const section = wall();
    expect(section.tagName).toBe("SECTION");
    expect(section).toHaveAttribute("aria-labelledby", "record-title");
    expect(section).toHaveAttribute("data-sigil-wall");
    expect(RECORD_TITLE).toBe("Every Decision leaves a mark.");
    expect(within(section).getByRole("heading", { level: 2 })).toHaveTextContent(RECORD_TITLE);
    expect(section.querySelector('[data-record="decisions"]')!.textContent).toBe(WALL_LEAD.decisions);
    expect(section.querySelector('[data-record="refused"]')!.textContent).toBe(WALL_LEAD.refused);
    expect(section).toHaveTextContent(
      `${WALL_LEAD.decisions} Decisions on Base mainnet, each drawn from its own transaction hash. The vault refused ${WALL_LEAD.refused}.`,
    );
    // In words while 12 or less, as the lexicon writes counts.
    if (DECISION_PAGES.length <= 12) expect(WALL_LEAD.decisions).not.toMatch(/\d/);
  });

  it("draws one tile per recorded Decision, each a link to its page, named with its verdict, sender and date", () => {
    render(<SigilWall />);
    const list = within(wall()).getByRole("list", { name: "Every recorded Decision" });
    const links = within(list).getAllByRole("link");
    expect(links).toHaveLength(DECISION_PAGES.length);
    links.forEach((a, i) => {
      const t = WALL_TILES[i]!;
      expect(a).toHaveAttribute("href", `/ledger/${DECISION_PAGES[i]!.n}`);
      expect(a).toHaveAccessibleName(t.name);
      expect(a).toHaveAttribute("data-sigil-tile");
      expect(a).toHaveAttribute("data-kind", t.kind);
      expect(a.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
      expect(a.textContent).toContain(`Decision ${t.n}`);
      const verdict = a.querySelector("[data-tile-verdict]")!;
      expect(verdict.textContent).toBe(`${t.word} · ${t.reason}`);
      // The reason shows at every width: no part of the verdict is hidden (e2e/sigil-wall.spec.ts reads innerText).
      expect(verdict.innerHTML).not.toMatch(/\bhidden\b/);
      expect(a.querySelector("[data-tile-code]")!.textContent).toBe(t.code);
      expect(a.querySelector("[data-tile-sender]")!.textContent).toBe(t.sender);
    });
  });

  it("marks the three moments' tiles, Decision 3 first, and no other", () => {
    render(<SigilWall />);
    const featured = [...wall().querySelectorAll("[data-sigil-tile][data-feature]")].map((a) => [
      a.getAttribute("href"),
      a.getAttribute("data-feature"),
    ]);
    expect(featured).toEqual(FEATURED.map((f) => [`/ledger/${f.n}`, f.moment.id]));
    expect(featured[0]).toEqual(["/ledger/3", "holiday"]);
  });

  it("holds every moment's story in the static HTML, Decision 3's verdict at 17 px or larger with Claude's words", () => {
    const html = renderToString(<SigilWall />);
    for (const m of RECORD_MOMENTS) {
      expect(html).toContain(`id="record-featured-${m.id}"`);
      expect(html).toContain(m.story);
    }
    expect(html).toContain(HOLIDAY.quote!);
    expect(html).not.toContain("REFUSE");
    render(<SigilWall />);
    for (const { moment, n } of FEATURED) {
      const line = document.getElementById(`record-featured-${moment.id}`)!;
      expect(line).toHaveAttribute("data-featured", moment.id);
      const verdict = line.querySelector("[data-record-verdict]")!;
      expect(verdict).toHaveAttribute("data-record-verdict", moment.allowed ? "allowed" : "refused");
      expect(verdict).toHaveAttribute("data-reason", moment.reason);
      expect(verdict).toHaveTextContent(`DECISION ${n} ${grammar(moment.allowed, moment.reason)}`);
      const word = verdict.querySelector(".font-semibold")!;
      expect(word.className.split(" ")).toEqual(expect.arrayContaining(["text-[24px]", "sm:text-[28px]"]));
      expect(verdict.querySelector(".font-medium")!.className.split(" ")).toContain("text-[17px]");
      expect(line.querySelector("[data-record-sender]")!.textContent).toBe(RECORD_SENDER[moment.sender]);
      expect(line.querySelector("[data-record-story]")!.textContent).toBe(moment.story);
    }
    const holiday = document.getElementById("record-featured-holiday")!;
    expect(holiday.querySelector("figcaption")).toHaveTextContent("Claude's words, carried in the transaction");
    const text = wall().textContent ?? "";
    expect(text).not.toMatch(/0x[0-9a-fA-F]{40,}/);
    // How it works defines "mandate" where the page first says it; this block sits above it and does not say it.
    expect(text).not.toMatch(/\bmandate\b/i);
    expect(text).not.toMatch(/\bsafe\b/i);
  });

  it("reserves one line under the featured story: the record's block until a live read finds newer Decisions", () => {
    const recorded = DECISION_PAGES.length;
    expect(newerCount({ status: "live", total: recorded + 2 }, recorded)).toBe(2);
    expect(newerCount({ status: "live", total: recorded }, recorded)).toBe(0);
    expect(newerCount({ status: "live", total: recorded - 1 }, recorded)).toBe(0);
    expect(newerCount({ status: "reading", total: recorded + 5 }, recorded)).toBe(0);
    expect(newerCount({ status: "recorded", total: recorded + 5 }, recorded)).toBe(0);

    expect(renderToString(<SigilWall />)).toContain('data-wall-newer="recorded"');
    const { container, rerender } = render(<WallNewerFace k={0} block={RECORD_BLOCK_LABEL} />);
    const quiet = container.querySelector("[data-wall-newer]")!;
    expect(quiet).toHaveAttribute("data-wall-newer", "recorded");
    expect(quiet).toHaveTextContent(`Recorded at block ${formatInt(Number(snapshot.block))}`);
    const row = quiet.className;
    expect(row.split(" ")).toEqual(expect.arrayContaining(["flex", "h-11", "items-center"]));

    rerender(<WallNewerFace k={2} block={RECORD_BLOCK_LABEL} />);
    const live = container.querySelector("[data-wall-newer]")!;
    expect(live).toHaveAttribute("data-wall-newer", "newer");
    // The same box either way, so nothing moves when it fills (CLS 0).
    expect(live.className).toBe(row);
    expect(live).toHaveTextContent("2 newer since this record → the ledger");
    expect(live.querySelector("[data-live]")!.textContent).toBe("2");
    expect(within(live as HTMLElement).getByRole("link")).toHaveAttribute("href", "/ledger");
  });

  it("ends on the ledger and the simulator, each arrow tied to its last word, then the spec plate", () => {
    render(<SigilWall />);
    const section = wall();
    for (const l of RECORD_LINKS) {
      const a = within(section).getByRole("link", { name: l.label });
      expect(a).toHaveAttribute("href", l.href);
      expect(a.querySelector('[aria-hidden="true"]')!.textContent).toBe(` ${l.arrow}`);
    }
    expect(section.querySelector("[data-spec-plate]")).not.toBeNull();
  });

  it("styles the tiles in the night's own colours and shows the story the line's data-shown names, from md", () => {
    const css = readFileSync("app/globals.css", "utf8");
    expect(css).toMatch(/\.wall-tile\s*\{[^}]*background:\s*var\(--color-night-2\);/);
    expect(css).toMatch(/\.wall-tile\[data-kind="refused"\]\s*\{\s*--tile-lamp:\s*var\(--color-lamp-refuse\);\s*\}/);
    expect(css).toMatch(/\.wall-tile\[data-kind="allowed"\]\s*\{\s*--tile-lamp:\s*var\(--color-lamp-pass\);\s*\}/);
    expect(css).toMatch(/\.wall-tile:hover,\s*\.wall-tile\[data-feature="holiday"\]\s*\{\s*border-color:\s*var\(--tile-lamp\);/);
    expect(css).toMatch(/\[data-featured-line\] > \[data-featured\]:not\(\[data-featured="holiday"\]\)\s*\{\s*visibility:\s*hidden;\s*\}/);
    expect(css).toMatch(
      /@media \(min-width: 48rem\)\s*\{\s*\[data-featured-line\]\[data-shown="before-close"\] > \[data-featured="before-close"\],/,
    );
    // No :hover swap: it would flash Decision 3 back as the pointer crosses a gap or moves to the story (WCAG 1.4.13).
    expect(css).not.toMatch(/\[data-feature="[a-z-]+"\]:is\(:hover/);
  });

  it("keeps the last early-close probe pointed at or focused, from md, until another featured tile is; never below md", () => {
    const wide = { matches: false };
    vi.stubGlobal("matchMedia", () => wide);
    try {
      render(<SigilWall />);
      const line = wall().querySelector("[data-featured-line]")!;
      const tile = (id: string) => wall().querySelector(`[data-sigil-tile][data-feature="${id}"]`)!;
      expect(line).toHaveAttribute("data-shown", "holiday");
      // Below md, pointing never swaps.
      fireEvent.pointerOver(tile("before-close"));
      expect(line).toHaveAttribute("data-shown", "holiday");
      wide.matches = true;
      fireEvent.pointerOver(tile("before-close"));
      expect(line).toHaveAttribute("data-shown", "before-close");
      // A tile with no moment, the story itself and the gap between tiles keep the choice.
      fireEvent.pointerOver(wall().querySelector("[data-sigil-tile]:not([data-feature])")!);
      fireEvent.pointerOver(document.getElementById("record-featured-before-close")!);
      fireEvent.pointerOver(wall().querySelector('ul[aria-label="Every recorded Decision"]')!);
      expect(line).toHaveAttribute("data-shown", "before-close");
      fireEvent.focusIn(tile("after-close"));
      expect(line).toHaveAttribute("data-shown", "after-close");
      fireEvent.pointerOver(tile("holiday"));
      expect(line).toHaveAttribute("data-shown", "holiday");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("the spec plate", () => {
  // Since spec 2026-11-28 (landing "a calmer first screen", section 1) the plate closes the record's block, under the
  // hero; since spec 2026-12-03 (section 4.2) it closes the wall of marks.
  it("engraves the spec plate's labels and marks each figure with the fact it comes from", () => {
    render(<SpecPlate />);
    const plate = [
      ["CHECKS PER TRADE", "checksPerTrade", String(FACTS.checksPerTrade.value)],
      ["TYPED REFUSALS", "refusalCount", String(FACTS.refusalCount.value)],
      ["RULE TIMELOCK", "timelockHours", `${FACTS.timelockHours.value}h`],
    ] as const;
    for (const [label, fact, value] of plate) {
      const dt = screen.getByText(label);
      expect(dt.tagName).toBe("DT");
      expect(dt.className.split(" ")).toEqual(expect.arrayContaining(["font-mono", "text-[11px]", "tracking-[0.12em]", "text-label"]));
      const dd = dt.nextElementSibling!;
      expect(dd.tagName).toBe("DD");
      expect(dd).toHaveAttribute("data-fact", fact);
      expect(dd.textContent).toBe(value);
    }
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run test/sigil-wall.test.tsx`
Expected: FAIL, because `@/components/sections/SigilWall`, `@/components/sections/WallNewer` and
`@/components/sections/WallFeature` do not exist.

- [ ] **Step 3: Create `web/components/sections/WallNewer.tsx`**

```tsx
"use client";

import { useVault, type VaultView } from "./VaultDecisions";

/**
 * How many Decisions the live read found beyond the record: only a read that landed counts. A read still running, or
 * one that failed, says nothing new.
 */
export function newerCount(view: Pick<VaultView, "status" | "total">, recorded: number): number {
  return view.status === "live" ? Math.max(0, view.total - recorded) : 0;
}

/** The row's one box, the same either way, so nothing moves when it fills (CLS 0). One line from 320 px. */
const ROW = "m-0 flex h-11 items-center text-[13px] font-medium leading-5";

/**
 * The reserved row under the featured line (spec 2026-12-03 section 4.2). With newer Decisions it reads "k newer since
 * this record → the ledger", k marked live. Otherwise it holds the record's block, in the static HTML too.
 */
export function WallNewerFace({ k, block }: { k: number; block: string }) {
  if (k > 0) {
    return (
      <p data-wall-newer="newer" className={ROW}>
        <a href="/ledger" className="tap">
          <span data-live="">{k}</span> newer since this record <span aria-hidden="true">→</span> the ledger
        </a>
      </p>
    );
  }
  return (
    <p data-wall-newer="recorded" className={ROW}>
      <span className="text-ink-2">{block}</span>
    </p>
  );
}

/** The row on the landing: it reads the landing's one vault read (VaultDecisionsProvider), so it adds no request. */
export function WallNewer({ recorded, block }: { recorded: number; block: string }) {
  const view = useVault();
  return <WallNewerFace k={newerCount(view, recorded)} block={block} />;
}
```

Create `web/components/sections/WallFeature.tsx`:

```tsx
"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import type { RecordMoment } from "@/content/record";

type MomentId = RecordMoment["id"];

/** md, where the featured line starts to follow the pointer and the focus (app/globals.css uses the same 48rem). */
const WIDE = "(min-width: 48rem)";

/** The moment of the featured tile an event came from, or null for anything else: another tile, the story, a gap. */
export function featureOf(target: EventTarget | null): MomentId | null {
  const tile = target instanceof Element ? target.closest("[data-sigil-tile][data-feature]") : null;
  return (tile?.getAttribute("data-feature") as MomentId | null | undefined) ?? null;
}

/**
 * The featured line's box (spec 2026-12-03 section 4.2, the plan's featured-line ruling). It holds the three stories,
 * server-rendered as its children, and names the one to show in data-shown: the first moment, Decision 3, in the static
 * HTML and with JS off. From md it follows the last featured tile pointed at or focused on the wall, and keeps it until
 * another is, so the pointer can cross the gap between tiles or move down to the story and the story stays (WCAG
 * 1.4.13). Below md it never changes, and app/globals.css only reads data-shown from md.
 */
export function WallFeature({ first, children }: { first: MomentId; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState<MomentId>(first);
  useEffect(() => {
    const wall = box.current?.closest("[data-sigil-wall]");
    if (!wall) return;
    const pick = (e: Event) => {
      if (typeof matchMedia !== "function" || !matchMedia(WIDE).matches) return;
      const id = featureOf(e.target);
      if (id !== null) setShown(id);
    };
    wall.addEventListener("pointerover", pick);
    wall.addEventListener("focusin", pick);
    return () => {
      wall.removeEventListener("pointerover", pick);
      wall.removeEventListener("focusin", pick);
    };
  }, []);
  return (
    <div ref={box} data-featured-line="" data-shown={shown} className="grid max-w-[44rem]">
      {children}
    </div>
  );
}
```

jsdom has no `matchMedia`, so the guard keeps the unit render quiet; the unit test stubs it to drive the island.

- [ ] **Step 4: Create `web/components/sections/SigilWall.tsx`**

```tsx
import { ClaudeWords } from "@/components/ui/ClaudeWords";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { RecordedSigilMark } from "@/components/ui/Sigil";
import { REASON_LABEL } from "@/content/reasons";
import { RECORD_EYEBROW, RECORD_LEAD, RECORD_LINKS, RECORD_SENDER, RECORD_TITLE, type RecordMoment } from "@/content/record";
import { DECISIONS } from "@/content/weighbook";
import { FEATURED, RECORD_BLOCK_LABEL, WALL_LEAD, WALL_TILES, type WallTile } from "@/lib/sigil/wall";
import { SpecPlate } from "./SpecPlate";
import { WallFeature } from "./WallFeature";
import { WallNewer } from "./WallNewer";

/** A tile's verdict word, in its lamp's lit colour; a bill's "Paid" stays plain, never blue. */
const WORD_COLOUR: Readonly<Record<WallTile["kind"], string>> = {
  refused: "text-refuse-lit",
  allowed: "text-pass-lit",
  bill: "text-lcd",
};

/**
 * One recorded Decision: its mark and its words, a link to its own page. Fixed in size, so every row is one height:
 * 104 x 192 px below md ("Refused ·", then the reason on up to two reserved lines, then its code in 10 px mono),
 * 224 x 212 px from md (the whole first line, "word · reason"). The verdict is whole at every width, in the lexicon's
 * grammar. The link's name carries the verdict in full, the sender and the date in New York. The tile's border, ground
 * and outline are .wall-tile's (app/globals.css).
 */
function Tile({ tile }: { tile: WallTile }) {
  return (
    <li className="flex">
      <a
        href={tile.href}
        aria-label={tile.name}
        data-sigil-tile=""
        data-kind={tile.kind}
        data-feature={tile.feature ?? undefined}
        className="wall-tile flex h-[192px] w-[104px] flex-col items-center px-0.5 pt-2.5 text-center md:h-[212px] md:w-[224px] md:px-2 md:pt-3.5"
      >
        <RecordedSigilMark sigil={tile.sigil} tone="night" size={96} className="size-[72px] shrink-0 md:size-24" />
        <span className="mt-1.5 flex flex-col md:mt-2">
          <span className="text-[13px] font-medium leading-4 md:text-[15px] md:leading-5">Decision {tile.n}</span>
          <span
            data-tile-verdict=""
            className={`text-[13px] font-semibold leading-4 md:whitespace-nowrap md:text-[15px] md:leading-5 ${WORD_COLOUR[tile.kind]}`}
          >
            <span className="block md:inline">{tile.word} ·</span>
            <span className="block min-h-8 [text-wrap:balance] md:inline md:min-h-0"> {tile.reason}</span>
          </span>
          <span data-tile-code="" className="font-mono text-[10px] leading-[14px] text-lcd-2 md:text-[13px] md:leading-[18px]">
            {tile.code}
          </span>
          <span data-tile-sender="" className="whitespace-nowrap text-[13px] leading-4 text-lcd-2 md:text-[15px] md:leading-5">
            {tile.sender}
          </span>
        </span>
      </a>
    </li>
  );
}

/**
 * One moment's story, as the record holds it: the vault's answer in the verdict grammar (the word at 24 px, 28 px from
 * sm; the reason at 17 px), who sent it, what happened, and Claude's words when Claude proposed it. The three stories
 * share one grid cell, so the cell is as tall as the tallest and swapping them moves nothing. Only Decision 3's is
 * visible until a tile 6 or 7 is pointed at or focused, from md (WallFeature and app/globals.css).
 */
function FeaturedLine({ moment, n }: { moment: RecordMoment; n: number }) {
  const refused = !moment.allowed;
  return (
    <div id={`record-featured-${moment.id}`} data-featured={moment.id} className="flex min-w-0 flex-col gap-3 [grid-area:1/1]">
      <p data-record-verdict={refused ? "refused" : "allowed"} data-reason={moment.reason} className="m-0 flex flex-col gap-1">
        <span className="font-mono text-[11px] text-label">DECISION {n}</span>{" "}
        <span>
          <span className={`text-[24px] font-semibold tracking-[-0.03em] sm:text-[28px] ${refused ? "text-refuse-lit" : "text-pass-lit"}`}>
            {refused ? "Refused" : "Allowed"}
          </span>
          <span className="text-[17px] font-medium"> · </span>
          <span className="whitespace-nowrap">
            <span className="text-[17px] font-medium">{REASON_LABEL[moment.reason]}</span>{" "}
            <span className="font-mono text-[12px] text-ink-2">({moment.reason})</span>
          </span>
        </span>
      </p>
      <p data-record-sender="" className="m-0 text-sm leading-[1.5] text-ink-2">
        {RECORD_SENDER[moment.sender]}
      </p>
      <p data-record-story="" className="m-0 text-[17px] font-medium leading-[1.45] tracking-[-0.01em] text-ink">
        {moment.story}
      </p>
      {moment.quote === undefined ? null : (
        <figure className="m-0 flex flex-col gap-2">
          <ClaudeWords text={moment.quote} />
          <figcaption className="text-[12px] text-label">Claude&apos;s words, carried in the transaction</figcaption>
        </figure>
      )}
    </div>
  );
}

/** The lead, with its two counts in words and marked. */
const LEAD = (
  <>
    <span data-record="decisions">{WALL_LEAD.decisions}</span>
    {RECORD_LEAD.afterN}
    <span data-record="refused">{WALL_LEAD.refused}</span>
    {RECORD_LEAD.end}
  </>
);

/**
 * "On the record", right under the hero (spec 2026-12-03, the Night Hall, section 4.2): every recorded Decision of the
 * mainnet vault as its mark, each drawn from its own transaction hash and linked to its page. It keeps the block's id,
 * heading id and place, so the anchors and the order pins hold.
 *
 * Under the wall, one featured line tells a story: Decision 3, the Thanksgiving refusal in Claude's own words, until a
 * visitor points at or focuses one of the two early-close probes, from md. Under it, one reserved row fills when the
 * landing's live read finds newer Decisions, and nothing moves. The links to every Decision and to the simulator, and
 * the spec plate, close the block. Rendered on the server: its only JS is two small islands, the reserved row's
 * (WallNewer) and the featured line's choice (WallFeature).
 */
export function SigilWall() {
  return (
    <section id="record" aria-labelledby="record-title" data-sigil-wall="">
      <div className="wrap flex flex-col gap-8 py-14 md:gap-10 md:py-24">
        <SectionHeading eyebrow={RECORD_EYEBROW} title={RECORD_TITLE} lead={LEAD} layout="split" id="record-title" />
        <ul
          aria-label="Every recorded Decision"
          className="m-0 mx-auto flex w-full list-none flex-wrap justify-center gap-2 p-0 md:max-w-[696px] md:gap-3 xl:max-w-[1168px]"
        >
          {WALL_TILES.map((t) => (
            <Tile key={t.n} tile={t} />
          ))}
        </ul>
        <div className="flex flex-col gap-2">
          <WallFeature first={FEATURED[0]!.moment.id}>
            {FEATURED.map(({ moment, n }) => (
              <FeaturedLine key={moment.id} moment={moment} n={n} />
            ))}
          </WallFeature>
          <WallNewer recorded={DECISIONS.total} block={RECORD_BLOCK_LABEL} />
        </div>
        <div className="flex flex-col gap-7 lg:flex-row lg:items-end lg:justify-between">
          <ul className="m-0 flex list-none flex-col gap-y-6 p-0 text-[15px] font-medium sm:flex-row sm:flex-wrap sm:gap-x-8">
            {RECORD_LINKS.map((l) => (
              <li key={l.href}>
                <a href={l.href} className="tap">
                  {l.label}
                  {/* A no-break space ties the arrow to the last word, so it never wraps onto a line alone. */}
                  <span aria-hidden="true">{" "}{l.arrow}</span>
                </a>
              </li>
            ))}
          </ul>
          <SpecPlate className="w-full lg:w-[calc(50%-2rem)]" />
        </div>
      </div>
    </section>
  );
}
```

In that file, the arrow span holds a no-break space (U+00A0) then `{l.arrow}`, exactly as in OnTheRecord.tsx today.
Copy the line from the old file rather than retyping it: `{" "}` must contain U+00A0.

- [ ] **Step 5: The wall's CSS** in `web/app/globals.css`

Inside the Night Hall `@layer components` block, after the `.hall-glow stop` rule (Task 4), add:

```css
  /* SigilWall (components/sections/SigilWall.tsx, spec 2026-12-03 section 4.2). A tile is a night-2 plate in the hall's
     line; pointed at, and while it is the featured Decision, it is outlined in its lamp (lcd-2 for a bill, never blue).
     Its ground and border are set here, not in utilities, so the outline's colour wins without !important. */
  .wall-tile {
    --tile-lamp: var(--color-lcd-2);
    border: 1px solid var(--color-night-line);
    border-radius: 14px;
    background: var(--color-night-2);
    color: var(--color-lcd);
    transition:
      border-color var(--t-tick) var(--ease-instrument),
      box-shadow var(--t-tick) var(--ease-instrument);
  }
  .wall-tile[data-kind="refused"] {
    --tile-lamp: var(--color-lamp-refuse);
  }
  .wall-tile[data-kind="allowed"] {
    --tile-lamp: var(--color-lamp-pass);
  }
  .wall-tile:hover,
  .wall-tile[data-feature="holiday"] {
    border-color: var(--tile-lamp);
    box-shadow: 0 0 0 1px var(--tile-lamp);
  }
  .wall-tile:focus-visible {
    outline: 2px solid var(--color-pass-lit);
    outline-offset: 2px;
  }
  @media (forced-colors: active) {
    .wall-tile[data-feature="holiday"] {
      border-width: 3px;
    }
  }
  /* The featured line: the three stories share one grid cell. Decision 3's shows, with JS or without, and always below
     md. From md, WallFeature names the last featured tile pointed at or focused in the line's data-shown, and it stays
     until another is (WCAG 1.4.13): that moment's story shows, its tile is outlined, and Decision 3's outline steps
     back meanwhile. */
  [data-featured-line] > [data-featured]:not([data-featured="holiday"]) {
    visibility: hidden;
  }
  @media (min-width: 48rem) {
    [data-featured-line][data-shown="before-close"] > [data-featured="before-close"],
    [data-featured-line][data-shown="after-close"] > [data-featured="after-close"] {
      visibility: visible;
    }
    [data-featured-line]:is([data-shown="before-close"], [data-shown="after-close"]) > [data-featured="holiday"] {
      visibility: hidden;
    }
    [data-sigil-wall]:has([data-shown="before-close"]) .wall-tile[data-feature="before-close"],
    [data-sigil-wall]:has([data-shown="after-close"]) .wall-tile[data-feature="after-close"] {
      border-color: var(--tile-lamp);
      box-shadow: 0 0 0 1px var(--tile-lamp);
    }
    [data-sigil-wall]:has([data-shown="before-close"], [data-shown="after-close"]) .wall-tile[data-feature="holiday"]:not(:hover) {
      border-color: var(--color-night-line);
      box-shadow: none;
    }
  }
```

- [ ] **Step 6: The record's copy** in `web/content/record.ts`

Replace the doc comment above `export interface RecordMoment`. It runs from
`/**\n * The landing's "On the record" block (spec 2026-11-28` to the line
` *   MarketCalendar.isOpen in the contract's order).\n */`. The new comment is:

```ts
/**
 * The landing's "On the record" block. Since spec 2026-12-03 (the Night Hall, section 4.2) it is a wall of marks, one
 * per recorded Decision (components/sections/SigilWall.tsx), and these three real Decisions of the mainnet vault are the
 * stories its featured line tells (spec 2026-11-28, landing "a calmer first screen", section 2, chose them). Nothing in
 * them is simulated, and nothing in them is a reading of Base. test/sigil-wall.test.tsx holds each field to a source:
 * - tx, block, intent, amount, verdict and reason to the moment's Decision log in the committed snapshot
 *   (content/generated/decisions-snapshot.json), read with the site's own decoder;
 * - `ts` to the README's table of Decisions (block time to the second) and isOpen proof; it is the block's timestamp,
 *   read with eth_getBlockByNumber from mainnet.base.org on 2026-11-28, and the first is content/recorded-decisions.ts' too;
 * - `sender`, `quote` and the holiday story's figures to the transaction's calldata (test/fixtures/record-inputs.json,
 *   copied from Base), whose maat:v1 blob hashes to the rationaleHash the vault logged: Claude's words for the holiday,
 *   a probe's for the other two;
 * - each verdict, and every minute a story counts, to the site's calendar (content/calendar.ts regularSession,
 *   MarketCalendar.isOpen in the contract's order).
 */
```

Replace:

```ts
  /** The tab's id suffix, and the key the tests use. */
  id: "holiday" | "before-close" | "after-close";
  /** The tab's words, under the moment's weekday and time: what the moment was, in two or three words. */
  tab: string;
```

with:

```ts
  /** The moment's key: its featured story's id suffix (#record-featured-<id>), and the key the tests use. */
  id: "holiday" | "before-close" | "after-close";
  /** What the moment was, in two or three words (it named the moment's tab before the wall). */
  tab: string;
```

Replace:

```ts
export const RECORD_TITLE = "Pick a moment. Read the vault's answer.";
export const RECORD_LEAD =
  "Real Decisions of the vault on Base mainnet. Each one links to its transaction, so you can check it without trusting this page.";
```

with:

```ts
export const RECORD_TITLE = "Every Decision leaves a mark.";
/**
 * The lead around its two counts, which SigilWall writes in words and marks (lib/sigil/wall.ts WALL_LEAD):
 * "{N}" + afterN + "{R}" + end, as in "Nine Decisions on Base mainnet, each drawn from its own transaction hash. The
 * vault refused three."
 */
export const RECORD_LEAD = {
  afterN: " Decisions on Base mainnet, each drawn from its own transaction hash. The vault refused ",
  end: ".",
} as const;
```

Replace:

```ts
/** The links under the moments: every Decision on /ledger, and the other checks in the simulator. */
```

with:

```ts
/** The links under the wall: every Decision on /ledger, and the other checks in the simulator. */
```

- [ ] **Step 7: Swap the section on the page and delete OnTheRecord**

In `web/app/(site)/page.tsx`:
- replace `import { OnTheRecord } from "@/components/sections/OnTheRecord";` with
  `import { SigilWall } from "@/components/sections/SigilWall";`;
- replace `            <OnTheRecord />` with `            <SigilWall />`;
- replace the comment's `(since spec 2026-11-28, landing "a calmer first screen", section 2) three real answers of the vault to pick from, the`
  with `(since spec 2026-11-28, landing "a calmer first screen", section 2, a wall of marks since spec 2026-12-03) the vault's recorded answers, the`.

Run: `git rm components/sections/OnTheRecord.tsx`

- [ ] **Step 8: Move the film promo's record screen to the featured line**

In `film/lib/promo.mjs` (repo root), replace the `record` screen object:

```js
      {
        id: "record",
        kind: "page",
        path: "/",
        label: "the landing's On the record, Thanksgiving: the recorded Decision, from the committed record",
        needs: '#record-panel-holiday [data-record-verdict="refused"]',
        // Both cuts open on the card itself, 160 ms into its print-in, and end above the caption panel through the push
        // toward the verdict that starts as the card finishes printing. 16:9 films the desktop layout at 1024x576 CSS
        // px, a 1.875x close-up of the 1920 px page, so the verdict's words read at X's desktop timeline size.
        frame: { tall: { scrollTo: "#record-panel-holiday", top: 14 }, wide: { scrollTo: "#record-panel-holiday", top: 16 } },
        viewport: { wide: { width: 1024, height: 576 } },
        reads: '#record-panel-holiday [data-record-verdict="refused"] .font-semibold, #record-panel-holiday [data-record-verdict="refused"] .font-medium',
        arm: "restart",
        openAt: 160,
        push: { from: 0.3, to: 3 * BAR_SECONDS, zoom: { tall: 1.04, wide: 1.04 }, focus: '#record-panel-holiday [data-record-verdict="refused"]' },
      },
```

with:

```js
      {
        id: "record",
        kind: "page",
        path: "/",
        label: "the landing's On the record, Thanksgiving: Decision 3's featured line under the wall of marks, from the committed record",
        needs: '#record-featured-holiday [data-record-verdict="refused"]',
        // Since the wall of marks (spec 2026-12-03 section 4.2) the shot opens on Decision 3's featured line, which is
        // drawn at once, and pushes toward Decision 3's outlined tile. 16:9 films the desktop layout at 1024x576 CSS px,
        // a 1.875x close-up of the 1920 px page, so the verdict's words read at X's desktop timeline size. The posted
        // film is not re-cut by this change; a new cut re-checks the framing.
        frame: { tall: { scrollTo: "#record-featured-holiday", top: 14 }, wide: { scrollTo: "#record-featured-holiday", top: 16 } },
        viewport: { wide: { width: 1024, height: 576 } },
        reads: '#record-featured-holiday [data-record-verdict="refused"] .font-semibold, #record-featured-holiday [data-record-verdict="refused"] .font-medium',
        arm: "restart",
        openAt: 160,
        push: { from: 0.3, to: 3 * BAR_SECONDS, zoom: { tall: 1.04, wide: 1.04 }, focus: '#record [data-feature="holiday"]' },
      },
```

In `web/test/film-promo.test.ts`, replace:

```ts
    expect(record).toMatchObject({ kind: "page", path: "/", needs: '#record-panel-holiday [data-record-verdict="refused"]' });
    // The selector names what the landing renders: the holiday tab's panel and the card's verdict.
    const source = lf("web/components/sections/OnTheRecord.tsx");
    expect(source).toContain("id={`record-panel-${m.id}`}");
    expect(source).toContain('data-record-verdict={refused ? "refused" : "allowed"}');
```

with:

```ts
    expect(record).toMatchObject({ kind: "page", path: "/", needs: '#record-featured-holiday [data-record-verdict="refused"]' });
    // The selector names what the landing renders: the holiday moment's featured line and its verdict, and the push
    // ends on Decision 3's tile on the wall (spec 2026-12-03 section 4.2).
    const source = lf("web/components/sections/SigilWall.tsx");
    expect(source).toContain("id={`record-featured-${moment.id}`}");
    expect(source).toContain('data-record-verdict={refused ? "refused" : "allowed"}');
    expect(source).toContain("data-feature={tile.feature ?? undefined}");
    expect(record?.push?.focus).toBe('#record [data-feature="holiday"]');
```

and replace:

```ts
  const source = lf("web/components/sections/OnTheRecord.tsx");
  /** The CSS font size of the verdict's word and of its reason, as the card sets them below and from `sm`. */
```

with:

```ts
  /** SigilWall's source from its featured line on: the tiles' smaller captions come before it. */
  const wall = lf("web/components/sections/SigilWall.tsx");
  const source = wall.slice(wall.indexOf("function FeaturedLine"));
  /** The CSS font size of the verdict's word and of its reason, as the featured line sets them below and from `sm`. */
```

If `record?.push?.focus` does not typecheck against the `Shot` screen type, use the cast the file already uses
elsewhere for screens, `(record as Shot["screens"][number]).push?.focus`.

In `film/README.md`, in the Thanksgiving row of the shot table, replace:

```
The fallback, with no weighing yet: the landing's "On the record", Thanksgiving tab, where the recorded Decision prints in, then a slow push toward its verdict.
```

with:

```
The fallback, with no weighing yet: the landing's "On the record", Decision 3's featured line under the wall of marks, then a slow push toward its tile.
```

- [ ] **Step 9: Point the leftovers at the new file**

In `web/test/top.test.tsx`, replace:

```ts
    // Spec 2026-11-28 section 1: the spec plate left the hero for the foot of "On the record" (test/on-the-record.test.tsx).
```

with:

```ts
    // Spec 2026-11-28 section 1: the spec plate left the hero for the foot of "On the record" (test/sigil-wall.test.tsx).
```

In `web/test/fixtures/record-inputs.json`, in the `"source"` string, replace `test/on-the-record.test.tsx decodes` with
`test/sigil-wall.test.tsx decodes`.

- [ ] **Step 10: Run the tests to verify they pass**

Run: `npx vitest run test/sigil-wall.test.tsx test/sigil-wall-data.test.ts test/film-promo.test.ts test/page.test.tsx test/top.test.tsx test/instrument-contrast.test.ts test/banner-truth.test.ts test/night-world.test.tsx`
Expected: PASS.

- [ ] **Step 11: Typecheck and check no reference to OnTheRecord is left**

Run: `npm run typecheck && cd .. && git grep -n "OnTheRecord\|on-the-record\.test\|record-panel-" -- . ':!docs/superpowers'`
Expected:
- typecheck is clean;
- the grep lists only `web/e2e/on-the-record.spec.ts`, which Task 7 replaces.

- [ ] **Step 12: Commit**

`git rm` (Step 7) already staged the deletion of `OnTheRecord.tsx`, and `git mv` (Step 1) the rename of the unit test.

```bash
cd /e/APP2028/wt-night-world
git add web/components/sections/SigilWall.tsx web/components/sections/WallNewer.tsx web/components/sections/WallFeature.tsx web/app/globals.css "web/app/(site)/page.tsx" web/content/record.ts web/test/sigil-wall.test.tsx web/test/film-promo.test.ts web/test/top.test.tsx web/test/fixtures/record-inputs.json film/lib/promo.mjs film/README.md
git status --short
git -c user.email=59973311+duongnq2798@users.noreply.github.com commit -m "feat(web): replace On the record's tabs with a wall of marks, a featured line and a reserved row" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: The e2e specs (the wall and the night world)

**Files:**
- Delete: `web/e2e/on-the-record.spec.ts`
- Create: `web/e2e/sigil-wall.spec.ts`, `web/e2e/night-world.spec.ts`

**Interfaces:**
- Consumes:
  - `WALL_TILES`, `TILE_SENDER`, `FEATURED`, `RECORD_BLOCK_LABEL` (Task 5);
  - the DOM hooks of Tasks 4 and 6;
  - `routeLiveRpc`, `installFakeChain`, `RPC_HOSTS`, `recordedScenario`, `withNewerRefusal`, `collectErrors`,
    `expectTapTargets`, `measureFit` (existing e2e helpers).
- Produces: no runtime code. The specs run on the static export in Task 8.

- [ ] **Step 1: Replace the record's e2e spec**

Run: `git rm e2e/on-the-record.spec.ts`

Create `web/e2e/sigil-wall.spec.ts`:

```ts
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, type Route, test } from "@playwright/test";
import { DECISION_PAGES } from "../content/decision-pages";
import { RECORD_MOMENTS } from "../content/record";
import { senderKind } from "../content/weighbook";
import { FEATURED, RECORD_BLOCK_LABEL, TILE_SENDER, WALL_TILES } from "../lib/sigil/wall";
import { routeLiveRpc } from "./fake-live-rpc";
import { type FakeScenario, installFakeChain, RPC_HOSTS } from "./fake-rpc";
import { collectErrors, expectTapTargets, measureFit } from "./helpers";
import { recordedScenario, withNewerRefusal } from "./recorded-chain";

// The wall of marks (spec 2026-12-03, the Night Hall, section 4.2): right under the hero, one mark per recorded
// Decision, a featured line and a reserved row. e2e/fake-live-rpc.ts answers the hero's live line; only the CLS test
// fakes the vault's read.

const tiles = (page: Page) => page.locator("#record [data-sigil-tile]");
const featured = (page: Page, id: string) => page.locator(`#record-featured-${id}`);
const featureTile = (page: Page, id: string) => page.locator(`#record [data-feature="${id}"]`);

async function landing(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await routeLiveRpc(page, "weekend");
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
}

/** The vault's Decision logs from `chain`, every other RPC call left to the live line's route (as landing-mainnet.spec.ts does). */
async function routeVault(page: Page, chain: FakeScenario) {
  let answer: ((route: Route) => Promise<void>) | undefined;
  const capture = { route: async (_match: unknown, handler: (route: Route) => Promise<void>) => void (answer = handler) };
  await installFakeChain(capture as unknown as Page, chain);
  await page.route(
    (url) => RPC_HOSTS.includes(url.host),
    async (route) => {
      const request = route.request();
      if (request.method() !== "POST") return route.fallback();
      const body = request.postDataJSON() as { method?: string } | unknown[] | null;
      if (Array.isArray(body) || (body as { method?: string } | null)?.method === "eth_getLogs") return answer!(route);
      return route.fallback();
    },
  );
}

for (const vp of [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]) {
  test(`at ${vp.width}x${vp.height} the wall follows the hero: one named mark per recorded Decision, each a link to its page`, async ({ page }) => {
    const errors = collectErrors(page);
    await landing(page, vp.width, vp.height);
    await expect(page.locator("#top + #record + #film")).toHaveCount(1);
    await expect(tiles(page)).toHaveCount(DECISION_PAGES.length);
    for (const [i, p] of DECISION_PAGES.entries()) {
      const tile = tiles(page).nth(i);
      await expect(tile).toHaveAttribute("href", `/ledger/${p.n}`);
      await expect(tile).toHaveAccessibleName(WALL_TILES[i]!.name);
      await expect(tile.locator("[data-tile-sender]")).toHaveText(TILE_SENDER[senderKind(p)]);
    }
    await expectTapTargets(await tiles(page).all());
    // Decision 3 is featured and outlined in its lamp, lamp-refuse #FF5A1F; the other stories wait.
    await expect(featured(page, "holiday")).toBeVisible();
    for (const m of RECORD_MOMENTS.slice(1)) await expect(featured(page, m.id)).toBeHidden();
    await expect(featureTile(page, "holiday")).toHaveCSS("border-top-color", "rgb(255, 90, 31)");
    await expect(page.locator("#record [data-wall-newer]")).toHaveCount(1);
    expect(errors).toEqual([]);
  });
}

for (const width of [320, 390, 768, 1440]) {
  test(`at ${width} px every tile is one height, holds its words, and nothing scrolls sideways`, async ({ page }) => {
    await landing(page, width, 900);
    const boxes = await tiles(page).evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect();
        const spill = [...el.querySelectorAll("*")]
          .map((c) => c.getBoundingClientRect())
          .filter((b) => b.width > 0 && b.height > 0)
          .some((b) => b.left < r.left - 1 || b.right > r.right + 1 || b.bottom > r.bottom + 1);
        return { top: Math.round(r.top + window.scrollY), height: r.height, spill, name: el.getAttribute("aria-label") };
      }),
    );
    const heights = boxes.map((b) => b.height);
    expect(Math.max(...heights) - Math.min(...heights)).toBeLessThanOrEqual(2);
    expect(boxes.filter((b) => b.spill).map((b) => b.name)).toEqual([]);
    // The verdict is whole and seen at every width, in the lexicon's grammar: innerText, unlike textContent, leaves out
    // anything display: none.
    const verdicts = await tiles(page)
      .locator("[data-tile-verdict]")
      .evaluateAll((els) => els.map((el) => (el as HTMLElement).innerText.replace(/\s+/g, " ").trim()));
    expect(verdicts).toEqual(WALL_TILES.map((t) => `${t.word} · ${t.reason}`));
    // Three a row on a 390 px phone (spec 4.2: three rows of three for nine marks), counted from the record.
    if (width === 390) expect(new Set(boxes.map((b) => b.top)).size).toBe(Math.ceil(DECISION_PAGES.length / 3));
    expect((await measureFit(page)).overflow).toBe(0);
  });
}

/** The centre of a locator's box, in the page's viewport. */
async function centre(page: Page, selector: string) {
  const b = (await page.locator(selector).boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

for (const width of [768, 1440]) {
  test(`from md at ${width} px the last early-close probe pointed at or focused tells its story, and it stays while the pointer travels`, async ({
    page,
  }) => {
    await landing(page, width, 900);
    // The featured line's foot at the viewport's foot: tiles 6 and 7 and the story are all on screen at 900 px.
    await page.locator("#record [data-featured-line]").evaluate((el) => el.scrollIntoView({ block: "end" }));
    const six = await centre(page, '#record [data-feature="before-close"]');
    await page.mouse.move(six.x, six.y);
    await expect(featured(page, "before-close")).toBeVisible();
    await expect(featured(page, "holiday")).toBeHidden();
    // The holiday tile's outline steps back while another moment is told.
    await expect(featureTile(page, "holiday")).toHaveCSS("border-top-color", "rgb(31, 39, 68)");

    // From tile 6 to tile 7, in small steps across the gap (and, at 768, across the tiles between): Decision 3's story
    // never flashes back.
    const seven = await centre(page, '#record [data-feature="after-close"]');
    await page.mouse.move(seven.x, seven.y, { steps: 12 });
    await expect(featured(page, "after-close")).toBeVisible();
    await expect(featured(page, "holiday")).toBeHidden();

    // Down to the story, to read it, then off the wall: it stays (WCAG 1.4.13).
    const story = await centre(page, "#record-featured-after-close [data-record-story]");
    await page.mouse.move(story.x, story.y, { steps: 12 });
    await expect(featured(page, "after-close")).toBeVisible();
    await page.mouse.move(0, 0);
    await expect(featured(page, "after-close")).toBeVisible();

    // Decision 3's tile brings Decision 3 back.
    await featureTile(page, "holiday").hover();
    await expect(featured(page, "holiday")).toBeVisible();
    await expect(featured(page, "after-close")).toBeHidden();

    // The keyboard: focus picks a moment, and moving on to a tile with none keeps it.
    await featureTile(page, "before-close").focus();
    await expect(featured(page, "before-close")).toBeVisible();
    await page.keyboard.press("Tab");
    await expect(featureTile(page, "after-close")).toBeFocused();
    await expect(featured(page, "after-close")).toBeVisible();
    await expect(featured(page, "holiday")).toBeHidden();
    await page.keyboard.press("Tab");
    await expect(featured(page, "after-close")).toBeVisible();
    await featureTile(page, "holiday").focus();
    await expect(featured(page, "holiday")).toBeVisible();
    await expect(featured(page, "after-close")).toBeHidden();
  });
}

test("below md pointing at or focusing a probe's tile leaves the featured line on Decision 3", async ({ page }) => {
  await landing(page, 390, 844);
  await featureTile(page, "before-close").scrollIntoViewIfNeeded();
  await featureTile(page, "before-close").hover();
  await expect(featured(page, "holiday")).toBeVisible();
  await expect(featured(page, "before-close")).toBeHidden();
  await featureTile(page, "after-close").focus();
  await expect(featured(page, "holiday")).toBeVisible();
  await expect(featured(page, "after-close")).toBeHidden();
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false, viewport: { width: 1440, height: 900 } });

  test("the featured line stays on Decision 3 and the reserved row names the record's block", async ({ page }) => {
    await page.goto("/");
    await expect(featured(page, "holiday")).toBeVisible();
    await expect(featured(page, "holiday").locator("[data-record-verdict]")).toHaveText(
      `DECISION ${FEATURED[0]!.n} Refused · Market closed (MARKET_CLOSED)`,
    );
    for (const m of RECORD_MOMENTS.slice(1)) await expect(featured(page, m.id)).toBeHidden();
    await expect(page.locator('#record [data-wall-newer="recorded"]')).toHaveText(RECORD_BLOCK_LABEL);
    await expect(tiles(page)).toHaveCount(DECISION_PAGES.length);
  });
});

for (const vp of [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]) {
  test(`at ${vp.width}x${vp.height} #record passes axe under reduced motion`, async ({ page }) => {
    await landing(page, vp.width, vp.height);
    await page.locator("#record").scrollIntoViewIfNeeded();
    const { violations } = await new AxeBuilder({ page }).include("#record").analyze();
    expect(violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.map((n) => n.target.join(" ")) }))).toEqual([]);
  });

  test(`at ${vp.width}x${vp.height} a newer Decision fills the reserved row and nothing moves (CLS 0)`, async ({ page }) => {
    // The vault's read answers each request 2 s late, so #record is on screen before it lands.
    test.setTimeout(120_000);
    await page.setViewportSize(vp);
    await page.goto("/fonts-first");
    // allSettled: a fallback face's local() source (Arial) is missing on Linux runners, and its load() rejects.
    await page.evaluate(() => Promise.allSettled([...document.fonts].map((f) => f.load())));
    await page.addInitScript(() => {
      const w = window as unknown as { shifts: { value: number; sources: string[] }[] };
      w.shifts = [];
      new PerformanceObserver((list) => {
        for (const e of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean; sources?: { node?: Node }[] })[]) {
          if (e.hadRecentInput) continue;
          const name = (n?: Node) => {
            const el = n instanceof Element ? n : n?.parentElement;
            return el ? `${el.tagName.toLowerCase()} "${(el.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 40)}"` : "text";
          };
          w.shifts.push({ value: e.value, sources: (e.sources ?? []).map((src) => name(src.node)) });
        }
      }).observe({ type: "layout-shift", buffered: true });
    });
    await routeLiveRpc(page, "weekend");
    await routeVault(page, withNewerRefusal(recordedScenario({ delayMs: 2_000 }), "MARKET_CLOSED"));
    await page.goto("/");
    await page.evaluate(() => document.fonts.ready);
    const row = page.locator("#record [data-wall-newer]");
    await row.scrollIntoViewIfNeeded();
    await expect(row).toHaveAttribute("data-wall-newer", "recorded");
    const before = (await row.boundingBox())!;
    // Count only what moves from here: the read lands while the row is on screen.
    await page.evaluate(() => {
      (window as unknown as { shifts: unknown[] }).shifts = [];
    });
    await expect(row).toHaveAttribute("data-wall-newer", "newer", { timeout: 90_000 });
    await expect(row.locator("[data-live]")).toHaveText("1");
    await expect(row.getByRole("link")).toHaveAttribute("href", "/ledger");
    const after = (await row.boundingBox())!;
    expect(after.height).toBe(before.height);
    expect(after.y).toBe(before.y);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    expect(await page.evaluate(() => (window as unknown as { shifts: unknown[] }).shifts)).toEqual([]);
  });
}
```

- [ ] **Step 2: Create `web/e2e/night-world.spec.ts`**

```ts
import { expect, type Page, test } from "@playwright/test";
import { routeLiveRpc } from "./fake-live-rpc";
import { measureFit } from "./helpers";

// The night world (spec 2026-12-03, the Night Hall, sections 2.2 and 2.3): only `/` is night, from the body out; the
// hall stands behind the hero and takes no space. e2e/fake-live-rpc.ts answers the hero's live line.

const NIGHT = "rgb(8, 11, 24)";
const LCD = "rgb(243, 244, 246)";
const PASS_LIT = "rgb(157, 174, 255)";
const WHITE = "rgb(255, 255, 255)";

async function landing(page: Page, width: number, height = 900) {
  await page.setViewportSize({ width, height });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await routeLiveRpc(page, "weekend");
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
}

/** Every request off this machine fails fast: the light pages' reads do not matter to their ground colour. */
async function offline(page: Page) {
  await page.route(
    (url) => !["localhost", "127.0.0.1"].includes(url.hostname),
    (route) => route.abort(),
  );
}

test("the landing is night from the body out: ground, text, scheme, theme colour, the wrapper's own ground and the nav", async ({ page }) => {
  await landing(page, 1440);
  const s = await page.evaluate(() => ({
    bg: getComputedStyle(document.body).backgroundColor,
    color: getComputedStyle(document.body).color,
    scheme: getComputedStyle(document.documentElement).colorScheme,
    world: getComputedStyle(document.querySelector('[data-world="night"]')!).backgroundColor,
    worlds: document.querySelectorAll("[data-world]").length,
    theme: [...document.querySelectorAll('meta[name="theme-color"]')].map((m) => m.getAttribute("content")),
  }));
  expect(s).toEqual({ bg: NIGHT, color: LCD, scheme: "dark", world: NIGHT, worlds: 1, theme: ["#080B18"] });
  expect(await page.locator("[data-nav-bar]").evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(NIGHT);
  // The H1 keeps its words, its accent in pass-lit (spec 2.4).
  await expect(page.locator("#top h1 span")).toHaveCSS("color", PASS_LIT);
  // The hero's light tick ruler is hidden on night; its node stays.
  await expect(page.locator("#top > [data-ruler]")).toHaveCount(1);
  await expect(page.locator("#top > [data-ruler]")).toBeHidden();
});

test("the parts the remap alone would collapse keep their meaning on night (Review Focus 6)", async ({ page }) => {
  await landing(page, 1440);
  // The engine card's selected tab: night-2, ringed in pass-lit on its night-line track.
  const tab = page.locator('#top [role="tab"][aria-selected="true"]');
  expect(await tab.evaluate((el) => getComputedStyle(el).boxShadow)).toContain(PASS_LIT);
  expect(await tab.evaluate((el) => getComputedStyle(el.parentElement!).backgroundColor)).toBe("rgb(31, 39, 68)");
  // Problem's market-hours chart: the feed-live bars in lamp-pass #4D6BFF, never night-2.
  const feed = await page
    .locator('section[aria-labelledby="problem-title"] [data-part="feed"]')
    .evaluateAll((els) => els.map((el) => getComputedStyle(el).fill));
  expect(feed).toEqual(["rgb(77, 107, 255)", "rgb(77, 107, 255)"]);
  // The live strip's window lets the hall's glow through; its chassis-line bezel #262B36 keeps the window.
  const strip = page.locator("#top [data-live-strip]");
  expect(await strip.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgba(0, 0, 0, 0)");
  expect(await strip.evaluate((el) => getComputedStyle(el).borderTopColor)).toBe("rgb(38, 43, 54)");
});

test("keyboard focus on the night landing is ringed in pass-lit", async ({ page }) => {
  await landing(page, 1440);
  await page.keyboard.press("Tab");
  const ring = await page.evaluate(() => {
    const el = document.activeElement as HTMLElement;
    const s = getComputedStyle(el);
    return { cls: el.className, color: s.outlineColor, style: s.outlineStyle };
  });
  expect(ring).toEqual({ cls: "skip-link", color: PASS_LIT, style: "solid" });
});

for (const path of ["/ask", "/now", "/gap-index", "/ledger", "/ledger/3", "/proof"]) {
  test(`${path} stays on the light faceplate`, async ({ page }) => {
    await offline(page);
    await page.goto(path, { waitUntil: "domcontentloaded" });
    const s = await page.evaluate(() => ({
      bg: getComputedStyle(document.body).backgroundColor,
      worlds: document.querySelectorAll("[data-world]").length,
      theme: [...document.querySelectorAll('meta[name="theme-color"]')].map((m) => m.getAttribute("content")),
    }));
    expect(s.bg).toBe(WHITE);
    expect(s.worlds).toBe(0);
    expect(s.theme).not.toContain("#080B18");
  });
}

test("a light page opened from the night landing's nav is white again (Review Focus 2)", async ({ page }) => {
  await landing(page, 1440);
  await offline(page);
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Ledger", exact: true }).first().click();
  await page.waitForURL("**/ledger");
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe(WHITE);
  expect(await page.evaluate(() => document.querySelectorAll("[data-world]").length)).toBe(0);
});

for (const width of [320, 390, 768, 1440]) {
  test(`at ${width} px the hall stands behind the hero, takes no space, its pillars clear the text, and its glow sits on the live Balance`, async ({
    page,
  }) => {
    await landing(page, width);
    const m = await page.evaluate(() => {
      const box = (sel: string) => document.querySelector(sel)!.getBoundingClientRect();
      const art = document.querySelector<HTMLElement>("#top [data-hall-art]")!;
      const block = document.querySelector("#top [data-live-strip]")!.parentElement!.getBoundingClientRect();
      const glow = box("#top [data-hall-glow]");
      const balance = box("#top [data-live-strip] svg.balance");
      const grid = document.querySelector("#top > .wrap")!;
      const g = grid.getBoundingClientRect();
      const pad = getComputedStyle(grid);
      return {
        z: getComputedStyle(art).zIndex,
        events: getComputedStyle(art).pointerEvents,
        artBottom: art.getBoundingClientRect().bottom,
        blockBottom: block.bottom,
        cardTop: box("#top [data-hero-card]").top,
        glow: { x: glow.left + glow.width / 2, y: glow.top + glow.height / 2 },
        balance: { x: balance.left + balance.width / 2, y: balance.top + balance.height / 2 },
        h1Left: box("#top h1").left,
        contentRight: g.right - Number.parseFloat(pad.paddingRight),
        arches: [...document.querySelectorAll("#top [data-hall-arch]")].map((el) => {
          const r = el.getBoundingClientRect();
          return { left: r.left, right: r.right };
        }),
      };
    });
    // The pillar ruling: each arch line's pillars run down its box's edges, in the gutter, at least 4 px from the text
    // and on screen.
    expect(m.arches).toHaveLength(2);
    for (const a of m.arches) {
      expect(a.left, `pillar at ${a.left}, text from ${m.h1Left}`).toBeLessThanOrEqual(m.h1Left - 4);
      expect(a.right, `pillar at ${a.right}, text to ${m.contentRight}`).toBeGreaterThanOrEqual(m.contentRight + 4);
      expect(a.left).toBeGreaterThanOrEqual(0);
      expect(a.right).toBeLessThanOrEqual(width);
    }
    expect(m.z).toBe("-10");
    expect(m.events).toBe("none");
    // The floor sits under the live strip's block, above the engine card.
    expect(m.artBottom).toBeGreaterThanOrEqual(m.blockBottom - 1);
    expect(m.artBottom).toBeLessThanOrEqual(m.cardTop + 1);
    expect(Math.abs(m.glow.x - m.balance.x), `glow x ${m.glow.x}, Balance x ${m.balance.x}`).toBeLessThanOrEqual(12);
    expect(Math.abs(m.glow.y - m.balance.y), `glow y ${m.glow.y}, Balance y ${m.balance.y}`).toBeLessThanOrEqual(12);
    expect((await measureFit(page)).overflow).toBe(0);
  });
}
```

- [ ] **Step 3: Typecheck the specs**

Run: `npm run typecheck`
Expected: clean. The specs run against the export in Task 8.

- [ ] **Step 4: Commit**

`git rm` (Step 1) already staged the deletion of `e2e/on-the-record.spec.ts`.

```bash
cd /e/APP2028/wt-night-world
git add web/e2e/sigil-wall.spec.ts web/e2e/night-world.spec.ts
git status --short
git -c user.email=59973311+duongnq2798@users.noreply.github.com commit -m "test(web): check the wall of marks and the night world on the static export" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: Verify the whole branch (build, export, e2e, weight, screenshots, three-lens review)

**Files:**
- Modify:
  - `web/e2e/landing-mainnet.spec.ts:26-32` (`RECORD_MAX_PHONE`, re-measured);
  - `web/e2e/weight.spec.ts:13-28` and `:34-52`, only where a gate or ratchet must move by the rule;
  - `web/test/banner-guard.test.ts:83-87` (the pin, only if `BUDGET` moves).
- Create (untracked, never committed):
  - `web/playwright.local-4191.config.ts`;
  - `.superpowers/night-hall/shots.mjs` (`.superpowers/` is gitignored).

- [ ] **Step 1: Typecheck and the full unit suite**

Run: `npm run typecheck && npx vitest run`
Expected: typecheck is clean, and every test passes (4,537 plus the new ones). If a file fails from load, rerun only
that file once and note it.

- [ ] **Step 2: Build and check the export, under the shared lock**

Take the lock: `mkdir /e/APP2028/.next-build-lock-a`.
- If that directory already exists, try `mkdir /e/APP2028/.next-build-lock-b`.
- If both exist, another session is building: wait and retry. Never remove a lock you did not take.

Then run:

```bash
NEXT_PUBLIC_SITE_URL=https://maatonbase.xyz npx next build --webpack && node scripts/fix-export-segments.mjs out && NEXT_PUBLIC_SITE_URL=https://maatonbase.xyz npm run check:out
```

Release the lock you took: `rmdir /e/APP2028/.next-build-lock-a` (or `-b`).

Expected:
- the build succeeds and check:out passes with its rules unchanged;
- `grep -c 'data-world' out/_next/static/css/*.css` counts at least 1 in the landing's sheet;
- `grep -o 'data-world="night"' out/index.html | head -1` prints a match;
- `grep -c 'data-world' out/ledger.html` prints 0.

- [ ] **Step 3: Serve the export and take the screenshot matrix**

Create `.superpowers/night-hall/shots.mjs` (repo root; gitignored). It replaces the stale `pr-123-shots.mjs`:

```js
// The Night Hall screenshot matrix (spec 2026-12-03 section 11): a production build at 320, 360, 390, 768 and 1440,
// the night landing and the light pages. It serves nothing: start the export first, from web/,
//   npx serve -L -n --no-port-switching -l 4192 out
// then run: node .superpowers/night-hall/shots.mjs [base URL, default http://localhost:4192]
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire("E:/APP2028/wt-night-world/web/package.json");
const { chromium } = require("@playwright/test");

const BASE = process.argv[2] ?? "http://localhost:4192";
const OUT = "E:/APP2028/wt-night-world/.superpowers/night-hall/shots";
const WIDTHS = [320, 360, 390, 768, 1440];
const PAGES = [
  ["landing", "/"],
  ["ask", "/ask"],
  ["ledger", "/ledger"],
  ["ledger-3", "/ledger/3"],
  ["proof", "/proof"],
  ["now", "/now"],
  ["gap-index", "/gap-index"],
  ["404", "/no-such-page"],
];

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
for (const width of WIDTHS) {
  const context = await browser.newContext({ viewport: { width, height: width < 768 ? 844 : 900 }, reducedMotion: "reduce" });
  const page = await context.newPage();
  for (const [name, path] of PAGES) {
    await page.goto(`${BASE}${path}`, { waitUntil: "load" });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(2500);
    await page.screenshot({ path: `${OUT}/${name}-${width}-fold.png` });
    if (path === "/") {
      // The film band takes its poster only once it nears view (FilmPoster). Bring it near, wait for the poster to be
      // drawn, shoot the band, and go back up, so the full shot shows the band as a visitor sees it.
      await page.locator("#film").scrollIntoViewIfNeeded();
      await page.waitForFunction(() => document.querySelector("#film video")?.getAttribute("poster"));
      await page.waitForTimeout(800);
      await page.locator("#film").screenshot({ path: `${OUT}/film-${width}.png` });
      await page.evaluate(() => window.scrollTo(0, 0));
    }
    await page.screenshot({ path: `${OUT}/${name}-${width}-full.png`, fullPage: true });
    if (path === "/") {
      const m = await page.evaluate(() => ({
        record: document.querySelector("#record").getBoundingClientRect().height,
        overflow: document.documentElement.scrollWidth - window.innerWidth,
      }));
      console.log(`/ at ${width}: #record ${Math.round(m.record)} px tall, sideways overflow ${m.overflow} px`);
      await page.locator("#record").screenshot({ path: `${OUT}/record-${width}.png` });
      if (width >= 768) {
        await page.locator('#record [data-feature="before-close"]').hover();
        await page.locator("#record").screenshot({ path: `${OUT}/record-${width}-pointing-6.png` });
        await page.mouse.move(0, 0);
      }
    }
  }
  await context.close();
}
await browser.close();
```

Check that port 4192 is free (`netstat -ano | grep ":4192 "` prints nothing; otherwise pick a free port from 4189 to
4199, never 4185 or 4188). Start `npx serve -L -n --no-port-switching -l 4192 out` from `web/` in the background, then
run `node .superpowers/night-hall/shots.mjs` from the repo root.

Expected:
- 80 page shots, plus the record and film shots;
- the console prints the `#record` height at each width;
- sideways overflow is 0 everywhere.

- [ ] **Step 4: Re-measure `RECORD_MAX_PHONE`** in `web/e2e/landing-mainnet.spec.ts`

This is a layout bound, not a weight gate, but it moves only by a recorded ruling (the rulings table's
`RECORD_MAX_PHONE` row), stated in the PR body with H and the new bound.

Take the `#record` height at 390 from Step 3's output. Call it H. The estimate is about 1,667: the tabbed block
measured about 1,480, and the wall's three rows of 192 px tiles, the featured line, the reserved row, the links and
the plate come to about 1,667. The bound is ceil(H × 1.05 / 10) × 10, which is 1,760 for H = 1,667.

If H is over 1,760, tighten the phone layout before raising the bound further: first the wall's gap (`gap-8` to
`gap-6` below md), then the section's `py-14`. Re-shoot, and take the new H.

Replace:

```ts
/**
 * The tallest the "On the record" block may be on a phone, with its first moment open (spec 2026-11-28 section 2): it
 * measures about 1,480 px at 390, the phone width this spec runs (Chromium on Windows), and the bound keeps about 5% of
 * room for the engines and fonts CI lays out wider.
 */
const RECORD_MAX_PHONE = 1550;
```

with the measured values written in (shown for H = 1,667):

```ts
/**
 * The tallest the "On the record" block may be on a phone. Since spec 2026-12-03 (the Night Hall, section 4.2) it is
 * the wall of marks (three rows of three tiles, each showing its whole verdict), the featured line with Claude's
 * words, the reserved row, the links and the spec plate: it measures 1,667 px at 390, the phone width this spec runs
 * (Chromium on Windows, production build of feat/night-hall-world), and the bound keeps about 5% of room for the
 * engines and fonts CI lays out wider. The tabbed block it replaced measured about 1,480 px under a bound of 1,550;
 * the rise is the Night Hall plan's RECORD_MAX_PHONE ruling.
 */
const RECORD_MAX_PHONE = 1760;
```

If H differs from 1,667, write H and ceil(H × 1.05 / 10) × 10 in place of 1,667 and 1760.

- [ ] **Step 5: Run the whole e2e suite on the export, on a free port**

Run: `sed 's/const PORT = 4173;/const PORT = 4191;/' playwright.config.ts > playwright.local-4191.config.ts`
Check that the port is free first (`netstat -ano | grep ":4191 "` prints nothing; otherwise use another free port in
4189-4199). This file stays untracked.

Run, in the background: `npx playwright test -c playwright.local-4191.config.ts`
Expected:
- every spec passes on every project (750 plus the new ones);
- `e2e/sigil-wall.spec.ts`, `e2e/night-world.spec.ts`, and the moved pins in `smoke`, `instrument-nav`, `docs`,
  `film` and `landing-mainnet` pass;
- the weight spec prints `landing weight, gzip -9: {...}`.

If `night-world.spec.ts` finds the glow more than 12 px from the Balance, correct the glow's offsets:
1. Shift `left-[-101px]` (below sm) and `sm:left-[-111px]` and `top-[-119px]` by the printed difference.
2. Update `HallGlow`'s comment and `test/hall-art.test.tsx` to the same values.
3. Rebuild (Step 2) and rerun only that spec.

- [ ] **Step 6: Weight, by the owner's rule** (spec section 10)

**Before and after are CI figures (spec 10).** The before figure is main's latest green CI weight log, the one PR 1
merged on (`gh run view <run> --log | grep "weight, gzip"`; at 7deefd8f it was 366,569 B, JS 178,091, CSS 14,043). This
plan never pushes, so the after figure measured here, from the local build's weight log, is provisional:
- it sets the gates in this commit;
- the PR's own CI weight log is the after figure. Before merge, the workflow recomputes every gate below from the CI
  numbers. Where a gate differs, it amends `e2e/weight.spec.ts`, the `banner-guard.test.ts` pin and the PR body to the
  CI figure in one commit (Step 9 hands this back).

Read the landing's total, JS and CSS from the weight spec's log, and each ratchet page's total (and JS where it has a
JS ratchet).

For every number over its gate (a rise):
1. Compute the new gate as ceil(measured / 500) × 500 + 500.
2. Check that it is at most measured × 1.02:
   `node -e "const m=+process.argv[1];const g=Math.ceil(m/500)*500+500;console.log(g,g<=m*1.02,((g/m-1)*100).toFixed(2)+'%')" <measured>`
3. If the check prints `false`, stop: the gate cannot move by this rule. Cut weight instead. In order:
   - drop the hidden stories' quotes;
   - shorten the tile captions' markup;
   - trim the night CSS.

For every number that fell below its before figure (a fall; this PR removes OnTheRecord's tablist JS, so the landing's
JS may fall):
1. Compute ceil(measured / 500) × 500 + 500 by the same command.
2. If that is less than the gate today, lower the gate to it (spec 10: "A gate that falls is lowered by the same
   rule"), and write a line in the gate's comment with the measured figure and the fall.
3. If it is not less, leave the gate.

If `/`'s total moves, replace in `web/e2e/weight.spec.ts`:

```ts
 * silently. When a lighter landing lands, this number moves back down by the same rule.
 */
const BUDGET = { total: 368_000, js: 185_000, css: 18_000 } as const;
```

with this, using the measured numbers. The example below is for a landing measured at 375,120 B and main measured at
366,569 B. Write the real figures, and the real HTML and CSS split from the log. Until the PR's CI run gives its
figure, write the local one and say so ("on a local build of feat/night-hall-world"); the pre-merge re-check replaces
it with the CI figure and the words "on the PR's CI run":

```ts
 * silently. When a lighter landing lands, this number moves back down by the same rule.
 *
 * The owner's 3 Dec approval of the Night Hall (spec 2026-12-03 section 10, item 6 of the design: a gate may rise by
 * the measured need plus at most 2%, with this comment) raised it to 376,000 for the night world and the wall of marks:
 * the landing weighs 375,120 B on the PR's CI run (main weighs 366,569 B on CI at 7deefd8f: the
 * wall's nine inline marks and the three featured stories, server-rendered and in their RSC payload, HallArt, and the
 * night CSS, less OnTheRecord's tablist JS), rounded up to the next 500 B with 500 B more: 376,000 is the measured need
 * plus 0.23%.
 */
const BUDGET = { total: 376_000, js: 185_000, css: 18_000 } as const;
```

In `web/test/banner-guard.test.ts`, replace:

```ts
    // 368,000 since the owner's ruling of 2026-12-02, for the Weighbook (e2e/weight.spec.ts says why); not for banners.
    expect(spec).toContain("const BUDGET = { total: 368_000, js: 185_000, css: 18_000 } as const;");
```

with this, using the same new number:

```ts
    // 368,000 since the owner's ruling of 2026-12-02, for the Weighbook; 376,000 since the Night Hall of 2026-12-03,
    // for the night world and the wall of marks (e2e/weight.spec.ts says why); never for banners.
    expect(spec).toContain("const BUDGET = { total: 376_000, js: 185_000, css: 18_000 } as const;");
```

If the landing's `js` or `css` moves (a rise or a fall), write it in the same `BUDGET` line and the same pin: the pin
holds the whole line, so `banner-guard.test.ts` changes with any of the three numbers.

The night CSS is in the shared sheet, so it lands on every ratchet too. Where a ratchet page goes over, or falls by
the rule above:
- move its `total` (or `js`) in `RATCHETS` by the same rule;
- add a line to the ratchet comment with the measured weight and the change in %.

Where nothing goes over and nothing falls by the rule, leave `weight.spec.ts` and `banner-guard.test.ts` unchanged.

Rerun `npx playwright test -c playwright.local-4191.config.ts e2e/weight.spec.ts --project=chromium` and
`npx vitest run test/banner-guard.test.ts`.
Expected: PASS.

- [ ] **Step 7: The three-lens review** (premium-product-ui skill, spec section 11)

Invoke the `premium-product-ui` skill. Read the shots of Step 3 (Read tool on the PNGs). The phone, tablet and desktop
fold and full shots of `/` come first, then `record-*.png`, then every light page.

Review in three lenses:
- **Spec** (against sections 2.2, 2.3, 2.4, 4.1-4.3 of the spec and this plan's Scope):
  - only `/` is night;
  - the remap and every exception are in place;
  - the hall stands behind the hero;
  - the wall shows one mark per Decision, the featured line and the reserved row;
  - the copy is word for word.
- **Hardening:**
  - 320 and 360 fit;
  - focus rings;
  - no JS;
  - contrast, including Review Focus 6: any other part whose two light tokens fell onto one night tone (a state on
    its track, a bar on its card, a border on its ground). Each one found gets a night form and a 3:1 pin;
  - CLS;
  - axe;
  - the light pages untouched.
- **Design:**
  - restraint;
  - one metaphor (the hall's light and the marks' grammar, no ornament);
  - type voices;
  - the first screen at 390 × 844 and 1440 × 900 as section 11's table lists it, minus PR 3's strip;
  - the hall is seen. In the 390 × 844 and 1440 × 900 fold shots, the arch, the floor line and the glow behind the
    Balance can each be seen without zooming, and no pillar crosses the text. If the arch cannot be seen, raise the
    inner line's `strokeOpacity` from 0.35 to 0.5 (1.97:1 on night) in `HallArt.tsx` and `test/hall-art.test.tsx`,
    and record it as a ruling. If it is kept faint on purpose, record that instead;
  - the film band (`film-*.png`): the poster is the posted film's own frame, light, as the film is (the film-poster
    ruling). Check that the band reads as a screen set in the hall, inside its night-line border, not as a hole in
    the page. If it does not, take it to the owner; this plan does not re-render the poster;
  - the nav's brand mark: its ink tile merges into the night ground, which is the look PR 5's night tile keeps. No
    change in this PR.

Verify every finding adversarially before fixing it: re-check it in the DOM or a fresh shot, and drop it if it does not
hold. Fix in at most two rounds. After each round, rebuild (Step 2), re-shoot (Step 3) and rerun the touched specs.

Write each ruling, kept or dropped, as one line of the PR body. That covers:
- every row of this plan's rulings table (the tile, glow, glow-base, pillar, plate, selected-tab, chart, window,
  line-strong, featured-line, film-poster and `RECORD_MAX_PHONE` rulings among them), with the measured H and the new
  bound for `RECORD_MAX_PHONE`;
- any finding left by design.

- [ ] **Step 8: Commit what this task changed**

```bash
cd /e/APP2028/wt-night-world
git status --short
git add web/e2e/landing-mainnet.spec.ts
git add web/e2e/weight.spec.ts web/test/banner-guard.test.ts
git -c user.email=59973311+duongnq2798@users.noreply.github.com commit -m "test(web): re-measure the record's phone height and the landing's weight for the night world" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

`git status --short` must show `web/playwright.local-4191.config.ts` as untracked and nothing else unexpected. Never add
that file.

Also add the files the review fixed (Step 7), each named on its own `git add` line, in a commit of their own:
`fix(web): <what the review found>`. Use the same `-c user.email` and `Co-Authored-By` line.

- [ ] **Step 9: Hand back (no push)**

This plan never pushes. The workflow pushes `feat/night-hall-world` and opens the PR after PR 1 merges. The branch is
stacked on `feat/sigil-engine`.

Hand back these items for the PR body:
- Title: `feat(web): the Night Hall world, a night landing and a wall of marks`.
- The test counts of Steps 1 and 5.
- `/`'s weight before (main's CI figure) and after (HTML, JS, CSS, total), every gate or ratchet moved up or down, and
  its percentage. Say that the after figure is local and provisional: before merge, the workflow reads the PR's CI
  weight log and, where a gate computed from it differs, amends `e2e/weight.spec.ts`, the `banner-guard.test.ts` pin
  and the PR body to the CI figure in one commit.
- `#record`'s height at 390 and the new `RECORD_MAX_PHONE`.
- The review's rulings (Step 7).
- One line: Lighthouse mobile is run by hand on the production URL after the merge (spec section 11).
- "Spec docs/superpowers/specs/2026-12-03-maat-night-hall-sigils-design.md sections 2.2-2.4, 4.2, 9-11; plan
  docs/superpowers/plans/2026-12-03-night-hall-pr2-world.md".
- The body ends with: `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.

---

## Rulings this plan makes on the spec

| Spec says | Plan does | Why |
|---|---|---|
| PR 2 ships "night tokens" (12) | No token is declared; only the remap uses them | PR 1 Task 1 already declared `night`, `night-2` and `night-line` |
| The wall is `repeat(auto-fill, minmax(104px, 1fr))`, 132 px from sm, captions 13/15 px, the caption on two lines (4.2) | Centred `flex-wrap` of tiles: below md they fill the measure, two a row under 360 px and three from 360, at least 104 × 206 ("Refused ·", the reason on two reserved lines, the code in 11 px mono on two reserved lines, breaking after an underscore, the sender at the foot); 224 × 212 or more from md (line 1 whole when it fits). A tile grows rather than let a word out, and its row grows with it (e2e/sigil-wall.spec.ts writes every reason into a tile) | A grid cannot centre a short last row, and 104/132 px cannot hold "Refused · Market closed" (146 px) or "Allowed · All checks passed" (202 px) on one line. The whole verdict shows at every width, as the lexicon's grammar (section 9, Unchanged) requires |
| `RECORD_MAX_PHONE` 1,550 (`e2e/landing-mainnet.spec.ts`; the spec does not name it) | Re-measured: H at 390 plus 5%, about 1,760 for H ≈ 1,667, stated in the PR body | The wall, with its whole verdicts, replaces the tabbed block (about 1,480 px); a layout bound, raised only by this recorded ruling |
| `HallArt` is one SVG holding the glow (2.3) | `HallArt` and `HallGlow`, two grid children | One stretched SVG cannot keep the glow on the Balance at every breakpoint without JS |
| The arch is drawn over the hero (2.3) | The room (grid, floor) bleeds edge to edge; each arch line has its own box, 14 px and 8 px outside the content's edges | One viewport-wide box puts the pillars at 5% and 7.4% of the width, inside the text under about 1,240 px |
| The arch: "two thin lines (1 px at 1×, `night-line`, with an inner line of `lamp-pass` at 0.35 opacity)" (2.3) | Outer `night-line`, inner `lamp-pass` at 0.45, both 1 px; pillars centred on whole pixels; the crown a half ellipse whose rise is a height in px (the grid's top padding plus 12 px of the H1's leading), not a share of a box stretched to the hero's height | Drawn in a stretched box, each 1 px line fell across two pixels at half strength (1.16:1 on night) and the crown, 19% of a hero about 1,250 px tall below xl, ran through the H1 and the lead. Crisp, the spec's 0.35 measures 1.53:1; 0.45 measures 1.8:1, faint but seen. The crown now meets its pillars inside the H1's leading at every width (e2e/night-world.spec.ts) |
| "A floor line under the hero's second row" (2.3), colour unstated | `lamp-pass` light at 0.7 in the middle, fading to nothing at both ends, on the room's last whole pixel row | In `night-line` from edge to edge it was the same line as every section divider, so it read as one; the neutral glow's 0.12 stays, tied to PR 3's verdict glow by the glow ruling below |
| The glow's base is "neutral `night-line` at 0.18" (2.3) | Neutral `lcd-2` at 0.12 (1.21:1 at the centre) | night-line at 0.18 composites to 1.04:1 on night, which no screen shows; lcd-2 at 0.12 is as strong as the verdict glow and claims no verdict |
| `READOUT_CLASS` (`chassis-2`) "sits on night as a raised panel" (2.2) | The live strip's window is `night:bg-transparent`, its chassis-line bezel kept | The glow is centred behind the Balance inside that window; chassis-2 is 1.09:1 on night, so the opaque ground hid the glow and added nothing visible |
| `line-strong` → `night-line` (2.2) | `line-strong` → `color-mix(in srgb, var(--color-lcd-2) 50%, var(--color-night-2))`, #626777 | Control borders (the second CTA, the simulator's inputs and buttons) would be 1.34:1 on night and 1.25:1 on night-2, under WCAG 1.4.11's 3:1; the mix measures 3.48:1 and 3.24:1 |
| HeroCard selected tab → `night-2` (2.2) | `night-2` plus a 1 px inset `pass-lit` ring; the same on the fork engine's toggle | night-2 on the track's night-line is 1.25:1; the ring is 6.94:1 |
| Mandate chips → `night-2` (2.2) | `bg-night` | The chips sit on the Mandate section's night-2, where a night-2 chip has no shape |
| `accent-soft` → `night-2` (2.2), applied to Problem's chart and the time slider (4.3) | WeekChart's feed bars `fill-lamp-pass`; on night the slider's session band is lamp-pass over a night-line track | Through the remap the feed bars were 1.07:1 on their card, and the session band 1.25:1 and darker than the closed hours around it |
| Refused plate: "refuse-lit text on night-2" (2.2) | Plate text lcd, the verdict word refuse-lit (pass-lit for allowed), border its lamp | refuse-lit at the tag's 80% measures 6.0:1 for 11 px text; lcd at 80% measures 10.81:1 |
| The faint grid "replaces the Ruler's light ticks inside the wrapper" (2.3) | The hero's ruler is hidden by CSS on night; its node stays; other rulers take night-line ticks | `test/instrument-hero.test.tsx` pins the node |
| "`:root:has(...)` sets the body ground" (2.2) | The same, plus `color-scheme: dark`, plus the wrapper paints its own ground | Without `:has()`, lcd text would land on a white body |
| Exceptions get "an explicit night form" (2.2) | Landing-only parts are edited directly; shared parts (Nav menu, NavDock, DataBadge) use `night:` | The light pages must not change |
| Each mark's link is named with the long sender phrase: "Decision 3 · Refused · Market closed (MARKET_CLOSED) · proposed by Claude" (3.4) | A wall tile's name is "Decision n · <verdict> · <tile sender word> · <ET date>", e.g. "Decision 3 · Refused · Market closed (MARKET_CLOSED) · Claude · Thu 26 Nov 21:14 ET" (`TILE_SENDER`). Marks with no visible words (PR 3's first-screen strip, PR 4's bands) keep the 3.4 phrases through `RecordedSigil.name` | A tile shows its sender word ("Claude", "Owner, by hand"), and a name that does not hold every visible word as one run fails WCAG 2.5.3 (axe's `label-content-name-mismatch`) |
| "Hover or focus on tile 6 or 7 swaps the line" (4.2) | From md, the `WallFeature` island keeps the last featured tile pointed at or focused until another is; stories stacked in one cell; Decision 3's outline steps back meanwhile | A CSS `:hover` swap flashes Decision 3 back as the pointer crosses the gap or moves to the story (WCAG 1.4.13); no layout shift, and the no-JS default is kept |
| The film's record screen focuses Decision 3's tile (4.2) | `push.focus` is `#record [data-feature="holiday"]` | The tile may sit outside the 1024 × 576 frame. That is accepted because the posted film is not re-cut by this work (12) |
| (unstated) the Film band's poster on night | The posted film's own frame, shown until the first play as a night print of itself (`invert(1) hue-rotate(180deg)`, the player's controls inverted back); play lifts it for good and the cut plays as posted | Section 12 keeps the posted cut, and a poster that is not a frame of the film would misstate what plays; but the white frame was a 715 × 400 px slab, the brightest surface on the night landing. The print keeps every word and its colours' meaning (the verdict ember, the link blue) |
| (unstated) Balance strokes on the light HeroCard and fork engine | `[data-world="night"] .balance` draws them as the inverse tone | Their MARK ink is set in attributes, which the remap cannot reach |
| (unstated) the Nav's brand tile | Stays ink until PR 5's ringed mark; on night it merges into the ground | Section 8 belongs to PR 5, and its tile becomes `night`, so the tile merging into the ground is the end state |
