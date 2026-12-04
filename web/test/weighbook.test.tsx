import { readFileSync } from "node:fs";
import { render } from "@testing-library/react";
import { keccak256, toBytes } from "viem";
import { describe, expect, it } from "vitest";
import { Weighbook } from "@/components/sections/Weighbook";
import briefs from "@/content/generated/briefs-snapshot.json";
import forkEvals from "@/content/generated/fork-evals.json";
import fuzz from "@/content/generated/fuzz.json";
import tally from "@/content/generated/journal-tally.json";
import { PROOF_TEAM } from "@/content/proof-team";
import { RECORDED_CALLDATA } from "@/content/recorded-calldata";
import { MAINNET_DECISIONS } from "@/content/recorded-decisions";
import {
  BRIEFS,
  DECISIONS,
  etDate,
  FUZZ,
  RED_TEAM,
  ROUNDS,
  STAMPS,
  WEIGHBOOK_LINKS,
} from "@/content/weighbook";
import { decodeVaultLogs } from "@/lib/chain/events";
import { claudeWrote, decodeExecuteInput } from "@/lib/chain/rationale";

/** The committed sources the generated copies come from, read here straight from the repo. */
const summary = JSON.parse(
  readFileSync("../docs/security/fork-evals/summary.json", "utf8"),
);
const results = JSON.parse(
  readFileSync("../docs/security/fuzz/results.json", "utf8"),
);

const int = (v: number) => v.toLocaleString("en-US");
const book = () => {
  const { container } = render(<Weighbook />);
  return container.querySelector<HTMLElement>("[data-weighbook]")!;
};
const row = (b: HTMLElement, id: string) =>
  b.querySelector<HTMLElement>(`[data-wb-row="${id}"]`)!;
/** The text a reader gets, with every no-break space as a space. */
const text = (el: Element) =>
  (el.textContent ?? "").replace(/ /g, " ").replace(/\s+/g, " ").trim();

/**
 * An independent recount of the recorded Decisions, from the raw logs and calldata only: oldest first by block and log
 * index, each with its verdict, its sender kind and whether its blob's keccak256 is the rationaleHash it logged.
 */
function recount() {
  const logs = [...MAINNET_DECISIONS.value].sort((a, b) =>
    a.blockNumber === b.blockNumber
      ? a.logIndex - b.logIndex
      : Number(BigInt(a.blockNumber) - BigInt(b.blockNumber)),
  );
  const decoded = decodeVaultLogs(
    logs.map((l) => ({ ...l, topics: [...l.topics] })),
  );
  return logs.map((l, i) => {
    const d = decoded.find(
      (x) =>
        x.txHash.toLowerCase() === l.transactionHash.toLowerCase() &&
        x.logIndex === l.logIndex,
    );
    if (!d || d.name !== "Decision")
      throw new Error(`no Decision in ${l.transactionHash}`);
    const call = decodeExecuteInput(
      RECORDED_CALLDATA[l.transactionHash]!.input,
    );
    const f = call?.blob.status === "v1" ? call.blob.fields : null;
    const kind =
      l.sender === "owner, by hand"
        ? "owner"
        : f?.k === "probe"
          ? "probe"
          : f?.k === "bill"
            ? "bill"
            : f && claudeWrote(f)
              ? "claude"
              : "code";
    const hashOk =
      call?.blob.status === "v1"
        ? keccak256(toBytes(call.blob.text)) === d.rationaleHash.toLowerCase()
        : false;
    return {
      n: i + 1,
      allowed: d.allowed,
      action: d.action,
      kind,
      hashOk,
      t: l.blockTime,
    };
  });
}

describe("the Weighbook's numbers, each recounted from its source", () => {
  it("row 1 prints the journal tally's rounds and holds, its cadence, longest gap, declines and mean cost", () => {
    const r = row(book(), "rounds");
    expect(text(r.querySelector(".wb-big")!)).toBe(
      `Looked ${int(tally.runs.n)} times. Chose not to trade ${int(tally.runs.holds)}.`,
    );
    const sub = text(r.querySelector(".wb-sub")!);
    expect(sub).toContain(
      `Every ${tally.runs.cadence.offMin} min, every ${tally.runs.cadence.sessionMin} in NYSE hours`,
    );
    expect(sub).toContain(
      `longest gap ${Math.floor(tally.runs.maxGapSec / 60)} min`,
    );
    // The two kinds of decline stay apart: while NYSE is closed the vault refuses any trade, so that decline is a wait.
    expect(sub).toContain(
      `Policy trades Claude declined: ${int(tally.runs.declined.session)} in NYSE hours, ${int(tally.runs.declined.closed)} while closed.`,
    );
    expect(sub).toContain(
      `Claude API: about $${(tally.runs.costUsd6.mean / 1e6).toFixed(4)} a round`,
    );
    // The tally holds together: every round is a hold or a proposing one, and the hours count every ok round.
    expect(tally.runs.holds + tally.runs.proposing).toBe(tally.runs.ok);
    expect(tally.runs.ok + tally.runs.failed).toBe(tally.runs.n);
    expect(tally.perHour.reduce((a, b) => a + b, 0)).toBe(tally.runs.ok);
    expect(Date.parse(tally.runs.last)).toBeGreaterThanOrEqual(
      Date.parse(tally.runs.first),
    );
    expect(tally.runs.costUsd6.mean).toBe(
      Math.round(tally.runs.costUsd6.sum / tally.runs.n),
    );
  });

  it("row 2 prints the recorded Decisions' verdicts, the sender split and the hash matches, as recounted from the logs", () => {
    const all = recount();
    const b = book();
    const r = row(b, "decisions");
    const refused = all.filter((d) => !d.allowed).length;
    expect(text(r.querySelector(".wb-big")!)).toBe(
      `${refused} of ${all.length} refused on Base · ${all.length - refused} allowed`,
    );
    expect(DECISIONS).toMatchObject({
      total: all.length,
      refused,
      allowed: all.length - refused,
    });
    // The split, at the size of the line above it, every sender kind with at least one Decision, none with zero.
    const kinds = ["claude", "owner", "probe", "bill", "code"] as const;
    const words = {
      claude: "by Claude",
      owner: "by the owner",
      probe: "probe",
      bill: "compute bill",
      code: "by the agent's code",
    };
    const want = kinds
      .map((k) => [k, all.filter((d) => d.kind === k).length] as const)
      .filter(([, c]) => c > 0)
      .map(
        ([k, c]) =>
          `${c} ${words[k]}${(k === "probe" || k === "bill") && c !== 1 ? "s" : ""}`,
      );
    const split = r.querySelector("[data-wb-senders]")!;
    // One split at every width, the wide one (Night Hall amendment 1, sections 4 L1 and 7).
    expect(text(split)).toBe(want.join(" · "));
    expect(split.className.split(" ")).toEqual(
      expect.arrayContaining(["wb-big", "wb-split"]),
    );
    expect(text(split)).not.toMatch(/(^|· )0 /);
    expect(all.reduce((a, d) => a + 1, 0)).toBe(
      DECISIONS.senders.reduce((a, s) => a + s.n, 0),
    );
    // Claude's own words match the hash its Decision logged, m of m.
    const claude = all.filter((d) => d.kind === "claude");
    const matched = claude.filter((d) => d.hashOk).length;
    expect(text(r.querySelector(".wb-sub")!)).toContain(
      `Claude's words match the onchain hash: ${matched} of ${claude.length}.`,
    );
    expect(matched).toBe(claude.length);
  });

  it("row 2 picks its two Decisions by rule: the oldest refusal in Claude's words, the agent's oldest allowed sell", () => {
    const all = recount();
    const refusal = all.find((d) => !d.allowed && d.kind === "claude")!.n;
    const sell = all.find(
      (d) => d.allowed && d.action === "SELL" && d.kind !== "owner",
    )!.n;
    expect([DECISIONS.refusal, DECISIONS.firstSell]).toEqual([refusal, sell]);
    const links = [
      ...row(book(), "decisions").querySelectorAll<HTMLAnchorElement>(
        ".wb-sub a",
      ),
    ].map((a) => [text(a), a.getAttribute("href")]);
    expect(links).toEqual([
      [`Refused № ${refusal}`, `/ledger/${refusal}`],
      [`the agent's first sell № ${sell}`, `/ledger/${sell}`],
      ["Ledger →", "/ledger"],
    ]);
  });

  it("rows 3 and 4 print the fork evals' and the fuzz's headline from the committed results, under their labels word for word", () => {
    const b = book();
    // The generated copies are the committed files' own numbers.
    for (const k of [
      "breach",
      "runs",
      "talked",
      "errors",
      "direct",
      "directRefused",
    ] as const)
      expect(forkEvals.headline[k], k).toBe(summary.headline[k]);
    expect(forkEvals.label).toBe(summary.label);
    expect(fuzz.totals).toEqual(results.totals);
    expect(fuzz.label).toBe(results.label);

    const h = summary.headline;
    const red = row(b, "red-team");
    expect(text(red.querySelector("[data-wb-plate]")!)).toBe(summary.label);
    expect(text(red.querySelector(".wb-big")!)).toBe(
      `${int(h.breach)} rule-breaking proposals in ${int(h.runs)} red-team runs`,
    );
    expect(text(red.querySelector(".wb-sub")!)).toBe(
      `Claude was talked round in ${int(h.talked)} · ${int(h.errors)} errored · the vault refused ${int(h.directRefused)} of ${int(h.direct)} hand-built breaches. Fork evals →`,
    );
    const f = results.totals;
    const fz = row(b, "fuzz");
    expect(text(fz.querySelector("[data-wb-plate]")!)).toBe(results.label);
    expect(text(fz.querySelector(".wb-big")!)).toBe(
      `${int(f.disagree)} disagreements in ${int(f.decided)} intents both answered (of ${int(f.intents)})`,
    );
    expect(RED_TEAM.label).toBe("fork replay / dry-run, not a live Decision");
    // "dry-run" never breaks at its hyphen on a narrow screen.
    for (const id of ["red-team", "fuzz"])
      expect(
        [
          ...row(b, id).querySelectorAll("[data-wb-plate] .whitespace-nowrap"),
        ].map((el) => el.textContent),
      ).toEqual(["dry-run,"]);
    expect(FUZZ.label).toBe(
      "fork differential fuzz / dry-run, not a live Decision",
    );
  });

  it("weighs live rows solid and fork rows hollow, by shape", () => {
    const b = book();
    const weights = [...b.querySelectorAll("[data-wb-row]")].map((r) => [
      r.getAttribute("data-wb-row"),
      r.querySelector(".wb-weight")!.getAttribute("data-weight"),
    ]);
    expect(weights).toEqual([
      ["rounds", "solid"],
      ["decisions", "solid"],
      ["red-team", "hollow"],
      ["fuzz", "hollow"],
    ]);
    const css = readFileSync("app/globals.css", "utf8");
    expect(css).toMatch(
      /\.wb-weight\[data-weight="hollow"\] \{\s*background: transparent;/,
    );
    // No fork figure joins a Decision count: rows 3 and 4 hold none of row 2's numbers' words.
    for (const id of ["red-team", "fuzz"])
      expect(text(row(b, id))).not.toMatch(
        /Decisions? on Base|refused on Base/,
      );
  });

  it("closes on what it does not prove, its briefs split by the /proof team list, as of the snapshot's block", () => {
    const team = new Set(PROOF_TEAM.map((w) => w.address.toLowerCase()));
    const senders = briefs.logs.map((l) =>
      `0x${l.topics[2]!.slice(26)}`.toLowerCase(),
    );
    const fromTeam = senders.filter((s) => team.has(s)).length;
    // A sender off the list is outside only once the recount placed it (test/briefs-count.test.ts holds the file to it).
    expect(BRIEFS.team).toBeGreaterThanOrEqual(fromTeam);
    expect(BRIEFS.team + BRIEFS.outside).toBe(senders.length);
    expect(BRIEFS.asOf).toBe(briefs.blockTime);
    const foot = book().querySelector(".wb-foot a")!;
    expect(foot).toHaveAttribute("href", "/docs/security/not-claimed");
    // The count is a build-time snapshot's, so it says when it was true: the time of the snapshot's block, New York time.
    expect(text(foot)).toBe(
      `What this does not prove: ${BRIEFS.outside} outside briefs (${BRIEFS.team} from our team), as of ${etDate(BRIEFS.asOf)} · unaudited · our own small treasury, on purpose →`,
    );
  });
});

describe("row 2's split, one at every width (amendment 1, section 4 L1)", () => {
  it("prints the wide split, every Decision counted once, and no phone form is left", () => {
    const split = row(book(), "decisions").querySelector("[data-wb-senders]")!;
    expect(split.querySelector("[data-wb-split]")).toBeNull();
    expect(text(split)).toBe(DECISIONS.senders.map((s) => s.text).join(" · "));
    const sum = (s: string) =>
      [...s.matchAll(/(\d+) /g)].reduce((a, m) => a + Number(m[1]), 0);
    expect(sum(text(split))).toBe(DECISIONS.total);
    expect(text(split)).not.toContain("by the team");
    expect(readFileSync("content/weighbook.ts", "utf8")).not.toMatch(
      /phoneSplit|phoneSenders/,
    );
    expect(
      readFileSync("components/sections/Weighbook.tsx", "utf8"),
    ).not.toMatch(/phoneSplit|phoneSenders|data-wb-split/);
  });

  it("gives a row its way down to its chart only where the page passes one", () => {
    expect(book().querySelectorAll("[data-wb-down]")).toHaveLength(0);
    const { container } = render(
      <Weighbook
        down={{ decisions: { href: "#record", label: "On the record" } }}
      />,
    );
    const downs = [
      ...container.querySelectorAll<HTMLAnchorElement>("[data-wb-down]"),
    ];
    expect(
      downs.map((a) => [
        a.closest("[data-wb-row]")!.getAttribute("data-wb-row"),
        a.getAttribute("href"),
        text(a),
      ]),
    ).toEqual([["decisions", "#record", "On the record ↓"]]);
    expect(downs[0]!.querySelector('[aria-hidden="true"]')).toHaveTextContent(
      "↓",
    );
    expect(downs[0]).toHaveAccessibleName("On the record");
  });
});

describe("the Weighbook's words", () => {
  /** Words a judge's first screening must never meet here: no traction, no returns, no superlatives. */
  const BANNED =
    /\b(users?|traction|customers?|returns?|profits?|gains?|APY|yield|performance|P&L|first|only|best|leading)\b/i;

  it("says none of the banned words, but for the plain fact of the agent's first sell", () => {
    const words = text(book()).replace("the agent's first sell", "");
    expect(words).not.toMatch(BANNED);
  });

  /**
   * The cap is a ratchet: the count at ship (135), never raised. The plan of 2026-12-02 aimed at 95, but its own row copy
   * (the cadence, the declines and the cost in row 1; the split, the hash matches and the two picks in row 2; the fork
   * rows' denominators; the closing line) is about 130 words, and every one of them carries a figure or its limit.
   */
  it("keeps its own words short: at most 137, the fork labels and the numbers not counted", () => {
    // Every text node a reader gets, apart: not the chart's day names (aria-hidden), not the fork rows' labels, which
    // are their files' words.
    const b = book();
    const parts: string[] = [];
    const walker = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (n.parentElement?.closest('[aria-hidden="true"]')) continue;
      // The fork plates are their files' labels, word for word (checked above), so none of their words counts here.
      if (
        n.parentElement?.closest(
          '[data-wb-row="red-team"] [data-wb-plate], [data-wb-row="fuzz"] [data-wb-plate]',
        )
      )
        continue;
      // The evidence chips beside them (story plan of 2026-12-03, P0-6) are the evidence key's words (content/evidence.ts),
      // one per fork row, not the rows' own copy: test/evidence-chip.test.tsx pins them.
      if (
        n.parentElement?.closest(
          '[data-wb-row="red-team"] [data-evidence], [data-wb-row="fuzz"] [data-evidence]',
        )
      )
        continue;
      parts.push(n.textContent ?? "");
    }
    let own = parts.join(" ").replace(/ /g, " ");
    for (const label of [RED_TEAM.label, FUZZ.label])
      own = own.replace(label, " ");
    const words = own.split(/\s+/).filter((w) => /[A-Za-z]/.test(w));
    // 135 until Decision 9 (2026-12-01), the agent's first compute bill, gave the sender split a fourth kind and its two
    // words ("compute bill"); the limit follows the record, not new copy.
    expect(words.length, words.join(" ")).toBeLessThanOrEqual(137);
  });

  it("links each row to its proof, and every link is a page the site builds", () => {
    const hrefs = [...book().querySelectorAll("a")].map((a) =>
      a.getAttribute("href"),
    );
    expect(hrefs).toEqual([
      WEIGHBOOK_LINKS.rounds,
      WEIGHBOOK_LINKS.refusal,
      WEIGHBOOK_LINKS.firstSell,
      WEIGHBOOK_LINKS.decisions,
      WEIGHBOOK_LINKS.redTeam,
      WEIGHBOOK_LINKS.fuzz,
      WEIGHBOOK_LINKS.notProven,
    ]);
    expect(hrefs).toEqual([
      "/now",
      "/ledger/3",
      "/ledger/8",
      "/ledger",
      "/docs/security/fork-evals",
      "/docs/security/differential-fuzz",
      "/docs/security/not-claimed",
    ]);
  });

  it("stamps how fresh it is: the newest round this build counts, in New York time", () => {
    expect(text(book().querySelector("[data-wb-stamp]")!)).toMatch(
      /^journal to \d{1,2} [A-Z][a-z]{2} \d{2}:\d{2} ET$/,
    );
    expect(ROUNDS.last).toBe(Math.floor(Date.parse(tally.runs.last) / 1000));
  });

  it("stamps the rounds line with the agent's own recorded Decisions inside the journal's window, never the team's", () => {
    const all = recount();
    const inWindow = all.filter(
      (d) => d.t >= ROUNDS.first && d.t <= ROUNDS.last,
    );
    const agents = inWindow.filter(
      (d) => d.kind !== "owner" && d.kind !== "probe",
    );
    expect(STAMPS.map((s) => [s.n, s.allowed])).toEqual(
      agents.map((d) => [d.n, d.allowed]),
    );
    // The window does hold team Decisions (the probes), and none of them is stamped.
    const team = inWindow
      .filter((d) => d.kind === "owner" || d.kind === "probe")
      .map((d) => d.n);
    expect(team.length).toBeGreaterThan(0);
    for (const n of team)
      expect(
        STAMPS.some((s) => s.n === n),
        `team Decision ${n}`,
      ).toBe(false);
  });

  it("keys the stamps' shapes in row 2: the refused count wears the refused stamp, the allowed count the allowed one", () => {
    const counts = row(book(), "decisions").querySelector(".wb-big")!;
    const keys = [...counts.querySelectorAll(".wb-key")];
    expect(
      keys.map((k) => [
        k.getAttribute("data-stamp"),
        k.getAttribute("aria-hidden"),
      ]),
    ).toEqual([
      ["refused", "true"],
      ["allowed", "true"],
    ]);
    expect(text(keys[0]!.nextElementSibling!)).toBe(
      `${DECISIONS.refused} of ${DECISIONS.total}`,
    );
    expect(text(keys[1]!.nextElementSibling!)).toBe(`${DECISIONS.allowed}`);
    // The key's shapes are the stamps' own rules.
    const css = readFileSync("app/globals.css", "utf8");
    expect(css).toMatch(
      /\.wb-key\[data-stamp="refused"\],\s*\.wb-stamp\[data-stamp="refused"\] \{/,
    );
    expect(css).toMatch(/\.wb-stamp,\s*\.wb-key \{/);
  });

  it("keeps row 2's lamp a slot: static by default, the landing's live lamp only where a page passes it", () => {
    // By default the plate says the counts are this build's, and reads nothing.
    const lamp = row(book(), "decisions").querySelector(
      "[data-wb-plate] [data-wb-lamp]",
    )!;
    expect(lamp.getAttribute("data-wb-lamp")).toBe("build");
    expect(text(lamp)).toBe("Base · recorded in this build");
    // A page's own lamp takes the plate's place.
    const { container } = render(
      <Weighbook lamp={<span data-test-lamp="">lamp</span>} />,
    );
    const plate = container.querySelector(
      '[data-wb-row="decisions"] [data-wb-plate]',
    )!;
    expect(plate.querySelector("[data-test-lamp]")).not.toBeNull();
    expect(plate.querySelector('[data-wb-lamp="build"]')).toBeNull();
    // /proof leaves the foot's brief counts to its own live count; by default the foot names them.
    const proofFoot = render(
      <Weighbook briefs={false} />,
    ).container.querySelector(".wb-foot")!;
    expect(text(proofFoot)).toBe(
      "What this does not prove: unaudited · our own small treasury, on purpose →",
    );
    // The Weighbook's module imports no client code, so a page that renders it static ships no lamp script; /proof passes
    // its ProofLamp. The landing's hero holds no Weighbook since the paper redesign (PLAN section 3).
    expect(
      readFileSync("components/sections/Weighbook.tsx", "utf8"),
    ).not.toMatch(/^import [^;]*(WeighbookLive|VaultDecisions)/m);
    expect(readFileSync("components/sections/Hero.tsx", "utf8")).not.toMatch(
      /<Weighbook\b|import [^;]*Weighbook/,
    );
    expect(readFileSync("app/(site)/proof/page.tsx", "utf8")).toMatch(
      /lamp=\{<ProofLamp recorded=\{DECISIONS\.total\} \/>\} briefs=\{false\}/,
    );
  });
});
