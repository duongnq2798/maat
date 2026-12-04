const REPO = "https://github.com/duongnq2798/maat";

/** Site-wide strings shared by the page, its metadata and the export check. */
export const SITE = {
  name: "Maat",
  title: "Maat · The AI agent that knows when not to trade",
  description:
    "Claude proposes every move. An onchain mandate weighs it against market hours, live prices and hard limits. One failed check and the vault says no, on the record.",
  xHandle: "@maatonbase",
  xUrl: "https://x.com/maatonbase",
  repoUrl: REPO,
  /** The docs center, and its offline five-minute check. Plain links: /docs has its own root layout. */
  docsUrl: "/docs",
  quickstartUrl: "/docs/get-started/quickstart",
  /** README anchor: the fork run behind the fork ledger's rows on /ledger. */
  forkEvidenceUrl: `${REPO}#base-mainnet-fork-evidence`,
  licenseUrl: `${REPO}/blob/main/LICENSE`,
  disclaimer:
    "Maat is an experiment built for Base Stocks Maxxing. It holds only its own treasury, gives no investment advice, confers no shareholder rights and is not offered to US persons.",
  tagline: "Every trade is weighed.",
  /**
   * The short disclosure every trade card carries (lib/card/model.ts FOOTER) and the landing's first screen shows at every
   * width (amendment 2, ruling M6): the hero's fine print, in bold above SITE.disclaimer in the footer.
   */
  footerLine: "Own treasury only. Not offered to US persons.",
} as const;

/** A file of the repo on GitHub, at main. */
export function repoFileUrl(path: string): string {
  return `${REPO}/blob/main/${path}`;
}

type Env = Record<string, string | undefined>;

/** Absolute base for OG/Twitter URLs: NEXT_PUBLIC_SITE_URL, then the Vercel production domain, then localhost. */
export function siteUrl(env: Env = process.env): URL {
  const explicit = env.NEXT_PUBLIC_SITE_URL?.trim();
  if (explicit) return new URL(explicit);
  const vercel = env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercel) return new URL(`https://${vercel}`);
  return new URL("http://localhost:3000");
}
