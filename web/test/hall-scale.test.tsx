import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SigilWall } from "@/components/sections/SigilWall";
import { holidayName, localTime, parseIsoDay, sessionWindow } from "@/content/calendar";
import { DECISION_PAGES, decisionLine } from "@/content/decision-pages";
import { recordWhen } from "@/content/record";
import { REASON_AT, type RefusalCode } from "@/content/reasons";
import {
  beamTransform,
  HOLD,
  LAMP0,
  LAMP_GAP,
  minuteAngle,
  REFUSED_TILT,
  restState,
  simulate,
  tipAt,
} from "@/lib/motion/scale-spring";
import { glue, sessionDash } from "@/lib/motion/scale-words";
import { RECORDED_SIGILS, SENDER_PHRASE } from "@/lib/sigil/record";
import { marketPhrase, SCALE_ROWS, STILL_ROW, ticksOf } from "@/lib/sigil/scale";
import { FEATURED, WALL_TILES } from "@/lib/sigil/wall";

// The band's living scale (the Night Hall's living band, PR 2b): it weighs the real record. Every row is built from the
// repo's modules at build time; these tests hold each field to its source, never to a typed copy.

describe("the record the scale weighs", () => {
  it("has one row per recorded Decision, in Decision order, each one a tile of the wall (the wall's tiles are its lanterns)", () => {
    expect(SCALE_ROWS.map((r) => r.n)).toEqual(DECISION_PAGES.map((p) => p.n));
    for (const r of SCALE_ROWS) {
      const tiles = WALL_TILES.filter((t) => t.n === r.n);
      expect(tiles, `Decision ${r.n}`).toHaveLength(1);
      expect(r.kind).toBe(tiles[0]!.kind);
      expect(r.answer).toBe(`${tiles[0]!.word} · ${tiles[0]!.reason}`);
    }
  });

  it("takes each row's order, time, sender and answer from the Decision's own record", () => {
    for (const p of DECISION_PAGES) {
      const r = SCALE_ROWS.find((x) => x.n === p.n)!;
      const s = RECORDED_SIGILS.find((x) => x.n === p.n)!;
      const ts = Number(p.log.blockTime);
      const { etDay, minuteOfDay } = localTime(ts);
      expect(r.chip).toBe(decisionLine(p));
      expect(r.said).toBe(`Recorded № ${p.n} · ${recordWhen(ts)} · ${SENDER_PHRASE[s.sender]}`);
      expect(r.minute).toBe(minuteOfDay);
      const win = sessionWindow(etDay);
      expect(r.session).toEqual(win ? [win.openMin, win.closeMin] : null);
      expect(r.market).toBe(s.kind === "bill" ? "" : marketPhrase(etDay, minuteOfDay));
    }
  });

  it("lights the lamps as the vault ran its checks: nine for an allowed trade, up to the failing check for a refusal, none for a bill", () => {
    for (const p of DECISION_PAGES) {
      const r = SCALE_ROWS.find((x) => x.n === p.n)!;
      expect(r.ticks).toHaveLength(9);
      if (r.kind === "allowed") expect(r.ticks).toBe("PPPPPPPPP");
      if (r.kind === "bill") expect(r.ticks).toBe("SSSSSSSSS");
      if (r.kind === "refused") {
        const at = REASON_AT[p.row.reason as RefusalCode];
        if ("check" in at) {
          expect(r.ticks.indexOf("F")).toBe(at.check - 1);
          expect(r.ticks.slice(0, at.check - 1)).toBe("P".repeat(at.check - 1));
        } else expect(r.ticks).not.toContain("F");
        expect(r.ticks.replace(/^P*F?/, "")).toMatch(/^S*$/);
      }
    }
  });

  it("says where the market stood in words that agree with the calendar: every refusal for a closed market fell outside its session", () => {
    for (const p of DECISION_PAGES.filter((x) => x.row.reason === "MARKET_CLOSED")) {
      const r = SCALE_ROWS.find((x) => x.n === p.n)!;
      const { etDay } = localTime(Number(p.log.blockTime));
      const holiday = holidayName(etDay);
      if (holiday) expect(r.market).toBe(`NYSE closed for ${holiday}`);
      if (r.session) expect(r.minute < r.session[0] || r.minute >= r.session[1]).toBe(true);
      expect(r.market).not.toBe("NYSE open");
    }
    for (const r of SCALE_ROWS.filter((x) => x.kind === "allowed")) {
      expect(r.session, `Decision ${r.n}`).not.toBeNull();
      expect(r.minute >= r.session![0] && r.minute < r.session![1]).toBe(true);
    }
  });

  it("writes the market's rules as the spec draft does (6.2.5)", () => {
    const day = (iso: string) => parseIsoDay(iso)!;
    // A regular Tuesday, an early close (the day after Thanksgiving), Thanksgiving itself, and a Saturday.
    expect(marketPhrase(day("2026-11-24"), 568)).toBe("2 min before the 09:30 open");
    expect(marketPhrase(day("2026-11-24"), 300)).toBe("before the 09:30 open");
    expect(marketPhrase(day("2026-11-24"), 719)).toBe("NYSE open");
    expect(marketPhrase(day("2026-11-24"), 940)).toBe("20 min before the 16:00 close");
    expect(marketPhrase(day("2026-11-24"), 960)).toBe("at the 16:00 close");
    expect(marketPhrase(day("2026-11-24"), 1200)).toBe("after the 16:00 close");
    expect(marketPhrase(day("2026-11-27"), 778)).toBe("2 min before the 13:00 early close");
    expect(marketPhrase(day("2026-11-27"), 781)).toBe("1 min after the 13:00 early close");
    expect(marketPhrase(day("2026-11-26"), 1274)).toBe(`NYSE closed for ${holidayName(day("2026-11-26"))}`);
    expect(marketPhrase(day("2026-11-28"), 700)).toBe("NYSE closed, weekend");
  });

  it("poses the featured line's default as the still frame: Claude's refusal at the holiday", () => {
    expect(STILL_ROW.n).toBe(FEATURED[0]!.n);
    expect(STILL_ROW.kind).toBe("refused");
    expect(ticksOf(RECORDED_SIGILS.find((s) => s.n === STILL_ROW.n)!, "MARKET_CLOSED")).toBe(STILL_ROW.ticks);
  });
});

describe("the scale's spring and clock", () => {
  it("comes to rest level for an allowed trade and tipped back for a refusal, kept at 15 Hz", () => {
    for (const refused of [false, true]) {
      const tip = tipAt(refused ? 4 : 9);
      const frames = simulate(restState(false), refused, tip, tip + HOLD);
      expect(frames).toHaveLength(Math.floor(((tip + HOLD) * 0.24) / 16) + 1);
      const last = frames[frames.length - 1]!;
      expect(Math.abs(last.th - (refused ? REFUSED_TILT : 0))).toBeLessThan(0.006);
      expect(Math.abs(last.u[0]) + Math.abs(last.u[1])).toBeLessThan(0.01);
      // The order's weight dips its pan before the answer.
      const before = frames[Math.floor((tip * 15) / 1000) - 1]!;
      expect(before.th).toBeGreaterThan(0);
    }
  });

  it("answers inside the lamps' rhythm: the tip follows the last lamp, 160 ms apart", () => {
    expect(tipAt(4)).toBe(LAMP0 + 40 + LAMP_GAP * 4);
    expect(tipAt(0)).toBe(1100);
    // The opening's answer lands inside the first 3 s.
    expect(tipAt(4)).toBeLessThan(3000);
  });

  it("turns the clock a whole turn a day with noon at the top, and draws a session as one dash", () => {
    expect(minuteAngle(720)).toBe(0);
    expect(minuteAngle(0)).toBe(-180);
    expect(minuteAngle(1080)).toBe(90);
    expect(sessionDash(null)).toEqual({ array: "0 1440", offset: 0 });
    expect(sessionDash([570, 960])).toEqual({ array: "390 1050", offset: -1290 });
  });

  it("binds a caption's words so a line breaks only after a ' · '", () => {
    expect(glue("Recorded № 3 · Thu 26 Nov 21:14 ET")).toBe("Recorded № 3 · Thu 26 Nov 21:14 ET");
  });
});

describe("the still frame in the static HTML", () => {
  const stage = () => {
    render(<SigilWall />);
    return document.querySelector<HTMLElement>("#record [data-hs]")!;
  };

  it("stands inside the band, beside its heading, and is not shown below md", () => {
    const s = stage();
    expect(s).not.toBeNull();
    expect(s.closest("#record")).not.toBeNull();
    expect(s.className.split(" ")).toEqual(expect.arrayContaining(["hidden", "md:block"]));
    expect(document.querySelectorAll("[data-hs]")).toHaveLength(1);
  });

  it("poses the still Decision fully: its answer, its lamps, its minute, its session, its order and its words", () => {
    const s = stage();
    const r = STILL_ROW;
    expect(s.dataset.n).toBe(String(r.n));
    expect(s.dataset.weigh).toBe(r.kind);
    expect([...s.querySelectorAll<HTMLElement>("[data-hs-lamp]")].map((l) => l.dataset.t).join("")).toBe(r.ticks);
    expect(s.querySelector<HTMLElement>("[data-hs-hand]")!.style.rotate).toBe(`${minuteAngle(r.minute)}deg`);
    const arc = s.querySelector<SVGElement>("[data-hs-arc]")!;
    expect(arc.style.strokeDasharray.replace(/px/g, "").replace(/,/g, "")).toBe(sessionDash(r.session).array);
    expect(s.querySelector("[data-hs-chip]")!.textContent).toBe(r.chip);
    expect(s.querySelector("[data-hs-said]")!.textContent).toBe(glue(r.said));
    expect(s.querySelector("[data-hs-answer]")!.textContent).toBe(glue(r.answer));
    expect(s.querySelector("[data-hs-market]")!.textContent).toBe(`${glue(r.market)} `);
    // The "·" before the answer is the verdict's, so it fades in with the answer and the line never ends on it.
    expect(s.querySelector("[data-hs-verdict]")!.textContent).toBe(`· ${glue(r.answer)}`);
    expect(s.querySelector<HTMLElement>("[data-hs-beam]")!.style.transform).toBe(beamTransform(restState(r.kind === "refused")));
  });

  it("labels itself a replay, keeps its Pause key hidden until the motion runs, and hides its drawing from assistive tech", () => {
    const s = stage();
    expect(s.textContent).toContain("Replay of the record");
    const pause = s.querySelector<HTMLButtonElement>("[data-hs-pause]")!;
    expect(pause.hidden).toBe(true);
    expect(pause.type).toBe("button");
    for (const art of s.querySelectorAll(".hs-scene, .hs-flood")) expect(art).toHaveAttribute("aria-hidden", "true");
  });

  it("marks every tile with its Decision, and the still Decision's tile as the one being weighed", () => {
    stage();
    const tiles = [...document.querySelectorAll<HTMLElement>("[data-sigil-tile]")];
    expect(tiles.map((t) => Number(t.dataset.n))).toEqual(SCALE_ROWS.map((r) => r.n));
    expect(tiles.filter((t) => t.hasAttribute("data-weighed")).map((t) => Number(t.dataset.n))).toEqual([STILL_ROW.n]);
  });
});
