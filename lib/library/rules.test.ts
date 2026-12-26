import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { boxName, keyOf, RULE_BOXES, RULE_LIMITS, ruleFrom, rowFor } from "./rules";
import { ruleError } from "./words";

const SQL = readFileSync(path.join(__dirname, "../../supabase/migrations/20261223210000_library_books_and_who_has_them.sql"), "utf8");
const typed = (days: string, books: string, renewals: string) => ruleFrom({ days, books, renewals });

describe("the school's loan rules as they are typed", () => {
  it("a child of every Class keeps a book 14 days, 2 at once, with 1 renewal", () => {
    expect(typed("14", " 2 ", "1")).toEqual({ ok: true, rule: { days: 14, books: 2, renewals: 1 } });
  });

  it("a row left empty is no rule, and one filled in only partly is a mistake, never a guess", () => {
    expect(typed("", " ", "")).toEqual({ ok: true, rule: null });
    expect(typed("14", "", "1")).toEqual({ ok: false, problem: "half" });
  });

  it("names the number that is out of its limits or not a whole number", () => {
    expect(typed("0", "2", "1")).toEqual({ ok: false, problem: "days" });
    expect(typed("366", "2", "1")).toEqual({ ok: false, problem: "days" });
    expect(typed("14", "-1", "1")).toEqual({ ok: false, problem: "books" });
    expect(typed("14", "2", "1.5")).toEqual({ ok: false, problem: "renewals" });
    expect(typed("1e2", "2", "1")).toEqual({ ok: false, problem: "days" });
    // 0 books: this Class does not borrow.
    expect(typed("14", "0", "0")).toEqual({ ok: true, rule: { days: 14, books: 0, renewals: 0 } });
  });

  it("keeps the same limits as the database", () => {
    const column = { days: "loan_days", books: "books_at_once", renewals: "renewals" } as const;
    for (const box of RULE_BOXES) expect(SQL).toContain(`${column[box]} between ${RULE_LIMITS[box][0]} and ${RULE_LIMITS[box][1]})`);
  });

  it("a row of the page and a row of the database name the same people", () => {
    for (const key of ["staff", "every", "00000000-0000-4000-8000-000000000003"]) expect(keyOf(rowFor("s", key))).toBe(key);
    expect(rowFor("s", "staff")).toEqual({ school_id: "s", borrower: "staff", class_level_id: null });
    expect(boxName("days", "every")).toBe("days:every");
  });

  it("a mistake names the row it is in, and words from the address are never shown", () => {
    expect(ruleError("rule_half", "Class 3")).toBe("Class 3: fill in all three numbers, or none. Nothing was saved.");
    expect(ruleError("rule_half", undefined)).toBeNull();
    expect(ruleError("toString", "Class 3")).toBeNull();
    expect(ruleError("limit", "Class 3")).toBeNull();
  });
});
