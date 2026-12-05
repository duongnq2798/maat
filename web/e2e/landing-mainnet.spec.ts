import AxeBuilder from "@axe-core/playwright";
import { expect, type Locator, type Page, type Route, test } from "@playwright/test";
import { encodeFunctionData, getAddress, keccak256, toBytes, toHex, type Address, type Hex } from "viem";
import { ASK_OPEN } from "../content/ask-open";
import { DECISION_PAGES } from "../content/decision-pages";
import { NAV_TOKENS } from "../content/b20-nav";
import { FACTS } from "../content/facts";
import { bpsText } from "../content/format";
import { MAINNET_DECISIONS } from "../content/recorded-decisions";
import { LOOKS_MOMENTS } from "../content/looks";
import { ASK_CTA, HERO_SUB, RECORD_CTA } from "../content/hero";
import addresses from "../content/generated/base-addresses.json" with { type: "json" };
import deployments from "../content/generated/deployments.json" with { type: "json" };
import { REASON_LABEL, REASONS } from "../content/reasons";
import { vaultAbi } from "../lib/chain/abi";
import { word } from "../lib/live/abi";
import { deploymentConfig } from "../lib/chain/config";
import { basescanDecision } from "../lib/live/basescan";
import { LIVE_RPCS } from "../lib/live/rpc";
import { SITE } from "../lib/site";
import txs from "../test/fixtures/decision-txs.json" with { type: "json" };
import { decisionLog, hash32 } from "../test/helpers/fake-ledger";
import { fixtureResults, routeLiveRpc, type Scenario, SESSION_TS, twapOf, WEEKEND_TS, withFeed } from "./fake-live-rpc";
import { installFakeChain, RPC_HOSTS, type FakeScenario } from "./fake-rpc";
import { collectErrors, expectTapTargets } from "./helpers";
import { recordedScenario } from "./recorded-chain";

/**
 * The tallest 01 #record may be on a phone. Since the paper redesign's PR 4 (PLAN section 2, "01 #record") it is the
 * record on paper: the H2, the legend, the 2 x 2 sender readout, the treasury loop's heading and note (ruling R1), then
 * one tile per recorded Decision, one a row, as the prototype's phone layout draws it. With nine Decisions it measures
 * 1,656 px at 390 (Chromium on Windows, production build of feat/landing-record-paper): 648 px of text and 112 px a
 * tile. The bound grows with the record, as the looks' does, and keeps about 5% of room for the engines and fonts CI
 * lays out wider. It was 1,350 for the night band's wall of marks (1,289 px), which drew the marks four a row and left
 * the decisions' words to /ledger; the paper tiles give each Decision its line, words and sender.
 */
const RECORD_MAX_PHONE = 680 + 118 * DECISION_PAGES.length;
/**
 * The tallest everything above 04 #how's H2 (the Problem's, until PLAN PR 7) but the record and the looks may be on a phone (the paper hero,
 * PLAN PR 2, and the film band): 1,663 px at 390 (Chromium on Windows, production build of feat/landing-hero-paper),
 * and the bound keeps about 5% of room, like RECORD_MAX_PHONE. It was 3,200 px plus the Weighbook's 760 and the
 * finding's 610 before the paper hero.
 */
const HERO_MAX_PHONE = 1750;
/**
 * The tallest 03 #looks may be on a phone. Since the paper redesign's PR 6 (PLAN section 2, "03 #looks") it is the
 * agent's journal: the H2, the lede, the moments, the source line, then the sky clock at the column's width with its key
 * and sentence. With four moments it measures 1,312 px at 390 (Chromium on Windows, production build of
 * feat/landing-looks-clock): the clock no longer grows with the days (one ring a day inside one dial), so the bound grows
 * with the moments, about 62 px each, and keeps about 5% of room. It was 1,250 + 70 px a New York day for the looks by
 * day, one row a day.
 */
const LOOKS_MAX_PHONE = 1100 + 70 * LOOKS_MOMENTS.length;

// The landing's first screen leads with the mainnet vault (plan 2026-11-25 Move 4). The live strip reads the recorded
// weekend of e2e/fake-live-rpc.ts. The vault's read is /ledger's loader, whose batched calls go to the fake chain of
// e2e/fake-rpc.ts where a test routes them; elsewhere the strip's fake answers them with an error, and the landing keeps
// the Decisions recorded in this build. No test here touches the network.

const VIEWPORTS = [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
] as const;

// The Decisions recorded in this build, newest first (test/vault-decisions.test.tsx holds the landing's rows to them).
const RECORDED = [...MAINNET_DECISIONS.value].sort((a, b) => Number(BigInt(b.blockNumber) - BigInt(a.blockNumber)));
const NEWEST = RECORDED[0]!;
const VAULT = deploymentConfig(deployments)!.vault;
const DEPLOY_TX = deploymentConfig(deployments)!.deployTx!;
const DEPLOY = 61_698_517n;
const HEAD = BigInt(NEWEST.blockNumber) + 1_000n;
const NEW_BLOCK = HEAD - 10n;
const NEW_TIME = NEWEST.blockTime + Number(NEW_BLOCK - BigInt(NEWEST.blockNumber)) * 2;
const AGE = "3 h 5 min";
const NOW_MS = (NEW_TIME + 3 * 3600 + 5 * 60) * 1000;
const NVDAC = getAddress(addresses.find((a) => a.name === "NVDAC")!.value);
// The refusal with the longest label, so the plate is at its longest.
const LONGEST = [...REASONS].sort((a, b) => REASON_LABEL[b].length - REASON_LABEL[a].length)[0]!;

/** The vault on a fake Base: the recorded Decisions, then a newer refusal of $50 of NVDAc, the per-trade cap. */
const scenario: FakeScenario = {
  head: HEAD,
  headTime: NEW_TIME + 20,
  vault: VAULT,
  logs: [
    ...MAINNET_DECISIONS.value.map(({ blockNumber, logIndex, transactionHash, topics, data }) => ({
      blockNumber,
      logIndex,
      transactionHash,
      topics: [...topics],
      data,
    })),
    decisionLog(9, NEW_BLOCK, { token: NVDAC, reason: LONGEST, amount: 50_000_000n }),
  ],
  times: { ...Object.fromEntries(MAINNET_DECISIONS.value.map((l) => [l.blockNumber, l.blockTime])), [String(NEW_BLOCK)]: NEW_TIME },
  receipts: {
    [DEPLOY_TX.toLowerCase()]: { block: DEPLOY, gasUsed: 4_000_000n },
    ...Object.fromEntries(MAINNET_DECISIONS.value.map((l) => [l.transactionHash.toLowerCase(), { block: BigInt(l.blockNumber), gasUsed: BigInt(l.gasUsed) }])),
    [hash32(9)]: { block: NEW_BLOCK, gasUsed: 111_116n },
  },
  // The loader needs only the timelock to accept the vault; the treasury read fails, which the ledger tolerates.
  calls: { [VAULT.toLowerCase()]: { TIMELOCK: 86_400n } },
};

const USDC = getAddress(addresses.find((a) => a.name === "USDC")!.value);
const OWNER: Address = getAddress("0x3c3a66f713DAE7e4A03Bbd81dB79FF65F42C1D6a");
/** A compute bill's maat:v1 blob, as the agent's code writes it (kind "bill"). */
const BILL_BLOB = `maat:v1:{"b":62500000,"c":"0123456789abcdef0123456789abcdef01234567","j":"0x${"0".repeat(64)}","k":"bill","r":"run-landing-e2e","s":[],"t":"Compute bill: $1.000000 of Claude API usage unpaid as of UTC day 20784"}`;
const BILL_HASH = keccak256(toBytes(BILL_BLOB));
const BILL_LINE = "Compute bill paid · $1.00 · to the owner's allowlisted address";
/** `execute(intent)` of that bill, paying the owner, then its blob. */
const BILL_INPUT = `${encodeFunctionData({
  abi: vaultAbi,
  functionName: "execute",
  args: [{ id: hash32(1009), action: 6, token: USDC, amount: 1_000_000n, minOut: 0n, payee: OWNER, rationaleHash: BILL_HASH }],
})}${toHex(BILL_BLOB).slice(2)}` as Hex;

/**
 * The same vault whose newest Decision is the owner's $1.00 compute bill: a PAY_EXPENSE whose calldata carries the bill
 * blob and names the owner as payee. The treasury read answers, so the landing knows the owner.
 */
const billScenario: FakeScenario = {
  ...scenario,
  logs: [...scenario.logs.slice(0, -1), decisionLog(9, NEW_BLOCK, { action: "PAY_EXPENSE", token: USDC, amount: 1_000_000n, rationaleHash: BILL_HASH })],
  txs: {
    [hash32(9)]: { from: OWNER, to: VAULT, input: BILL_INPUT },
  },
  calls: {
    [VAULT.toLowerCase()]: {
      TIMELOCK: 86_400n,
      owner: OWNER,
      executor: OWNER,
      paused: false,
      mandate: {
        sessionMode: 0,
        maxPremiumBps: 100,
        maxSlippageBps: 150,
        maxStaleness: 90_000,
        multiplierCooldown: 86_400,
        twapWindow: 1800,
        perTradeCapUsd: 50_000_000n,
        dailyCapUsd: 100_000_000n,
        calendar: getAddress("0x0000000000000000000000000000000000000c01"),
        swapAdapter: getAddress("0x0000000000000000000000000000000000000c02"),
        creditAdapter: getAddress("0x0000000000000000000000000000000000000000"),
        minHealthFactor: 1_500_000_000_000_000_000n,
        targetHealthFactor: 2_000_000_000_000_000_000n,
        deriskWindow: 28_800,
      },
      mandateHash: hash32(77),
      tokens: [],
      usdc: USDC,
    },
    [USDC.toLowerCase()]: { balanceOf: 30_000_000n },
  },
};

/**
 * Sends the vault reader's calls to the fake chain: its batched calls (viem's http batch posts an array) and its
 * eth_getLogs, which lib/chain/rpc.ts sends in a request of its own. Every other request goes on to the strip's fake,
 * which reads no logs. Routed after that fake, so this handler runs first.
 */
async function routeVault(page: Page, chain: FakeScenario = scenario) {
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

const vaultCard = (page: Page) => page.locator("[data-proof-engine] [data-vault-card]");
/** The link of the card's newest row: its transaction on Basescan's Logs tab. */
const firstRowLink = (page: Page) => vaultCard(page).getByRole("list", { name: "Recent decisions" }).getByRole("listitem").first().getByRole("link");
const bottom = async (l: Locator) => {
  const box = await l.boundingBox();
  return box!.y + box!.height;
};

/**
 * Every visible run of text in the first screen that says "fork", and whether it sits on a tab, is a fork row's label
 * in the Weighbook (its file's words, under a hollow weight) or sits elsewhere in a fork row (its link to the evals).
 */
function forkWordsInFirstScreen(page: Page) {
  return page.evaluate(() => {
    const found: { text: string; tab: boolean; plate?: boolean; forkRow?: boolean }[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const text = n.textContent ?? "";
      const el = n.parentElement;
      if (!/fork/i.test(text) || !el || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      const r = range.getBoundingClientRect();
      if (r.width === 0 || r.bottom <= 0 || r.top >= window.innerHeight) continue;
      const plate = el.closest("[data-wb-plate]") !== null;
      const row = el.closest("[data-wb-row]");
      const forkRow = !plate && row !== null && row.querySelector("[data-weight='hollow']") !== null;
      found.push({
        // A plate's label is split around its hyphenated words (kept whole), so it is read whole from the plate.
        text: (plate ? (el.closest("[data-wb-plate]")!.textContent ?? "") : text).trim(),
        tab: el.closest('[role="tab"]') !== null,
        ...(plate ? { plate } : {}),
        ...(forkRow ? { forkRow } : {}),
      });
    }
    return found;
  });
}

// PLAN PR 2 (landing-mainnet.spec 221-281): the paper hero says what Maat is in its subline, right under the H1, dares
// the visitor to /ask, points down to the record, and names no fork at all: the engine card and its tabs left the
// landing for /proof (the tests below), with the key that glosses its chips.
for (const vp of VIEWPORTS) {
  test(`at ${vp.width}x${vp.height} the first screen says what Maat is under the H1, dares to /ask and names no fork`, async ({ page }) => {
    const errors = collectErrors(page);
    await page.setViewportSize(vp);
    await page.goto("/");
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator("#top [data-vault-plate], #top [data-vault-card], #top [role='tab']")).toHaveCount(0);
    const h1 = page.getByRole("heading", { level: 1 });
    const said = page.locator("#top [data-hero-sub]");
    await expect(said).toHaveText(HERO_SUB);
    expect(await bottom(said)).toBeLessThanOrEqual(vp.height);
    expect(await bottom(h1)).toBeLessThanOrEqual((await said.boundingBox())!.y);

    // The dare first, then the record. On a phone the CTA row is the ThumbBar's one button.
    if (vp.width >= 1280) {
      const [primary, record] = await page.locator("#top [data-hero-cta]").all();
      await expect(primary!).toHaveAccessibleName(ASK_CTA.label);
      await expect(primary!).toHaveAttribute("href", "/ask");
      await expect(record!).toHaveAccessibleName(RECORD_CTA.label);
      await expect(record!).toHaveAttribute("href", "#record");
      for (const cta of [primary!, record!]) expect(await bottom(cta)).toBeLessThanOrEqual(vp.height);
    } else {
      await expect(page.locator("[data-thumb-bar]").getByRole("link", { name: ASK_CTA.label })).toHaveAttribute("href", "/ask");
    }
    await expect(page.locator("#top + #record + #film")).toHaveCount(1);

    // The fork is named on /proof's replay tab and its Weighbook rows, never on the landing's first screen.
    expect(await forkWordsInFirstScreen(page)).toEqual([]);
    expect(errors).toEqual([]);
  });
}

/** The engine card, on /proof since the paper redesign (PLAN section 3). */
const ENGINE = "[data-proof-engine]";

for (const vp of VIEWPORTS) {
  test(`at ${vp.width}x${vp.height} /proof's engine card keeps the latest mainnet Decision and names the fork only on its replay tab`, async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await page.setViewportSize(vp);
    await routeLiveRpc(page, "weekend");
    await page.goto("/proof");
    await expect(vaultCard(page)).toHaveAttribute("data-vault-card", "recorded");
    expect(NEWEST.sender).toBe("agent");
    await expect(firstRowLink(page)).toHaveAttribute("href", basescanDecision(NEWEST.transactionHash));
    // Spec 2026-11-27 section 3: the tab says when the replay ran and what it was; the mainnet face is on.
    const tabs = page.locator(ENGINE).getByRole("tab");
    await expect(tabs).toHaveText(["Base mainnet", "Before mainnet (fork test)"]);
    await expect(tabs.first()).toHaveAttribute("aria-selected", "true");
    // Both tabs are 44 px targets (spec 2026-11-27, constraints). The check scrolls each to the middle of the screen,
    // so it runs last, without smooth scrolling.
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expectTapTargets(await tabs.all());
    expect(errors).toEqual([]);
  });
}

for (const vp of VIEWPORTS) {
  test(`at ${vp.width}x${vp.height} /proof's card shows the vault's latest Decision read from Base, with its own time`, async ({ page }) => {
    const errors = collectErrors(page);
    await page.setViewportSize(vp);
    await page.clock.setFixedTime(NOW_MS);
    await routeLiveRpc(page, "weekend");
    await routeVault(page);
    await page.goto("/proof");

    await expect(vaultCard(page)).toHaveAttribute("data-vault-card", "live");
    const card = vaultCard(page);
    // The card's newest Decision says its own time, so it never reads as a live line's "Right now" (spec 2026-11-27
    // section 1), and names its ticker the first time it appears (section 4).
    await expect(firstRowLink(page)).toHaveAttribute("href", basescanDecision(hash32(9)));
    await expect(card.locator("[data-latest-line]")).toHaveText("BUY NVDAc · $50.00");
    await expect(card.locator("[data-latest-kicker]")).toHaveText(`LATEST DECISION · ${AGE} ago`);
    // Its own date first, "Thu 26 Nov 22:07 ET", never only an age.
    await expect(card.locator("[data-latest-when]")).toHaveText(/^\w{3} \d{1,2} \w{3} \d{2}:\d{2} ET · block /);
    await expect(card.locator("[data-latest-when]")).not.toContainText("ago");
    await expect(card.locator("[data-ticker-gloss]")).toHaveText("NVDAc (NVIDIA, a B20 token on Base)");
    await expect(page.locator("[data-hero-note]")).toHaveCount(0);
    await expect(card.locator("[data-verdict]:not(svg)")).toContainText(REASON_LABEL[LONGEST]);
    await expect(card).not.toContainText("read from Base by your browser");
    const rows = card.getByRole("list", { name: "Recent decisions" }).getByRole("listitem");
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(1).getByRole("link")).toHaveAttribute("href", basescanDecision(NEWEST.transactionHash));
    await expect(card.locator("[data-verdict]:not(svg)")).toHaveAttribute("data-reason", LONGEST);
    await page.screenshot({ path: `test-results/screens/proof-engine-live-${vp.width}.png` });
    expect(errors).toEqual([]);
  });
}

for (const vp of VIEWPORTS) {
  test(`at ${vp.width}x${vp.height} a compute bill reads as a bill on /proof's neutral verdict plate, never as a trade or as Allowed`, async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await page.setViewportSize(vp);
    await page.clock.setFixedTime(NOW_MS);
    await routeLiveRpc(page, "weekend");
    await routeVault(page, billScenario);
    await page.goto("/proof");

    const card = vaultCard(page);
    await expect(card).toHaveAttribute("data-vault-card", "live");
    await expect(firstRowLink(page)).toHaveAttribute("href", basescanDecision(hash32(9)));
    await expect(card.locator("[data-latest-kicker]")).toHaveText(`LATEST DECISION · ${AGE} ago`);
    // A bill names no ticker to explain.
    await expect(card.locator("[data-ticker-gloss]")).toHaveCount(0);
    await expect(card.locator("[data-latest-line]")).toHaveText(BILL_LINE);
    const verdict = card.locator("[data-verdict]:not(svg)");
    await expect(verdict).toHaveAttribute("data-verdict", "bill");
    await expect(verdict).toContainText("Paid");
    // A neutral plate: white or near-white behind ink, never the accent or the ink of a verdict.
    const { bg, color } = await verdict.evaluate((el) => ({ bg: getComputedStyle(el).backgroundColor, color: getComputedStyle(el).color }));
    expect(bg).toBe("rgb(246, 247, 249)");
    expect(color).toBe("rgb(11, 13, 18)");
    const rows = card.getByRole("list", { name: "Recent decisions" }).getByRole("listitem");
    await expect(rows.first()).toHaveAttribute("data-decision", "bill");
    await expect(rows.first()).toContainText(BILL_LINE);
    await expect(page.locator(ENGINE)).not.toContainText("PAY_EXPENSE");
    await page.screenshot({ path: `test-results/screens/proof-bill-${vp.width}.png` });
    expect(errors).toEqual([]);
  });
}

/**
 * The gap between the last line of the last section (06 #ask's limits strip, PLAN PR 7) and the footer's first line,
 * its tagline, in px.
 */
function gapAboveFooter(page: Page) {
  return page.evaluate(() => {
    const sections = document.querySelectorAll("#main > section");
    const last = sections[sections.length - 1]!.lastElementChild!.previousElementSibling!.lastElementChild!;
    const tagline = document.querySelector("footer .lf-tag")!;
    return tagline.getBoundingClientRect().top - last.getBoundingClientRect().bottom;
  });
}

for (const vp of VIEWPORTS) {
  test(`at ${vp.width}x${vp.height} no empty band opens above the footer`, async ({ page }) => {
    await page.setViewportSize(vp);
    await page.goto("/");
    await page.locator("footer").scrollIntoViewIfNeeded();
    // Spec 2026-11-27 section 4: the last section ends on the footer's own padding, not on a section's full one too.
    const gap = await gapAboveFooter(page);
    expect(gap).toBeGreaterThan(0);
    expect(gap).toBeLessThan(160);
  });
}

for (const vp of VIEWPORTS) {
  test(`at ${vp.width}x${vp.height} Claude's reason shows once, in How it works`, async ({ page }) => {
    await page.setViewportSize(vp);
    await page.goto("/");
    // Since the paper redesign (PLAN section 3) the hero holds no copy of it: How it works shows it at every width, as
    // the words of its yes, Decision 4, which the toggle's second pick shows (PLAN PR 5).
    await expect(page.locator("#top [data-hero-reason]")).toHaveCount(0);
    await expect(page.locator("[data-hero-reason]")).toHaveCount(1);
    await expect(page.locator("#how [data-hero-reason]")).toBeHidden();
    await page.locator("#how label.hw-opt").nth(1).click();
    await expect(page.locator("#how [data-hero-reason]")).toBeVisible();
    if (vp.width >= 640) return;
    // A phone reader reaches how it weighs soon (the problem cards stood here until PLAN PR 7 took them to /gap-index):
    // everything above it but the record and the looks keeps HERO_MAX_PHONE, and those two keep their own bounds, each
    // measured once the fonts are in.
    await page.evaluate(() => document.fonts.ready);
    const problem = page.locator("#how h2");
    const problemTop = await problem.evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
    const record = (await page.locator("#record").boundingBox())!.height;
    const looks = (await page.locator("#looks").boundingBox())!.height;
    expect(problemTop - record - looks).toBeLessThanOrEqual(HERO_MAX_PHONE);
    expect(looks).toBeLessThanOrEqual(LOOKS_MAX_PHONE);
    expect(record).toBeLessThanOrEqual(RECORD_MAX_PHONE);
    const { violations } = await new AxeBuilder({ page }).include("#how [data-hero-reason]").analyze();
    expect(violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.map((n) => n.target.join(" ")) }))).toEqual([]);
  });
}

/**
 * Every visible run of text in the first screen with its computed font size, and where it sits: the H1, a verdict
 * (the stage's "No.", the live strip's verdict line, a verdict plate), or the strip's block number.
 */
function firstScreenSizes(page: Page) {
  return page.evaluate(() => {
    const runs: { px: number; text: string; in: "h1" | "verdict" | "block" | "other" }[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const text = (n.textContent ?? "").trim();
      const el = n.parentElement;
      if (text === "" || !el || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      const r = range.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || r.bottom <= 0 || r.top >= window.innerHeight || r.right <= 0 || r.left >= window.innerWidth) continue;
      const where = el.closest("h1") ? "h1" : el.closest("[data-verdict-line], [data-verdict], .verdict") ? "verdict" : el.closest(".readout-figure") ? "block" : "other";
      runs.push({ px: Number.parseFloat(getComputedStyle(el).fontSize), text, in: where });
    }
    return runs;
  });
}

// PLAN PR 2 (landing-mainnet.spec 486-525): the largest text in the landing's first screen after the H1 is still a
// verdict, now the stage's "No."; the strip's clauses moved with the strip to /now.
for (const vp of VIEWPORTS) {
  test(`at ${vp.width}x${vp.height} the largest text in the landing's first screen after the H1 is the stage's verdict`, async ({ page }) => {
    await page.setViewportSize(vp);
    await page.goto("/");
    await page.evaluate(() => document.fonts.ready);
    const runs = (await firstScreenSizes(page)).filter((r) => r.in !== "h1");
    const largest = Math.max(...runs.map((r) => r.px));
    const top = runs.filter((r) => r.px === largest);
    expect(top.map((r) => r.text)).toEqual(["No."]);
    expect(top.filter((r) => r.in !== "verdict"), `the ${largest} px text`).toEqual([]);
  });
}

/**
 * In-session readings whose headline names a reason for each refused token (kind "mixed"), the strip's longest: the
 * first basket token's feed older than maxStalenessSec; and, as in e2e/instrument-states.spec.ts, each token refused
 * for its own reason (FEED_STALE, MULTIPLIER_COOLDOWN, PREMIUM_TOO_HIGH).
 */
function sessionReading(refuse: "one" | "three"): Scenario {
  const [stale, cooling, premium] = FACTS.basket.value;
  const { maxPremiumBps, maxStalenessSec, twapWindowSec } = FACTS.mandate.value;
  let r = fixtureResults(SESSION_TS);
  for (const symbol of FACTS.basket.value) {
    const twap = twapOf(r, symbol, twapWindowSec);
    const answer = refuse === "three" && symbol === premium ? (twap * 10_000n) / BigInt(10_000 + 2 * maxPremiumBps + 100) : twap;
    r = withFeed(r, symbol, answer, symbol === stale ? SESSION_TS - maxStalenessSec - 600 : SESSION_TS - 10);
  }
  if (refuse === "three") {
    // effectiveAt: the third of each token's five calls, after the block number and the timestamp.
    const i = NAV_TOKENS.findIndex((t) => t.symbol === cooling);
    r[2 + i * 5 + 2] = { success: true, returnData: `0x${word(BigInt(SESSION_TS + 3600))}` };
  }
  return { results: r, open: true };
}

const READINGS = [
  { name: "the weekend's refusal", clock: WEEKEND_TS + 5, scenario: (): Scenario => "weekend", kind: "refuse-all" },
  { name: "one stale feed", clock: SESSION_TS + 5, scenario: () => sessionReading("one"), kind: "mixed" },
  { name: "three refusals", clock: SESSION_TS + 5, scenario: () => sessionReading("three"), kind: "mixed" },
] as const;

for (const vp of VIEWPORTS) for (const reading of READINGS) {
  test(`at ${vp.width}x${vp.height} with ${reading.name}, /now's strip sets its verdict above and larger than the block number`, async ({ page }) => {
    await page.setViewportSize(vp);
    await page.clock.install({ time: reading.clock * 1000 });
    await routeLiveRpc(page, reading.scenario());
    await page.goto("/now");
    const strip = page.locator("[data-now-weigh] [data-live-strip]");
    await expect(strip).toHaveAttribute("data-live-strip", "live");
    const line = strip.locator("[data-verdict-line]");
    await expect(line).toHaveAttribute("data-verdict-line", reading.kind);
    await page.evaluate(() => document.fonts.ready);
    // A mixed line keeps its reasons at the strip's 13 px; its verb, Refused, is set at the verdict size.
    const verdict = reading.kind === "mixed" ? line.locator("[data-verdict-word]") : line;
    const block = strip.locator(".readout-figure");
    const size = (l: Locator) => l.evaluate((el) => Number.parseFloat(getComputedStyle(el).fontSize));
    expect(await size(verdict)).toBeGreaterThan(await size(block));
    expect((await line.boundingBox())!.y).toBeLessThan((await block.boundingBox())!.y);
    const shot = reading.kind === "refuse-all" ? "" : `-${reading.name.replaceAll(" ", "-")}`;
    await page.screenshot({ path: `test-results/screens/now-verdict-first${shot}-${vp.width}.png` });
  });
}

test("when Base does not answer, /proof's card shows the recorded Decisions", async ({ page }) => {
  const errors: { text: string; url: string }[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push({ text: m.text(), url: m.location().url });
  });
  page.on("pageerror", (e) => errors.push({ text: e.message, url: "" }));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.setFixedTime(NOW_MS);
  await routeLiveRpc(page, "down");
  await page.goto("/proof");

  const card = vaultCard(page);
  await expect(card).toHaveAttribute("data-vault-card", "recorded", { timeout: 20_000 });
  await expect(firstRowLink(page)).toHaveAttribute("href", basescanDecision(NEWEST.transactionHash));
  await expect(card).toContainText("recorded · could not read Base");
  const rows = card.getByRole("list", { name: "Recent decisions" }).getByRole("listitem");
  // The card lists the three newest of them.
  await expect(rows).toHaveCount(Math.min(RECORDED.length, 3));
  for (const [i, r] of RECORDED.slice(0, 3).entries()) await expect(rows.nth(i).getByRole("link")).toHaveAttribute("href", basescanDecision(r.transactionHash));

  // The only errors are the 503s of the hosts that did not answer.
  const originOf = (url: string) => (URL.canParse(url) ? new URL(url).origin : "");
  expect(errors.filter((e) => !(LIVE_RPCS.includes(originOf(e.url)) && /status of 503\b/.test(e.text)))).toEqual([]);
});

// The landing's first paint is its final layout while the vault's read lands or fails (CLS 0): the read's age sits on
// the card kicker's one line, the footnote keeps room for every state's words, a phone's ledger link has a row of its
// own, and the bar's age stands out of its centred row. Before that, at 5 h 37 min, the age wrapped the card's
// when-line at 1440 (CLS 0.020), the bar's age re-centred its row at 768 (0.0021) and a failed read grew the
// footnote at 1440 (0.0096). Geist first, from a page that reads nothing (the site's 404), as
// e2e/ledger-first-paint.spec.ts does: this is about Base's answers landing, not the face. The strip reads a live
// weekend at the clock; the vault reads as this build records it (e2e/recorded-chain.ts), or each read of it fails.
const LATEST_RECORDED = Math.max(...MAINNET_DECISIONS.value.map((d) => d.blockTime));
const ARRIVAL_AT = LATEST_RECORDED + 5 * 3600 + 37 * 60;
for (const [width, height] of [
  [360, 780],
  [390, 844],
  [768, 1024],
  [1440, 900],
] as const) {
  for (const read of ["live", "recorded"] as const) {
    test(`at ${width}x${height} nothing on the landing moves when the vault's read ${read === "live" ? "lands" : "fails"} (CLS 0)`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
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
      await page.clock.install({ time: ARRIVAL_AT * 1000 });
      await routeLiveRpc(page, { results: fixtureResults(ARRIVAL_AT - 4), open: false, preview: "MARKET_CLOSED" });
      let failed = 0;
      if (read === "live") await routeVault(page, recordedScenario());
      else
        await page.route(
          (url) => RPC_HOSTS.includes(url.host),
          async (route) => {
            const body = route.request().method() === "POST" ? (route.request().postDataJSON() as { method?: string } | unknown[] | null) : null;
            if (Array.isArray(body) || (body as { method?: string } | null)?.method === "eth_getLogs") {
              failed += 1;
              return route.fulfill({ status: 503, body: "unavailable" });
            }
            return route.fallback();
          },
        );
      await page.goto("/");
      // Since the paper redesign the landing reads nothing from the vault: its first screen stopped in PLAN PR 2, and
      // the rulebook's cap line, its last reader, left for /docs/concepts/mandate in PR 5. So whether Base answers or
      // fails, no read of the vault's logs is even asked for, and nothing has to wait for one.
      await page.waitForLoadState("networkidle");
      expect(failed).toBe(0);
      // Every animation that ends has ended, then two frames.
      await page.evaluate(() =>
        Promise.all(
          document
            .getAnimations()
            .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
            .map((a) => a.finished.catch(() => undefined)),
        ),
      );
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      expect(await page.evaluate(() => (window as unknown as { shifts: unknown[] }).shifts)).toEqual([]);
    });
  }
}

// The pages, as the bar lists them too; the owner's switch, content/ask-open.ts, adds Ask and Proof after Ledger
// (e2e/nav.spec.ts checks the nav at each width).
const MENU = [
  ["Now", "/now"],
  ["Gap Index", "/gap-index"],
  ["Ledger", "/ledger"],
  ...(ASK_OPEN ? [["Ask", "/ask"], ["Proof", "/proof"]] : []),
  ["Docs", SITE.docsUrl],
] as const;
const MENU_NAMES = MENU.map(([name]) => name);

test(`at 390 px the Menu lists ${MENU_NAMES.slice(0, -1).join(", ")} and Docs, and opens the Gap Index`, async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await routeLiveRpc(page, "weekend");
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Main" });
  // The bar's links are display: none below 800 px, and the menu's while it is closed.
  await expect(nav.getByRole("link", { name: "Gap Index" })).toBeHidden();
  const pages = nav.getByRole("list", { name: "Pages" });
  await expect(pages).toBeHidden();
  await nav.locator("[data-phone-menu] > summary").click();
  await expect(pages).toBeVisible();
  const links = pages.getByRole("link");
  await expect(links).toHaveText(MENU_NAMES);
  expect(await links.evaluateAll((els) => els.map((el) => el.getAttribute("href")))).toEqual(MENU.map(([, href]) => href));
  await pages.getByRole("link", { name: "Gap Index" }).click();
  await expect(page).toHaveURL(/\/gap-index$/);
});

test("at 1440 px the Menu gives way to the pages, and the footer links the Gap Index", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await routeLiveRpc(page, "weekend");
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Main" });
  await expect(nav.locator("[data-phone-menu] > summary")).toBeHidden();
  const bar = nav.getByRole("link");
  await expect(bar).toHaveText(["maat", ...MENU_NAMES, "View on GitHub ↗"]);
  expect(await bar.evaluateAll((els) => els.slice(1, -1).map((el) => el.getAttribute("href")))).toEqual(MENU.map(([, href]) => href));
  // The problem cards, which linked it by its latest edition, are on /gap-index since PLAN PR 7.
  const gap = page.locator("footer").getByRole("link", { name: "Gap Index", exact: true });
  await expect(gap).toBeVisible();
  await expect(gap).toHaveAttribute("href", "/gap-index");
});

// The rulebook's cap line (components/docs/RulebookCap.tsx), on /docs/concepts/mandate#rulebook since the paper
// redesign (PLAN PR 5), on a production build: the committed keyless read, "recorded", while Base does not answer; then
// the live vault's cap once the page's one read of the vault lands, "live", on a second load, at the same height, so
// the plate's words move nothing. The card is below the docs page's first screen, so its height is held here. The cap
// is test/fixtures/decision-txs.json's. At 360 the line is just too narrow for "recorded" beside the cap but wide
// enough for "live", so the plate keeps the longer word's width (RulebookCap.tsx) or the line would lose a row when
// the read lands.
for (const vp of [
  { width: 360, height: 780 },
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]) {
  test(`at ${vp.width}x${vp.height} the rulebook's cap line reads the live vault's cap, recorded until then, and keeps its height`, async ({
    page,
  }) => {
    await page.setViewportSize(vp);
    await page.clock.setFixedTime(NOW_MS);
    const rpc = await routeLiveRpc(page, "down");
    await page.goto("/docs/concepts/mandate");
    await page.waitForLoadState("networkidle");
    const row = page.locator("#rulebook-card [data-rules] > li").filter({ has: page.locator("[data-weight-source]") });
    const plate = row.locator("[data-weight-source]");
    await expect(row).toHaveCount(1);
    await expect(plate).toHaveText("recorded");
    await expect(row.locator("[data-weight-value]")).toHaveText(bpsText(txs.caps.after));
    const recorded = (await row.boundingBox())!.height;

    // The page has no Read again of its own: the same page, loaded again with Base answering.
    rpc.set("weekend");
    await routeVault(page, recordedScenario());
    await page.reload();
    await expect(plate).toHaveText("live", { timeout: 60_000 });
    await expect(plate).toHaveAttribute("data-plate", "live");
    await expect(row.locator("[data-weight-value]")).toHaveText(bpsText(txs.caps.after));
    expect((await row.boundingBox())!.height).toBe(recorded);
    await expect(page.locator("#rulebook-card [data-record-band]")).toContainText(`went from ${txs.caps.before / 100}% to ${txs.caps.after / 100}% that way`);
  });
}
