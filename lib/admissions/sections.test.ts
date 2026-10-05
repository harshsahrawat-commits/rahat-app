import { describe, expect, it } from "vitest";
import { isFull, nextRollNo, suggestSection, type SectionSeats } from "./sections";

const section = (id: string, capacity: number | null, children: number): SectionSeats => ({
  id,
  label: `8-${id}`,
  capacity,
  children,
});

describe("suggestSection — the Section with the most free seats", () => {
  it("prefers the most free seats, and the first Section on a tie", () => {
    expect(suggestSection([section("A", 35, 35), section("B", 35, 32), section("C", 35, 30)])).toBe("C");
    expect(suggestSection([section("A", 35, 33), section("B", 35, 33)])).toBe("A");
    expect(suggestSection([section("A", 40, 35), section("B", 35, 31)])).toBe("A");
  });

  it("falls back to the fewest children when no seats are recorded", () => {
    expect(suggestSection([section("A", null, 30), section("B", null, 28)])).toBe("B");
    // A Section with free seats still comes first.
    expect(suggestSection([section("A", null, 10), section("B", 35, 34)])).toBe("B");
  });

  it("suggests the least full Section when every one is full, and nothing when there are none", () => {
    expect(suggestSection([section("A", 35, 37), section("B", 35, 35)])).toBe("B");
    expect(suggestSection([])).toBeNull();
  });
});

describe("isFull", () => {
  it("is full at or over capacity, never without one", () => {
    expect(isFull(section("A", 35, 35))).toBe(true);
    expect(isFull(section("A", 35, 36))).toBe(true);
    expect(isFull(section("A", 35, 34))).toBe(false);
    expect(isFull(section("A", null, 99))).toBe(false);
  });
});

describe("nextRollNo", () => {
  it("is one past the highest number, ignoring rolls with letters and blanks", () => {
    expect(nextRollNo(["1", "2", "10", "3"])).toBe("11");
    expect(nextRollNo(["12A", " 4 ", null, ""])).toBe("5");
    expect(nextRollNo([])).toBe("1");
  });
});
