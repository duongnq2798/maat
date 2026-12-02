import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The site's Geist faces are font-display: optional, so a font that arrives after the first paint is not swapped in and
// moves nothing (e2e/proof.spec.ts measures CLS 0 with the fonts 1.2 s late). The package's own exports use swap.
describe("the site's web fonts", () => {
  const fonts = readFileSync("app/(site)/fonts.ts", "utf8");
  const layout = readFileSync("app/(site)/layout.tsx", "utf8");

  it("load both Geist faces with font-display: optional, under the family names the package gives them", () => {
    expect(fonts.match(/display: "optional"/g)).toHaveLength(2);
    expect(fonts).not.toMatch(/display: "swap"/);
    expect(fonts).toMatch(/export const GeistSans = localFont\(/);
    expect(fonts).toMatch(/export const GeistMono = localFont\(/);
  });

  it("are the faces the site layout applies, not the package's swap exports", () => {
    expect(layout).toMatch(/import \{ GeistMono, GeistSans \} from "\.\/fonts";/);
    expect(layout).not.toMatch(/geist\/font\//);
  });

  it("are the not-found page's faces too, so the stylesheet the site shares holds no swap rule for them", () => {
    const notFound = readFileSync("app/global-not-found.tsx", "utf8");
    expect(notFound).toMatch(/import \{ GeistMono, GeistSans \} from "\.\/\(site\)\/fonts";/);
    expect(notFound).not.toMatch(/geist\/font\//);
  });
});
