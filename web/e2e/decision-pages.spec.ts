import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { senderGloss } from "../components/ledger/AgentTrail";
import { DECISION_PAGES, decisionHeading, hashGroups } from "../content/decision-pages";
import { glue, storySentence } from "../lib/story/sentence";
import { installFakeChain } from "./fake-rpc";
import { collectErrors, measureFit } from "./helpers";
import { recordedScenario, withNewerRefusal } from "./recorded-chain";
import type { FakeScenario } from "./fake-rpc";

// The page of each recorded Decision, /ledger/<n>: static HTML from the committed record, which reads nothing from Base
// and loads nothing from outside the site. Checked at a phone's width, a tablet's and a laptop's, for a Decision of each
// sender: the agent's (with Claude's sentence), the owner's by hand, and a probe's (with its note); for the agent's
// sell, whose amount is the stock's; and for its compute bill (with its note and payee).

const agent = DECISION_PAGES.find((p) => p.claude !== null)!;
const owner = DECISION_PAGES.find((p) => p.sender === "owner, by hand")!;
const probe = DECISION_PAGES.find((p) => p.sender === "probe")!;
const sell = DECISION_PAGES.find((p) => p.row.action === "SELL")!;
const bill = DECISION_PAGES.find((p) => p.bill !== null)!;

for (const [width, height] of [
  [360, 780],
  [768, 1024],
  [1440, 900],
] as const) {
  test.describe(`/ledger/<n> at ${width}px`, () => {
    test.use({ viewport: { width, height } });

    for (const p of [agent, owner, probe, sell, bill]) {
      test(`Decision ${p.n} (${p.sender}) reads as recorded, fits the screen and passes axe`, async ({ page }) => {
        const errors = collectErrors(page);
        const outside: string[] = [];
        page.on("request", (r) => {
          const url = new URL(r.url());
          if (url.hostname !== "localhost") outside.push(url.host);
        });
        await page.goto(`/ledger/${p.n}`);
        await expect(page.getByRole("heading", { level: 1 })).toHaveText(decisionHeading(p));
        await expect(page.locator("[data-recorded]")).toContainText("This page reads Base only when you replay the Decision");
        // The Decision in plain words opens the page: its sentence starts inside the first screen.
        await expect(page.locator("[data-story-sentence]")).toHaveText(glue(storySentence(p)));
        expect((await page.locator("[data-story-sentence]").boundingBox())!.y).toBeLessThan(height);
        await expect(page.locator("[data-plain-receipt] [data-receipt-field]")).toHaveCount(6);
        await expect(page.locator("[data-sender-label]")).toHaveText(p.sender);
        await expect(page.locator("[data-sender-gloss]")).toHaveText(senderGloss(p.sender));
        await expect(page.getByText(`0x ${hashGroups(p.log.transactionHash).join(" ")}`)).toBeVisible();
        // The 0x hangs: every line of groups starts right of it, under the first group.
        const [prefix, groups] = await page.locator("[data-hash-groups] > span").evaluateAll((els) => els.map((e) => e.getBoundingClientRect()));
        expect(groups!.left).toBeGreaterThan(prefix!.right);
        await expect(page.locator("[data-claude-reason]")).toHaveCount(p.claude ? 1 : 0);
        await expect(page.locator("[data-probe-note]")).toHaveCount(p.probe ? 1 : 0);
        if (p.probe) await expect(page.locator("[data-probe-note]")).toHaveText(p.probe);
        await expect(page.locator("[data-bill-note]")).toHaveCount(p.bill ? 1 : 0);
        if (p.bill) await expect(page.locator("[data-bill-note]")).toHaveText(p.bill);
        // Its own card, which the build drew.
        const og = await page.locator('meta[property="og:image"]').getAttribute("content");
        expect(new URL(og!).pathname).toBe(`/og/ledger/${p.n}.png`);
        const card = await page.request.get(`/og/ledger/${p.n}.png`);
        expect(card.ok()).toBe(true);
        expect(card.headers()["content-type"]).toContain("image/png");
        expect(await measureFit(page)).toEqual({ overflow: 0, clipped: [] });
        const { violations } = await new AxeBuilder({ page }).analyze();
        expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
        expect(outside).toEqual([]);
        expect(errors).toEqual([]);
      });
    }
  });
}

// A link to a row of /ledger by its transaction hash (/ledger#0x…): the rows are drawn from Base's answers, and the rows
// above the linked one grow as their calldata and trail lines are read, so the page keeps the row where it landed, under
// its scroll margin (scroll-mt-20, 80 px, and the page's scroll padding from 64rem), until the reader takes the page over. A newer Decision read from Base sits on
// top, so the linked rows are never the first.
for (const [width, height] of [
  [390, 844],
  [1440, 900],
] as const) {
  test.describe(`/ledger#0x… at ${width}px`, () => {
    test.use({ viewport: { width, height } });

    for (const p of [DECISION_PAGES.at(-1)!, DECISION_PAGES[2]!]) {
      test(`a link to Decision ${p.n}'s row lands on it and keeps it there while the rows above it are read`, async ({ page }) => {
        await page.route("https://raw.githubusercontent.com/**", (route) =>
          route.fulfill({
            status: 200,
            headers: { "access-control-allow-origin": "*" },
            contentType: "application/json",
            body: JSON.stringify({ days: [], head: `0x${"0".repeat(64)}`, rows: 0, v: 1 }),
          }),
        );
        await installFakeChain(page, withNewerRefusal(recordedScenario({ delayMs: 250 }), "MULTIPLIER_COOLDOWN"));
        const errors = collectErrors(page);
        await page.goto(`/ledger#${p.row.txHash}`);
        await expect(page.getByRole("list", { name: "Mainnet decisions" }).getByRole("listitem")).toHaveCount(DECISION_PAGES.length + 1, { timeout: 30_000 });
        await expect(page.getByText(/Reading the vault's history/)).toHaveCount(0, { timeout: 30_000 });
        await expect(page.getByText("Checking rationale…")).toHaveCount(0, { timeout: 30_000 });
        await page.waitForTimeout(1_000);
        // Where the row is, and where landing on it puts it (its scroll margin, plus the page's scroll padding under the
        // sticky nav from 64rem): the same place, once every row above it is read.
        const [top, landed] = await page.locator(`[id="${p.row.txHash}"]`).evaluate((el) => {
          const now = el.getBoundingClientRect().top;
          el.scrollIntoView({ block: "start" });
          return [now, el.getBoundingClientRect().top];
        });
        // The page scrolls by whole pixels, so a row whose top sits at a fraction of one lands within half a pixel of it.
        expect(Math.round(landed)).toBeGreaterThanOrEqual(80);
        expect(Math.abs(top - landed), `row top at ${top}px, landing at ${landed}px`).toBeLessThan(4);
        expect(errors).toEqual([]);
      });
    }
  });
}

/** `count` newer refusals on top of the record, one block apart under the head, each with a transaction of its own. */
function withNewerRefusals(s: FakeScenario, count: number): FakeScenario {
  let out = s;
  for (let i = 0; i < count; i++) out = withNewerRefusal(out, "MARKET_CLOSED", 9001 + i, s.head - 100n - BigInt(i));
  return out;
}

// A link to a row with more than a page of newer Decisions above it (the ledger draws 25 rows at first), as the feed on
// /ask can give one: the page draws the rows down to it and lands on it (review of #171).
test.describe("/ledger#0x… past the first page", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("a link to the oldest recorded Decision, under 30 newer ones, draws the rows down to it and lands on it", async ({ page }) => {
    await page.route("https://raw.githubusercontent.com/**", (route) =>
      route.fulfill({
        status: 200,
        headers: { "access-control-allow-origin": "*" },
        contentType: "application/json",
        body: JSON.stringify({ days: [], head: `0x${"0".repeat(64)}`, rows: 0, v: 1 }),
      }),
    );
    const scenario = withNewerRefusals(recordedScenario(), 30);
    const target = DECISION_PAGES[0]!;
    await installFakeChain(page, scenario);
    const errors = collectErrors(page);
    await page.goto(`/ledger#${target.row.txHash}`);
    const row = page.locator(`[id="${target.row.txHash}"]`);
    await expect(row).toBeAttached({ timeout: 30_000 });
    await expect(row).toBeInViewport({ timeout: 10_000 });
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    expect(errors).toEqual([]);
  });
});
