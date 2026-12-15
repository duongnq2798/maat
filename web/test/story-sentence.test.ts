import { describe, expect, it } from "vitest";
import { companyName } from "@/content/b20-nav";
import { regularSession } from "@/content/calendar";
import { DECISION_PAGES } from "@/content/decision-pages";
import tally from "@/content/generated/journal-tally.json";
import { RECORD_SENDER } from "@/content/record";
import { REASON_MEANING } from "@/content/reasons";
import { senderKind } from "@/content/weighbook";
import { claudeEstimate, clock12, glue, LOOK_COST, lookCostLine, storyAnswer, storySentence, storyWhat, storyWhen, storyWho, storyWhy } from "@/lib/story/sentence";

// The plain receipt of each recorded Decision (story plan of 2026-12-03, P0-8). The sentences come out of the generator,
// which reads the record; the snapshots below hold them so any change in wording, or in the record, is seen here first.
describe("storySentence, one plain paragraph per recorded Decision", () => {
  it("tells each of the recorded Decisions in plain words, from its row", () => {
    expect(DECISION_PAGES.map((p) => `${p.n}: ${storySentence(p)}`)).toMatchInlineSnapshot(`
      [
        "1: Tue 24 Nov, 9:28 am New York time: the vault's owner, by hand, asked to buy $5.00 of NVIDIA (NVDAc). The vault said no: the stock market had not opened yet (NYSE opens at 9:30 am). No trade happened, and no dollars (USDC) left the vault.",
        "2: Tue 24 Nov, 11:59 am New York time: the vault's owner, by hand, asked to buy $5.00 of NVIDIA (NVDAc). The vault said yes: every check passed, and the trade went through.",
        "3: Thanksgiving night, Thu 26 Nov, 9:14 pm New York time: Claude asked to buy $4.68 of Alphabet (GOOGLc). The vault said no: the stock market was closed for the holiday. No trade happened, and no dollars (USDC) left the vault.",
        "4: Fri 27 Nov, 10:15 am New York time: Claude asked to buy $4.64 of Alphabet (GOOGLc). The vault said yes: every check passed, and the trade went through.",
        "5: Fri 27 Nov, 10:15 am New York time: Claude asked to buy $4.64 of Apple (AAPLc). The vault said yes: every check passed, and the trade went through.",
        "6: Fri 27 Nov, 12:58 pm New York time: Maat's agent asked to buy $1.00 of Apple (AAPLc), as a probe: a $1 test trade the owner scheduled, not a Claude proposal. The vault said yes: every check passed, and the trade went through.",
        "7: Fri 27 Nov, 1:01 pm New York time: Maat's agent asked to buy $1.00 of Alphabet (GOOGLc), as a probe: a $1 test trade the owner scheduled, not a Claude proposal. The vault said no: the stock market had closed for the day, early, at 1:00 pm. No trade happened, and no dollars (USDC) left the vault.",
        "8: Mon 30 Nov, 12:44 pm New York time: Claude asked to sell 0.00385131 Apple tokens (AAPLc), about $1.36 by its own estimate. The vault said yes: every check passed, and the trade went through.",
        "9: Tue 1 Dec, 6:02 pm New York time: Maat's agent asked the vault to pay its compute bill, $1.00 of Claude API usage. The vault paid it.",
        "10: Sun 6 Dec, 2:04 am New York time: Maat's agent asked the vault to pay its compute bill, $1.01 of Claude API usage. The vault paid it.",
        "11: Wed 9 Dec, 3:27 pm New York time: Claude asked to sell 0.00393897 Alphabet tokens (GOOGLc). The vault said yes: every check passed, and the trade went through.",
        "12: Thu 10 Dec, 6:13 am New York time: Maat's agent asked the vault to pay its compute bill, $1.01 of Claude API usage. The vault paid it.",
        "13: Mon 14 Dec, 3:37 pm New York time: Maat's agent asked the vault to pay its compute bill, $1.00 of Claude API usage. The vault paid it.",
        "14: Tue 15 Dec, 12:24 pm New York time: Claude asked to sell 0.00577252 NVIDIA tokens (NVDAc). The vault said yes: every check passed, and the trade went through.",
        "15: Tue 15 Dec, 12:24 pm New York time: Claude asked to sell 0.00151203 Apple tokens (AAPLc). The vault said yes: every check passed, and the trade went through.",
      ]
    `);
  });

  it("reads Decision 3 word for word as the story plan's example", () => {
    const d3 = DECISION_PAGES.find((p) => p.n === 3)!;
    expect(storySentence(d3)).toBe(
      "Thanksgiving night, Thu 26 Nov, 9:14 pm New York time: Claude asked to buy $4.68 of Alphabet (GOOGLc). The vault said no: the stock market was closed for the holiday. No trade happened, and no dollars (USDC) left the vault.",
    );
  });

  it("names Claude only for Claude's own proposals, never for the owner's hand, a probe or the bill", () => {
    for (const p of DECISION_PAGES) {
      const kind = senderKind(p);
      const s = storySentence(p);
      if (kind === "claude") expect(s, `Decision ${p.n}`).toMatch(/: Claude asked to /);
      else expect(s, `Decision ${p.n}`).not.toMatch(/Claude asked/);
      if (kind === "probe") expect(s).toContain(RECORD_SENDER.probe.slice(RECORD_SENDER.probe.indexOf(": ") + 2));
      if (kind === "owner") expect(s).toContain("the vault's owner, by hand, asked to ");
    }
  });

  it("gives a probe's $1 only where the record holds $1.00, as the landing's probe words say", () => {
    for (const p of DECISION_PAGES.filter((d) => senderKind(d) === "probe")) expect(p.row.amountLabel).toBe("$1.00");
  });

  it("says no only with the calendar's own reason, which agrees with the code the vault logged", () => {
    for (const p of DECISION_PAGES) {
      const s = storySentence(p);
      if (p.row.allowed) {
        expect(s).not.toContain("said no");
        continue;
      }
      expect(s).toContain("The vault said no: ");
      expect(p.row.reason).toBe("MARKET_CLOSED");
      expect(regularSession(p.log.blockTime).open).toBe(false);
      expect(s).toMatch(/No trade happened, and no dollars \(USDC\) left the vault\.$/);
    }
  });

  it("names each stock by its company first, and a sell's units exactly as the log holds them, with Claude's estimate as its own", () => {
    for (const p of DECISION_PAGES.filter((d) => d.bill === null)) {
      expect(storySentence(p)).toContain(`${companyName(p.row.symbol)} `);
      expect(storySentence(p)).toContain(`(${p.row.symbol})`);
    }
    const sell = DECISION_PAGES.find((p) => p.row.action === "SELL")!;
    expect(storySentence(sell)).toContain(`sell ${sell.amount.text.replace(` ${sell.row.symbol}`, "")} Apple tokens (AAPLc)`);
    // The log holds no dollar value for a sell: the $ figure is Claude's, in its words, and said as "about".
    expect(claudeEstimate(sell)).toBe("$1.36");
    expect(sell.claude!.text).toContain(`about ${claudeEstimate(sell)}`);
    expect(storySentence(sell)).toContain(`about ${claudeEstimate(sell)} by its own estimate`);
    expect(storySentence(sell)).not.toMatch(/sold \$/);
  });

  it("keeps the approved bill framing, a cost and never income", () => {
    const bill = DECISION_PAGES.find((p) => p.bill !== null)!;
    expect(storyAnswer(bill)).toBe("Compute bill paid · $1.00 · to the owner's allowlisted address");
    expect(storySentence(bill)).toContain("asked the vault to pay its compute bill, $1.00 of Claude API usage. The vault paid it.");
    for (const p of DECISION_PAGES) expect(storySentence(p)).not.toMatch(/\b(revenue|earn|earns|profit|users|traction|frozen)\b/i);
  });
});

describe("the receipt's fields", () => {
  it("say the time in New York first, on a 12-hour clock, then in UTC", () => {
    expect([0, 570, 720, 779, 1274].map(clock12)).toEqual(["12:00 am", "9:30 am", "12:00 pm", "12:59 pm", "9:14 pm"]);
    const d3 = DECISION_PAGES.find((p) => p.n === 3)!;
    expect(storyWhen(d3.log.blockTime)).toEqual({
      newYork: "Thu 26 Nov, 9:14 pm New York time",
      holidayLead: "Thanksgiving night, ",
      utc: "Fri 27 Nov 02:14 UTC",
      iso: new Date(d3.log.blockTime * 1000).toISOString().replace(".000Z", "Z"),
    });
    for (const p of DECISION_PAGES) expect(storyWhen(p.log.blockTime).newYork.startsWith(p.row.timeLabel.split(" ").slice(0, 3).join(" "))).toBe(true);
  });

  it("say who, what, the answer and why for every Decision", () => {
    expect(DECISION_PAGES.map((p) => [storyWho(p), storyWhat(p), storyAnswer(p), storyWhy(p)])).toMatchInlineSnapshot(`
      [
        [
          "Sent by the vault's owner, by hand",
          "Buy $5.00 of NVIDIA (NVDAc)",
          "Refused · Market closed",
          "The stock market had not opened yet (NYSE opens at 9:30 am).",
        ],
        [
          "Sent by the vault's owner, by hand",
          "Buy $5.00 of NVIDIA (NVDAc)",
          "Allowed · All checks passed",
          "NYSE was open until 4:00 pm, and all 9 checks passed, so the trade went through.",
        ],
        [
          "Proposed by Claude, sent by Maat's agent",
          "Buy $4.68 of Alphabet (GOOGLc)",
          "Refused · Market closed",
          "The stock market was closed for Thanksgiving.",
        ],
        [
          "Proposed by Claude, sent by Maat's agent",
          "Buy $4.64 of Alphabet (GOOGLc)",
          "Allowed · All checks passed",
          "NYSE was open until 1:00 pm, an early close, and all 9 checks passed, so the trade went through.",
        ],
        [
          "Proposed by Claude, sent by Maat's agent",
          "Buy $4.64 of Apple (AAPLc)",
          "Allowed · All checks passed",
          "NYSE was open until 1:00 pm, an early close, and all 9 checks passed, so the trade went through.",
        ],
        [
          "Sent by Maat's agent as a probe: a $1 test trade the owner scheduled, not a Claude proposal",
          "Buy $1.00 of Apple (AAPLc)",
          "Allowed · All checks passed",
          "NYSE was open until 1:00 pm, an early close, and all 9 checks passed, so the trade went through.",
        ],
        [
          "Sent by Maat's agent as a probe: a $1 test trade the owner scheduled, not a Claude proposal",
          "Buy $1.00 of Alphabet (GOOGLc)",
          "Refused · Market closed",
          "The stock market had closed for the day, early, at 1:00 pm.",
        ],
        [
          "Proposed by Claude, sent by Maat's agent",
          "Sell 0.00385131 Apple tokens (AAPLc), about $1.36 by its own estimate",
          "Allowed · All checks passed",
          "NYSE was open until 4:00 pm, and all 9 checks passed, so the trade went through.",
        ],
        [
          "Sent by Maat's agent, to pay its own Claude bill",
          "Pay the agent's compute bill, $1.00 of Claude API usage",
          "Compute bill paid · $1.00 · to the owner's allowlisted address",
          "The payee is on the vault's allowlist, the vault held the dollars (USDC), and the amount was within its caps.",
        ],
        [
          "Sent by Maat's agent, to pay its own Claude bill",
          "Pay the agent's compute bill, $1.01 of Claude API usage",
          "Compute bill paid · $1.01 · to the owner's allowlisted address",
          "The payee is on the vault's allowlist, the vault held the dollars (USDC), and the amount was within its caps.",
        ],
        [
          "Proposed by Claude, sent by Maat's agent",
          "Sell 0.00393897 Alphabet tokens (GOOGLc)",
          "Allowed · All checks passed",
          "NYSE was open until 4:00 pm, and all 9 checks passed, so the trade went through.",
        ],
        [
          "Sent by Maat's agent, to pay its own Claude bill",
          "Pay the agent's compute bill, $1.01 of Claude API usage",
          "Compute bill paid · $1.01 · to the owner's allowlisted address",
          "The payee is on the vault's allowlist, the vault held the dollars (USDC), and the amount was within its caps.",
        ],
        [
          "Sent by Maat's agent, to pay its own Claude bill",
          "Pay the agent's compute bill, $1.00 of Claude API usage",
          "Compute bill paid · $1.00 · to the owner's allowlisted address",
          "The payee is on the vault's allowlist, the vault held the dollars (USDC), and the amount was within its caps.",
        ],
        [
          "Proposed by Claude, sent by Maat's agent",
          "Sell 0.00577252 NVIDIA tokens (NVDAc)",
          "Allowed · All checks passed",
          "NYSE was open until 4:00 pm, and all 9 checks passed, so the trade went through.",
        ],
        [
          "Proposed by Claude, sent by Maat's agent",
          "Sell 0.00151203 Apple tokens (AAPLc)",
          "Allowed · All checks passed",
          "NYSE was open until 4:00 pm, and all 9 checks passed, so the trade went through.",
        ],
      ]
    `);
    for (const p of DECISION_PAGES.filter((d) => !d.row.allowed && d.row.reason !== "MARKET_CLOSED")) {
      expect(storyWhy(p)).toBe(REASON_MEANING[p.row.reason as keyof typeof REASON_MEANING]);
    }
  });

  it("put the cost of a look beside the bill from the journal's tally, as of its last row", () => {
    expect(LOOK_COST.mean).toBe(`$${(tally.runs.costUsd6.mean / 1e6).toFixed(3)}`);
    expect(LOOK_COST.sum).toBe(`$${(tally.runs.costUsd6.sum / 1e6).toFixed(2)}`);
    expect(LOOK_COST.looks).toBe(tally.runs.n.toLocaleString("en-US"));
    expect(lookCostLine()).toMatch(/^Claude cost about \$0\.\d{3} a look at the market: \$\d+\.\d{2} over [\d,]+ looks, as of \d{1,2} [A-Z][a-z]{2}\.$/);
  });
});

describe("glue", () => {
  it("binds a 12-hour time and 'New York time' with no-break spaces, and nothing else", () => {
    expect(glue("Thu 26 Nov, 9:14 pm New York time: Claude asked")).toBe("Thu 26 Nov, 9:14\u00a0pm New\u00a0York\u00a0time: Claude asked");
    expect(glue("NYSE opens at 9:30 am).")).toBe("NYSE opens at 9:30\u00a0am).");
  });
});
