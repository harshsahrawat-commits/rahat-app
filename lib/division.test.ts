import { describe, it, expect } from "vitest";
import { divisionForGrade } from "./division";

describe("divisionForGrade", () => {
  it("maps grades 1-5 to primary", () => {
    for (const grade of [1, 2, 3, 4, 5]) {
      expect(divisionForGrade(grade)).toBe("primary");
    }
  });

  it("maps grades 6-12 to secondary", () => {
    for (const grade of [6, 7, 8, 9, 10, 11, 12]) {
      expect(divisionForGrade(grade)).toBe("secondary");
    }
  });

  it("maps null and undefined (LKG/UKG/pre-primary) to primary", () => {
    expect(divisionForGrade(null)).toBe("primary");
    expect(divisionForGrade(undefined)).toBe("primary");
  });

  it("maps out-of-range grades to primary (the implementation's catch-all)", () => {
    // Only 6-12 is secondary; everything else — including nonsense values —
    // falls through to primary. Mirrors the DB's derive_division().
    expect(divisionForGrade(0)).toBe("primary");
    expect(divisionForGrade(13)).toBe("primary");
    expect(divisionForGrade(-1)).toBe("primary");
    expect(divisionForGrade(100)).toBe("primary");
  });
});
