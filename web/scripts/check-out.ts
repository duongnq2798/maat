import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import {
  checkAbiFiles,
  checkDataFiles,
  checkDocsIndexes,
  checkDocsPage,
  checkExport,
  checkGapIndexPage,
  checkLandingIsolation,
  checkLedgerPage,
  checkLocalhost,
  checkMarkdownCopies,
  checkMarkdownCopy,
  checkNowPage,
  checkOgImage,
  checkProofPage,
  checkSearchIndex,
  checkTextFiles,
  checkTryPage,
  docsLocalhostUrls,
  SEARCH_INDEX_GZIP_BUDGET,
  shipsPublicly,
} from "../lib/check-out";
import { paymasterSchema } from "../app/(site)/ask/config";
import { ASK_OPEN, ASK_PAYMASTER } from "../content/ask-open";
import { DECISION_ORDER, decisionPath } from "../content/decision-numbers";
import { CARD_PAGES } from "../content/page-cards";
import snapshot from "../content/generated/decisions-snapshot.json";
import rationales from "../content/generated/rationales.json";
import skill from "../content/generated/skill.json";
import { reasonsFile } from "../content/reason-docs";
import { deploymentConfig, deploymentsFile } from "../lib/chain/config";
import { decodeVaultLogs } from "../lib/chain/events";
import { parseSnapshot } from "../lib/chain/snapshot";
import { inboxDeployment } from "../lib/chain/inbox";
import { ABI_NAMES, abiFile } from "../lib/docs/abi";
import { docsData } from "../lib/docs/generated";
import { sigilsFile } from "../lib/sigil/file";
import { siteUrl } from "../lib/site";

const OUT = fileURLToPath(new URL("../out/", import.meta.url));
const DOCS_CONTENT = fileURLToPath(new URL("../content/docs/", import.meta.url));
const REQUIRED = [
  "index.html",
  "404.html",
  "robots.txt",
  "sitemap.xml",
  "favicon.ico",
  "icon.png",
  "apple-icon.png",
  "opengraph-image.png",
  "now.html",
  "gap-index.html",
  "docs.html",
  "ledger.html",
  "proof.html",
  "try.html",
  "ask.html",
  "og/ask.png",
  "og/now.png",
  "og/ledger.png",
  "og/gap-index.png",
  "og/proof.png",
  "api/search.json",
  "data/sigils.json",
  "llms.txt",
  "llms-full.txt",
  "md/docs.md",
  "skill.md",
  "reasons.json",
  "wallet-plugin.md",
];

// Each recorded Decision's page and its link preview, /ledger/<n> and /og/ledger/<n>.png (content/decision-numbers.ts).
const DECISION_PATHS = DECISION_ORDER.map((_, i) => decisionPath(i + 1));
REQUIRED.push(...DECISION_PATHS.flatMap((path) => [`${path.slice(1)}.html`, `og${path}.png`]));

const problems = REQUIRED.filter((f) => !existsSync(join(OUT, f))).map((f) => `missing out/${f}`);
const read = (file: string) => readFileSync(join(OUT, file), "utf8");
const isFile = (file: string) => existsSync(file) && statSync(file).isFile();
// A URL path the static host can answer from out/: a file (/llms.txt), a page (/docs/x is docs/x.html), or / itself.
const exported = (path: string) => {
  const file = join(OUT, decodeURIComponent(path));
  return isFile(file) || isFile(`${file}.html`) || isFile(join(file, "index.html"));
};

const index = join(OUT, "index.html");
if (existsSync(index)) {
  const html = read("index.html");
  problems.push(...checkExport(html));
  problems.push(...checkLandingIsolation(html, (url) => read(url)));
}

// The mainnet ledger: its static state follows the deployments table the build read, the sitemap lists it, and it
// names no refusal reason the vault never logged (the committed snapshot's refusals; story plan P0-1).
if (existsSync(join(OUT, "ledger.html")) && existsSync(join(OUT, "sitemap.xml"))) {
  const vault = deploymentConfig(docsData.deployments)?.vault;
  const logs = vault ? (parseSnapshot(snapshot, vault)?.logs ?? []) : [];
  const refusedFor = decodeVaultLogs(logs).flatMap((e) => (e.name === "Decision" && !e.allowed && e.reason !== "OK" ? [e.reason] : []));
  problems.push(
    ...checkLedgerPage({
      html: read("ledger.html"),
      vaultRecorded: vault !== undefined,
      sitemap: read("sitemap.xml"),
      url: new URL("/ledger", siteUrl()).href,
      refusedFor,
    }),
  );
}

// /now reads Base in the browser too: its export holds the reading state and no chain value. The sitemap lists it.
if (existsSync(join(OUT, "now.html"))) problems.push(...checkNowPage(read("now.html")));
const nowUrl = new URL("/now", siteUrl()).href;
if (existsSync(join(OUT, "sitemap.xml")) && !read("sitemap.xml").includes(`<loc>${nowUrl}</loc>`)) {
  problems.push(`sitemap.xml does not list ${nowUrl}`);
}

// /gap-index is built from the committed edition files, so its figures are in the HTML itself. The sitemap lists it.
if (existsSync(join(OUT, "gap-index.html"))) problems.push(...checkGapIndexPage(read("gap-index.html")));
const gapUrl = new URL("/gap-index", siteUrl()).href;
if (existsSync(join(OUT, "sitemap.xml")) && !read("sitemap.xml").includes(`<loc>${gapUrl}</loc>`)) {
  problems.push(`sitemap.xml does not list ${gapUrl}`);
}

// /try, the simulator's own page since the paper redesign (PLAN PR 7): its default verdict is in the HTML. The sitemap lists it.
if (existsSync(join(OUT, "try.html"))) problems.push(...checkTryPage(read("try.html")));
const tryUrl = new URL("/try", siteUrl()).href;
if (existsSync(join(OUT, "sitemap.xml")) && !read("sitemap.xml").includes(`<loc>${tryUrl}</loc>`)) {
  problems.push(`sitemap.xml does not list ${tryUrl}`);
}

// /proof is public: its static state follows the deployments table the build read, and the sitemap lists it.
if (existsSync(join(OUT, "proof.html")) && existsSync(join(OUT, "sitemap.xml"))) {
  problems.push(
    ...checkProofPage({
      html: read("proof.html"),
      inboxRecorded: inboxDeployment(docsData.deployments) !== null,
      sitemap: read("sitemap.xml"),
      url: new URL("/proof", siteUrl()).href,
    }),
  );
}

// The pages with a link preview of their own, out/og/<page>.png (content/ask-card.ts, content/page-cards.ts): each page's
// og:image and twitter:image name its card, a 1200x630 PNG, and not the landing's image.
for (const page of ["/ask", ...CARD_PAGES, ...DECISION_PATHS]) {
  const html = `${page.slice(1)}.html`;
  if (existsSync(join(OUT, html))) {
    problems.push(...checkOgImage(read(html), page, `out/${html}`, (path) => (isFile(join(OUT, path)) ? readFileSync(join(OUT, path)) : undefined)));
  }
}

// Every docs page: out/docs.html plus out/docs/**/*.html, each with its .md copy for "Copy page as Markdown".
const walk = (dir: string): string[] =>
  existsSync(dir)
    ? readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory() ? walk(join(dir, e.name)) : e.name.endsWith(".html") ? [join(dir, e.name)] : [],
      )
    : [];
const docsFiles = [join(OUT, "docs.html"), ...walk(join(OUT, "docs"))].filter((f) => existsSync(f));
const urlOf = (file: string) => `/${relative(OUT, file).split(sep).join("/").replace(/\.html$/, "")}`;
const known = new Set(docsFiles.map(urlOf));
for (const file of docsFiles) {
  const url = urlOf(file);
  const html = readFileSync(file, "utf8");
  problems.push(...checkDocsPage(html, `out${url}.html`, known, exported));
  // Its own link preview image, out/og/docs/....png, which a link shared on X shows.
  problems.push(...checkOgImage(html, url, `out${url}.html`, (path) => (isFile(join(OUT, path)) ? readFileSync(join(OUT, path)) : undefined)));
  const md = `md${url}.md`;
  if (!existsSync(join(OUT, md))) problems.push(`missing out/${md}`);
  else {
    // No reference entry, table or diagram may be left as a raw component tag; llms-full.txt joins these same copies.
    problems.push(...checkMarkdownCopies(read(md), `out/${md}`));
    // The copy says what its page's header and Source of truth box say, so a page pasted elsewhere keeps its status.
    problems.push(...checkMarkdownCopy(html, read(md), `out/${md}`));
  }
}
// test/docs-ia.test.ts checks that every written page is in the IA; here, that the export has docs at all.
if (docsFiles.length === 0) problems.push("found no docs pages in out/");

// The same absolute URLs the routes write (both read siteUrl() from the same environment).
const INDEXES = ["llms.txt", "llms-full.txt", "sitemap.xml"];
if (INDEXES.every((f) => existsSync(join(OUT, f)))) {
  const urls = [...known].map((url) => new URL(url, siteUrl()).href);
  problems.push(...checkDocsIndexes({ llms: read("llms.txt"), llmsFull: read("llms-full.txt"), sitemap: read("sitemap.xml") }, urls, exported));
}

// The ABIs at /data/abi/*.json, each as its route writes it from content/generated/abi.json.
problems.push(
  ...checkAbiFiles(Object.fromEntries(ABI_NAMES.map((name) => [name, abiFile(name)])), (path) =>
    isFile(join(OUT, path)) ? read(path) : undefined,
  ),
);

// The data the ledger page and /ask read, each as its route writes it from its source.
problems.push(
  ...checkDataFiles({ "data/deployments.json": deploymentsFile(docsData.deployments), "data/rationales.json": rationales, "data/ask.json": { open: ASK_OPEN, paymaster: ASK_PAYMASTER } }, (path) =>
    isFile(join(OUT, path)) ? read(path) : undefined,
  ),
);

// The paymaster /ask may hand a wallet: none, or an https URL, as the page's own runtime check takes it.
if (!paymasterSchema.safeParse(ASK_PAYMASTER).success) problems.push(`content/ask-open.ts: ASK_PAYMASTER must be null or an https URL, not ${JSON.stringify(ASK_PAYMASTER)}`);

// The market-guard skill's SKILL.md at /skill.md, as its route writes it from content/generated/skill.json.
problems.push(...checkTextFiles({ "skill.md": skill }, (path) => (isFile(join(OUT, path)) ? read(path) : undefined)));

// Every refusal reason at /reasons.json, as its route writes it from content/reasons.ts.
problems.push(...checkDataFiles({ "reasons.json": reasonsFile(siteUrl()) }, (path) => (isFile(join(OUT, path)) ? read(path) : undefined)));

// Every recorded Decision's sigil inputs and drawing at /data/sigils.json, as its route writes it from lib/sigil/file.ts.
problems.push(...checkDataFiles({ "data/sigils.json": sigilsFile() }, (path) => (isFile(join(OUT, path)) ? read(path) : undefined)));

// On CI and on Vercel the export is about to ship, so no file may still link the localhost fallback of siteUrl().
if (shipsPublicly()) {
  const files = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)]));
  const allowed = docsLocalhostUrls(files(DOCS_CONTENT).filter((f) => f.endsWith(".mdx")).map((f) => readFileSync(f, "utf8")));
  const exportedFiles = existsSync(OUT) ? files(OUT) : [];
  problems.push(
    ...checkLocalhost(
      exportedFiles.map((f) => ({ path: `out/${relative(OUT, f).split(sep).join("/")}`, text: readFileSync(f, "utf8") })),
      allowed,
      siteUrl(),
    ),
  );
}

// The search index: within its gzipped budget, and every result opens an exported page and heading.
let searchGzipped: number | undefined;
if (existsSync(join(OUT, "api/search.json"))) {
  const searchIndex = readFileSync(join(OUT, "api/search.json"));
  searchGzipped = gzipSync(searchIndex).length;
  const page = (path: string) => (known.has(path) ? read(`${path.slice(1)}.html`) : undefined);
  problems.push(...checkSearchIndex(searchIndex.toString("utf8"), searchGzipped, page));
}

if (problems.length > 0) {
  console.error(problems.map((p) => `✗ ${p}`).join("\n"));
  process.exit(1);
}
console.log(`out/ is ready to deploy (landing, /now, /gap-index, /ledger, /proof, /try, the link previews of those four and /ask, each recorded Decision's page and link preview, and ${docsFiles.length} docs ${docsFiles.length === 1 ? "page" : "pages"} checked)`);
console.log(`search index: ${searchGzipped} bytes gzipped, budget ${SEARCH_INDEX_GZIP_BUDGET}`);
