import { describe, expect, it } from "vitest";
import * as entry from "../src/index.js";

describe("the Worker entry module", () => {
  it("exports only the fetch handler and the Durable Object class, which is all workerd accepts", () => {
    // workerd refused to start when this module also exported a constant (wrangler dev, 2026-12-05).
    expect(Object.keys(entry).sort()).toEqual(["DayCounter", "default"]);
    expect(typeof entry.default.fetch).toBe("function");
    expect(typeof entry.DayCounter).toBe("function");
  });
});
