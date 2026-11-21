import { describe, expect, it } from "vitest";
import { DEFAULT_TERMS } from "@/lib/terms";
import { coverWaitingItems } from "./waiting-item";

describe("coverWaitingItems", () => {
  it("makes one item a day with periods still needing cover, due that day, opening the Cover page on it", () => {
    const got = coverWaitingItems(
      "dev-school",
      [
        { day: "2026-11-17", periods: 1, names: ["Mrs Sharma"] },
        { day: "2026-11-18", periods: 3, names: ["Mrs Sharma", "Mr Mehta"] },
      ],
      "2026-11-17",
      DEFAULT_TERMS,
    );
    expect(got.map((i) => [i.key, i.what, i.detail, i.dueOn, i.href, i.action])).toEqual([
      ["cover:2026-11-17", "1 period needs a substitute today", "Mrs Sharma is away.", "2026-11-17", "/dev-school/cover", "Arrange substitutions"],
      ["cover:2026-11-18", "3 periods need a substitute tomorrow", "Mrs Sharma and Mr Mehta are away.", "2026-11-18", "/dev-school/cover?on=2026-11-18", "Arrange substitutions"],
    ]);
    expect(got.every((i) => !i.urgent && i.arrived === null)).toBe(true);
  });
});
