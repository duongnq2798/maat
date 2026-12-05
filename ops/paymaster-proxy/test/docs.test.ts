import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEFAULT_DAILY_MAX, DEFAULT_PER_SENDER_MAX, MAAT_INBOX } from "../src/config.js";

const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
const wrangler = readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8");

describe("README.md", () => {
  it("never words sponsored fees as an incentive", () => {
    expect(readme).not.toMatch(/\b(?:rewards?|bonus(?:es)?|earn(?:s|ed|ing)?|airdrops?)\b|free gas|gasless giveaway/i);
  });

  it('names the app "Coinbase Wallet (formerly the Base App)", never a Base mini app', () => {
    expect(readme).not.toMatch(/base mini ?app/i);
    expect(readme).toContain("Coinbase Wallet (formerly the Base App)");
  });

  it("carries the CDP policy table of PLAN.md section 2.2", () => {
    expect(readme).toContain("| Network | Base Mainnet |");
    expect(readme).toContain(`| Contract allowlist | \`${MAAT_INBOX}\`, function \`brief(string)\` |`);
    expect(readme).toContain("| Per user | 3 UserOps and $0.10 a day |");
    expect(readme).toContain("| Per UserOp | max $0.05 |");
    expect(readme).toContain("| Global | $3, or the credit amount if lower |");
  });

  it("gives the deploy commands in order, and never a deploy without the secret step", () => {
    const steps = ["npm ci", "npx wrangler login", "npx wrangler secret put UPSTREAM_PAYMASTER_URL", "npx wrangler deploy"];
    const at = steps.map((step) => readme.indexOf(step));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });
});

describe("wrangler.toml", () => {
  it("holds vars only: no upstream URL and no kill switch, which are secrets", () => {
    expect(wrangler).not.toMatch(/^\s*UPSTREAM_PAYMASTER_URL\s*=/m);
    expect(wrangler).not.toMatch(/^\s*SPONSOR_OFF\s*=/m);
    expect(wrangler).not.toMatch(/https:\/\/(?!maatonbase)/);
  });

  it("sets the same caps as the code's defaults", () => {
    expect(wrangler).toMatch(new RegExp(`^PER_SENDER_MAX = "${DEFAULT_PER_SENDER_MAX}"$`, "m"));
    expect(wrangler).toMatch(new RegExp(`^DAILY_MAX = "${DEFAULT_DAILY_MAX}"$`, "m"));
  });

  it("binds the day counter as a SQLite-backed Durable Object, the kind the free plan offers", () => {
    expect(wrangler).toMatch(/name = "DAY_COUNTER"\s*\nclass_name = "DayCounter"/);
    expect(wrangler).toMatch(/new_sqlite_classes = \["DayCounter"\]/);
    expect(wrangler).toMatch(/^main = "src\/index.ts"$/m);
  });
});
