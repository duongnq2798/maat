import type { MetadataRoute } from "next";
import { askConfig, askIsOpen } from "@/app/(site)/ask/config";
import { DECISION_PAGES, decisionPath } from "@/content/decision-pages";
import { PUBLISHED } from "@/content/gap-index";
import { docsData } from "@/lib/docs/generated";
import { pagesInSidebarOrder } from "@/lib/docs-source";
import { siteUrl } from "@/lib/site";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  const base = siteUrl();
  const docs = pagesInSidebarOrder().map((page) => ({
    url: new URL(page.url, base).href,
    lastModified: new Date(`${page.data.lastReviewed}T00:00:00Z`),
    changeFrequency: "weekly" as const,
    priority: 0.7,
  }));
  return [
    { url: base.href, lastModified: new Date(), changeFrequency: "weekly", priority: 1 },
    { url: new URL("/ledger", base).href, lastModified: new Date(), changeFrequency: "hourly", priority: 0.9 },
    // Each recorded Decision's page: the record never changes, so each is last modified at its Decision's block time.
    ...DECISION_PAGES.map((p) => ({
      url: new URL(decisionPath(p.n), base).href,
      lastModified: new Date(p.log.blockTime * 1000),
      changeFrequency: "yearly" as const,
      priority: 0.5,
    })),
    // Right now on Base: a new reading on every visit.
    { url: new URL("/now", base).href, lastModified: new Date(), changeFrequency: "always", priority: 0.8 },
    // The Weekend Gap Index: it changes when an edition is read from Base again.
    {
      url: new URL("/gap-index", base).href,
      lastModified: new Date(Math.max(...PUBLISHED.map((e) => e.head.ts)) * 1000),
      changeFrequency: "weekly",
      priority: 0.8,
    },
    // The simulator: it runs in the browser, and changes only with the calendar or the mandate it simulates.
    { url: new URL("/try", base).href, lastModified: new Date(), changeFrequency: "monthly", priority: 0.6 },
    // The counting rule and the outside briefs, counted from the inbox's logs on every visit.
    { url: new URL("/proof", base).href, lastModified: new Date(), changeFrequency: "daily", priority: 0.7 },
    // /ask, listed once it is open (the owner's switch, content/ask-open.ts, with the inbox recorded): its feed reads the inbox's logs on every visit.
    ...(askIsOpen(askConfig(docsData.deployments))
      ? [{ url: new URL("/ask", base).href, lastModified: new Date(), changeFrequency: "daily" as const, priority: 0.7 }]
      : []),
    ...docs,
  ];
}
