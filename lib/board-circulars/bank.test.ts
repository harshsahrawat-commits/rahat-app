import { describe, expect, it } from "vitest";
import { CIRCULAR_BANK } from "./bank";
import { actByFrom } from "./dates";

describe("the bank of past circulars", () => {
  it("holds thirty, numbered in order, each from a CBSE site", () => {
    expect(CIRCULAR_BANK.map((c) => c.n)).toEqual(Array.from({ length: 30 }, (_, i) => i + 1));
    for (const c of CIRCULAR_BANK) expect(new URL(c.url).hostname).toMatch(/(^|\.)(cbse\.gov\.in|cbseacademic\.nic\.in)$/);
  });

  it("gives each its act-by day exactly as Rahat's code reads it from the circular's own words", () => {
    for (const c of CIRCULAR_BANK) {
      const read = c.action === "by_date" ? actByFrom(c.actByWords, c.publishedOn) : null;
      expect({ n: c.n, actBy: read }).toEqual({ n: c.n, actBy: c.actBy });
    }
  });

  it("never marks every Class and particular stages together", () => {
    for (const c of CIRCULAR_BANK) expect(c.everyClass && c.stages.length > 0).toBe(false);
  });
});
