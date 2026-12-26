import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { LIBRARY_ERRORS, LIBRARY_WORDS as W, libraryDone, libraryError, libraryErrorOf } from "./words";

const SQL = readFileSync(path.join(__dirname, "../../supabase/migrations/20261223210000_library_books_and_who_has_them.sql"), "utf8");
const FEES_SQL = readFileSync(path.join(__dirname, "../../supabase/migrations/20261224220000_library_late_fees.sql"), "utf8");
const ALLOW_SQL = readFileSync(path.join(__dirname, "../../supabase/migrations/20261227070000_a_late_fee_needs_the_librarians_word.sql"), "utf8");
const MRP_SQL = readFileSync(path.join(__dirname, "../../supabase/migrations/20261227150000_a_lost_library_books_mrp.sql"), "utf8");
/** A function as the newest of the four migrations that writes it leaves it. */
const body = (name: string) => [...(SQL + FEES_SQL + ALLOW_SQL + MRP_SQL).matchAll(new RegExp(`create (?:or replace )?function public\\.${name}\\([\\s\\S]*?\\n\\$\\$;`, "g"))].at(-1)?.[0] ?? "";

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
    expect(W.done.lost("Godaan", 70, null)).toBe("Godaan is marked lost. The late fee is ₹70.");
    expect(W.done.returned("Godaan", 0, null)).toBe("Godaan is back.");
  });

  it("a lost book's MRP is named beside its late fee, and in words of its own when it is waived or paid", () => {
    expect(W.done.lost("Godaan", 60, 250)).toBe("Godaan is marked lost. The family pays its MRP, ₹250. The late fee is ₹60.");
    expect(W.done.lost("Godaan", null, null)).toBe("Godaan is marked lost.");
    expect(W.done.waived("Godaan", "lost")).toBe("The MRP of Godaan is waived.");
    expect(W.done.paid("Godaan", "late")).toBe("The late fee for Godaan is paid.");
    expect(W.owes(310, false)).toBe("Owes ₹310");
    expect(W.owes(60, true)).toBe("Owes ₹60 in late fees");
  });

  it("a lost book found says the family no longer pays its MRP, or, once they have paid, that the school settles it with them", () => {
    expect(W.done.found("Godaan", null)).toBe("Godaan is back on the shelf.");
    expect(W.done.found("Godaan", { amount: 250, settled: "gone" })).toBe("Godaan is back on the shelf. The family no longer pays its MRP, ₹250.");
    expect(W.done.found("Godaan", { amount: 250, settled: "paid" })).toBe("Godaan is back on the shelf. The family has paid for it, in part or in full, or says so: the school settles that with them, and asks for no more.");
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
