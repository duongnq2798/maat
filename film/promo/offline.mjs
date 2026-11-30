// A local render's network: the site from a local build, Base from web/e2e/fake-live-rpc.ts (the recorded reading the
// e2e specs use), and nothing else. A dry run never calls a public RPC, so it never competes with the reads the fork
// evals score against, and a frame never shows a public RPC's answer.

import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

/**
 * Routes the site's two keyless RPC hosts on `page` to the e2e fake, answering `scenario` ("weekend", "session" or
 * "down"), and aborts every other request that leaves `site`'s origin or the local files the cards load.
 * @param {import("@playwright/test").BrowserContext} context @param {import("@playwright/test").Page} page
 * @param {{ root: string, site: string, scenario: string }} o
 */
export async function offlineBase(context, page, { root, site, scenario }) {
  const origin = new URL(site).origin;
  if (!/^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(origin)) throw new Error(`--fake-rpc films a local build only, not ${origin}`);
  await context.route("**/*", (route) => {
    const url = route.request().url();
    if (url.startsWith(origin) || url.startsWith("file:") || url.startsWith("data:")) return route.continue();
    return route.abort("blockedbyclient");
  });
  // fake-live-rpc.ts is the e2e specs' TypeScript; tsx (a dev dependency of web/) loads it with its imports.
  const require = createRequire(join(root, "web/package.json"));
  const { tsImport } = await import(pathToFileURL(require.resolve("tsx/esm/api")).href);
  const fake = await tsImport(pathToFileURL(join(root, "web/e2e/fake-live-rpc.ts")).href, { parentURL: import.meta.url, tsconfig: join(root, "web/tsconfig.json") });
  // Page routes win over the context's, so the RPC hosts get the fake and everything else outside the site is aborted.
  return fake.routeLiveRpc(page, scenario);
}
