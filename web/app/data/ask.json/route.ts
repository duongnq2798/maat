import { ASK_OPEN, ASK_PAYMASTER } from "@/content/ask-open";

// out/data/ask.json: the owner's switch for /ask and the paymaster proxy, if any (content/ask-open.ts). The page reads it
// at runtime, as it reads /data/deployments.json, so the e2e suite can open the page on the real build.
export const dynamic = "force-static";

export function GET() {
  return new Response(`${JSON.stringify({ open: ASK_OPEN, paymaster: ASK_PAYMASTER }, null, 2)}\n`, {
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}
