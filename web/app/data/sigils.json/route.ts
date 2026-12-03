import { sigilsFile } from "@/lib/sigil/file";

// out/data/sigils.json: every recorded Decision's sigil inputs and drawing (spec 2026-12-03 section 3.5), static.
export const dynamic = "force-static";

export function GET() {
  return new Response(`${JSON.stringify(sigilsFile(), null, 2)}\n`, {
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}
