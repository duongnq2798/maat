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

    // /try, the simulator's own page since the paper redesign (PLAN PR 7).
    await page.goto("/try", { waitUntil: "networkidle" });
    await page.evaluate(() => document.fonts.ready);
    const sim = await measureFit(page);
    expect(sim.overflow).toBeLessThanOrEqual(0);
    expect(sim.clipped).toEqual([]);
    await page.screenshot({ path: `test-results/screens/try-${width}.png`, fullPage: true, animations: "disabled" });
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
// columns, where card 03's eyebrow and label are both long. On /gap-index since the paper redesign (PLAN PR 7).
for (const width of [375, 1440]) {
  test(`each problem card keeps its eyebrow and its label on one line, the tag flush right, at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/gap-index");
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

// The Refusals section's groups and its "Show all 19" left the landing with the refusals (paper redesign, PLAN PR 5):
// /docs/concepts/refusal-codes lists every code with its plain words (e2e/docs.spec.ts scans the docs pages).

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

// The same check as e2e/docs-a11y.spec.ts, on the landing and on /try. The landing has one theme (no dark variant), so
// it runs once. Its default state holds the stage's recorded refusal, #how's refusal, 05 #rehearsal's sieve and 06
// #ask's chips and limits; #how's other pick adds the next morning's yes. /try holds the simulator's allowed verdict on
// accent with its badges, and /gap-index the problem cards (refuse) with their fork badges. The hero's fork replay, on
// /proof, adds its refused verdict on ink and its fork badge.
//
// The fork replay is scanned on a fresh load of the page. Since WOW plan V1 its panel mounts from a chunk on click.
// Once it has mounted, Playwright's Firefox crashes its content process when axe-core runs a rule outside the card in
// that document: before, after or even once the panel is gone again. Chromium and WebKit do not. Measured on
// 2026-11-30: the mounted panel leaves no timer, observer or DOM change running, and a reload clears it. So the three
// scans, and what they must find, are unchanged; only the replay gets its own document.
test("the landing has no serious or critical axe violations", async ({ page, browserName }) => {
  // Reduced motion shows the hero's intro in its final state at once, so axe never measures a row mid-fade.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/try", { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  // Hydrated: Post on X carries the absolute share link only once the simulator has read the page's address.
  await expect(page.locator("#try").getByRole("link", { name: "Post on X" })).toHaveAttribute("href", /&url=/);
  const simulator = await new AxeBuilder({ page }).analyze();
  await page.goto("/gap-index", { waitUntil: "networkidle" });
  const problems = await new AxeBuilder({ page }).include('section[aria-labelledby="problem-title"]').analyze();
  await page.goto("/", { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  const { violations } = await new AxeBuilder({ page }).analyze();
  await page.locator("#how label.hw-opt").nth(1).click();
  await expect(page.locator('#how [data-hw-panel="1"]')).toBeVisible();
  // Axe reads the pills' colours once they have settled on the second pick: the picked pill on ink, the other on
  // paper. Under reduced motion every element crossfades its own colour over the 120 ms tick (app/globals.css, M5), so
  // a pill's words and its number settle after the pill itself: the wait is on each, down to the number.
  const opts = page.locator("#how label.hw-opt");
  const [ink, paper, ink2] = await page.evaluate(() => {
    const probe = document.createElement("i");
    probe.style.color = "var(--color-ink-2)";
    document.body.append(probe);
    const muted = getComputedStyle(probe).color;
    probe.remove();
    return [getComputedStyle(document.body).color, getComputedStyle(document.body).backgroundColor, muted];
  });
  await expect(opts.nth(1)).toHaveCSS("background-color", ink!);
  await expect(opts.nth(0)).toHaveCSS("background-color", paper!);
  for (const [i, words] of [
    [1, paper!],
    [0, ink2!],
  ] as const) {
    for (const part of [opts.nth(i), opts.nth(i).locator('span[aria-hidden="true"]'), opts.nth(i).locator(".hw-opt-n")])
      await expect(part).toHaveCSS("color", words);
  }
  const refusals = await new AxeBuilder({ page }).include("#how").analyze();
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
  const blocking = [...violations, ...simulator.violations, ...problems.violations, ...replay.violations, ...refusals.violations]
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    // Each node with axe's own reading (its colours and ratio, for color-contrast), so a failure says what it measured.
    .map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.map((n) => `${n.target.join(" ")}: ${n.any.map((a) => a.message).join("; ")}`).slice(0, 5) }));
  expect(blocking).toEqual([]);
});

// On a phone every label must wrap inside its own box: the landing holds #how's checks and the mandate's cells, the
// stage's verdict, 05 #rehearsal's readout and 06 #ask's chips and limits; /try the simulator's verdict (on /try since PLAN
// PR 7); Decision 3's page the decoded event. No page scrolls sideways, the simulator's verdict tag stays flush right, and
// the decoded reason's "//" (on Decision 3's page since story P0-9) stays on the line of the label after it. The problem
// cards (on /gap-index) and the hero verdict have their own tests at this width above.
test("at 375 px the landing and /try do not scroll sideways, and the simulator verdict and the decoded note stay whole", async ({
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

  await page.goto("/try");
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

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
