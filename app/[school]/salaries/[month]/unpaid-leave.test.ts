import { describe, expect, it } from "vitest";
import { unpaidLeaveLines } from "./unpaid-leave";

describe("leave without pay on a month of Salaries", () => {
  const names = new Map([
    ["a", "Ritu Sharma"],
    ["b", "Amit Verma"],
  ]);

  it("gives one line a person with days, by name, in words", () => {
    expect(
      unpaidLeaveLines({ rows: [{ staffId: "a", days: 2 }, { staffId: "b", days: 0.5 }, { staffId: "c", days: 1 }, { staffId: "d", days: 0 }] }, names, "A member of staff"),
    ).toEqual(["A member of staff: 1 day", "Amit Verma: half a day", "Ritu Sharma: 2 days"]);
  });

  it("is empty when nobody had any, and null when the read failed", () => {
    expect(unpaidLeaveLines({ rows: [] }, names, "x")).toEqual([]);
    expect(unpaidLeaveLines({ failed: true }, names, "x")).toBeNull();
  });
});
