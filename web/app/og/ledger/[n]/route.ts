import { notFound } from "next/navigation";
import { renderDecisionOg } from "@/brand/render";
import { DECISION_PAGES, decisionPage } from "@/content/decision-pages";

// The link preview of each recorded Decision's page, out/og/ledger/<n>.png, drawn with satori when the site is built
// (brand/render.tsx DecisionOg), as /ledger's own card is by app/og/ledger.png/route.ts. A static segment, so it never
// reaches the docs lookup of app/og/[...slug]/route.ts.
export const dynamic = "force-static";
export const dynamicParams = false;

export async function GET(_req: Request, { params }: RouteContext<"/og/ledger/[n]">) {
  const { n } = await params;
  const m = /^([1-9]\d*)\.png$/.exec(n);
  const page = m ? decisionPage(Number(m[1])) : undefined;
  if (!page) notFound();
  return new Response(new Uint8Array(await renderDecisionOg(page)), { headers: { "Content-Type": "image/png" } });
}

export function generateStaticParams() {
  return DECISION_PAGES.map((p) => ({ n: `${p.n}.png` }));
}
