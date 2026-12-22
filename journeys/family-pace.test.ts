import { describe, expect, it } from "vitest";
import { paceWait } from "./family-pace";

describe("the pace at which a journey opens a family's pages", () => {
  it("opens at once while the family's last minute holds fewer than 20 reads", () => {
    const now = 100_000;
    const nineteen = Array.from({ length: 19 }, (_, i) => now - 1_000 * i);
    expect(paceWait(nineteen, now)).toBe(0);
  });

  it("waits until the oldest read leaves the minute once it holds 20", () => {
    const now = 100_000;
    // Twenty reads, the oldest 50 seconds ago: it leaves the minute in 10 seconds.
    const twenty = [now - 50_000, ...Array.from({ length: 19 }, () => now - 1_000)];
    expect(paceWait(twenty, now)).toBe(10_000);
  });

  it("waits only for as many reads as must leave, not for the whole minute", () => {
    const now = 100_000;
    // 25 reads: the six oldest must leave; the sixth oldest was 40 seconds ago, so 20 seconds.
    const times = [...Array.from({ length: 5 }, () => now - 55_000), now - 40_000, ...Array.from({ length: 19 }, () => now - 2_000)];
    expect(paceWait(times, now)).toBe(20_000);
  });

  it("does not count reads more than a minute old", () => {
    const now = 200_000;
    const old = Array.from({ length: 40 }, () => now - 61_000);
    expect(paceWait(old, now)).toBe(0);
  });
});
