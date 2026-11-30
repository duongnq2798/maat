// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { REPO_ROOT, readRepo } from "./helpers/solidity";

// The repository is also a Claude Code plugin marketplace. .claude-plugin/marketplace.json lists one plugin, maat,
// whose root is the market-guard skill's own folder: Claude Code copies that folder, and nothing above it, into its
// plugin cache. The folder's SKILL.md loads as the skill /maat:maat-market-guard, and commands/verify.md is
// /maat:verify, which runs the folder's verify.mjs. `claude plugin validate .` is the authoritative check; these
// tests hold the files to the shape it passed and to the README and docs that tell people how to install it.

const DIR = "skills/maat-market-guard";
const lf = (rel: string) => readRepo(rel).replace(/\r\n/g, "\n");
const json = (rel: string) => JSON.parse(readRepo(rel)) as Record<string, unknown>;
const marketplace = json(".claude-plugin/marketplace.json");
const plugin = json(`${DIR}/.claude-plugin/plugin.json`);
const entries = marketplace.plugins as Record<string, unknown>[];
const command = lf(`${DIR}/commands/verify.md`);
const readme = lf("README.md");
const docsPage = lf("web/content/docs/guides/verify-by-hand.mdx");

/** The first ```bash block after the line `marker`. */
function bashAfter(md: string, marker: string): string {
  const at = md.indexOf(marker);
  expect(at, `"${marker}" not found`).toBeGreaterThanOrEqual(0);
  const m = /```bash\n([\s\S]*?)\n```/.exec(md.slice(at));
  expect(m, `no bash block after "${marker}"`).not.toBeNull();
  return m![1]!;
}

describe("the Claude Code plugin marketplace", () => {
  it("is named maat and lists one plugin, maat, from the market-guard skill's folder", () => {
    expect(Object.keys(marketplace)).toEqual(["name", "owner", "description", "plugins"]);
    expect(marketplace.name).toBe("maat");
    expect(marketplace.owner).toEqual({ name: "Maat", url: "https://maatonbase.xyz" });
    expect(entries).toHaveLength(1);
    expect(Object.keys(entries[0]!)).toEqual(["name", "source", "description", "category", "tags"]);
    expect(entries[0]).toMatchObject({ name: "maat", source: `./${DIR}` });
  });

  it("gives the plugin a manifest with the entry's name, MIT like the repository, and no version", () => {
    expect(plugin.name).toBe(entries[0]!.name);
    // Metadata fields only. The manifest reference says Claude Code v2.0.15 to v2.1.75 reject a manifest that has the
    // newer `engines` key, so none of the newer keys is used. No "version" either: Claude Code then versions each
    // install by the commit of the plugin's folder, so `claude plugin update` picks up a change to it.
    // `claude plugin validate` warns about the missing version and passes.
    expect(Object.keys(plugin)).toEqual(["name", "description", "author", "homepage", "repository", "license", "keywords"]);
    expect(plugin.license).toBe("MIT");
    expect(readRepo("LICENSE")).toMatch(/^MIT License/);
    expect(plugin.repository).toBe("https://github.com/duongnq2798/maat");
  });

  it("keeps the plugin to the skill's folder: the skill, its scripts, one command, one MCP server and the site's icon", () => {
    expect(readdirSync(join(REPO_ROOT, DIR)).sort()).toEqual(
      [".claude-plugin", ".mcp.json", "SKILL.md", "catalog.json", "commands", "logo.svg", "scripts"].sort(),
    );
    expect(readdirSync(join(REPO_ROOT, DIR, ".claude-plugin")).sort()).toEqual(["icon.png", "plugin.json"]);
    expect(readdirSync(join(REPO_ROOT, DIR, "commands"))).toEqual(["verify.md"]);
    const icon = readFileSync(join(REPO_ROOT, DIR, ".claude-plugin/icon.png"));
    expect(icon.equals(readFileSync(join(REPO_ROOT, "web/brand/out/icon-512.png")))).toBe(true);
  });
});

describe("the plugin's MCP server", () => {
  it("is declared in .mcp.json at the plugin's root, which Claude Code reads by default, and runs the folder's mcp.mjs with node", () => {
    expect(json(`${DIR}/.mcp.json`)).toEqual({ mcpServers: { maat: { command: "node", args: ["${CLAUDE_PLUGIN_ROOT}/scripts/mcp.mjs"] } } });
    expect(readdirSync(join(REPO_ROOT, DIR, "scripts"))).toContain("mcp.mjs");
    expect(plugin).not.toHaveProperty("mcpServers");
  });

  it("is named, with its four tools, in the README and the docs", () => {
    for (const text of [readme, docsPage]) {
      for (const tool of ["ask_vault", "market_session", "read_decision", "draft_brief"]) expect(text).toContain(`\`${tool}\``);
      expect(text).toContain("skills/maat-market-guard/scripts/mcp.mjs");
    }
  });
});

describe("/maat:verify", () => {
  const front = /^---\n([\s\S]*?)\n---\n/.exec(command);
  const meta = parse(front?.[1] ?? "") as Record<string, unknown>;

  it("runs only when the user types it, and says what it takes", () => {
    expect(Object.keys(meta)).toEqual(["description", "argument-hint", "disable-model-invocation"]);
    expect(meta["disable-model-invocation"]).toBe(true);
    expect(meta["argument-hint"]).toBe("[tx hash] [journal file or https URL]");
    expect(command).toContain("The user's arguments: `$ARGUMENTS`");
  });

  it("runs the plugin's own verify.mjs against the public Base RPC", () => {
    expect(readdirSync(join(REPO_ROOT, DIR, "scripts"))).toContain("verify.mjs");
    expect(command).toContain('node "${CLAUDE_PLUGIN_ROOT}/scripts/verify.mjs" --tx <tx> --rpc https://mainnet.base.org');
  });

  it("checks, with no arguments, the same transaction and journal as the README's first lines", () => {
    const tx = /transaction\s+`(0x[0-9a-f]{64})`/.exec(command)?.[1];
    const journal = /the journal\s+`(https:\/\/[^`]+\.jsonl)`/.exec(command)?.[1];
    expect(tx).toBeDefined();
    expect(journal).toBeDefined();
    expect(readme).toContain(`--tx ${tx} --rpc https://mainnet.base.org`);
    expect(readme).toContain(`--journal ${journal}`);
  });

  it("names every exit code verify.mjs has", () => {
    for (const code of ["`0` PASS", "`1` FAIL", "`2` PENDING", "`3`"]) expect(command).toContain(code);
  });
});

describe("installing the plugin", () => {
  const install = "claude plugin marketplace add duongnq2798/maat\nclaude plugin install maat@maat";

  it("the README and the docs give the same two commands", () => {
    expect(bashAfter(readme, "### Use it from Claude Code")).toBe(install);
    expect(bashAfter(docsPage, "### In Claude Code: /maat:verify")).toBe(install);
  });

  it("the README carries the one-step line claude plugin validate looks for", () => {
    expect(readme).toContain("/plugin install maat --marketplace duongnq2798/maat");
  });
});
