import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { RECORDED_CALLDATA } from "../content/recorded-calldata";
import { WEIGHBOOK_LINKS } from "../content/weighbook";

// The Weighbook (components/sections/Weighbook.tsx, plan "First glance" of 2026-12-02, PR C), on /proof since the paper
// redesign (PLAN PR 2): what its first screen holds and its links.
const OUT = fileURLToPath(new URL("../out/", import.meta.url));

const bottom = (l: Locator) => l.evaluate((el) => el.getBoundingClientRect().bottom);
const proofBook = (page: Page) => page.locator("main [data-weighbook]");
const proofRow = (page: Page, id: string) => proofBook(page).locator(`[data-wb-row="${id}"]`);

// The Weighbook's first-screen pins live on /proof since the Night Hall's amendment 1 (ruling A3, section 11): the
// landing's first screen holds the finding (e2e/instrument.spec.ts), and /proof still leads with the Weighbook under its
// H1. Row 2 prints one sender split at every width, the wide one.
test("on /proof at 390x844 the first screen holds the H1, the Weighbook's rounds with their line, and row 2's counts, split and lamp", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/proof");
  const parts: [string, Locator][] = [
    ["H1", page.getByRole("heading", { level: 1 })],
    ["Weighbook header", proofBook(page).locator(".wb-head")],
    ["row 1", proofRow(page, "rounds")],
    ["rounds line", proofRow(page, "rounds").locator("[data-rounds-line]")],
    ["row 2 counts", proofRow(page, "decisions").locator(".wb-big").first()],
    ["row 2 split", proofRow(page, "decisions").locator("[data-wb-senders]")],
    ["row 2 lamp", proofRow(page, "decisions").locator("[data-wb-lamp]")],
  ];
  for (const [name, l] of parts) expect.soft(await bottom(l), name).toBeLessThanOrEqual(844);
  await expect(proofRow(page, "decisions").locator("[data-wb-split]")).toHaveCount(0);
  // No label is cut: the fork rows' plates are whole, and nothing scrolls sideways.
  for (const id of ["red-team", "fuzz"]) {
    const plate = proofRow(page, id).locator("[data-wb-plate]");
    expect(await plate.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});

test("on /proof at 1440x900 all four rows are in the first screen, under the H1", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/proof");
  await expect(proofBook(page).locator("[data-wb-row]")).toHaveCount(4);
  for (const id of ["rounds", "decisions", "red-team", "fuzz"]) expect.soft(await bottom(proofRow(page, id)), id).toBeLessThanOrEqual(900);
});

// The landing held a second Weighbook, in the hero's second row, until the paper redesign (PLAN PR 2): the hero is one
// stage now, and the landing holds none (e2e/instrument.spec.ts), so its layout pins went with it.

// Row 2's lamp, the Weighbook's stillness while Base is read (CLS 0) and its axe pass in both colour schemes were the
// landing's lamp, which read the landing's vault read. On /proof the lamp reads the page's own count of the vault's
// Decision logs, and e2e/proof.spec.ts ("/proof's first screen: the Weighbook under the H1") holds all three there.

test("every Weighbook link opens a page the export holds", () => {
  const html = readFileSync(`${OUT}proof.html`, "utf8");
  const block = html.slice(html.indexOf("data-weighbook"));
  for (const href of Object.values(WEIGHBOOK_LINKS)) {
    expect(href).not.toBeNull();
    expect(block, href!).toContain(`href="${href}"`);
    expect(existsSync(`${OUT}${href!.slice(1)}.html`) || existsSync(`${OUT}${href!.slice(1)}/index.html`), href!).toBe(true);
  }
});

test("the landing's scripts carry none of the recorded calldata the Weighbook counts from", () => {
  const html = readFileSync(`${OUT}index.html`, "utf8");
  // Each maat:v1 blob as its calldata carries it, in hex: the bytes only that calldata holds.
  const BLOB = "6d6161743a76313a"; // "maat:v1:"
  const markers = Object.values(RECORDED_CALLDATA)
    .filter((tx) => tx.input.includes(BLOB))
    .map((tx) => tx.input.slice(tx.input.indexOf(BLOB), tx.input.indexOf(BLOB) + 96));
  expect(markers.length).toBeGreaterThan(0);
  const scripts = [...html.matchAll(/<script\b[^>]*\ssrc="(\/_next\/[^"?#]+\.js)"/g)].map((m) => readFileSync(`${OUT}${m[1]!.slice(1)}`, "utf8"));
  for (const m of markers) {
    for (const js of scripts) expect(js.includes(m)).toBe(false);
    expect(html.includes(m)).toBe(false);
  }
});
