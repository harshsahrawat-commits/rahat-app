import { describe, expect, it } from "vitest";
import { normalizeAdmissionNo } from "./admission-no";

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
