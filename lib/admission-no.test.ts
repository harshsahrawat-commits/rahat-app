import { describe, expect, it } from "vitest";
import { nextAdmissionNo, normalizeAdmissionNo } from "./admission-no";

describe("normalizeAdmissionNo — tidy case and whitespace, nothing cleverer", () => {
  it("trims, collapses internal whitespace, uppercases", () => {
    expect(normalizeAdmissionNo("  a-1042 ")).toBe("A-1042");
    expect(normalizeAdmissionNo("adm / 2026 /  315")).toBe("ADM / 2026 / 315");
    expect(normalizeAdmissionNo("223\t184")).toBe("223 184");
  });

  it("keeps leading zeros and separators exactly as written", () => {
    expect(normalizeAdmissionNo("045")).toBe("045");
    expect(normalizeAdmissionNo("ADM/23/7")).toBe("ADM/23/7");
  });

  it("returns null when there is nothing usable", () => {
    expect(normalizeAdmissionNo(null)).toBeNull();
    expect(normalizeAdmissionNo("")).toBeNull();
    expect(normalizeAdmissionNo("   ")).toBeNull();
  });
});

describe("nextAdmissionNo — the next number in the school's own sequence", () => {
  it("follows the latest child's prefix and padding", () => {
    expect(nextAdmissionNo(["DEV-006", "DEV-005", "DEV-001"])).toBe("DEV-007");
    expect(nextAdmissionNo(["045", "044"])).toBe("046");
    expect(nextAdmissionNo(["ADM/2026/315", "ADM/2026/314"])).toBe("ADM/2026/316");
    expect(nextAdmissionNo(["1042"])).toBe("1043");
  });

  it("goes one past the highest number with that prefix, whatever order they were added in", () => {
    expect(nextAdmissionNo(["DEV-003", "DEV-009", "DEV-004"])).toBe("DEV-010");
    // Another prefix's higher number does not count.
    expect(nextAdmissionNo(["2026/12", "2025/99"])).toBe("2026/13");
  });

  it("widens past the padding when it runs out, and skips a number already given", () => {
    expect(nextAdmissionNo(["099"])).toBe("100");
    expect(nextAdmissionNo(["DEV-006", "dev-007"])).toBe("DEV-008");
  });

  it("suggests nothing when no number ends in digits", () => {
    expect(nextAdmissionNo([])).toBeNull();
    expect(nextAdmissionNo([null, "", "ABC"])).toBeNull();
  });
});
