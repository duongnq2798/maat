import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { routeLiveRpc } from "./fake-live-rpc";
import { collectErrors, contentRight, lineCount, measureFit, rightEdge } from "./helpers";
import { HOW_TRADES } from "../content/how-it-weighs";

// Pages that read Base mainnet from the browser get both RPC hosts' answers from the recorded weekend reading of
// e2e/fake-live-rpc.ts, so no test here touches the network; e2e/live.spec.ts tests the live strip itself.
test.beforeEach(async ({ page }) => {
  await routeLiveRpc(page, "weekend");
});

/**
 * The engine card opens on the mainnet vault; the scripted fork run, with its moment toggle and its verdict window, is
 * the "Before mainnet (fork test)" tab (spec 2026-11-27 section 3). Since WOW plan V1 the run renders when its tab is
 * chosen, from a chunk of its own, so this waits for its verdict window. Since the paper redesign (PLAN PR 2) the card
 * is on /proof.
 */
const engine = (page: Page) => page.locator("[data-proof-engine]");
async function openForkReplay(page: Page) {
  const tab = engine(page).getByRole("tab", { name: "Before mainnet (fork test)" });
  await tab.click();
  await expect(tab).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("#engine-panel-fork").getByRole("status")).toBeVisible();
}

/**
 * measureFit on /proof, with only the engine card's own cards counted as clipped: this spec follows the card there
 * (PLAN PR 2), and the rest of /proof is e2e/proof.spec.ts's.
 */
async function engineFit(page: Page) {
  const { overflow } = await measureFit(page);
  const clipped = await engine(page)
    .locator(".card")
    .evaluateAll((els) =>
      els.filter((el) => !el.hasAttribute("data-scroll-x") && el.scrollWidth > el.clientWidth + 1).map((el) => (el.textContent ?? "").trim().slice(0, 60)),
    );
  return { overflow, clipped };
}

/** /proof reads Base on its own, past the live strip's fake: WebKit reports those fetches as blocked, which is no page error. */
const RPC_BLOCKED = /mainnet\.base\.org|base-rpc\.publicnode\.com/;

// 1024: the narrowest width that keeps the hero in two columns.
const WIDTHS = [360, 768, 1024, 1440, 1920] as const;

for (const width of WIDTHS) {
  test(`fits ${width}px: no page scroll, nothing clipped, no console errors`, async ({ page }) => {
    const errors = collectErrors(page);
    await page.setViewportSize({ width, height: 900 });
    // Every chunk in, so leaving for /proof below aborts no load the landing still waits on.
    await page.goto("/", { waitUntil: "networkidle" });
    await page.evaluate(() => document.fonts.ready);

    // The landing, its paper hero first.
    const landing = await measureFit(page);
    expect(landing.overflow).toBeLessThanOrEqual(0);
    expect(landing.clipped).toEqual([]);
    await page.screenshot({
      path: `test-results/screens/landing-${width}.png`,
      fullPage: true,
      animations: "disabled",
    });

    expect(errors).toEqual([]);

    // /proof, with the engine card on its mainnet face.
    await page.goto("/proof");
    await page.evaluate(() => document.fonts.ready);
    const mainnet = await engineFit(page);
    expect(mainnet.overflow).toBeLessThanOrEqual(0);
    expect(mainnet.clipped).toEqual([]);

    // The fork replay's default moment: Saturday, Refused.
    await openForkReplay(page);
    const saturday = await engineFit(page);
    expect(saturday.overflow).toBeLessThanOrEqual(0);
    expect(saturday.clipped).toEqual([]);
    // `animations: "disabled"` fast-forwards the intro, so the owner sees all nine rows and the verdict.
    await page.screenshot({
      path: `test-results/screens/proof-${width}-fork.png`,
      fullPage: true,
      animations: "disabled",
    });

    // Thursday: the longest mono detail (`$20 ≤ $50 · $100/day`) only renders in this moment.
    const thu = engine(page).getByRole("button", { name: "Thu 5 Nov · 10:30" });
    await thu.click();
    await expect(thu).toHaveAttribute("aria-pressed", "true");
    await expect(engine(page).getByRole("status").locator("> [data-verdict]")).toHaveAttribute("data-verdict", "allowed");
    await expect(engine(page).getByText("$20 ≤ $50 · $100/day")).toBeVisible();
    // Wait for the intro animations to end; the live dot loops forever, so it is skipped.
    await page.waitForFunction(() =>
      document
        .getAnimations()
        .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
        .every((a) => a.playState === "finished"),
    );
    const thursday = await engineFit(page);
    expect(thursday.overflow).toBeLessThanOrEqual(0);
    expect(thursday.clipped).toEqual([]);

    expect(errors.filter((e) => !RPC_BLOCKED.test(e))).toEqual([]);
  });
}

test("the moment toggle works by mouse and keyboard", async ({ page }) => {
  await page.goto("/proof");
  await openForkReplay(page);
  const hero = engine(page);
  // The decision engine's live region, the one that holds the verdict.
  const verdict = hero.getByRole("status").filter({ has: page.locator("[data-verdict]") });
  const thu = hero.getByRole("button", { name: "Thu 5 Nov · 10:30" });
  const sat = hero.getByRole("button", { name: "Sat 7 Nov" });
  await expect(verdict).toContainText("Refused");
  await expect(verdict).toContainText("Market closed");
  await expect(verdict).toContainText("MARKET_CLOSED");

  await thu.click();
  await expect(verdict).toContainText("Allowed");
  await expect(verdict).toContainText("All checks passed");
  await expect(thu).toHaveAttribute("aria-pressed", "true");

  await sat.focus();
  await page.keyboard.press("Enter");
  await expect(verdict).toContainText("Refused");
  await expect(sat).toHaveAttribute("aria-pressed", "true");
});

// 1280: the default desktop width, where the verdict fits on one row. 375: a phone, where the right column wraps
// under the verdict word and must still end at the box's right edge.
for (const width of [1280, 375]) {
  test(`the engine's verdict reads the plain label over its code, right-aligned above the outcome line, at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    // Reduced motion shows the verdict at its final size at once, so its lines are measured unscaled.
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/proof");
    await page.evaluate(() => document.fonts.ready);
    await openForkReplay(page);
    const hero = engine(page);
    const box = hero.locator('[role="status"] > div');
    const tag = hero.locator('[role="status"] [data-reason-tag]');
    // Where the text of each line ends: the tag's label, its code, then the outcome line under the tag. The column that
    // holds the three ends at the box's content edge.
    const expectOneRightEdge = async () => {
      const edges = await tag.evaluate((el) =>
        [...el.children, el.nextElementSibling].map((line) => {
          const range = document.createRange();
          range.selectNodeContents(line!);
          return Math.round(range.getBoundingClientRect().right);
        }),
      );
      expect(edges).toHaveLength(3);
      expect(Math.max(...edges) - Math.min(...edges)).toBeLessThanOrEqual(1);
      expect(Math.abs((await rightEdge(tag.locator(".."))) - (await contentRight(box)))).toBeLessThanOrEqual(1);
    };

    await expect(tag).toHaveAttribute("data-reason-tag", "MARKET_CLOSED");
    await expect(tag).toHaveText(/^Market closed\s*MARKET_CLOSED$/);
    // The label and the code are separate boxes, so the rendered text breaks between them; textContent has no break.
    expect(await tag.innerText()).toMatch(/^Market closed\s+MARKET_CLOSED$/);
    await expectOneRightEdge();

    await hero.getByRole("button", { name: "Thu 5 Nov · 10:30" }).click();
    await expect(tag).toHaveAttribute("data-reason-tag", "OK");
    await expect(tag).toHaveText(/^All checks passed\s*OK$/);
    expect(await tag.innerText()).toMatch(/^All checks passed\s+OK$/);
    await expectOneRightEdge();
  });
}

// Each problem card's header holds the eyebrow on the left and the trap's label over its code on the right. When the two
// do not fit side by side, the tag drops under the eyebrow, so neither breaks mid-phrase. 375: a phone. 1440: three
// columns, where card 03's eyebrow and label are both long.
for (const width of [375, 1440]) {
  test(`each problem card keeps its eyebrow and its label on one line, the tag flush right, at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    await page.evaluate(() => document.fonts.ready);
    const cards = page.locator('section[aria-labelledby="problem-title"] article');
    await expect(cards).toHaveCount(3);
    for (const [i, card] of (await cards.all()).entries()) {
      const tag = card.locator("[data-reason-tag]");
      expect(await lineCount(card.locator("> div:first-child > span:first-child")), `card ${i + 1} eyebrow lines`).toBe(1);
      expect(await lineCount(tag.locator("> :first-child")), `card ${i + 1} label lines`).toBe(1);
      expect(Math.abs((await rightEdge(tag)) - (await contentRight(card))), `card ${i + 1} tag to right edge`).toBeLessThanOrEqual(1);
    }
  });
}

// The stack closes the treasury loop (redesign "One balance", Q8). Its label is one item of the names' row: one
// baseline, and the same space before the first name as between the names, evenly spread from lg (PR #172 review).
// The list draws no box of its own, so this also checks that a real browser keeps its role and name.
for (const width of [390, 1024, 1440]) {
  test(`Built on reads as one row on one baseline, a list named Built on, at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    await page.evaluate(() => document.fonts.ready);
    const list = page.getByRole("list", { name: "Built on" });
    await expect(list.getByRole("listitem")).toHaveCount(7);
    const row = await page.evaluate(() => {
      const label = document.getElementById("built-on")!;
      const items = [label, ...document.querySelectorAll('[aria-labelledby="built-on"] > li')];
      const labelBottom = label.getBoundingClientRect().bottom;
      return items
        .map((el) => {
          const r = el.getBoundingClientRect();
          // The baseline of the item's text: a zero-height inline-block appended to it sits on it.
          const probe = document.createElement("span");
          probe.style.display = "inline-block";
          el.append(probe);
          const baseline = probe.getBoundingClientRect().bottom;
          probe.remove();
          return { left: r.left, right: r.right, top: r.top, baseline };
        })
        .filter((b) => b.top < labelBottom);
    });
    for (const b of row) expect(Math.abs(b.baseline - row[0]!.baseline), "one baseline").toBeLessThan(1);
    const gaps = row.slice(1).map((b, i) => b.left - row[i]!.right);
    expect(gaps.length).toBeGreaterThan(1);
    expect(Math.max(...gaps) - Math.min(...gaps), `gaps ${gaps.map((g) => g.toFixed(1)).join(", ")}`).toBeLessThanOrEqual(1);
    if (width >= 1024) expect(row, "one row from lg").toHaveLength(8);
  });
}

// The fork run's ledger left the landing for /ledger, under the mainnet ledger (spec 2026-11-27 section 3).
test("the fork ledger filters, on /ledger", async ({ page }) => {
  await page.goto("/ledger#fork");
  const fork = page.locator("#fork");
  const rows = fork.getByRole("table").locator("tbody tr");
  await expect(rows).toHaveCount(4);
  await fork.getByRole("button", { name: "Refused", exact: true }).click();
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Refused · Market closed");
  await expect(rows.first().locator("code")).toHaveText("MARKET_CLOSED");
  await fork.getByRole("button", { name: "Allowed", exact: true }).click();
  await expect(rows).toHaveCount(3);
});

// Spec 2026-11-27 section 3: the five groups show their plain labels by default, and "Show all 19" opens the codes;
// MARKET_CLOSED, the refusal the vault recorded, is the one label filled in red in both views.
test("the Refusals section fills only the recorded refusal's label in red, in the groups and in all 19", async ({ page }) => {
  await page.goto("/");
  const section = page.locator("#reasons");
  const chip = section.locator('li[data-label][data-hot="true"]');
  await expect(chip).toHaveText("Market closed");
  await expect(chip).toBeVisible();
  // --color-refuse #C2410C, white text on it.
  await expect(chip).toHaveCSS("background-color", "rgb(194, 65, 12)");
  await expect(chip).toHaveCSS("color", "rgb(255, 255, 255)");
  await expect(section.locator('li[data-label="FEED_STALE"]')).not.toHaveCSS("background-color", "rgb(194, 65, 12)");
  await expect(section.locator("li[data-code]").first()).toBeHidden();

  await section.getByRole("button", { name: "Show all 19" }).click();
  await expect(section.locator("li[data-code]")).toHaveCount(19);
  for (const li of await section.locator("li[data-code]").all()) await expect(li).toBeVisible();
  await expect(chip).toBeHidden();
  const hot = section.locator('li[data-hot] [data-reason-tag="MARKET_CLOSED"]');
  const label = hot.locator("> :first-child");
  await expect(label).toHaveText("Market closed");
  await expect(label).toHaveCSS("background-color", "rgb(194, 65, 12)");
  await expect(label).toHaveCSS("color", "rgb(255, 255, 255)");
  // The code beside it stays a muted tag: --color-ink-2 #5A6170, nothing filled.
  await expect(hot.locator("> :last-child")).toHaveCSS("color", "rgb(90, 97, 112)");
  await expect(hot.locator("> :last-child")).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  // Any other refusal's label has no fill.
  await expect(section.locator('li[data-code="FEED_STALE"] [data-reason-tag] > :first-child')).toHaveCSS(
    "background-color",
    "rgba(0, 0, 0, 0)",
  );
  await section.getByRole("button", { name: "Show the groups only" }).click();
  await expect(section.locator("li[data-code]").first()).toBeHidden();
  await expect(chip).toBeVisible();
  // Closing the long list keeps its toggle on screen, so the reader does not lose their place.
  await expect(section.getByRole("button", { name: "Show all 19" })).toBeInViewport();
});

// On a phone "Show all 19" opens the codes where the reader is (review of PR #116): its toggle sits above the groups,
// and tapped from low on the screen it moves to the top, so the toggle stays on screen and MARKET_CLOSED, the first
// code, shows under it, above the thumb bar. Tapped from the middle of the screen, nothing needs to move.
for (const [where, at] of [
  ["the middle", 0.5],
  ["low on the screen", 0.88],
] as const) {
  test(`at 390 px Show all 19, tapped from ${where}, opens the codes on screen from MARKET_CLOSED down`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await page.evaluate(() => document.fonts.ready);
    const section = page.locator("#reasons");
    const open = section.getByRole("button", { name: "Show all 19" });
    await open.evaluate((el, at) => {
      const box = el.getBoundingClientRect();
      window.scrollBy({ top: box.top + box.height / 2 - window.innerHeight * at, behavior: "instant" });
    }, at);
    await open.click();
    const close = section.getByRole("button", { name: "Show the groups only" });
    await expect(close).toHaveAttribute("aria-expanded", "true");
    await expect(close).toBeInViewport({ ratio: 1 });
    const code = section.locator('li[data-code="MARKET_CLOSED"]');
    await expect(code).toBeInViewport({ ratio: 1 });
    // Whole above the thumb bar, once any scroll has settled.
    await expect
      .poll(() =>
        code.evaluate((el) => {
          const bar = document.querySelector('[data-thumb-bar="shown"]');
          return el.getBoundingClientRect().bottom <= (bar ? bar.getBoundingClientRect().top : window.innerHeight);
        }),
      )
      .toBe(true);
  });
}

test("reduced motion shows the final state at once", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/proof");
  await openForkReplay(page);
  const opacities = await page.evaluate(() =>
    [
      ...document.querySelectorAll<HTMLElement>('[data-proof-engine] [aria-label="Mandate checks"] li'),
      ...document.querySelectorAll<HTMLElement>('[data-proof-engine] [role="status"] > div'),
    ].map((el) => getComputedStyle(el).opacity),
  );
  expect(opacities).toHaveLength(10);
  expect(opacities.every((o) => o === "1")).toBe(true);
});

// The same check as e2e/docs-a11y.spec.ts, on the landing. The landing has one theme (no dark variant), so it runs
// once. Its default state holds the vault card's recorded Decisions and the simulator's allowed verdict on accent
// (verdict), the problem cards (refuse) with their fork badges, the simulator's badges and the Refusals groups; the
// hero's fork replay adds its refused verdict on ink and its fork badge, and "Show all 19" the nineteen codes.
//
// The fork replay is scanned on a fresh load of the page. Since WOW plan V1 its panel mounts from a chunk on click.
// Once it has mounted, Playwright's Firefox crashes its content process when axe-core runs a rule outside the card in
// that document: before, after or even once the panel is gone again. Chromium and WebKit do not. Measured on
// 2026-11-30: the mounted panel leaves no timer, observer or DOM change running, and a reload clears it. So the three
// scans, and what they must find, are unchanged; only the replay gets its own document.
test("the landing has no serious or critical axe violations", async ({ page, browserName }) => {
  // Reduced motion shows the hero's intro in its final state at once, so axe never measures a row mid-fade.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/", { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  // Hydrated: Post on X carries the absolute share link only once the simulator has read the page's address.
  await expect(page.locator("#try").getByRole("link", { name: "Post on X" })).toHaveAttribute("href", /&url=/);
  const { violations } = await new AxeBuilder({ page }).analyze();
  await page.locator("#reasons").getByRole("button", { name: "Show all 19" }).click();
  await expect(page.locator('#reasons li[data-code="MARKET_CLOSED"]')).toBeVisible();
  const refusals = await new AxeBuilder({ page }).include("#reasons").analyze();
  // The fork replay is on /proof since the paper redesign (PLAN PR 2), a document of its own. Firefox's content process
  // crashes when axe-core scans the mounted replay there too (on the landing it held while the scan stayed inside
  // #top), so the replay's scan runs in Chromium and WebKit; e2e/proof.spec.ts scans the rest of /proof.
  const replay = { violations: [] as typeof violations };
  if (browserName !== "firefox") {
    await page.goto("/proof", { waitUntil: "networkidle" });
    await page.evaluate(() => document.fonts.ready);
    await openForkReplay(page);
    replay.violations = (await new AxeBuilder({ page }).include("[data-proof-engine]").analyze()).violations;
  }
  const blocking = [...violations, ...replay.violations, ...refusals.violations]
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.map((n) => n.target.join(" ")).slice(0, 5) }));
  expect(blocking).toEqual([]);
});

// On a phone every label must wrap inside its own box: the default page holds all nineteen refusal labels in the
// Refusals groups, the three problem cards and their badges, the hero and simulator verdicts and the decoded event. The page never scrolls
// sideways, the simulator's verdict tag stays flush right, and the decoded reason's "//" (on Decision 3's page since
// story P0-9) stays on the line of the label after it. The problem cards and the hero verdict have their own tests at this width above.
test("at 375 px the landing does not scroll sideways, and the simulator verdict and the decoded note stay whole", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
  const { scrollWidth, innerWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(scrollWidth).toBeLessThanOrEqual(innerWidth);

  // The simulator verdict: the tag ends at the box's content edge, and its label and code end together, on the default
  // yes and on a Saturday no.
  const sim = page.locator("#try");
  const box = sim.locator('[role="status"] > div');
  const tag = box.locator("[data-reason-tag]");
  const expectFlushRight = async () => {
    expect(Math.abs((await rightEdge(tag)) - (await contentRight(box)))).toBeLessThanOrEqual(1);
    const edges = await tag.evaluate((el) =>
      [...el.children].map((line) => {
        const range = document.createRange();
        range.selectNodeContents(line);
        return Math.round(range.getBoundingClientRect().right);
      }),
    );
    expect(edges).toHaveLength(2);
    expect(Math.max(...edges) - Math.min(...edges)).toBeLessThanOrEqual(1);
  };
  // Hydrated: Post on X carries the absolute share link only once the simulator runs, so the click below lands.
  await expect(sim.getByRole("link", { name: "Post on X" })).toHaveAttribute("href", /&url=/);
  await expect(box).toHaveAttribute("data-reason", "OK");
  await expectFlushRight();
  await sim.getByRole("button", { name: "Sat 7 Nov", exact: true }).click();
  await expect(box).toHaveAttribute("data-reason", "MARKET_CLOSED");
  await expectFlushRight();

  // The decoded event lives on the refused Decision's own page since story P0-9: its "// Market closed" moves to the
  // next line whole, so the marker never ends the line above.
  await page.goto(`/ledger/${HOW_TRADES[0].n}`);
  await page.evaluate(() => document.fonts.ready);
  expect(await lineCount(page.locator("[data-decoded] dd span", { hasText: "// Market closed" }))).toBe(1);
});
