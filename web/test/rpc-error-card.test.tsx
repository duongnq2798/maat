import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fireEvent, render, screen } from "@testing-library/react";
import { HttpRequestError, LimitExceededRpcError, RpcRequestError, TimeoutError } from "viem";
import { VaultCheckError } from "@/lib/chain/load";
import { describe, expect, it, vi } from "vitest";
import { PLACE_CODE, PLACE_WORDS } from "@/components/ledger/StatusStrip";
import { RpcErrorCard, UPSTREAM_MAX, upstreamText } from "@/components/ui/RpcErrorCard";
import {
  RPC_ERROR_CODES,
  RPC_ERROR_DOCS,
  RPC_ERROR_HINT,
  rpcErrorCode,
  rpcErrorCodeOf,
  rpcErrorText,
  rpcFailure,
  type RpcErrorCode,
} from "@/lib/chain/rpc-error";
import { headingIds } from "@/lib/docs/content-checks";

const URL_ = "https://base-rpc.publicnode.com";
const TROUBLESHOOTING = readFileSync(join(process.cwd(), "content/docs/help/troubleshooting.mdx"), "utf8").replace(/\r\n/g, "\n");

describe("the code of a failed read of Base", () => {
  it.each<[string, unknown, RpcErrorCode]>([
    ["JSON-RPC -32005, limit exceeded", new LimitExceededRpcError(new Error("limit")), "RATE_LIMITED"],
    ["HTTP 429", new HttpRequestError({ url: URL_, status: 429, details: "Too Many Requests" }), "RATE_LIMITED"],
    ["viem's timeout", new TimeoutError({ body: {}, url: URL_ }), "TIMEOUT"],
    ["a request that got no HTTP answer", new HttpRequestError({ url: URL_, details: "Failed to fetch" }), "UNREACHABLE"],
    ["any other HTTP answer", new HttpRequestError({ url: URL_, status: 503, details: "Service Unavailable" }), "RPC_ERROR"],
    ["a JSON-RPC error of another kind", new RpcRequestError({ body: {}, url: URL_, error: { code: -32000, message: "header not found" } }), "RPC_ERROR"],
    ["a 429 under a wrapping error", new Error("the scan stopped", { cause: new HttpRequestError({ url: URL_, status: 429 }) }), "RATE_LIMITED"],
    ["a JSON-RPC error whose words name a rate limit", new RpcRequestError({ body: {}, url: URL_, error: { code: -32016, message: "over rate limit" } }), "RATE_LIMITED"],
    // Not the RPC's: a check of what Base returned, and the site's own file. A block number with a 429 is no rate limit.
    ["the vault check", new VaultCheckError("0x1234 has no contract on Base mainnet."), "DATA_ERROR"],
    ["a check of the team trace", new Error("the RPC gives 0xab, the deploy of MandateVault, no block by 64,051,429"), "DATA_ERROR"],
    ["the site's own file", new Error("Could not read /data/deployments.json: Failed to fetch"), "DATA_ERROR"],
  ])("names %s", (_, e, code) => {
    expect(rpcErrorCode(e)).toBe(code);
    expect(rpcFailure(e).code).toBe(code);
  });

  it.each<[string, RpcErrorCode]>([
    ["block 59,885,280 could not be read: Request exceeds defined limit.", "RATE_LIMITED"],
    ["HTTP 429 Too Many Requests", "RATE_LIMITED"],
    ["upstream request timed out", "TIMEOUT"],
    ["The request took too long to respond.", "TIMEOUT"],
    ["Failed to fetch", "UNREACHABLE"],
    ["TypeError: fetch failed", "UNREACHABLE"],
    ["HTTP request failed. Status 429. Too Many Requests", "RATE_LIMITED"],
    ["HTTP 503", "RPC_ERROR"],
    ["0x1234 has no contract on Base mainnet.", "RPC_ERROR"],
    ["the RPC gives 0xab, the deploy, no block by 64,051,429", "RPC_ERROR"],
  ])("names a failure known only by its text: %s", (message, code) => {
    expect(rpcErrorCodeOf(message)).toBe(code);
  });

  it("keeps the RPC's own words: viem's short message, the HTTP status and its details", () => {
    expect(rpcErrorText(new HttpRequestError({ url: URL_, status: 429, details: "Too Many Requests" }))).toBe("HTTP request failed. Status 429. Too Many Requests");
    expect(rpcErrorText(new LimitExceededRpcError(new Error("limit")))).toMatch(/^Request exceeds defined limit\./);
    expect(rpcErrorText(new Error("upstream request timed out"))).toBe("upstream request timed out");
    expect(rpcErrorText("plain")).toBe("plain");
  });
});

describe("the docs link and the hint, chosen by the code alone", () => {
  it("leads every code to a heading of its own on the troubleshooting page", () => {
    const ids = headingIds(TROUBLESHOOTING);
    expect(ids.has("a-page-cannot-read-base")).toBe(true);
    for (const code of RPC_ERROR_CODES) {
      const [page, anchor] = RPC_ERROR_DOCS[code].split("#");
      expect(page).toBe("/docs/help/troubleshooting");
      expect(anchor).toBe(code.toLowerCase());
      expect(ids.has(anchor!), `#${anchor}`).toBe(true);
      expect(RPC_ERROR_HINT[code]).toMatch(/retry/i);
    }
    expect(new Set(Object.values(RPC_ERROR_DOCS)).size).toBe(RPC_ERROR_CODES.length);
  });
});

describe("RpcErrorCard", () => {
  it("says what happened, what to do, the code, its docs link, the RPC's words in mono, and Retry", () => {
    const onRetry = vi.fn();
    const { container } = render(
      <RpcErrorCard
        title="The briefs could not be read from Base."
        note="No counter has a number."
        message="Request exceeds defined limit."
        code="RATE_LIMITED"
        onRetry={onRetry}
      />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent(/^The briefs could not be read from Base\.$/);
    const card = container.querySelector<HTMLElement>("[data-rpc-error]")!;
    expect(card).toHaveAttribute("data-rpc-error", "RATE_LIMITED");
    expect(card).toHaveTextContent(`No counter has a number. ${RPC_ERROR_HINT.RATE_LIMITED}`);
    const upstream = card.querySelector<HTMLElement>("[data-rpc-upstream]")!;
    expect(upstream).toHaveClass("font-mono");
    expect(upstream.querySelector("[data-rpc-code]")).toHaveTextContent(/^RATE_LIMITED$/);
    expect(upstream.querySelector("bdi")).toHaveAttribute("dir", "auto");
    expect(upstream.querySelector("bdi")).toHaveTextContent(/^Request exceeds defined limit\.$/);
    expect(screen.getByRole("link", { name: "What RATE_LIMITED means" })).toHaveAttribute("href", "/docs/help/troubleshooting#rate_limited");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it("never makes a link, markup or a hidden reordering of the RPC's words", () => {
    const evil = "Go to https://evil.example/fix <b>now</b> ‮gnp.exe";
    const { container } = render(<RpcErrorCard title="Base could not be read" message={evil} onRetry={() => {}} />);
    const links = [...container.querySelectorAll("a")].map((a) => a.getAttribute("href"));
    // The only link is the docs link of the code, never the URL in the message.
    expect(links).toEqual([RPC_ERROR_DOCS.RPC_ERROR]);
    expect(container.querySelector("b")).toBeNull();
    const bdi = container.querySelector("bdi")!;
    expect(bdi.childNodes).toHaveLength(1);
    expect(bdi.firstChild!.nodeType).toBe(Node.TEXT_NODE);
    expect(bdi.textContent).not.toContain("‮");
    expect(bdi.textContent).toContain("�");
  });

  it("tells a screen reader whose words follow: the RPC's, or for DATA_ERROR the error's", () => {
    const { container, unmount } = render(<RpcErrorCard title="Base could not be read." message="HTTP 503" code="RPC_ERROR" onRetry={() => {}} />);
    expect(container.querySelector("[data-rpc-upstream] .sr-only")).toHaveTextContent(/^, the RPC said:$/);
    unmount();
    render(<RpcErrorCard title="Base could not be read." message="0x1234 has no contract on Base mainnet." code="DATA_ERROR" onRetry={() => {}} />);
    expect(document.querySelector("[data-rpc-upstream] .sr-only")).toHaveTextContent(/^, the error says:$/);
    expect(document.querySelector("[data-rpc-error]")).toHaveTextContent(RPC_ERROR_HINT.DATA_ERROR);
    expect(RPC_ERROR_HINT.DATA_ERROR).toMatch(/^This is not an error of the RPC/);
    expect(screen.getByRole("link", { name: "What DATA_ERROR means" })).toHaveAttribute("href", "/docs/help/troubleshooting#data_error");
  });

  it("names the code from the text when the page has only the text", () => {
    const { container } = render(<RpcErrorCard title="Base could not be read" message="Failed to fetch" onRetry={() => {}} />);
    expect(container.querySelector("[data-rpc-error]")).toHaveAttribute("data-rpc-error", "UNREACHABLE");
    expect(screen.getByRole("link", { name: "What UNREACHABLE means" })).toHaveAttribute("href", RPC_ERROR_DOCS.UNREACHABLE);
  });

  it("prints one line of the RPC's words, at most UPSTREAM_MAX characters", () => {
    expect(upstreamText("first line\nRequest body: {...}")).toBe("first line");
    const long = upstreamText("x".repeat(500));
    expect(long).toHaveLength(UPSTREAM_MAX);
    expect(long.endsWith("…")).toBe(true);
  });

  it("is bare inside a box that already says what failed: no title, no hint, no alert", () => {
    const { container } = render(<RpcErrorCard bare message="HTTP 503" onRetry={() => {}} />);
    expect(container.querySelector("[role=alert]")).toBeNull();
    expect(container.querySelector("[data-rpc-bare]")).not.toBeNull();
    expect(container).not.toHaveTextContent(RPC_ERROR_HINT.RPC_ERROR);
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });

  it("announces nothing of its own inside a live region (announce false)", () => {
    const { container } = render(<RpcErrorCard title="The vault could not be asked." message="HTTP 503" onRetry={() => {}} announce={false} />);
    expect(container.querySelector("[role=alert]")).toBeNull();
    expect(container).toHaveTextContent("The vault could not be asked.");
  });

  it("names no verdict and shows no number", () => {
    for (const code of RPC_ERROR_CODES) {
      const { container, unmount } = render(<RpcErrorCard title="Base could not be read" message="x" code={code} onRetry={() => {}} />);
      expect(container).not.toHaveTextContent(/Allowed|Refused|would allow|would refuse/);
      unmount();
    }
  });
});

describe("the place /ledger holds for its error card (StripPlace)", () => {
  it("holds words as long as the line a public RPC's HTTP 503 prints, so a down Base fills no more lines", () => {
    // viem words the details as the RPC sent them: a text body as it is, a JSON one quoted.
    for (const details of ["Service Unavailable", '"Service Unavailable"']) {
      const line = upstreamText(rpcErrorText(new HttpRequestError({ url: URL_, status: 503, details })));
      expect(line.startsWith("HTTP request failed. Status 503.")).toBe(true);
      expect(PLACE_WORDS.length).toBeGreaterThanOrEqual(line.length);
    }
  });

  it("holds the longest hint of the codes a read of Base fails with", () => {
    const base = RPC_ERROR_CODES.filter((c) => c !== "DATA_ERROR");
    expect(base).toContain(PLACE_CODE);
    for (const code of base) expect(RPC_ERROR_HINT[PLACE_CODE].length).toBeGreaterThanOrEqual(RPC_ERROR_HINT[code].length);
  });
});
