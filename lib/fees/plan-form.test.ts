// The Fee plan page's boxes (lib/fees/plan-form.ts): what Mr Arun types,
// read the way the database will keep it, so a mistake comes back in words.
import { describe, expect, it } from "vitest";
import { amountFrom, dueDayFrom, firstMonthOf, monthsFrom, monthsWords, nameFrom, percentFrom, saveMark, yearMonths } from "./plan-form";

describe("the Fee plan page's boxes", () => {
  it("reads tuition ₹5,000 typed any usual way, and refuses what is not an amount", () => {
    expect(amountFrom("5000")).toBe(5000);
    expect(amountFrom("5,000")).toBe(5000);
    expect(amountFrom("₹ 1,500.50")).toBe(1500.5);
    expect(amountFrom("  ")).toBeUndefined();
    expect(amountFrom("-5")).toBeNull();
    expect(amountFrom("12.345")).toBeNull();
    expect(amountFrom("five")).toBeNull();
    expect(amountFrom("10000000")).toBeNull();
    expect(amountFrom("9999999.99")).toBe(9999999.99);
  });

  it("reads a 10% sibling concession, and refuses 0% and anything past 100%", () => {
    expect(percentFrom("10")).toBe(10);
    expect(percentFrom("12.5 %")).toBe(12.5);
    expect(percentFrom("100")).toBe(100);
    expect(percentFrom("0")).toBeNull();
    expect(percentFrom("101")).toBeNull();
    expect(percentFrom("")).toBeNull();
  });

  it("takes a due day from 1 to 28 only, so every month has it", () => {
    expect(dueDayFrom("10")).toBe(10);
    expect(dueDayFrom("28")).toBe(28);
    expect(dueDayFrom("29")).toBeNull();
    expect(dueDayFrom("0")).toBeNull();
    expect(dueDayFrom("x")).toBeNull();
  });

  it("keeps the months ticked for transport once each, in the order the page lists them, and needs at least one", () => {
    // The order the page lists them in, the school's own year, is kept.
    expect(monthsFrom(["6", "12", "1", "6"])).toEqual([6, 12, 1]);
    expect(monthsFrom([])).toBeNull();
    expect(monthsFrom(["13"])).toBeNull();
  });

  it("says transport not charged in June as every month but June", () => {
    expect(monthsWords([4, 5, 7, 8, 9, 10, 11, 12, 1, 2, 3], 4)).toBe("Every month but Jun");
    expect(monthsWords([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], 6)).toBe("Every month");
  });

  // Harsh, 22 December 2026: a school's session need not start on 1 April.
  it("lists the months from the month the school's session starts", () => {
    expect(yearMonths(6)).toEqual([6, 7, 8, 9, 10, 11, 12, 1, 2, 3, 4, 5]);
    expect(yearMonths(1)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(monthsWords([4, 10], 4)).toBe("Apr, Oct");
    expect(monthsWords([4, 10], 6)).toBe("Oct, Apr");
    expect(monthsWords([6, 7, 8, 9, 10, 11, 12, 1], 6)).toBe("Jun, Jul, Aug, Sep, Oct, Nov, Dec, Jan");
    expect(firstMonthOf("2026-06-15")).toBe(6);
  });

  it("trims a head's name and refuses an empty one or one past 60 letters", () => {
    expect(nameFrom("  Bus   fees ")).toBe("Bus fees");
    expect(nameFrom("   ")).toBeNull();
    expect(nameFrom("x".repeat(61))).toBeNull();
  });
});

describe("the address a save sends the browser back to", () => {
  it("is new on every save, so Mr Arun's second save in a row shows on the page", () => {
    expect(saveMark(1_766_000_000_000, () => 0)).not.toBe(saveMark(1_766_000_000_001, () => 0));
    expect(saveMark(1_766_000_000_000, () => 0)).not.toBe(saveMark(1_766_000_000_000, () => 0.5));
    expect(saveMark()).toMatch(/^[0-9a-z]+$/);
  });
});
