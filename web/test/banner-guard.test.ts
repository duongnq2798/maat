// @vitest-environment node
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { describe, expect, it } from "vitest";

// The banner generator is a local tool: its code, its QR encoder and decoder never reach the site. No page, component,
// content file or library outside it imports it, the stylesheet scans none of its files for classes, its packages are
// dev dependencies pinned to one version, and the landing's weight budget is the one it found.

const WEB = process.cwd();
const json = (name: string) => JSON.parse(readFileSync(join(WEB, name), "utf8")) as Record<string, unknown>;
const BANNER_DIRS = [join(WEB, "lib", "banner"), join(WEB, "brand", "banner")];
const BANNER_FILES = [...BANNER_DIRS, join(WEB, "scripts", "banner.ts"), join(WEB, "test")];
const BANNER_PACKAGES = ["jsqr", "qrcode-generator"];
const under = (file: string, dir: string) => file === dir || file.startsWith(dir + sep);

/** Every source file under `dir`, skipping the banner's own folders. */
function sources(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (BANNER_DIRS.some((b) => under(p, b))) continue;
    if (statSync(p).isDirectory()) out.push(...sources(p));
    else if (/\.(ts|tsx|mts|mjs|js|jsx|mdx)$/.test(name)) out.push(p);
  }
  return out;
}

/** The modules a file imports, statically or dynamically, or requires. */
function specifiers(text: string): string[] {
  return [...text.matchAll(/\bfrom\s+["']([^"']+)["']|\bimport\s*\(\s*["']([^"']+)["']\s*\)|\bimport\s+["']([^"']+)["']|\brequire\(\s*["']([^"']+)["']\s*\)/g)].map(
    (m) => (m[1] ?? m[2] ?? m[3] ?? m[4])!,
  );
}

/** The file a specifier names, for "@/" and relative ones; null for a package. */
function target(file: string, spec: string): string | null {
  if (spec.startsWith("@/")) return resolve(WEB, spec.slice(2));
  if (spec.startsWith(".")) return resolve(dirname(file), spec);
  return null;
}

describe("the site never imports the banner generator", () => {
  it("has no page, component, content file, library or brand file outside the banner's folders that imports it or its packages", () => {
    const files = ["app", "components", "content", "lib", "brand"].flatMap((d) => sources(join(WEB, d)));
    expect(files.length).toBeGreaterThan(100);
    const offenders: string[] = [];
    for (const file of files) {
      for (const spec of specifiers(readFileSync(file, "utf8"))) {
        const t = target(file, spec);
        const pkgName = spec.startsWith("@") ? spec.split("/").slice(0, 2).join("/") : spec.split("/")[0]!;
        if ((t !== null && BANNER_DIRS.some((b) => under(t, b))) || (t === null && BANNER_PACKAGES.includes(pkgName))) offenders.push(`${relative(WEB, file)} imports ${spec}`);
      }
    }
    expect(offenders).toEqual([]);
  }, 60_000);

  it("gives the stylesheet no banner file to scan for classes", () => {
    const css = readFileSync(join(WEB, "app", "globals.css"), "utf8");
    const globs = [...css.matchAll(/^@source\s+(?!not\b)"([^"]+)"/gm)].map((m) => m[1]!);
    expect(globs.length).toBeGreaterThan(0);
    for (const g of globs) {
      // The fixed part of the glob, before its first wildcard or brace: every file it can match is under it.
      const base = resolve(WEB, "app", g.split(/[*{]/)[0]!);
      for (const f of BANNER_FILES) expect(under(f, base) || under(base, f), `@source "${g}" covers ${relative(WEB, f)}`).toBe(false);
    }
  });
});

describe("the generator's packages", () => {
  it("are dev dependencies at one exact version, in package.json and the lockfile", () => {
    const pkg = json("package.json");
    const dev = pkg.devDependencies as Record<string, string>;
    const deps = pkg.dependencies as Record<string, string>;
    const packages = json("package-lock.json").packages as Record<string, { version?: string; dev?: boolean }>;
    for (const name of [...BANNER_PACKAGES, "satori", "@resvg/resvg-js"]) {
      expect(deps[name], name).toBeUndefined();
      expect(dev[name], name).toMatch(/^\d+\.\d+\.\d+$/);
      expect(packages[`node_modules/${name}`], name).toMatchObject({ version: dev[name], dev: true });
    }
  });

  it("leave the landing's weight budget where it was", () => {
    const spec = readFileSync(join(WEB, "e2e", "weight.spec.ts"), "utf8");
    // 368,000 since the owner's ruling of 2026-12-02, for the Weighbook; 376,000 (and JS down to 176,000) since the Night
    // Hall of 2026-12-03, for the night world, the wall of marks and its review fixes; 377,000 since the evidence key of
    // the story plan (P0-6), under the Night Hall amendment's ruling A4; down to 375,500 (JS 175,500) with amendment 1's
    // paper landing, which scopes the night to one band; 379,500 for the hero's finding (amendment 1, A3), under A4;
    // 384,000 for the band's living scale (PR 2b), under A4; 385,500 for How the vault weighs one trade (N5), under A4;
    // 391,000 (CSS 18,500) for the looks by day (N7), under A4; 394,500 (CSS 19,000) for the rehearsal's sieve (N9), under
    // A4; 397,500 for the plain rulebook (N10), under A4; then down to 352,500 (JS 142,500, CSS 15,200), the measured
    // landing plus 1%, by the paper redesign's ratchet (PLAN PR 8, ruling M7; e2e/weight.spec.ts says why); never for banners.
    expect(spec).toContain("const BUDGET = { total: 352_500, js: 142_500, css: 15_200 } as const;");
  });
});
