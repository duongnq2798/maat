import { renderGapIndexOg } from "@/brand/gap-og";

// /gap-index's link preview, out/og/gap-index.png, drawn with satori when the site is built: the page's largest gap, its
// chart and the edition's dates (lib/card/gap-og.ts). A static segment, so it never reaches the docs lookup of
// app/og/[...slug]/route.ts.
export const dynamic = "force-static";

export async function GET() {
  return new Response(new Uint8Array(await renderGapIndexOg()), { headers: { "Content-Type": "image/png" } });
}
