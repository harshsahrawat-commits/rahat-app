// The Fees page by Class adds up the database's own month-by-month lines
// (lib/fees/totals.ts); these say how, with Kabir's and Meera's months.
import { describe, expect, it } from "vitest";
import { addTotals, firstOfMonth, monthBox, totalsByChild } from "./totals";

describe("what each child owes, added up for the Fees page", () => {
  const rows = [
    { student_id: "kabir", month: "2026-10-01", due: 7000, paid: 7000 },
    { student_id: "kabir", month: "2026-11-01", due: 7000, paid: 7000 },
    { student_id: "kabir", month: "2026-12-01", due: 7000 },
    { student_id: "kabir", month: "2027-01-01", due: 7000, paid: 7000 },
    { student_id: "meera", month: "2026-12-01", due: 2500.1 },
    { student_id: "meera", month: "2027-03-01", due: 2500.2 },
  ];

  it("on 11 December 2026 Kabir owes ₹7,000 for December, ₹21,000 so far of which ₹14,000 is paid (January, paid ahead, not counted yet), and ₹28,000 for the session's months listed", () => {
    expect(totalsByChild(rows, "2026-12-11").get("kabir")).toEqual({ thisMonth: 7000, soFar: 21000, session: 28000, paidSoFar: 14000 });
  });

  it("adds paise exactly, so Meera's ₹2,500.10 and ₹2,500.20 make ₹5,000.30", () => {
    expect(totalsByChild(rows, "2026-12-11").get("meera")).toEqual({ thisMonth: 2500.1, soFar: 2500.1, session: 5000.3, paidSoFar: 0 });
  });

  it("adds a Section's children up, and leaves out a child with no fees", () => {
    const t = totalsByChild(rows, "2026-12-11");
    expect(addTotals([t.get("kabir"), t.get("meera"), t.get("nobody")])).toEqual({ thisMonth: 9500.1, soFar: 23500.1, session: 33000.3, paidSoFar: 14000 });
  });

  it("reads a month box like 2026-04 as its first day, and nothing else", () => {
    expect(monthBox("2026-04")).toBe("2026-04-01");
    expect(monthBox("2026-13")).toBeNull();
    expect(monthBox("April")).toBeNull();
    expect(firstOfMonth("2026-12-11")).toBe("2026-12-01");
  });
});
