import { describe, expect, it, vi } from "vitest";
import sitemap from "@/app/sitemap";
import { ASK_OPEN } from "@/content/ask-open";
import { DECISION_PAGES } from "@/content/decision-pages";
import { MAINNET_DECISIONS } from "@/content/recorded-decisions";
import { PUBLISHED } from "@/content/gap-index";
import { siteUrl } from "@/lib/site";

// The docs pages come from the generated fumadocs source; one stand-in page is enough to place them after /gap-index.
vi.mock("@/lib/docs-source", () => ({
  pagesInSidebarOrder: () => [{ url: "/docs/overview", data: { lastReviewed: "2026-11-20" } }],
}));

describe("the sitemap", () => {
  const entries = sitemap();
  const base = siteUrl();

  it("lists Right now on Base after the landing and the ledger, as a page that changes on every visit", () => {
    const now = entries.find((e) => e.url === new URL("/now", base).href);
    expect(now).toBeDefined();
    expect(now?.priority).toBe(0.8);
    expect(now?.changeFrequency).toBe("always");
    expect(now?.lastModified).toBeInstanceOf(Date);
    expect(entries.map((e) => e.url)).toEqual([
      base.href,
      new URL("/ledger", base).href,
      ...DECISION_PAGES.map((p) => new URL(`/ledger/${p.n}`, base).href),
      new URL("/now", base).href,
      new URL("/gap-index", base).href,
      new URL("/try", base).href,
      new URL("/proof", base).href,
      ...(ASK_OPEN ? [new URL("/ask", base).href] : []),
      new URL("/docs/overview", base).href,
    ]);
  });

  it("lists /try, the simulator's own page since the paper redesign (PLAN PR 7)", () => {
    const sim = entries.filter((e) => new URL(e.url).pathname === "/try");
    expect(sim).toHaveLength(1);
    expect(sim[0]?.changeFrequency).toBe("monthly");
  });

  it("lists /proof, a public page whose counts are read from the inbox's logs on every visit", () => {
    const proof = entries.filter((e) => new URL(e.url).pathname === "/proof");
    expect(proof).toHaveLength(1);
    expect(proof[0]?.changeFrequency).toBe("daily");
    expect(proof[0]?.lastModified).toBeInstanceOf(Date);
  });

  it("lists /ask after /proof once the owner's switch opens it, and not before", () => {
    const ask = entries.filter((e) => new URL(e.url).pathname === "/ask");
    expect(ask).toHaveLength(ASK_OPEN ? 1 : 0);
    if (ASK_OPEN) expect(ask[0]?.changeFrequency).toBe("daily");
  });

  it("lists /now once, with an absolute URL on the site's origin", () => {
    const nows = entries.filter((e) => new URL(e.url).pathname === "/now");
    expect(nows).toHaveLength(1);
    expect(new URL(nows[0]!.url).origin).toBe(base.origin);
  });

  it("lists the Weekend Gap Index, last modified when its latest edition was read from Base", () => {
    const gap = entries.find((e) => e.url === new URL("/gap-index", base).href);
    expect(gap?.changeFrequency).toBe("weekly");
    expect(gap?.priority).toBe(0.8);
    const latest = Math.max(...PUBLISHED.map((e) => e.head.ts));
    expect(gap?.lastModified).toEqual(new Date(latest * 1000));
  });

  it("lists the page of every recorded Decision, /ledger/1 to /ledger/<count>, each last modified at its block time", () => {
    const pages = entries.filter((e) => /^\/ledger\/\d+$/.test(new URL(e.url).pathname));
    expect(pages.map((e) => new URL(e.url).pathname)).toEqual(MAINNET_DECISIONS.value.map((_, i) => `/ledger/${i + 1}`));
    for (const [i, e] of pages.entries()) {
      expect(e.changeFrequency).toBe("yearly");
      expect(e.lastModified).toEqual(new Date(DECISION_PAGES[i]!.log.blockTime * 1000));
    }
  });
});
