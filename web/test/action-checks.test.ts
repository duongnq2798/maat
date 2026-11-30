// @vitest-environment node
import { describe, expect, it } from "vitest";
import { ACTIONS } from "@/content/decisions";
import { CHECK_LABELS } from "@/content/engine";
import { FACTS } from "@/content/facts";
import { REASON_AT, REASON_RAISED_AT, REASONS, type RefusalCode } from "@/content/reasons";
import { ACTION_CHECKS, type OtherAction } from "@/lib/live/action-checks-table";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { readRepo, REPO_ROOT } from "./helpers/solidity";

// Which of the nine checks each payment and credit action shares with a trade (lib/live/action-checks-table.ts
// ACTION_CHECKS, which the replay prints), worked out again from the contracts. Each action's path through
// MandateVault._check is written here as the lines of contracts/src that can return its refusal, and each line's code
// places it among the nine as it does on a trade's path (content/reasons.ts REASON_AT). Which code a line returns comes
// from REASON_RAISED_AT, which test/reasons-json.test.ts holds to the sources line by line, so a line that moves fails
// there and a table that misreads the contract fails here.

const VAULT = "contracts/src/MandateVault.sol";
const GUARD = "contracts/src/GuardLib.sol";
type Line = readonly [file: string, line: number];
const v = (line: number): Line => [VAULT, line];
const g = (line: number): Line => [GUARD, line];
const key = ([file, line]: Line) => `${file}:${line}`;

/** The lines of _checkCollateralMove that a SUPPLY and a WITHDRAW_COLLATERAL both meet: the token, the adapter's support, the pause, the policy. */
const COLLATERAL_MOVE: Line[] = [v(323), v(325), v(327), v(329), v(331), v(332)];
/** _checkCollateralMarket, with GuardLib.collateralHealthy for each supplied stock: the market, then the collateral. */
const COLLATERAL_MARKET = (borrow: boolean): Line[] => [v(368), v(372), ...(borrow ? [v(374)] : []), g(85), g(86), g(88), g(89), g(91)];

/**
 * Every line each action's own list can return a refusal from, in the order the vault runs them, after the pause (line
 * 259, which every action but REPAY meets first). `withDebt`: what a WITHDRAW_COLLATERAL meets as well while debt is open.
 */
const PATHS: Record<OtherAction, { always: Line[]; withDebt?: Line[] }> = {
  SUPPLY: { always: [v(297), ...COLLATERAL_MOVE, v(335)] },
  WITHDRAW_COLLATERAL: { always: [v(297), ...COLLATERAL_MOVE, v(340), v(341), v(346)], withDebt: COLLATERAL_MARKET(false) },
  BORROW: { always: [v(297), v(308), v(309), ...COLLATERAL_MARKET(true), v(360), v(391), v(392)] },
  REPAY: { always: [v(297), v(300), v(302)] },
  PAY_EXPENSE: { always: [v(285), v(287), v(289)] },
};

/** A trade's lines: the pause, check 1, GuardLib.checkMarket's checks 2 to 7, the balance, then checks 8 and 9. */
const TRADE: Line[] = [v(259), v(266), g(46), g(47), g(48), g(51), g(52), g(55), g(59), g(60), v(274), v(277), v(279)];

/**
 * Lines that return a code a trade meets at one of the nine, for a test that is not that check: a REPAY's or a BORROW's
 * token must be USDC (not check 1's allowlist), and the credit adapter must support the stock. Each line, with the one
 * before it, must read as said.
 */
const OWN: Record<string, RegExp> = {
  [key(v(300))]: /intent\.token != usdc\) return Reason\.TOKEN_NOT_ALLOWED/,
  [key(v(308))]: /intent\.token != usdc\) return Reason\.TOKEN_NOT_ALLOWED/,
  [key(v(325))]: /ca\.supportsToken\(token\)[\s\S]*if \(!s\) return Reason\.TOKEN_NOT_ALLOWED/,
};

/** The functions that run after the checks have passed: the swap, the transfer and the credit call. */
const AFTER_CHECKS = new Set(["MandateVault._perform", "MandateVault._performCredit", "MandateVault._creditFailure"]);

const raised = new Map<string, RefusalCode>(REASONS.flatMap((c) => REASON_RAISED_AT[c].map((s) => [`${s.file}:${s.line}`, c] as const)));

/** The checks of the nine that `lines` meet: each line's code placed as on a trade's path, unless the line is its own. */
function nineOf(lines: readonly Line[]): number[] {
  const out = new Set<number>();
  for (const l of lines) {
    const code = raised.get(key(l));
    expect(code, `${key(l)} returns no refusal code in REASON_RAISED_AT`).toBeDefined();
    if (key(l) in OWN) continue;
    const at = REASON_AT[code!];
    if ("check" in at) out.add(at.check);
  }
  return [...out].sort((a, b) => a - b);
}

describe("which of the nine checks each payment and credit action shares with a trade", () => {
  it("lists every action but the two trades, in enum Action's order", () => {
    expect(Object.keys(ACTION_CHECKS)).toEqual(ACTIONS.filter((a) => a !== "BUY" && a !== "SELL"));
  });

  it("are the ones each action's lines in contracts/src meet", () => {
    for (const action of Object.keys(PATHS) as OtherAction[]) {
      const { always, withDebt } = PATHS[action];
      const table = ACTION_CHECKS[action];
      expect(table.always, action).toEqual(nineOf(always));
      expect(table.withDebt ?? [], action).toEqual(withDebt ? nineOf(withDebt).filter((n) => !table.always.includes(n)) : []);
    }
  });

  it("are numbers of the nine, each in order", () => {
    expect(CHECK_LABELS).toHaveLength(FACTS.checksPerTrade.value);
    for (const { always, withDebt = [] } of Object.values(ACTION_CHECKS)) {
      for (const list of [always, withDebt]) {
        expect([...list].sort((a, b) => a - b)).toEqual(list);
        for (const n of list) expect(n >= 1 && n <= FACTS.checksPerTrade.value).toBe(true);
      }
    }
  });

  it("follow the vault's dispatch: which function checks each action, and with which flag", () => {
    const src = readRepo(VAULT);
    for (const call of [
      "if (intent.action == Action.PAY_EXPENSE) return (_checkExpense(intent), 0);",
      "if (intent.action != Action.BUY && intent.action != Action.SELL) return (_checkCredit(intent), 0);",
      "if (a == Action.SUPPLY) return _checkCollateralMove(ca, intent, true);",
      "return _checkBorrow(ca, intent.amount);",
      "return _checkCollateralMove(ca, intent, false);",
      "return _checkCollateralMarket(ca, false);",
      "Reason r = _checkCollateralMarket(ca, true);",
    ]) {
      expect(src, call).toContain(call);
    }
  });

  it("count the lines that are an action's own check only where the source says so", () => {
    for (const [at, reads] of Object.entries(OWN)) {
      const [file, line] = [at.slice(0, at.lastIndexOf(":")), Number(at.slice(at.lastIndexOf(":") + 1))];
      const lines = readRepo(file).split(/\r?\n/);
      expect(`${lines[line - 2]}\n${lines[line - 1]}`, at).toMatch(reads);
    }
  });

  it("leave no line in contracts/src that returns a refusal before the vault acts off a trade's path and every action's", () => {
    const before = REASONS.flatMap((c) => REASON_RAISED_AT[c].filter((s) => !AFTER_CHECKS.has(s.fn)).map((s) => `${s.file}:${s.line}`));
    const covered = new Set([...TRADE, ...Object.values(PATHS).flatMap((p) => [...p.always, ...(p.withDebt ?? [])])].map(key));
    expect(before.filter((k) => !covered.has(k))).toEqual([]);
    expect([...covered].filter((k) => !raised.has(k))).toEqual([]);
  });

  it("has a row in the docs' table of other actions for each", () => {
    const docs = readRepo("web/content/docs/concepts/nine-checks.mdx");
    const rows = [...docs.matchAll(/^\| `([A-Z_]+)` \|/gm)].map((m) => m[1]);
    expect(rows).toEqual(expect.arrayContaining(Object.keys(ACTION_CHECKS)));
  });

  it("is imported by the replay alone in the site's code, so /ask, which prints only the words, never ships the table", () => {
    const importers = ["app", "components", "lib"]
      .flatMap((dir) => readdirSync(join(REPO_ROOT, "web", dir), { recursive: true, encoding: "utf8" }).map((f) => `${dir}/${f.replaceAll("\\", "/")}`))
      .filter((f) => /\.tsx?$/.test(f) && readRepo(`web/${f}`).includes("@/lib/live/action-checks-table"));
    expect(importers).toEqual(["lib/chain/replay.ts"]);
  });
});
