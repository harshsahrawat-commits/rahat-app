import { describe, expect, it } from "vitest";
import { checkRange, cleanName, cleanOptionalName, sameName } from "./validate";

describe("cleanName", () => {
  it("trims and folds inner runs of spaces, as the database stores a name", () => {
    expect(cleanName("  Class   IV ")).toBe("Class IV");
    expect(cleanName(undefined)).toBe("");
    expect(cleanOptionalName("   ")).toBeNull();
    expect(cleanOptionalName(" B ")).toBe("B");
  });
});

describe("checkRange", () => {
  it("wants both days, as real calendar days", () => {
    expect(checkRange("", "2027-03-31", { allowSameDay: false })).toEqual({ ok: false, reason: "missing" });
    expect(checkRange("2026-02-30", "2027-03-31", { allowSameDay: false })).toEqual({ ok: false, reason: "not_a_date" });
  });

  it("wants a session to end after it starts, and lets a term be one day", () => {
    expect(checkRange("2026-04-01", "2026-04-01", { allowSameDay: false })).toEqual({ ok: false, reason: "ends_before_starts" });
    expect(checkRange("2026-04-01", "2026-04-01", { allowSameDay: true })).toEqual({ ok: true });
    expect(checkRange("2026-04-02", "2026-04-01", { allowSameDay: true })).toEqual({ ok: false, reason: "ends_before_starts" });
    expect(checkRange("2026-04-01", "2027-03-31", { allowSameDay: false })).toEqual({ ok: true });
  });
});

describe("sameName", () => {
  it("ignores case, like the database's unique names", () => {
    expect(sameName("Class IV", "class iv")).toBe(true);
    expect(sameName(null, "")).toBe(true);
    expect(sameName("A", "B")).toBe(false);
  });
});
