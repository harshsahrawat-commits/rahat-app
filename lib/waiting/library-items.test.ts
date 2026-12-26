import { describe, expect, it } from "vitest";
import type { ChildBook } from "@/lib/library/child-books";
import { libraryItems } from "./library-items";

const aarav = { id: "aarav", fullName: "Aarav Sharma" };
const book = (over: Partial<ChildBook> = {}): ChildBook => ({
  id: "l1",
  author: "Ruskin Bond",
  number: "1041",
  title: "The Blue Umbrella",
  given: "2027-01-04",
  typed: "2027-01-04",
  due: "2027-01-18",
  dueSet: "2027-01-04",
  daysLate: 0,
  lateFee: { charged: "day", amount: 1, most: null },
  feeSoFar: 0,
  ...over,
});
const late = (daysLate: number, over: Partial<ChildBook> = {}) => book({ daysLate, feeSoFar: daysLate, ...over });

describe("a child's library books, in the family's For your information (the owner, 22 December 2026)", () => {
  it("check 5: Aarav's mother gets one line: the book, the return date and the late fee", () => {
    expect(libraryItems(aarav, [book()], "2027-01-04")).toEqual([
      {
        key: "library:l1:given:2027-01-04",
        what: "Aarav Sharma borrowed The Blue Umbrella from the school library",
        detail: "Return it by 18 Jan 2027. After that the late fee is ₹1 a day.",
        arrivedAt: "2027-01-04T00:00:00+05:30",
        href: "/parent/library",
        action: "Open books",
      },
    ]);
  });

  it("check 5: a school with no late fee sends the same lines without money", () => {
    const free = { lateFee: null, feeSoFar: 0 };
    expect(libraryItems(aarav, [book(free)], "2027-01-04")[0]!.detail).toBe("Return it by 18 Jan 2027.");
    expect(libraryItems(aarav, [late(1, free)], "2027-01-19")[0]!.detail).toBe("It was due on 18 Jan 2027.");
    expect(libraryItems(aarav, [late(8, free)], "2027-01-26")[0]!.detail).toBe("It was due on 18 Jan 2027.");
  });

  it("check 5: nothing new on the due day, one line the day the book becomes late, one more a week later, and no third", () => {
    const at = (daysLate: number, today: string) => libraryItems(aarav, [late(daysLate)], today).map((i) => [i.key, i.what, i.arrivedAt.slice(0, 10)]);
    expect(at(0, "2027-01-18")).toEqual([["library:l1:given:2027-01-04", "Aarav Sharma borrowed The Blue Umbrella from the school library", "2027-01-04"]]);
    const first = ["library:l1:late:2027-01-04", "Aarav Sharma's library book The Blue Umbrella is late", "2027-01-19"];
    expect(at(1, "2027-01-19")).toEqual([first]);
    expect(at(7, "2027-01-25")).toEqual([first]);
    const second = ["library:l1:week-late:2027-01-04", "Aarav Sharma's library book The Blue Umbrella is still out, a week late", "2027-01-26"];
    expect(at(8, "2027-01-26")).toEqual([second]);
    expect(at(20, "2027-02-07")).toEqual([second]);
  });

  it("a late line says when the book was due and what the late fee comes to so far", () => {
    expect(libraryItems(aarav, [late(3)], "2027-01-21")[0]!.detail).toBe("It was due on 18 Jan 2027. The late fee so far is ₹3.");
  });

  it("a new return date is told the day it is set, also after the line about the old one was cleared or had gone, because the late fee counts from it", () => {
    const renewed = book({ due: "2027-02-25", dueSet: "2027-02-11" });
    expect(libraryItems(aarav, [renewed], "2027-02-11")).toEqual([
      expect.objectContaining({
        key: "library:l1:given:2027-02-11",
        what: "New return date for Aarav Sharma's library book The Blue Umbrella",
        detail: "Return it by 25 Feb 2027. After that the late fee is ₹1 a day.",
        arrivedAt: "2027-02-11T00:00:00+05:30",
      }),
    ]);
    // Asked back sooner is a new date too.
    expect(libraryItems(aarav, [book({ due: "2027-01-10", dueSet: "2027-01-06" })], "2027-01-06")[0]).toMatchObject({ key: "library:l1:given:2027-01-06", detail: expect.stringContaining("10 Jan 2027") });
  });

  it("a late book with nothing charged yet, as on a holiday, still says what the school charges", () => {
    expect(libraryItems(aarav, [late(1, { feeSoFar: 0 })], "2027-01-19")[0]!.detail).toBe("It was due on 18 Jan 2027. The late fee is ₹1 a day.");
  });

  it("a book renewed after it was late says the late fee so far, and never that none has been charged yet", () => {
    const renewed = (over: Partial<ChildBook>) => libraryItems(aarav, [book({ due: "2027-02-03", feeSoFar: 50, ...over })], "2027-01-21")[0]!.detail;
    expect(renewed({ lateFee: { charged: "book", amount: 50, most: null } })).toBe("Return it by 3 Feb 2027. The late fee so far is ₹50.");
    expect(renewed({ lateFee: { charged: "day", amount: 10, most: null } })).toBe("Return it by 3 Feb 2027. After that the late fee is ₹10 a day. The late fee so far is ₹50.");
  });

  it("check 5: a book the Library types in weeks after it was given is told from the day it was typed, late or not", () => {
    const at = (b: ChildBook, today: string) => libraryItems(aarav, [b], today).map((i) => [i.key, i.arrivedAt.slice(0, 10)]);
    expect(at(book({ given: "2026-12-01", due: "2027-02-01", typed: "2027-01-10", dueSet: "2027-01-10" }), "2027-01-10")).toEqual([["library:l1:given:2027-01-10", "2027-01-10"]]);
    expect(at(late(46, { given: "2026-11-11", due: "2026-11-25", typed: "2027-01-10", dueSet: "2027-01-10" }), "2027-01-10")).toEqual([["library:l1:week-late:2027-01-10", "2027-01-10"]]);
    expect(at(late(76, { given: "2026-11-11", due: "2026-11-25", typed: "2027-01-10", dueSet: "2027-01-10" }), "2027-02-09")).toEqual([]);
  });

  it("each line stays 30 days, and a book that is back has none", () => {
    expect(libraryItems(aarav, [late(37)], "2027-02-24")).toHaveLength(1);
    expect(libraryItems(aarav, [late(38)], "2027-02-25")).toEqual([]);
    expect(libraryItems(aarav, [], "2027-01-26")).toEqual([]);
  });

  it("a line cleared for one lateness does not hide the next: a book renewed and late again has a new one", () => {
    const [before, after] = [late(1), late(1, { due: "2027-02-01", dueSet: "2027-01-18" })].map((b) => libraryItems(aarav, [b], b.due === "2027-02-01" ? "2027-02-02" : "2027-01-19")[0]!.key);
    expect(before).not.toBe(after);
  });

  it("the school makes the return day a holiday: a line Pooja has cleared stays cleared, and one she has not says the day it moved to", () => {
    for (const [daysLate, today] of [[0, "2027-01-06"], [1, "2027-01-20"], [8, "2027-01-27"]] as const) {
      const before = libraryItems(aarav, [late(daysLate)], today)[0]!;
      const after = libraryItems(aarav, [late(daysLate, { due: "2027-01-19" })], today)[0]!;
      expect(after.key).toBe(before.key);
      expect(after.detail).toContain("19 Jan 2027");
    }
  });
});
