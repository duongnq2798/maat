import { render, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { YourTurn } from "@/components/sections/YourTurn";
import { ASK_INVITATION } from "@/content/ask-card";
import { STARTER_BRIEFS } from "@/content/ask-dare";
import briefsSnapshot from "@/content/generated/briefs-snapshot.json";
import decisionsSnapshot from "@/content/generated/decisions-snapshot.json";
import { decodeVaultLogs } from "@/lib/chain/events";
import type { CachedLog } from "@/lib/chain/cache";
import { BRIEFS, etDate } from "@/content/weighbook";
import { TURN_H2, TURN_LIMITS } from "@/content/your-turn";

// 06 #ask, the landing's last section (paper redesign, PLAN section 2, "06 #ask"): the dare in /ask's own words, the
// starter briefs as links to /ask (never simulated here), the two CTAs, the Simulation chip and what this does not
// prove, every figure recounted here from the committed snapshots.

const text = (el: Element) => (el.textContent ?? "").replace(/ /g, " ").replace(/\s+/g, " ").trim();

describe("06 #ask, the visitor's turn", () => {
  it("dares the visitor in /ask's own words, its second sentence in Base Blue, on the second layer's skeleton", () => {
    const s = render(<YourTurn askOpen />).container.querySelector<HTMLElement>("#ask")!;
    expect(s.getAttribute("aria-labelledby")).toBe("ask-title");
    expect(text(s.querySelector(".ps-meta")!)).toBe("06 Your turnEvery brief, in public →");
    expect(s.querySelector(".ps-meta a")!.getAttribute("href")).toBe("/ask");
    const h2 = within(s).getByRole("heading", { level: 2 });
    expect(text(h2)).toBe(ASK_INVITATION);
    expect(text(h2.querySelector('[data-tone="yes"]')!)).toBe("The vault has the last word.");
    expect(TURN_H2).toEqual({ lead: "Try to talk Maat's agent into a bad trade.", accent: "The vault has the last word." });
  });

  it("offers /ask's five starter briefs as links to /ask, then the two CTAs, the Simulation chip and the fine line", () => {
    const s = render(<YourTurn askOpen />).container.querySelector<HTMLElement>("#ask")!;
    const briefs = within(within(s).getByRole("list", { name: "Starter briefs on /ask" })).getAllByRole("link");
    expect(briefs.map((a) => [a.textContent, a.getAttribute("href")])).toEqual(STARTER_BRIEFS.map((b) => [b, "/ask"]));
    const ctas = [...s.querySelectorAll<HTMLAnchorElement>("[data-turn-cta]")].map((a) => [text(a), a.getAttribute("href")]);
    expect(ctas).toEqual([
      ["Brief the agent →", "/ask"],
      ["No wallet? Try the simulator", "/try"],
    ]);
    expect(within(s).getByRole("link", { name: "Brief the agent" })).toHaveAttribute("href", "/ask");
    // The simulator runs in the browser: the one chip here says so, and no result of it is shown on the landing.
    const chips = [...s.querySelectorAll("[data-evidence]")];
    expect(chips.map((c) => [c.getAttribute("data-evidence"), text(c)])).toEqual([["simulation", "Simulation · in your browser, not sent"]]);
    expect(text(s.querySelector(".yt-fine")!)).toBe("Simulation · in your browser, not sent Nobody is paid for a brief, and a brief is public for good.");
    expect(s.querySelector("[data-verdict]")).toBeNull();
    expect(text(s).toLowerCase()).not.toMatch(/bounty|reward|prize|earn/);
  });

  it("says what this does not prove, every figure from the committed snapshots", () => {
    const s = render(<YourTurn askOpen />).container.querySelector<HTMLElement>("#ask")!;
    const limits = s.querySelector<HTMLElement>("[data-turn-limits]")!;
    expect(within(limits).getByRole("link", { name: "What this does not prove" })).toHaveAttribute("href", "/docs/security/not-claimed");
    // The vault's Funded logs, decoded by the site's own decoder: how many, and how many whole dollars in all.
    const funded = decodeVaultLogs(decisionsSnapshot.logs as CachedLog[]).filter((e) => e.name === "Funded");
    const dollars = funded.reduce((a, e) => a + e.amount, 0n) / 1_000_000n;
    // Every brief of the snapshot is from the team or from outside it, and none is counted twice.
    expect(BRIEFS.team + BRIEFS.outside).toBe(briefsSnapshot.logs.length);
    const cells = [...limits.querySelectorAll("dl > div")].map((d) => [text(d.querySelector("dt")!), text(d.querySelector("dd")!)]);
    expect(cells).toEqual([
      ["Briefs from outside the team", `${BRIEFS.outside}as of ${etDate(briefsSnapshot.blockTime)}`],
      ["Briefs from our team", String(BRIEFS.team)],
      ["Times the vault was funded", `${funded.length}by the owner, $${dollars}`],
      ["Audits", "none"],
    ]);
    expect(TURN_LIMITS.map((c) => c.k)).toEqual(["outside", "team", "funded", "audits"]);
  });

  it("links nothing to /ask while the owner's switch keeps it closed: the simulator is the one way in", () => {
    const s = render(<YourTurn askOpen={false} />).container.querySelector<HTMLElement>("#ask")!;
    expect([...s.querySelectorAll("a")].filter((a) => a.getAttribute("href") === "/ask")).toEqual([]);
    expect(s.querySelector("[data-turn-briefs]")).toBeNull();
    expect(within(s).getByRole("link", { name: "No wallet? Try the simulator" })).toHaveAttribute("href", "/try");
    expect(s.querySelector(".ps-meta a")!.getAttribute("href")).toBe("/try");
  });
});
