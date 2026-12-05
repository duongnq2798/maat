import { readFileSync } from "node:fs";
import { join } from "node:path";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import Page from "@/app/(site)/page";
import { OLD_ANCHORS } from "@/content/hero";
import { USAGE } from "../../skills/maat-market-guard/scripts/check.mjs";

// "For agent builders" points other agents at the market-guard skill: its two chain checks, /skill.md and the skill's
// folder on GitHub. Since the paper redesign (PLAN section 3 and PR 7) it is the docs' agent checklist's own section,
// "Ask the vault before you trade", and the landing's old #agents anchor leads there.

const mdx = readFileSync(join(__dirname, "../content/docs/concepts/agent-checklist.mdx"), "utf8");
/** The checklist's "Ask the vault before you trade" section, to the next heading or the end. */
const section = mdx.slice(mdx.indexOf("## Ask the vault before you trade"));

describe("the builders' section, on the docs' agent checklist", () => {
  it("leaves the landing, whose old #agents anchor leads to the section's heading", () => {
    const main = render(<Page />).container.querySelector("main")!;
    expect(main.querySelector("#agents")).toBeNull();
    expect(OLD_ANCHORS["#agents"]).toBe("/docs/concepts/agent-checklist#ask-the-vault-before-you-trade");
    expect(section.startsWith("## Ask the vault before you trade\n")).toBe(true);
    expect(section.slice(3).includes("\n## ")).toBe(false);
  });

  it("says the checks are read-only and need no key, and links /skill.md and the skill's source", () => {
    expect(section).toContain("read-only");
    expect(section).toContain("plain `eth_call` reads: no key, no wallet, no transaction");
    expect(section).toContain("with no dependencies or key");
    expect(section).toContain('<a href="/skill.md">/skill.md</a>');
    expect(section).toContain("[source](https://github.com/duongnq2798/maat/tree/main/skills/maat-market-guard)");
  });

  it("says what each check asks, as the landing's cards did, before its command", () => {
    expect(section).toMatch(/`market` asks whether the NYSE session is open now, on the calendar the vault checks[^`]*:\n\n```sh\nnode scripts\/check\.mjs market\n/);
    expect(section).toMatch(/`preview` asks whether the live vault would accept this intent now:\n\n```sh\nnode scripts\/check\.mjs preview /);
  });

  it("shows the two checks with commands the skill's usage gives", () => {
    const commands = [...section.matchAll(/```sh\n([^\n]+)\n\s*```/g)].map((m) => m[1]!.trim());
    expect(commands).toEqual(["node scripts/check.mjs market", "node scripts/check.mjs preview --action BUY --token NVDAc --amount 5"]);
    expect(USAGE).toContain("node scripts/check.mjs market");
    expect(USAGE).toContain("node scripts/check.mjs preview --action");
  });
});
