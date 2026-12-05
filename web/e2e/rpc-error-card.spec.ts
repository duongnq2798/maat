import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { DECISION_PAGES } from "../content/decision-pages";
import { LIVE_RPCS } from "../lib/live/rpc";
import { RPC_ERROR_DOCS } from "../lib/chain/rpc-error";
import { routeLiveRpc } from "./fake-live-rpc";
import { collectErrors, expectTapTargets, measureFit, serveEmptyJournal } from "./helpers";

// The one RPC error card (redesign "One Balance", L3) on every page that reads Base in the browser, with Base down:
// both keyless RPC hosts answer HTTP 503 (fake-live-rpc.ts, "down"), or 429 where a spec says so.

const WIDTHS = [360, 390, 768, 1440] as const;

/** Console errors other than the browser's own line for each RPC answer of 503 or 429. */
const pageErrors = (errors: readonly string[]) => errors.filter((e) => !/Failed to load resource: the server responded with a status of (503|429)/.test(e));

/** axe on the whole page in its error state. */
async function axeClean(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
}

/** The card fits every width with no sideways scroll; a viewport shot of it at each width for the review. */
async function matrix(page: Page, card: Locator, name: string) {
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: width < 768 ? 844 : 900 });
    expect((await measureFit(page)).overflow, `${name} at ${width}`).toBeLessThanOrEqual(0);
    await card.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `test-results/screens/rpc-error-${name}-${width}.png` });
  }
}

/** At phone widths the card's controls wrap, and no control's 44 px tap area reaches another (the 44 px rule, m4). */
async function taps(page: Page, controls: () => Locator[]) {
  for (const width of [320, 360, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await expectTapTargets(controls());
  }
}

/** What every card holds: the title, the code, the docs link of that code, the RPC's words in mono, and Retry. */
async function expectCard(card: Locator, title: string, code: keyof typeof RPC_ERROR_DOCS) {
  await expect(card).toHaveAttribute("data-rpc-error", code);
  await expect(card).toContainText(title);
  await expect(card.locator("[data-rpc-code]")).toHaveText(code);
  await expect(card.getByRole("link", { name: `What ${code} means` })).toHaveAttribute("href", RPC_ERROR_DOCS[code]);
  await expect(card.locator("[data-rpc-upstream]")).toHaveCSS("font-family", /^GeistMono,/);
  await expect(card.locator("[data-rpc-upstream] bdi")).not.toBeEmpty();
  await expect(card.getByRole("button", { name: "Retry" })).toBeVisible();
}

test.describe("the RPC error card", () => {
  test.beforeEach(async ({ page }) => {
    await serveEmptyJournal(page);
  });

  test("/proof: the card, a dash on every line and never an ellipsis; Retry from the keyboard reads again", async ({ page }) => {
    const errors = collectErrors(page);
    await page.setViewportSize({ width: 390, height: 844 });
    const rpc = await routeLiveRpc(page, "down");
    await page.goto("/proof");
    const card = page.locator("[data-proof-error]");
    await expect(card.getByRole("alert")).toHaveText("The briefs could not be read from Base.", { timeout: 30_000 });
    await expectCard(card, "Nothing was counted, so no line has a number.", "RPC_ERROR");
    await expect(card.locator("[data-rpc-upstream] bdi")).toContainText("503");
    const lines = page.locator('dl [data-testid^="proof-"]');
    // The nine lines of the rule: Maat offers no bounty, so there is no bounty line.
    await expect(lines).toHaveCount(9);
    for (const text of await lines.allTextContents()) expect(text).toBe("—not read");
    // The fee line under them, a row of its own, shows the same dash, with who sponsors briefs while a paymaster is set.
    await expect(page.getByTestId("proof-paid")).toHaveText(
      "Briefs whose network fee a paymaster paid—not readMaat sponsors briefs sent from /ask through Coinbase Developer Platform.",
    );
    await axeClean(page);
    await matrix(page, card, "proof");

    // Keyboard: Tab reaches Retry, Enter reads again; while Base is asked the card gives way to the reading line.
    await page.setViewportSize({ width: 390, height: 844 });
    rpc.hold();
    await card.getByRole("button", { name: "Retry" }).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByText("Reading briefs from Base…")).toBeVisible();
    rpc.release();
    await expect(card.getByRole("alert")).toBeVisible({ timeout: 30_000 });
    // Retry took its own button away: the box of the counts, the same element in every state, kept the focus.
    await expect(page.locator("[data-proof-state]")).toBeFocused();
    expect(pageErrors(errors)).toEqual([]);
  });

  test("/proof names a rate limit RATE_LIMITED, and its docs link lands on that code's heading", async ({ page }) => {
    for (const url of LIVE_RPCS) {
      await page.route(`${url}/**`, (route) =>
        route.request().method() === "OPTIONS"
          ? route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type" } })
          : route.fulfill({ status: 429, headers: { "access-control-allow-origin": "*" }, contentType: "text/plain", body: "Too Many Requests" }),
      );
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/proof");
    const card = page.locator("[data-proof-error]");
    await expect(card.getByRole("alert")).toBeVisible({ timeout: 30_000 });
    await expectCard(card, "The briefs could not be read from Base.", "RATE_LIMITED");
    await expect(card.locator("[data-rpc-upstream] bdi")).toContainText("Status 429.");
    await matrix(page, card, "proof-429");
    await page.setViewportSize({ width: 390, height: 844 });
    await card.getByRole("link", { name: "What RATE_LIMITED means" }).click();
    await expect(page).toHaveURL(/\/docs\/help\/troubleshooting#rate_limited$/);
    await expect(page.locator("#rate_limited")).toHaveText(/^RATE_LIMITED/);
    await expect(page.locator("#rate_limited")).toBeInViewport();
  });

  test("/ask: the feed's card with a dash in every counter, and the preview's card with a level beam", async ({ page }) => {
    const errors = collectErrors(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await routeLiveRpc(page, "down");
    await page.goto("/ask");
    const feed = page.locator("[data-briefs-error]");
    await expect(feed.getByRole("alert")).toHaveText("The briefs could not be read from Base.", { timeout: 30_000 });
    await expectCard(feed, "No counter below has a number and no brief is shown.", "RPC_ERROR");
    await expect(page.locator("[data-count-failed]")).toHaveCount(10);
    await matrix(page, feed, "ask-feed");

    await page.setViewportSize({ width: 390, height: 844 });
    const form = page.getByRole("form", { name: "Ask the real vault" });
    await form.getByRole("button", { name: "Check it against the vault" }).click();
    const preview = form.locator("[data-preview-error]");
    await expect(preview).toBeVisible({ timeout: 30_000 });
    await expectCard(preview, "The vault could not be asked.", "RPC_ERROR");
    // The status line announces it, so the card holds no alert; the Balance stays level and names no verdict.
    await expect(preview.getByRole("alert")).toHaveCount(0);
    await expect(form.locator("[data-preview-figure]")).toHaveAttribute("data-preview-figure", "level");
    await expect(form.getByRole("status")).not.toContainText(/would allow|would refuse/);
    await axeClean(page);
    await matrix(page, preview, "ask-preview");
    expect(pageErrors(errors)).toEqual([]);
  });

  test("/ledger: the card above the recorded Decisions, each marked as recorded", async ({ page }) => {
    const errors = collectErrors(page);
    await page.setViewportSize({ width: 390, height: 844 });
    const rpc = await routeLiveRpc(page, "down");
    await page.goto("/ledger");
    const card = page.locator("[data-ledger-error]");
    await expect(card.getByRole("alert")).toHaveText("Base could not be read.", { timeout: 30_000 });
    await expectCard(card, "Below are the Decisions this build recorded", "RPC_ERROR");
    await expect(card.getByRole("link", { name: /events on Basescan/ })).toBeVisible();
    await axeClean(page);
    await matrix(page, card, "ledger");
    await taps(page, () => [card.getByRole("button", { name: "Retry" }), card.getByRole("link", { name: "What RPC_ERROR means" }), card.getByRole("link", { name: /events on Basescan/ })]);

    // Keyboard, with Base still down: focus goes from Retry to the strip while it connects, then to the new card.
    await page.setViewportSize({ width: 390, height: 844 });
    rpc.hold();
    await card.getByRole("button", { name: "Retry" }).focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("[data-ledger-strip]")).toBeFocused();
    rpc.release();
    await expect(card.getByRole("alert")).toBeVisible({ timeout: 30_000 });
    await expect(card).toBeFocused();
    expect(pageErrors(errors)).toEqual([]);
  });

  test("/ledger/<n>: the replay's card in its dialog, beside the transaction on Basescan", async ({ page }) => {
    const errors = collectErrors(page);
    const p = DECISION_PAGES[0]!;
    await page.setViewportSize({ width: 390, height: 844 });
    await routeLiveRpc(page, "down");
    await page.goto(`/ledger/${p.n}`);
    await page.getByRole("button", { name: "Replay this Decision" }).click();
    const dialog = page.getByRole("dialog", { name: "Replay this Decision" });
    const card = dialog.locator("[data-rpc-error]");
    await expect(card.getByRole("alert")).toHaveText("The replay could not read this Decision from Base.", { timeout: 30_000 });
    await expectCard(card, "Nothing was replayed", "RPC_ERROR");
    await expect(card.getByRole("link", { name: /The transaction on Basescan/ })).toBeVisible();
    await axeClean(page);
    await matrix(page, card, "replay");
    await taps(page, () => [card.getByRole("button", { name: "Retry" }), card.getByRole("link", { name: "What RPC_ERROR means" }), card.getByRole("link", { name: /The transaction on Basescan/ })]);
    expect(pageErrors(errors)).toEqual([]);
  });
});
