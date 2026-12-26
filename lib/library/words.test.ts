import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { LIBRARY_ERRORS, LIBRARY_WORDS as W, libraryDone, libraryError, libraryErrorOf } from "./words";

const SQL = readFileSync(path.join(__dirname, "../../supabase/migrations/20261223210000_library_books_and_who_has_them.sql"), "utf8");
const FEES_SQL = readFileSync(path.join(__dirname, "../../supabase/migrations/20261224220000_library_late_fees.sql"), "utf8");
// It makes the giving functions again, so their refusals are read from it first.
const ALLOW_SQL = readFileSync(path.join(__dirname, "../../supabase/migrations/20261227070000_a_late_fee_needs_the_librarians_word.sql"), "utf8");
const body = (name: string) => (ALLOW_SQL + SQL + FEES_SQL).match(new RegExp(`function public\\.${name}\\([\\s\\S]*?\\n\\$\\$;`))?.[0] ?? "";

describe("the Library page's words", () => {
  it("has its own words for every refusal of giving, renewing, taking back and marking a copy, and of settling a late fee", () => {
    for (const name of ["library_issue", "library_renew", "library_return", "library_mark_copy", "library_give_by_title", "library_waive_late_fee", "library_late_fee_paid"]) {
      const hints = [...body(name).matchAll(/hint = '([a-z_]+)'/g)].map((m) => m[1]!);
      expect(hints.length, name).toBeGreaterThan(0);
      for (const hint of hints) expect(libraryErrorOf({ code: "23514", hint }), `${name}: ${hint}`).not.toBe("try_again");
    }
  });

  it("says try again for a failure it doesn't know, and never shows words from the address", () => {
    expect(libraryErrorOf({ code: "57014", hint: null })).toBe("try_again");
    expect(libraryErrorOf({ code: "42501", hint: null })).toBe("not_yours");
    expect(libraryError("limit")).toBe(LIBRARY_ERRORS.limit);
    expect(libraryError("Your account is closed")).toBeNull();
    expect(libraryError("toString")).toBeNull();
    expect(libraryError("")).toBeNull();
  });

  it("says what the last save did, and nothing for a word Rahat did not write", () => {
    expect(libraryDone("given")).toBe("given");
    expect(libraryDone("toString")).toBeNull();
    expect(libraryDone("")).toBeNull();
    expect(W.done.given("Godaan", "Aarav Mehta", "2027-01-11")).toBe("Godaan is given to Aarav Mehta, until 11 Jan 2027.");
    expect(W.done.returned("Godaan", 7, null)).toBe("Godaan is back. It was 7 days late.");
    expect(W.done.returned("Godaan", 7, 70)).toBe("Godaan is back. It was 7 days late. The late fee is ₹70.");
    expect(W.done.lost("Godaan", 70)).toBe("Godaan is marked lost. The late fee is ₹70.");
    expect(W.done.returned("Godaan", 0, null)).toBe("Godaan is back.");
  });

  it("a late fee's line says how many days were counted and until when, never that each day was charged: a school may charge once for the book, or stop at its most", () => {
    expect(W.feeDays(40, "2027-01-18")).toBe("40 days counted, until 18 Jan 2027");
    expect(W.feeDays(1, "2027-01-18")).toBe("1 day counted, until 18 Jan 2027");
  });

  it("check 1: says how many books a child has, how many the school allows, and how many were ever late", () => {
    expect(W.has(0, null)).toBe("No book out");
    expect(W.has(1, 2)).toBe("1 book out, of 2 allowed");
    expect(W.lateBooks(0, 0)).toBe("No book was ever late");
    expect(W.lateBooks(0, 1)).toBe("1 book was late before");
    expect(W.lateBooks(1, 0)).toBe("1 book late now");
    expect(W.lateBooks(1, 3)).toBe("1 book late now, 3 books were late before");
  });
});
