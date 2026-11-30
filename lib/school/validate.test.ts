import { describe, expect, it } from "vitest";
import { checkRange, cleanName, cleanOptionalName, dropControlCharacters, sameName, checkDay, codeFor } from "./validate";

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

describe("checkDay", () => {
  it("accepts a real calendar day and refuses anything else", () => {
    expect(checkDay("2026-04-01")).toEqual({ ok: true, day: "2026-04-01" });
    expect(checkDay(" 2026-04-01 ")).toEqual({ ok: true, day: "2026-04-01" });
    expect(checkDay("2026-02-30")).toEqual({ ok: false });
    expect(checkDay("1/4/2026")).toEqual({ ok: false });
    expect(checkDay("")).toEqual({ ok: false });
    expect(checkDay(undefined)).toEqual({ ok: false });
  });
});

describe("codeFor", () => {
  it("writes a responsibility's code from its label, the way vocab codes are written", () => {
    expect(codeFor("Head of department")).toBe("head_of_department");
    expect(codeFor("  Examination  duty (half-yearly) ")).toBe("examination_duty_half_yearly");
    expect(codeFor("House duty: Red")).toBe("house_duty_red");
    expect(codeFor("---")).toBe("");
    expect(codeFor("x".repeat(60)).length).toBe(40);
  });
});

describe("dropControlCharacters (#1013)", () => {
  it("drops the zero character and other characters nobody can see, and keeps the words", () => {
    expect(dropControlCharacters("Half\u0000-yearly\u0007 results\u007f")).toBe("Half-yearly results");
  });
  it("keeps tab, line break, vertical tab, form feed and carriage return for the caller to fold into spaces", () => {
    expect(dropControlCharacters("a\tb\nc\rd\ve\ff")).toBe("a\tb\nc\rd\ve\ff");
  });
  it("is what cleanName does first", () => {
    expect(cleanName("  Class\u0000  IV ")).toBe("Class IV");
  });
});
