import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Footer } from "@/components/sections/Footer";
import type { Deployment } from "@/lib/docs/docs-data";
import { SITE } from "@/lib/site";

/** The lines the footer gave before the deploy, which no longer hold on any page it closes. */
const BEFORE_THE_DEPLOY = /goes live|will be posted|as they happen|first weekend/i;

const LEAD = /^Every decision|^The vault has been on Base mainnet/;

describe("Footer", () => {
  it("says the vault has been on Base mainnet since the day deployments/README.md records, and where its decisions are", () => {
    render(<Footer />);
    expect(screen.getByText(LEAD).textContent).toBe(
      "The vault has been on Base mainnet since Tue 24 Nov 2026, with a small treasury. Every decision it makes, refusals included, is public on the mainnet ledger.",
    );
    // The lead names the ledger, and /now and /gap-index have no other link to it, so the footer carries one.
    expect(screen.getByRole("link", { name: "Mainnet ledger" })).toHaveAttribute("href", "/ledger");
  });

  it('opens the film band under "Watch it say no.": in the page on the landing, and on the landing from other pages', () => {
    const { unmount } = render(<Footer />);
    expect(screen.getByRole("link", { name: "Watch the film" })).toHaveAttribute("href", "/#film");
    unmount();
    render(<Footer onLanding />);
    const ctas = screen.getByRole("heading", { level: 2, name: "Watch it say no." }).parentElement!.querySelectorAll("a");
    expect([...ctas].map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      ["Brief the agent→", "/ask"],
      [`Follow ${SITE.xHandle}`, SITE.xUrl],
      ["Watch the film", "#film"],
      ["Read the code ↗", SITE.repoUrl],
    ]);
  });

  it('leads its CTAs with "Brief the agent", to /ask, everywhere but on /ask and while /ask is closed (spec 2026-11-30)', () => {
    const band = () => screen.getByRole("heading", { level: 2, name: "Watch it say no." }).parentElement!;
    const { unmount } = render(<Footer ask />);
    const brief = screen.getByRole("link", { name: "Brief the agent" });
    expect(brief).toHaveAttribute("href", "/ask");
    // The arrow is drawn, not read: the link's name is /ask's own H1.
    expect(brief.querySelector('[aria-hidden="true"]')).toHaveTextContent("→");
    // One solid CTA: "Brief the agent" leads, and Follow is outlined like the rest.
    expect([...band().querySelectorAll("a")].map((a) => a.className)).toEqual(["pill-dark", "pill-line", "pill-line", "pill-line"]);
    // It has a row of its own: the outlined three wrap together under it, never beside it (review of PR #154).
    const row = band().querySelector("a.pill-line")!.parentElement!;
    expect(row.contains(brief)).toBe(false);
    expect(row.parentElement).toBe(brief.parentElement);
    expect(brief.parentElement!.className).toContain("flex-col");
    unmount();
    // /ask's own footer, or a build whose switch keeps /ask closed: no link to it, and Follow leads again.
    render(<Footer ask={false} />);
    expect(screen.queryByRole("link", { name: "Brief the agent" })).toBeNull();
    expect([...band().querySelectorAll("a")].map((a) => [a.className, a.textContent])).toEqual([
      ["pill-dark", `Follow ${SITE.xHandle}`],
      ["pill-line", "Watch the film"],
      ["pill-line", "Read the code ↗"],
    ]);
  });

  it("no longer calls mainnet the future", () => {
    const { container } = render(<Footer />);
    expect(container.textContent).not.toMatch(BEFORE_THE_DEPLOY);
  });

  it("names no day for a table with no vault, and still says where the decisions are", () => {
    const empty: Deployment[] = [{ network: "Base mainnet", contract: "MandateVault", address: "", tx: "", date: "" }];
    const { container } = render(<Footer deployments={empty} />);
    expect(screen.getByText(LEAD).textContent).toBe("Every decision the vault makes, refusals included, is public on the mainnet ledger.");
    expect(container.textContent).not.toMatch(BEFORE_THE_DEPLOY);
  });
});
