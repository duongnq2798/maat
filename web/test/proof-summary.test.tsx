import { readFileSync } from "node:fs";
import { join } from "node:path";
import { render, screen } from "@testing-library/react";
import { decodeEventLog, type Hex } from "viem";
import { describe, expect, it } from "vitest";
import ProofPage from "@/app/(site)/proof/page";
import { ProofSummary } from "@/app/(site)/proof/ProofSummary";
import briefsSnapshot from "@/content/generated/briefs-snapshot.json";
import decisionsSnapshot from "@/content/generated/decisions-snapshot.json";
import forkEvals from "@/content/generated/fork-evals.json";
import { SUMMARY_BLOCK, SUMMARY_LINES, SUMMARY_NOT_PROVEN, SUMMARY_REAL, SUMMARY_REHEARSAL } from "@/content/proof-summary";
import { BRIEFS, etDate } from "@/content/weighbook";
import { vaultAbi } from "@/lib/chain/abi";

/** The text a reader gets, with every no-break space as a space. */
const text = (el: Element) => (el.textContent ?? "").replace(/ /g, " ").replace(/\s+/g, " ").trim();

/** The vault's snapshot logs, decoded here with the ABI alone, not with the site's decoder the summary uses. */
const decoded = decisionsSnapshot.logs.flatMap((l) => {
  try {
    return [decodeEventLog({ abi: vaultAbi, topics: l.topics as [Hex, ...Hex[]], data: l.data as Hex, strict: true })];
  } catch {
    return [];
  }
});
const args = (e: (typeof decoded)[number]) => e.args as unknown as Record<string, unknown>;

describe("/proof's plain summary (story plan P1-6): every figure recounted from its committed file", () => {
  it("the real line counts the vault's Decision logs in the committed snapshot", () => {
    const rows = decoded.filter((e) => e.eventName === "Decision");
    expect(SUMMARY_REAL.total).toBe(rows.length);
    expect(SUMMARY_REAL.refused).toBe(rows.filter((e) => args(e).allowed === false).length);
    expect(SUMMARY_REAL.allowed).toBe(rows.filter((e) => args(e).allowed === true).length);
    expect(SUMMARY_REAL.allowed + SUMMARY_REAL.refused).toBe(SUMMARY_REAL.total);
  });

  it("the rehearsal line is the fork evals' headline, and its sentence would be false if one got through", () => {
    const h = forkEvals.headline;
    expect(SUMMARY_REHEARSAL).toEqual({ attempts: h.runs, proposed: h.breach, direct: h.direct, through: h.directAllowed, label: forkEvals.label });
    expect(h.directAllowed).toBe(0);
    expect(h.breach).toBe(0);
    // Every hand-built breach was stopped: refused with a reason, or by a revert, which the direct table counts apart.
    const reasons = forkEvals.table.direct.refusedReasons as Record<string, number>;
    expect(Object.values(reasons).reduce((a, b) => a + b, 0)).toBe(h.direct);
  });

  it("the not-proven line sums the vault's Funded logs and takes the outside briefs from the Brief snapshot", () => {
    const funded = decoded.filter((e) => e.eventName === "Funded");
    expect(SUMMARY_NOT_PROVEN.fundings).toBe(funded.length);
    const units = funded.reduce((s, e) => s + (args(e).amount as bigint), 0n);
    expect(BigInt(SUMMARY_NOT_PROVEN.fundedUsd) * 1_000_000n).toBe(units);
    expect(SUMMARY_NOT_PROVEN.outside).toBe(BRIEFS.outside);
    // Both snapshots stop at one block, and the summary's date is that block's.
    expect(Number(briefsSnapshot.block)).toBe(SUMMARY_BLOCK);
    expect(Number(decisionsSnapshot.block)).toBe(SUMMARY_BLOCK);
    expect(SUMMARY_NOT_PROVEN.asOf).toBe(etDate(briefsSnapshot.blockTime));
  });

  it("builds each sentence from those figures, in plain words", () => {
    const f = (k: number) => k.toLocaleString("en-US");
    expect(SUMMARY_LINES.real).toBe(
      `On Base, the vault has answered ${f(SUMMARY_REAL.total)} requests: ${f(SUMMARY_REAL.refused)} no, ${f(SUMMARY_REAL.allowed)} yes. Every answer is a public record anyone can check.`,
    );
    // Night Hall amendment 1, section 4 L8: tile 1's and tile 2's words.
    expect(SUMMARY_LINES.rehearsal).toBe(
      `${f(SUMMARY_REHEARSAL.attempts)} attempts to trick Claude: ${f(SUMMARY_REHEARSAL.proposed)} rule-breaking trades proposed. ${f(SUMMARY_REHEARSAL.direct)} bad trades sent straight to the vault: none got through.`,
    );
    expect(SUMMARY_LINES.notProven).toMatch(/^Maat is unaudited\. Its treasury is small on purpose: the owner funded it /);
    expect(SUMMARY_LINES.notProven).toContain(`, with $${f(SUMMARY_NOT_PROVEN.fundedUsd)}.`);
    expect(SUMMARY_LINES.notProven).toMatch(
      SUMMARY_NOT_PROVEN.outside === 0 ? /No brief has come from outside the team yet\.$/ : /come from outside the team\.$/,
    );
    expect(SUMMARY_LINES.asOf).toBe(`As of ${SUMMARY_NOT_PROVEN.asOf}, block ${f(SUMMARY_BLOCK)}. The counts below read Base now.`);
  });

  it("never says what the amendment bans, nor a bounty or a reward", () => {
    const all = Object.values(SUMMARY_LINES).join(" ");
    for (const banned of ["all refused", "1,136 of 1,136", "skipping Claude", "never fooled", "could not be tricked", "slipped", "bounty", "reward"]) {
      expect(all.toLowerCase(), banned).not.toContain(banned);
    }
    // "Got through" belongs to the hand-built breaches only (L8 tile 2).
    expect(all.match(/got through/g)).toHaveLength(1);
    expect(SUMMARY_LINES.rehearsal).toMatch(/straight to the vault: none got through\.$/);
  });
});

describe("the summary on the page", () => {
  it("prints the three lines, each with its kind on top and its way to the proof", () => {
    const { container } = render(<ProofSummary />);
    const section = screen.getByRole("region", { name: "What is proven, and what is not" });
    const lines = [...container.querySelectorAll<HTMLElement>("[data-proof-summary-line]")];
    expect(lines.map((l) => l.dataset.proofSummaryLine)).toEqual(["real", "rehearsal", "not-proven"]);
    expect(text(lines[0]!)).toContain(SUMMARY_LINES.real);
    expect(text(lines[1]!)).toContain(SUMMARY_LINES.rehearsal);
    expect(text(lines[2]!)).toContain(SUMMARY_LINES.notProven);
    expect(text(lines[2]!.firstElementChild!)).toBe("Not proven yet");
    expect(lines.map((l) => l.querySelector("a")!.getAttribute("href"))).toEqual(["/ledger", "/docs/security/fork-evals", "/docs/security/not-claimed"]);
    expect(text(section)).toContain(SUMMARY_LINES.asOf);
  });

  it("sets the rehearsal's fork label on its own line, word for word, with its link under it and no stray separator", () => {
    const { container } = render(<ProofSummary />);
    const line = container.querySelector('[data-proof-summary-line="rehearsal"]')!;
    const label = line.querySelector<HTMLElement>("[data-proof-summary-label]")!;
    expect(label.textContent).toBe(forkEvals.label);
    expect(label.className).toContain("block");
    const foot = label.parentElement!;
    expect(label.nextElementSibling?.getAttribute("href")).toBe("/docs/security/fork-evals");
    expect(foot.textContent).not.toContain("·");
  });

  it("never lets a card push a narrow phone sideways: each card may shrink, and below 360 px the chip's gloss is for screen readers only", () => {
    const { container } = render(<ProofSummary />);
    for (const li of container.querySelectorAll("[data-proof-summary-line]")) {
      expect(li.className.split(" ")).toEqual(expect.arrayContaining(["min-w-0", "max-[359px]:[&_.ev>span]:sr-only"]));
    }
  });

  it("keeps each number on the line of its word and each hyphenated word whole, with no broken escape", () => {
    const { container } = render(<ProofSummary />);
    const raw = container.textContent ?? "";
    expect(raw).not.toMatch(/00a0|\\u/);
    expect(raw).toContain(`${SUMMARY_REAL.total} requests`);
    expect(raw).toContain(`$${SUMMARY_NOT_PROVEN.fundedUsd}.`);
    expect(raw).not.toMatch(/\d [a-z$]/);
    const whole = [...container.querySelectorAll(".whitespace-nowrap")].map((e) => e.textContent);
    expect(whole).toContain("rule-breaking");
  });

  it("sits after the lead and before the counts, and leaves the counting rule word for word", () => {
    const { container } = render(<ProofPage />);
    const summary = container.querySelector("[data-proof-summary]")!;
    const lead = container.querySelector("p.lead")!;
    const counts = container.querySelector("#counts-title")!;
    expect(lead.compareDocumentPosition(summary) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(summary.compareDocumentPosition(counts) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // The §5 rule is still printed, after the summary (test/proof-rule.test.tsx holds it word for word).
    const rule = container.querySelector("[data-proof-rule]")!;
    expect(summary.compareDocumentPosition(rule) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("is a server component: its words ship in the HTML, not in a script", () => {
    const src = readFileSync(join(__dirname, "../app/(site)/proof/ProofSummary.tsx"), "utf8");
    expect(src).not.toMatch(/^\s*["']use client["']/m);
    const content = readFileSync(join(__dirname, "../content/proof-summary.ts"), "utf8");
    expect(content).not.toMatch(/^\s*["']use client["']/m);
  });
});
