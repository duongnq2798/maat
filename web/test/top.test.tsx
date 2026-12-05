import { readFileSync } from "node:fs";
import { cleanup, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import Page from "@/app/(site)/page";
import { AnnouncementBar } from "@/components/sections/AnnouncementBar";
import { Hero } from "@/components/sections/Hero";
import { Nav } from "@/components/sections/Nav";
import { ASK_OPEN } from "@/content/ask-open";
import { ASK_CTA, HERO_AUDIENCE, HERO_DEFINITION, HERO_SUB } from "@/content/hero";
import { SITE } from "@/lib/site";

/** The bar's [short, long] phrases: CSS shows the short one below sm and the long one from sm. */
const BAR_PHRASES = [
  ["Live on Base", "Live on Base mainnet"],
  ["Unaudited", "Unaudited · small treasury on purpose"],
  ["Follow →", "Follow the build"],
] as const;

describe("announcement bar", () => {
  it("says the vault is live on Base mainnet, unaudited and small on purpose, and names no fork run", () => {
    const { container } = render(<AnnouncementBar />);
    expect(screen.getByText("Live on Base mainnet")).toBeInTheDocument();
    // Spec 2026-11-27 section 4: a small treasury reads as a choice, not as a dormant project.
    expect(screen.getByText("Unaudited · small treasury on purpose")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Follow the build" })).toHaveAttribute("href", "https://x.com/maatonbase");
    // The age of the last Decision shows only once a live read has landed; none runs here.
    expect(container.querySelector("[data-vault-bar]")).toBeNull();
    expect(container.textContent).not.toMatch(/fork/i);
    // The lexicon (docs/brand/lexicon.md): the site never calls the vault safe.
    expect(container.textContent).not.toMatch(/safe/i);
  });

  // Redesign "One balance", H4: the bar's dot means "deployed", not a reading, so it does not pulse. Only the strip's
  // LIVE dot pulses, and only while its reading is fresh (test/instrument-chassis-palette.test.tsx).
  it("draws a still dot: the vault is deployed, which no reading changes", () => {
    const { container } = render(<AnnouncementBar />);
    const dot = container.querySelector('[data-announcement-bar] [aria-hidden="true"].rounded-full')!;
    expect(dot.className).toBe("size-[7px] rounded-full bg-accent");
    expect(container.querySelector(".anim-live")).toBeNull();
  });

  it("holds a short phone line and the long line in the HTML, and lets CSS pick one, with no JavaScript", () => {
    // PR #123 review, finding 37: the long line took three rows at 360 px.
    const { container } = render(<AnnouncementBar />);
    const bar = container.querySelector<HTMLElement>("[data-announcement-bar]")!;
    for (const [short, long] of BAR_PHRASES) {
      expect(within(bar).getByText(short).className, short).toBe("sm:hidden");
      expect(within(bar).getByText(long).className, long).toBe("max-sm:hidden");
    }
    // The separators show on the phone line only, and a screen reader skips them.
    const dots = [...bar.querySelectorAll<HTMLElement>('[aria-hidden="true"]')].filter((el) => el.textContent === "·");
    expect(dots).toHaveLength(2);
    for (const dot of dots) expect(dot.className).toBe("sm:hidden");
    // The phone line as a phone shows it: every element hidden below sm left out.
    const phoneText = (el: Element): string =>
      el.classList.contains("max-sm:hidden")
        ? ""
        : [...el.childNodes].map((n) => (n instanceof Element ? phoneText(n) : (n.textContent ?? ""))).join("");
    const phone = [...bar.firstElementChild!.children].map(phoneText).filter((t) => t !== "");
    expect(phone).toEqual(["Live on Base", "·", "Unaudited", "·", "Follow →"]);
    // At most 36 characters, so it fits one line at 360 px (premium-product-ui section 2.4).
    expect(phone.join(" ").length).toBeLessThanOrEqual(36);
  });

  it("keeps one link to the build, named the same at every width, with a 44 px tap target", () => {
    render(<AnnouncementBar />);
    expect(screen.getAllByRole("link")).toHaveLength(1);
    const link = screen.getByRole("link");
    expect(link).toHaveAttribute("href", SITE.xUrl);
    // Its name is the long label even where it shows "Follow →", which the name contains (WCAG 2.5.3).
    expect(link).toHaveAccessibleName("Follow the build");
    expect(link.className.split(" ")).toContain("tap");
  });
});

/**
 * The nav's links outside the phone menu, the menu's Pages list, and the menu's foot (the repository, since spec
 * 2026-11-28 section 3), as [text, href].
 */
function navLinks() {
  const nav = screen.getByRole("navigation", { name: "Main" });
  const menu = nav.querySelector<HTMLElement>("[data-phone-menu]")!;
  const list = within(menu).getByRole("list", { name: "Pages" });
  const pair = (a: HTMLElement) => [a.textContent, a.getAttribute("href")];
  const all = within(nav).getAllByRole("link");
  return {
    bar: all.filter((a) => !menu.contains(a)).map(pair),
    menu: within(list).getAllByRole("link").map(pair),
    foot: within(menu).getAllByRole("link").filter((a) => !list.contains(a)).map(pair),
    all,
  };
}

// Pages first (spec 2026-11-23 section 2, decision 3): the bar and the phone menu list the same pages, and the landing's
// section links are not in the nav.
const PAGES = [
  ["Now", "/now"],
  ["Gap Index", "/gap-index"],
  ["Ledger", "/ledger"],
  ["Docs", SITE.docsUrl],
];
const ASK_PAGES = [
  ["Ask", "/ask"],
  ["Proof", "/proof"],
];

describe("nav", () => {
  it("puts the pages first, the same in the bar and in the phone menu, and links no section of the landing", () => {
    render(<Nav askOpen={false} />);
    const nav = screen.getByRole("navigation", { name: "Main" });
    const menu = nav.querySelector<HTMLElement>("[data-phone-menu]")!;
    const { bar, menu: pages, foot, all } = navLinks();
    expect(bar).toEqual([["maat", "#top"], ...PAGES, ["View on GitHub ↗", SITE.repoUrl]]);
    // Spec 2026-11-28 section 3: the pill shows from 800 px only, and the phone menu ends on the same link, under the
    // pages, so a phone's bar holds the wordmark and Menu alone.
    const pill = all.find((a) => a.classList.contains("pill-dark"))!;
    expect(pill.className.split(" ")).toContain("max-[800px]:hidden");
    expect(foot).toEqual([["View on GitHub ↗", SITE.repoUrl]]);
    expect(within(nav).getByRole("link", { name: "Maat home" })).toBeInTheDocument();
    expect(nav.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    expect(all.map((a) => a.getAttribute("href")).filter((h) => h?.startsWith("#") || h?.startsWith("/#"))).toEqual(["#top"]);

    // A <details>, so it opens without JavaScript; shown below 800 px, where the links above are hidden.
    expect(menu.tagName).toBe("DETAILS");
    expect(menu.querySelector("summary")).toHaveTextContent("Menu");
    expect(menu.className.split(" ")).toContain("min-[800px]:hidden");
    expect(within(menu).getByRole("list", { name: "Pages" })).toBeInTheDocument();
    expect(pages).toEqual(PAGES);
    const navlinks = all.filter((a) => a.classList.contains("navlink") && !a.closest("[data-phone-menu]"));
    expect(navlinks.map((a) => a.textContent)).toEqual(PAGES.map(([label]) => label));
    for (const a of navlinks) expect(a.className).toBe("navlink max-[800px]:hidden");
  });

  // On the landing the bar sits in the hero's 1568 px frame, so the mark lines up with the H1 at every width (review of
  // PR #246: in the 1240 px wrap it sat 68 px in from the H1 at 1440 and 132 px at 1920). Other pages keep the wrap their
  // own content uses.
  it("shares the hero's frame on the landing and the page wrap everywhere else", () => {
    const bar = () => screen.getByRole("navigation", { name: "Main" });
    render(<Nav askOpen={false} />);
    expect(bar().classList.contains("frame")).toBe(true);
    expect(bar().classList.contains("wrap")).toBe(false);
    cleanup();
    render(<Nav onLanding={false} askOpen={false} />);
    expect(bar().classList.contains("wrap")).toBe(true);
    expect(bar().classList.contains("frame")).toBe(false);
  });

  it("points its home link at the landing from any other page, and every page link as it is", () => {
    render(<Nav onLanding={false} askOpen={false} />);
    const hrefs = navLinks().all.map((a) => a.getAttribute("href"));
    expect(hrefs).toEqual(["/", ...PAGES.map(([, href]) => href), ...PAGES.map(([, href]) => href), SITE.repoUrl, SITE.repoUrl]);
  });

  // The owner's switch, content/ask-open.ts, opens /ask; the same deploy adds Ask and Proof to the bar and the menu.
  it("adds Ask and Proof after Ledger, in the bar and in the phone menu, when the owner's switch is on", () => {
    render(<Nav askOpen />);
    const { bar, menu, foot, all } = navLinks();
    const pages = [...PAGES.slice(0, -1), ...ASK_PAGES, ...PAGES.slice(-1)];
    expect(bar).toEqual([["maat", "#top"], ...pages, ["View on GitHub ↗", SITE.repoUrl]]);
    expect(menu).toEqual(pages);
    expect(foot).toEqual([["View on GitHub ↗", SITE.repoUrl]]);
    // In the bar they give way to the Menu below 800 px, as the other pages do.
    const navlinks = all.filter((a) => a.classList.contains("navlink") && !a.closest("[data-phone-menu]"));
    expect(navlinks.map((a) => a.textContent)).toEqual(["Now", "Gap Index", "Ledger", "Ask", "Proof", "Docs"]);
    for (const a of navlinks) expect(a.className).toBe("navlink max-[800px]:hidden");
  });

  it("links /ask and /proof as they are from any other page, and by default follows the owner's switch", () => {
    render(<Nav onLanding={false} askOpen />);
    const hrefs = navLinks().all.map((a) => a.getAttribute("href"));
    expect(hrefs.filter((h) => h === "/ask" || h === "/proof")).toEqual(["/ask", "/proof", "/ask", "/proof"]);
    cleanup();

    for (const onLanding of [true, false]) {
      render(<Nav onLanding={onLanding} />);
      const linked = navLinks().all.some((a) => ["/ask", "/proof"].includes(a.getAttribute("href") ?? ""));
      expect(linked, `onLanding=${onLanding}`).toBe(ASK_OPEN);
      cleanup();
    }
  });
});

describe("hero", () => {
  it("states the pitch, the plain subline, the dare and the record, with one focal point and no live reading", () => {
    render(<Hero />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("The AI agent that knows when not to trade.");
    // Spec 2026-11-27 section 1, word for word, kept for /docs (PLAN section 3): the first screen no longer prints it.
    expect(HERO_DEFINITION).toBe(
      "Maat is a vault on Base. Maat's agent proposes trades in tokenized US stocks; the vault checks each one against public rules and records yes or no onchain.",
    );
    expect(screen.queryByText(HERO_DEFINITION)).toBeNull();
    // Cold read of 2026-11-28, gap 1, word for word: who Maat is for. The fine print says it in short on the first screen.
    expect(HERO_AUDIENCE).toEqual({
      before: "For ",
      link: "agent builders",
      // The builders' section is the docs' agent checklist's since PLAN PR 7.
      href: "/docs/concepts/agent-checklist#ask-the-vault-before-you-trade",
      after: ", not investors: only the owner can fund the vault.",
    });
    expect(screen.getByText(SITE.footerLine, { exact: false })).toHaveAttribute("data-fine");
    expect(document.querySelector("[data-hero-sub]")).toHaveTextContent(HERO_SUB);
    // The paper redesign (PLAN section 3): the Weighbook, the engine card and the live strip left the first screen.
    expect(document.querySelector("#top [data-weighbook]")).toBeNull();
    expect(document.querySelector("#top [data-hero-card]")).toBeNull();
    expect(document.querySelector("#top [data-live-strip]")).toBeNull();
    expect(screen.queryByRole("tab")).toBeNull();
    expect(screen.queryByRole("list", { name: "How a trade is weighed" })).toBeNull();
    // The site's description is the page's meta description, no longer a line in the hero.
    expect(screen.queryByText(SITE.description)).toBeNull();
    expect(screen.queryByText("CHECKS PER TRADE")).toBeNull();
    // The dare first, in /ask's own words, then the record under the hero.
    const ctas = [...document.querySelectorAll<HTMLAnchorElement>("[data-hero-cta]")].map((a) => [a.textContent, a.getAttribute("href")]);
    expect(ctas).toEqual([
      [`${ASK_CTA.label} →`, "/ask"],
      ["See the record ↓", "#record"],
    ]);
    // The stage's mono line opens the Decision it weighs.
    expect(screen.getByRole("link", { name: "№ 3 · Thu 26 Nov, 9:14 pm New York · proposed by Claude" })).toHaveAttribute(
      "href",
      "/ledger/3",
    );
    expect(document.getElementById("top")).not.toBeNull();
  });

  it("says only the owner can fund the vault because the vault's code holds it: fund and withdraw are onlyOwner, and no deposit", () => {
    // Vitest runs in web/.
    const vault = readFileSync("../contracts/src/MandateVault.sol", "utf8");
    expect(vault).toMatch(/function fund\(uint256 amount\) external onlyOwner/);
    expect(vault).toMatch(/function withdraw\(address token, uint256 amount\) external onlyOwner/);
    expect(vault).not.toMatch(/function (?:deposit|mint|redeem)\b/);
  });
});

describe("built on", () => {
  // The stack closed the landing's treasury loop until the paper redesign (PLAN section 3, PR 4): the loop's heading
  // folded into 01 #record, and the stack's home is /docs, where "How each integration was exercised" on the Base
  // addresses page already names each one with the code that calls it and the test that exercised it. The loop's steps
  // and its lending line are /docs/concepts/treasury-loop's.
  const STACK = ["Base", "B20 stocks", "Chainlink", "Aerodrome", "Aave V4", "Coinbase CDP", "Claude"] as const;
  /** How each name of the stack heads its row of that table. */
  const ROW: Readonly<Record<(typeof STACK)[number], RegExp>> = {
    Base: /^title: Base addresses$/m,
    "B20 stocks": /^\| \[B20\]\([^)]+\) stocks \|/m,
    Chainlink: /^\| \[Chainlink equity feeds\]/m,
    Aerodrome: /^\| \[Aerodrome Slipstream\]/m,
    "Aave V4": /^\| \[Aave V4\]/m,
    "Coinbase CDP": /^\| \[CDP Server Wallet\]/m,
    Claude: /^\| Claude API \|/m,
  };

  it("names every part of the stack on /docs, each with its code and test, and no longer on /", () => {
    const docs = readFileSync("content/docs/reference/base-addresses.mdx", "utf8").split("\r\n").join("\n");
    const table = docs.slice(docs.indexOf("\n## How each integration was exercised\n"));
    expect(table.length).toBeLessThan(docs.length);
    for (const name of STACK) expect(name === "Base" ? docs : table, name).toMatch(ROW[name]);
    // Lending is built and fork-tested, and the agent's credit actions are off by default, as the loop's line said.
    expect(readFileSync("content/docs/concepts/treasury-loop.mdx", "utf8")).toContain("Credit actions are off by default.");
    expect(readFileSync("../agent/src/policy.ts", "utf8")).toContain("creditActions: false");
    render(<Page />);
    expect(screen.queryByRole("list", { name: "Built on" })).toBeNull();
    expect(document.querySelector("section[aria-labelledby=loop-title]")).toBeNull();
  });
});
