import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RecordedSigilMark, Sigil } from "@/components/ui/Sigil";
import { RECORDED_SIGILS, recordedSigilSvg } from "@/lib/sigil/record";
import { scenarioSeed } from "@/lib/sigil/seed";
import { sigilShape } from "@/lib/sigil/shape";
import { sigilSvg } from "@/lib/sigil/svg";

const dOf = (html: string) => [...html.matchAll(/ d="([^"]+)"/g)].map((m) => m[1]);

describe("Sigil component (spec 3.1)", () => {
  it("draws the same paths as the SVG string", () => {
    const shape = sigilShape({ seed: scenarioSeed("c"), kind: "refused", action: "SELL", at: { after: 7 }, size: 96 });
    const html = renderToStaticMarkup(<Sigil shape={shape} tone="night" size={96} />);
    expect(dOf(html)).toEqual(dOf(sigilSvg(shape, "night", 96)));
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('stroke-width="1.5"');
    expect(html).toContain('width="96"');
  });

  it("draws a recorded Decision as recordedSigilSvg does", () => {
    const s = RECORDED_SIGILS[2]!;
    const html = renderToStaticMarkup(<RecordedSigilMark sigil={s} tone="paper" size={72} className="x" />);
    expect(dOf(html)).toEqual(dOf(recordedSigilSvg(s, "paper", 72)));
    expect(html).toContain('class="x"');
    expect(html).not.toMatch(/0x[0-9a-f]{40,}/i);
  });
});
