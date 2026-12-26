import { describe, expect, it } from "vitest";
import { lateFeeFrom } from "./late-fee";
import { LIBRARY_WORDS, ruleError } from "./words";

const typed = (charged: string, amount = "", most = "") => lateFeeFrom({ charged, amount, most });

describe("the school's own late fee as it is typed", () => {
  it("check 6: one school charges ₹10 a day and at most ₹100 a book, another ₹50 a late book, a third nothing", () => {
    expect(typed("day", "10", "100")).toEqual({ ok: true, fee: { charged: "day", amount: 10, most: 100 } });
    expect(typed("book", "50")).toEqual({ ok: true, fee: { charged: "book", amount: 50, most: null } });
    expect(typed("none")).toEqual({ ok: true, fee: null });
  });

  it("a day's late fee needs no most, and one amount for the book ignores it", () => {
    expect(typed("day", "2.50")).toEqual({ ok: true, fee: { charged: "day", amount: 2.5, most: null } });
    expect(typed("book", "50", "10")).toEqual({ ok: true, fee: { charged: "book", amount: 50, most: null } });
  });

  it("names what is wrong: how it is charged, the amount, or a most below one day's amount", () => {
    expect(typed("")).toEqual({ ok: false, problem: "charged" });
    for (const amount of ["", "0", "-5", "ten", "1.234", "10001"]) expect(typed("day", amount), amount).toEqual({ ok: false, problem: "amount" });
    for (const most of ["9", "ten", "100001"]) expect(typed("day", "10", most), most).toEqual({ ok: false, problem: "most" });
    expect(typed("day", "10", "10")).toMatchObject({ ok: true });
    for (const problem of ["charged", "amount", "most"]) expect(ruleError(`fee_${problem}`, undefined)).toContain("Nothing was saved.");
  });

  it("is told in words before a book is given", () => {
    expect(LIBRARY_WORDS.feeIfLate({ charged: "day", amount: 10, most: 100 })).toBe("If it comes back late, the family pays ₹10 a day, at most ₹100.");
    expect(LIBRARY_WORDS.feeIfLate({ charged: "day", amount: 10, most: null })).toBe("If it comes back late, the family pays ₹10 a day.");
    expect(LIBRARY_WORDS.feeIfLate({ charged: "book", amount: 50, most: null })).toBe("If it comes back late, the family pays ₹50 for the book.");
  });
});
