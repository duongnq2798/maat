import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { getAddress, type Hash, type Hex } from "viem";
import { quoted } from "../components/ui/ClaudeWords";
import { DECISION_PAGES } from "../content/decision-pages";
import type { ReasonCode } from "../content/reasons";
import addresses from "../content/generated/base-addresses.json" with { type: "json" };
import { basescanDecision } from "../lib/chain/basescan";
import { decodeExecuteInput } from "../lib/chain/rationale";
import { LIST_PASSED, REPLAY_PLATE } from "../lib/chain/replay";
import { NOT_A_TRADE_DOCS, NOT_A_TRADE_LINK } from "../lib/live/action-checks";
import { decisionLog } from "../test/helpers/fake-ledger";
import { installFakeChain, type FakeScenario } from "./fake-rpc";
import { collectErrors, measureFit } from "./helpers";
import { recordedScenario, withNewerRefusal } from "./recorded-chain";

// "Replay this Decision" (redesign "One Balance", X1). The fake RPC answers as Base mainnet did for the recorded
// Decisions (e2e/recorded-chain.ts), so the replay reads each transaction and its receipt at view time from the fake,
// never from the network. A tampered input renders a mismatch; a live Decision's row link opens its replay.

const agent = DECISION_PAGES.find((p) => p.claude !== null && p.row.reason === "MARKET_CLOSED")!;
const STEP_COUNT = 6;

async function quietJournal(page: Page) {
  await page.route("https://raw.githubusercontent.com/**", (route) =>
    route.fulfill({
      status: 200,
      headers: { "access-control-allow-origin": "*" },
      contentType: "application/json",
      body: JSON.stringify({ days: [], head: `0x${"0".repeat(64)}`, rows: 0, v: 1 }),
    }),
  );
}

/** The agent's input with one letter of Claude's sentence changed: still a canonical blob, no longer the logged words. */
function tamperedScenario(): FakeScenario {
  const s = recordedScenario();
  const hash = agent.log.transactionHash.toLowerCase();
  const tx = s.txs![hash]!;
  const at = tx.input.indexOf(Buffer.from(agent.claude!.text.slice(0, 12)).toString("hex"));
  const swapped = tx.input.slice(at, at + 2) === "41" ? "42" : "41";
  return { ...s, txs: { ...s.txs, [hash]: { ...tx, input: `${tx.input.slice(0, at)}${swapped}${tx.input.slice(at + 2)}` as Hex } } };
}

/**
 * The recorded vault and one live Decision read from Base after the record (e2e/recorded-chain.ts withNewerRefusal),
 * whose logged rationaleHash is the keccak256 of the blob its calldata carries, as the agent's are. `reason` and
 * `action` are what its log says.
 */
function liveScenario(
  reason: ReasonCode = "CONCENTRATION",
  action: "BUY" | "WITHDRAW_COLLATERAL" | "PAY_EXPENSE" = "BUY",
): { scenario: FakeScenario; hash: Hash } {
  const s = withNewerRefusal(recordedScenario(), reason === "OK" ? "CONCENTRATION" : reason);
  const live = s.logs.at(-1)!;
  const input = s.txs![live.transactionHash.toLowerCase()]!.input;
  const log = decisionLog(9001, BigInt(live.blockNumber), {
    action,
    reason,
    token: getAddress(addresses.find((a) => a.name === (action === "PAY_EXPENSE" ? "USDC" : "GOOGLC"))!.value),
    amount: 4_680_000n,
    rationaleHash: decodeExecuteInput(input)!.blobHash!,
  });
  return { scenario: { ...s, logs: [...s.logs.slice(0, -1), log] }, hash: live.transactionHash };
}

/** The live Decision's transaction with a second Decision logged after the first, as a batch of two intents would log. */
function twoDecisionsScenario(): { scenario: FakeScenario; hash: Hash } {
  const { scenario, hash } = liveScenario();
  const first = scenario.logs.at(-1)!;
  const second = { ...decisionLog(9002, BigInt(first.blockNumber), { reason: "SIZE_LIMIT" }), transactionHash: first.transactionHash, logIndex: first.logIndex + 1 };
  return { scenario: { ...scenario, logs: [...scenario.logs, second] }, hash };
}

/**
 * How far the dialog scrolls sideways, how far the checks line runs past its own box, and which of the line's parts end
 * past its right edge: 0, 0 and none when every part fits.
 */
function checksFit(dialog: Locator) {
  return dialog.evaluate((d) => {
    const line = d.querySelector<HTMLElement>("[data-replay-checks]")!;
    const right = line.getBoundingClientRect().right;
    return {
      dialog: d.scrollWidth - d.clientWidth,
      line: line.scrollWidth - line.clientWidth,
      past: [...line.querySelectorAll<HTMLElement>(":scope > span > span")].filter((p) => p.getBoundingClientRect().right > right + 0.5).map((p) => p.textContent),
    };
  });
}

/**
 * The parts of the checks line that wrap and leave one word alone on their last line ("lights ·" under "PAY_EXPENSE is
 * not a trade, so no tick"): none, with text-wrap: pretty. A word is what a plain space ends; the dot after a part
 * hangs on its last word by a no-break space, so "lights ·" counts as one.
 */
function loneLastWords(dialog: Locator) {
  return dialog.evaluate((d) => {
    const line = d.querySelector<HTMLElement>("[data-replay-checks]")!;
    return [...line.querySelectorAll<HTMLElement>(":scope > span > span")]
      .filter((p) => {
        const text = p.firstChild!;
        const range = document.createRange();
        const tops: number[] = [];
        let at = 0;
        for (const word of text.textContent!.split(" ")) {
          range.setStart(text, at);
          range.setEnd(text, at + word.length);
          tops.push(Math.round(range.getBoundingClientRect().top));
          at += word.length + 1;
        }
        const last = tops.at(-1)!;
        return new Set(tops).size > 1 && tops.filter((t) => t === last).length === 1;
      })
      .map((p) => p.textContent);
  });
}

test.describe("Replay this Decision", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("on a Decision's page it reads Base only on the press, and under reduced motion shows every step at once", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const methods = await installFakeChain(page, recordedScenario());
    const errors = collectErrors(page);
    await page.goto(`/ledger/${agent.n}`);
    await expect(page.locator("[data-recorded]")).toContainText("This page reads Base only when you replay the Decision");
    await page.waitForTimeout(500);
    expect(methods).toEqual([]);

    const open = page.getByRole("button", { name: "Replay this Decision" });
    await open.click();
    const dialog = page.getByRole("dialog", { name: "Replay this Decision" });
    await expect(dialog).toBeVisible();
    await expect(dialog.locator("[data-replay-plate]")).toHaveText(REPLAY_PLATE);
    const steps = dialog.locator("[data-replay-step]");
    await expect(steps).toHaveCount(STEP_COUNT);
    for (let i = 0; i < STEP_COUNT; i++) await expect(steps.nth(i)).toHaveAttribute("data-shown", "");
    await expect(dialog.getByRole("group", { name: "Replay controls" })).toHaveCount(0);
    expect(methods).toContain("eth_getTransactionByHash");
    expect(methods).toContain("eth_getTransactionReceipt");

    // Claude's sentence in Claude's look, as every page quotes Claude (ClaudeWords): between curly quotes, at 17 px.
    const sentence = dialog.locator("[data-replay-sentence]");
    await expect(sentence).toHaveText(quoted(agent.claude!.text));
    await expect(sentence).toHaveAttribute("data-replay-voice", "claude");
    expect(await sentence.evaluate((q) => getComputedStyle(q).fontSize)).toBe("17px");
    await expect(dialog.locator("[data-replay-hash]")).toHaveAttribute("data-replay-hash", "match");
    await expect(dialog.locator("[data-replay-checks]")).toHaveText("01-03 passed · 04 NYSE is open: failed · 05-09 not reached");
    await expect(dialog.locator("[data-replay-stamp]")).toHaveText("Refused · MARKET_CLOSED");
    await expect(dialog.locator("[data-replay-status]")).toContainText("Receipt status 1, so Basescan shows Success");
    await expect(dialog.getByRole("link", { name: /The Decision log on Basescan/ })).toHaveAttribute("href", basescanDecision(agent.log.transactionHash as Hash));

    const { violations } = await new AxeBuilder({ page }).include("dialog").analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
    expect(await measureFit(page)).toEqual({ overflow: 0, clipped: [] });

    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(open).toBeFocused();
    expect(errors).toEqual([]);
  });

  test("a tampered blob renders a mismatch", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await installFakeChain(page, tamperedScenario());
    await page.goto(`/ledger/${agent.n}`);
    await page.getByRole("button", { name: "Replay this Decision" }).click();
    const dialog = page.getByRole("dialog", { name: "Replay this Decision" });
    await expect(dialog.locator("[data-replay-hash]")).toHaveAttribute("data-replay-hash", "mismatch");
    await expect(dialog.locator("[data-replay-hash]")).toContainText("Mismatch");
    await expect(dialog.locator("[data-replay-sentence]")).not.toHaveText(agent.claude!.text);
    // A blob that does not hash to the logged rationaleHash is not the text the vault committed to: never Claude's look.
    await expect(dialog.locator("[data-replay-sentence]")).toHaveAttribute("data-replay-voice", "code");
    await expect(dialog.locator('[data-replay-step="blob"]')).toContainText("this page names no writer for it");
    await expect(dialog.locator('[data-replay-step="blob"]')).not.toContainText("written by");
    // The Decision is the log's, whatever the calldata says.
    await expect(dialog.locator("[data-replay-stamp]")).toHaveText("Refused · MARKET_CLOSED");
  });

  test("it plays step by step, and Pause, Step and Restart drive it", async ({ page }) => {
    await installFakeChain(page, recordedScenario());
    await page.goto(`/ledger/${agent.n}`);
    await page.getByRole("button", { name: "Replay this Decision" }).click();
    const dialog = page.getByRole("dialog", { name: "Replay this Decision" });
    const controls = dialog.getByRole("group", { name: "Replay controls" });
    await expect(controls).toContainText("Step 1 of 6");
    await expect(dialog.locator('[data-replay-step="input"]')).toHaveAttribute("data-shown", "");
    // A step not yet shown keeps its title and its place; its body, the link to Basescan included, is not shown yet.
    await expect(dialog.locator('[data-replay-step="basescan"]')).not.toHaveAttribute("data-shown", "");
    await expect(dialog.getByRole("link", { name: /The Decision log on Basescan/ })).toBeHidden();
    await controls.getByRole("button", { name: "Pause" }).click();
    const paused = await controls.textContent();
    // The titles of the steps still to come read at AA while it plays.
    const { violations } = await new AxeBuilder({ page }).include("dialog").analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
    await page.waitForTimeout(3_500);
    expect(await controls.textContent()).toBe(paused);
    await controls.getByRole("button", { name: "Step" }).click();
    await expect(controls).not.toHaveText(paused!);
    // Play resumes only what Pause held: a step already printed does not print again.
    await controls.getByRole("button", { name: "Play" }).click();
    const reprinted = await dialog.evaluate((d) =>
      d.querySelector('[data-replay-step="input"]')!.getAnimations({ subtree: true }).filter((a) => a.playState === "running").length,
    );
    expect(reprinted).toBe(0);
    await expect(controls).toContainText("Step 6 of 6", { timeout: 20_000 });
    // The step that prints is in view, under the header that keeps the REPLAY plate and the controls at the top.
    // (0.95: 4vh puts the dialog on a fractional pixel, so a whole step can measure 0.996 in view.)
    await expect(dialog.locator('[data-replay-step="basescan"]')).toBeInViewport({ ratio: 0.95 });
    await expect(dialog.locator("[data-replay-plate]")).toBeInViewport({ ratio: 1 });
    await expect(controls).toBeInViewport({ ratio: 1 });
    // The dialog ends on screen, with room under it.
    const bottom = await dialog.evaluate((d) => d.getBoundingClientRect().bottom);
    expect(bottom).toBeLessThanOrEqual(page.viewportSize()!.height - 12);
    await expect(dialog.getByRole("link", { name: /The Decision log on Basescan/ })).toBeVisible();
    await expect(controls.getByRole("button", { name: "Step" })).toBeDisabled();
    await controls.getByRole("button", { name: "Restart" }).click();
    await expect(controls).toContainText("Step 1 of 6");
  });

  test("Play after Pause waits only what was left of the step, not the step's whole wait", async ({ page }) => {
    await installFakeChain(page, recordedScenario());
    await page.goto(`/ledger/${agent.n}`);
    await page.getByRole("button", { name: "Replay this Decision" }).click();
    const dialog = page.getByRole("dialog", { name: "Replay this Decision" });
    const controls = dialog.getByRole("group", { name: "Replay controls" });
    await expect(controls).toContainText("Step 1 of 6");
    // Step to the blob, whose wait is 2.6 s, and play it: Pause 1.8 s in leaves 0.8 s of it.
    await controls.getByRole("button", { name: "Pause" }).click();
    await controls.getByRole("button", { name: "Step" }).click();
    await expect(controls).toContainText("Step 2 of 6");
    await controls.getByRole("button", { name: "Play" }).click();
    await page.waitForTimeout(1_800);
    await controls.getByRole("button", { name: "Pause" }).click();
    await expect(controls).toContainText("Step 2 of 6");
    await page.waitForTimeout(3_000);
    await expect(controls).toContainText("Step 2 of 6");
    const from = Date.now();
    await controls.getByRole("button", { name: "Play" }).click();
    // The whole wait again would be 2.6 s; what was left is 0.8 s.
    await expect(controls).toContainText("Step 3 of 6", { timeout: 1_900 });
    expect(Date.now() - from).toBeLessThan(1_900);
  });

  test("a link to a live Decision's row on /ledger opens its replay, read from Base", async ({ page }) => {
    await quietJournal(page);
    const { scenario, hash } = liveScenario();
    await installFakeChain(page, scenario);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`/ledger#${hash}`);
    const dialog = page.getByRole("dialog", { name: "Replay this Decision" });
    await expect(dialog).toBeVisible({ timeout: 30_000 });
    await expect(dialog.locator("[data-replay-stamp]")).toHaveText("Refused · CONCENTRATION");
    await expect(dialog.locator("[data-replay-hash]")).toHaveAttribute("data-replay-hash", "match");
    await expect(dialog.getByRole("link", { name: /The Decision log on Basescan/ })).toHaveAttribute("href", basescanDecision(hash));
    await dialog.getByRole("button", { name: "Close" }).click();
    await expect(dialog).toHaveCount(0);
    // The row's own button opens it again.
    await page.locator(`[data-replay-open="${hash}"]`).click();
    await expect(dialog).toBeVisible();
  });

  test("a transaction that logged two Decisions opens one replay from its link that names both, and its hash names one row", async ({ page }) => {
    await quietJournal(page);
    const { scenario, hash } = twoDecisionsScenario();
    await installFakeChain(page, scenario);
    await page.emulateMedia({ reducedMotion: "reduce" });
    const errors = collectErrors(page);
    await page.goto(`/ledger#${hash}`);
    const dialog = page.getByRole("dialog", { name: "Replay this Decision" });
    await expect(dialog).toBeVisible({ timeout: 30_000 });
    // Both rows are drawn, each with its own replay button; the link's target and its replay are the first row's alone.
    await expect(page.locator(`[data-replay-open="${hash}"]`)).toHaveCount(2);
    await page.waitForTimeout(1_000);
    await expect(dialog).toHaveCount(1);
    await expect(page.locator(`[id="${hash}"]`)).toHaveCount(1);
    // The one dialog names both Decisions, in log order, by log and reason, and replays the first drawn row's (the
    // newest first, so the later log); the other is a press away.
    const both = dialog.getByRole("group", { name: "Decisions in this transaction" }).getByRole("button");
    await expect(dialog.locator("[data-replay-decisions]")).toContainText("This transaction logged 2 Decisions.");
    await expect(both).toHaveCount(2);
    await expect(both.nth(0)).toHaveText(/^Log \d+ · CONCENTRATION$/);
    await expect(both.nth(1)).toHaveText(/^Log \d+ · SIZE_LIMIT$/);
    await expect(both.nth(1)).toHaveAttribute("aria-pressed", "true");
    await expect(both.nth(0)).toHaveAttribute("aria-pressed", "false");
    await expect(dialog.locator("[data-replay-stamp]")).toHaveText("Refused · SIZE_LIMIT");
    await expect(dialog.locator("[data-replay-checks]")).toHaveText("01-07 passed · 08 Within size limits: failed · 09 not reached");
    await both.nth(0).click();
    await expect(both.nth(0)).toHaveAttribute("aria-pressed", "true");
    await expect(both.nth(1)).toHaveAttribute("aria-pressed", "false");
    await expect(dialog.locator("[data-replay-stamp]")).toHaveText("Refused · CONCENTRATION");
    await expect(dialog.locator("[data-replay-checks]")).toHaveText("01-08 passed · 09 Not too much in one stock: failed");
    const { violations } = await new AxeBuilder({ page }).include("dialog").analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
    expect(await measureFit(page)).toEqual({ overflow: 0, clipped: [] });
    await dialog.getByRole("button", { name: "Close" }).click();
    await expect(dialog).toHaveCount(0);
    // The second row's own button opens the same dialog on its own Decision, the earlier log.
    await page.locator(`[data-replay-open="${hash}"]`).nth(1).click();
    await expect(dialog).toBeVisible();
    await expect(dialog.locator("[data-replay-stamp]")).toHaveText("Refused · CONCENTRATION");
    await dialog.getByRole("button", { name: "Close" }).click();
    expect(errors).toEqual([]);
  });

  test("an owner's Decision with no blob keys each empty part of its input as an outline, with no bar", async ({ page }) => {
    const owner = DECISION_PAGES.find((p) => p.claude === null && p.probe === null)!;
    await page.emulateMedia({ reducedMotion: "reduce" });
    await installFakeChain(page, recordedScenario());
    await page.goto(`/ledger/${owner.n}`);
    await page.getByRole("button", { name: "Replay this Decision" }).click();
    const dialog = page.getByRole("dialog", { name: "Replay this Decision" });
    await expect(dialog.locator('[data-input-key="blob"]')).toContainText("no blob · 0 B");
    await expect(dialog.locator('[data-input-key="blob"]')).toHaveAttribute("data-empty", "");
    await expect(dialog.locator('[data-input-part="blob"]')).toHaveCount(0);
    // Each key is filled exactly when its part has a segment in the bar, and an empty outline when it has none.
    for (const part of ["intent", "blob", "suffix"]) {
      const key = dialog.locator(`[data-input-key="${part}"]`);
      const segment = (await dialog.locator(`[data-input-part="${part}"]`).count()) === 1;
      expect((await key.getAttribute("data-empty")) === null, part).toBe(segment);
      const fill = await key.locator("span").first().evaluate((s) => getComputedStyle(s).backgroundColor);
      expect(fill === "rgba(0, 0, 0, 0)", part).toBe(!segment);
    }
  });

  test.describe("at 320 px", () => {
    test.use({ viewport: { width: 320, height: 640 } });

    for (const { action, reason, line } of [
      {
        action: "WITHDRAW_COLLATERAL" as const,
        reason: "HEALTH_FACTOR_LOW" as const,
        line: "WITHDRAW_COLLATERAL is not a trade, so no tick lights · the vault checks it by its own list, which shares 01-03 with a trade, and 04-06 while debt is open · refused: Loan too close to its limit",
      },
      { action: "BUY" as const, reason: "INSUFFICIENT_BALANCE" as const, line: "01-07 passed · 08-09 not reached · refused outside the checks: Not enough funds" },
    ]) {
      test(`a ${action} refused with ${reason} says which checks it ran, and its line stays inside the dialog`, async ({ page }) => {
        await quietJournal(page);
        const { scenario, hash } = liveScenario(reason, action);
        await installFakeChain(page, scenario);
        await page.emulateMedia({ reducedMotion: "reduce" });
        const errors = collectErrors(page);
        await page.goto(`/ledger#${hash}`);
        const dialog = page.getByRole("dialog", { name: "Replay this Decision" });
        await expect(dialog).toBeVisible({ timeout: 30_000 });
        await expect(dialog.locator("[data-replay-checks]")).toHaveText(line);
        await expect(dialog.locator("[data-replay-stamp]")).toHaveText(`Refused · ${reason}`);
        const docs = dialog.locator('[data-replay-step="checks"]').getByRole("link", { name: NOT_A_TRADE_LINK });
        if (action === "BUY") await expect(docs).toHaveCount(0);
        else await expect(docs).toHaveAttribute("href", NOT_A_TRADE_DOCS);
        expect(await checksFit(dialog)).toEqual({ dialog: 0, line: 0, past: [] });
        expect(await loneLastWords(dialog)).toEqual([]);
        expect(await measureFit(page)).toEqual({ overflow: 0, clipped: [] });
        const { violations } = await new AxeBuilder({ page }).include("dialog").analyze();
        expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
        expect(errors).toEqual([]);
      });
    }
  });

  test.describe("at 360 px", () => {
    test.use({ viewport: { width: 360, height: 740 } });

    test("an allowed PAY_EXPENSE says its own list passed, never the nine's verdict, and no part ends on one word", async ({ page }) => {
      await quietJournal(page);
      const { scenario, hash } = liveScenario("OK", "PAY_EXPENSE");
      await installFakeChain(page, scenario);
      await page.emulateMedia({ reducedMotion: "reduce" });
      const errors = collectErrors(page);
      await page.goto(`/ledger#${hash}`);
      const dialog = page.getByRole("dialog", { name: "Replay this Decision" });
      await expect(dialog).toBeVisible({ timeout: 30_000 });
      await expect(dialog.locator("[data-replay-checks]")).toHaveText(
        `PAY_EXPENSE is not a trade, so no tick lights · the vault checks it by its own list, which shares 08 Within size limits with a trade · ${LIST_PASSED}`,
      );
      await expect(dialog.locator("[data-replay-stamp]")).toHaveText("Allowed · OK");
      await page.evaluate(() => document.fonts.ready);
      expect(await checksFit(dialog)).toEqual({ dialog: 0, line: 0, past: [] });
      expect(await loneLastWords(dialog)).toEqual([]);
      const { violations } = await new AxeBuilder({ page }).include("dialog").analyze();
      expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
      expect(errors).toEqual([]);
    });
  });

  test("when Base does not answer, it says so, and Retry reads again", async ({ page }) => {
    const s = recordedScenario();
    await installFakeChain(page, { ...s, txs: {} });
    await page.goto(`/ledger/${agent.n}`);
    await page.getByRole("button", { name: "Replay this Decision" }).click();
    const dialog = page.getByRole("dialog", { name: "Replay this Decision" });
    await expect(dialog.getByRole("alert")).toContainText("The replay could not read this Decision from Base.", { timeout: 20_000 });
    await expect(dialog.getByRole("button", { name: "Retry" })).toBeVisible();
    await expect(dialog.locator("[data-replay-steps]")).toHaveCount(0);
  });
});
