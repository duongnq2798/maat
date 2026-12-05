import { describe, expect, it } from "vitest";
import { DayCounts, utcDay } from "../src/caps.js";
import { memorySql } from "./helpers.js";

const limits = { perSenderMax: 3, dailyMax: 15 };
const a = "0x" + "a".repeat(40);
const b = "0x" + "b".repeat(40);
const nth = (i: number) => "0x" + i.toString(16).padStart(40, "0");

describe("DayCounts", () => {
  it("passes a sender's 3rd signature and refuses the 4th", () => {
    const counts = new DayCounts(memorySql());
    expect(counts.take(a, limits)).toEqual({ ok: true, sender: 1, total: 1 });
    expect(counts.take(a, limits)).toEqual({ ok: true, sender: 2, total: 2 });
    expect(counts.take(a, limits)).toEqual({ ok: true, sender: 3, total: 3 });
    expect(counts.take(a, limits)).toEqual({ ok: false, reason: "sender-cap", sender: 3, total: 3 });
    // A refusal changes nothing, and another sender still passes.
    expect(counts.take(b, limits)).toEqual({ ok: true, sender: 1, total: 4 });
  });

  it("passes the 15th signature of the day and refuses the 16th", () => {
    const counts = new DayCounts(memorySql());
    for (let i = 1; i <= 15; i++) expect(counts.take(nth(i), limits)).toMatchObject({ ok: true, total: i });
    expect(counts.take(nth(16), limits)).toEqual({ ok: false, reason: "day-cap", sender: 0, total: 15 });
    expect(counts.peek(null, limits)).toMatchObject({ ok: false, reason: "day-cap" });
  });

  it("peeks without counting", () => {
    const counts = new DayCounts(memorySql());
    counts.take(a, limits);
    expect(counts.peek(a, limits)).toEqual({ ok: true, sender: 1, total: 1 });
    expect(counts.peek(a, limits)).toEqual({ ok: true, sender: 1, total: 1 });
    expect(counts.peek(null, limits)).toEqual({ ok: true, sender: 0, total: 1 });
  });

  it("gives back a slot, never below zero", () => {
    const counts = new DayCounts(memorySql());
    counts.take(a, limits);
    counts.giveBack(a);
    expect(counts.peek(a, limits)).toEqual({ ok: true, sender: 0, total: 0 });
    counts.giveBack(a);
    expect(counts.peek(a, limits)).toEqual({ ok: true, sender: 0, total: 0 });
  });

  it("keeps its counts across instances on the same storage, as a Durable Object restart does", () => {
    const sql = memorySql();
    new DayCounts(sql).take(a, limits);
    expect(new DayCounts(sql).peek(a, limits)).toEqual({ ok: true, sender: 1, total: 1 });
  });
});

describe("utcDay", () => {
  it("turns at UTC midnight", () => {
    expect(utcDay(Date.UTC(2026, 11, 6, 23, 59, 59, 999))).toBe("2026-12-06");
    expect(utcDay(Date.UTC(2026, 11, 7, 0, 0, 0, 0))).toBe("2026-12-07");
  });
});
