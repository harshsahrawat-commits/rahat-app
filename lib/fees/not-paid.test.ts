// Fees not paid and the principal's tile (lib/fees/not-paid.ts; the fees
// plan's check 9): on 11 December Mr Arun (Accounts) sees every family late
// for December, the longest late first, and the principal reads "₹X of ₹Y
// paid, N families late".
import { describe, expect, it } from "vitest";
import { daysLate, familiesOf, lateMonthsWords, notPaid, paidOfDue, shortRupees, tileRupees, type SchoolMonth } from "./not-paid";

// A month of the 2026-27 session: April to December in 2026, January to March in 2027.
const month = (student_id: string, m: string, due: number, paid = 0, waiting = 0): SchoolMonth => ({
  student_id,
  month: `${Number(m) < 4 ? 2027 : 2026}-${m}-01`,
  due,
  due_on: `${Number(m) < 4 ? 2027 : 2026}-${m}-10`,
  paid,
  waiting,
});

// Kabir and his sister Meera are Sunita Mehta's children; Ishaan's family
// paid up to November; Rohan's paid nothing since October; Diya's mother
// tapped I've paid for December.
const rows: SchoolMonth[] = [
  month("kabir", "10", 7000, 7000),
  month("kabir", "11", 7000, 7000),
  month("kabir", "12", 7000),
  month("meera", "12", 5000),
  month("ishaan", "11", 5000, 5000),
  month("ishaan", "12", 5000),
  month("rohan", "10", 5000),
  month("rohan", "11", 5000),
  month("rohan", "12", 5000),
  month("diya", "12", 5000, 0, 5000),
  month("aarav", "12", 5000, 5000),
  month("aarav", "01", 5000),
];
const links = [
  { student_id: "kabir", guardian_id: "sunita" },
  { student_id: "meera", guardian_id: "sunita" },
  { student_id: "ishaan", guardian_id: "ishaans-father" },
  { student_id: "rohan", guardian_id: "rohans-mother" },
  { student_id: "diya", guardian_id: "diyas-mother" },
];

describe("check 9: Fees not paid on 11 December, and the principal's tile", () => {
  it("lists every family late for December, the longest late first, with Kabir and Meera as one family", () => {
    const { late } = notPaid(rows, links, "2026-12-11");
    expect(late.map((f) => f.children)).toEqual([["rohan"], ["kabir", "meera"], ["ishaan"]]);
    expect(late[0]).toEqual({ children: ["rohan"], months: ["2026-10-01", "2026-11-01", "2026-12-01"], since: "2026-10-10", owed: 15000, waiting: 0 });
    expect(late[1]).toMatchObject({ months: ["2026-12-01"], since: "2026-12-10", owed: 12000 });
  });

  it("shows Diya's family apart, waiting for the school to confirm, and never as late", () => {
    const { late, waiting } = notPaid(rows, links, "2026-12-11");
    expect(late.some((f) => f.children.includes("diya"))).toBe(false);
    expect(waiting).toEqual([{ children: ["diya"], months: [], since: "", owed: 0, waiting: 5000 }]);
  });

  it("on 10 December, December's due day, no family is late for December yet", () => {
    const { late } = notPaid(rows, links, "2026-12-10");
    expect(late.map((f) => f.children)).toEqual([["rohan"]]);
    expect(late[0].months).toEqual(["2026-10-01", "2026-11-01"]);
  });

  it("the principal's tile: ₹24,000 of the ₹61,000 fallen due is paid, and 3 families are late", () => {
    // Due by 11 December: Kabir 21,000, Meera 5,000, Ishaan 10,000, Rohan 15,000, Diya 5,000, Aarav 5,000 (January not yet).
    // Paid: Kabir 14,000, Ishaan 5,000, Aarav 5,000; Diya's I've paid is not paid until the school confirms it.
    expect(paidOfDue(rows, "2026-12-11")).toEqual({ paid: 24000, due: 61000 });
    expect(notPaid(rows, links, "2026-12-11").late).toHaveLength(3);
  });

  it("on 10 December, December's due day, the tile already counts December as fallen due; on 9 December it does not", () => {
    // 10 December: every month to December, as on the 11th. 9 December: Kabir's October and November, Ishaan's November, Rohan's October and November.
    expect(paidOfDue(rows, "2026-12-10")).toEqual({ paid: 24000, due: 61000 });
    expect(paidOfDue(rows, "2026-12-09")).toEqual({ paid: 19000, due: 29000 });
  });

  it("a month paid ahead, or a line no longer owed after it was paid, adds nothing beyond what was due", () => {
    // Kabir's bus band ended after his family paid December's ₹2,000 of transport: nothing is due for it now.
    const lines = [month("kabir", "11", 5000, 5000), month("kabir", "12", 0, 2000)];
    expect(paidOfDue(lines, "2026-12-11")).toEqual({ paid: 5000, due: 5000 });
  });

  it("a child with no guardian on record is a family of their own", () => {
    const { late } = notPaid([month("orphan", "11", 3000)], [], "2026-12-11");
    expect(late).toEqual([{ children: ["orphan"], months: ["2026-11-01"], since: "2026-11-10", owed: 3000, waiting: 0 }]);
  });

  it("a part paid month is late for what is left, and an I've paid for part of it leaves the rest late", () => {
    const { late } = notPaid([month("kabir", "12", 7000, 2000, 3000)], [], "2026-12-11");
    expect(late).toEqual([{ children: ["kabir"], months: ["2026-12-01"], since: "2026-12-10", owed: 2000, waiting: 3000 }]);
  });
});

describe("children who share a guardian are one family", () => {
  it("joins a chain: Kabir and Meera share Sunita, Meera and Tara share Ravi, so all three are one family", () => {
    const f = familiesOf([
      { student_id: "meera", guardian_id: "sunita" },
      { student_id: "tara", guardian_id: "ravi" },
      { student_id: "kabir", guardian_id: "sunita" },
      { student_id: "meera", guardian_id: "ravi" },
      { student_id: "zoya", guardian_id: "zoyas-mother" },
    ]);
    expect(new Set([f.get("kabir"), f.get("meera"), f.get("tara")]).size).toBe(1);
    expect(f.get("zoya")).toBe("zoya");
    expect(f.get("tara")).not.toBe(f.get("zoya"));
  });
});

describe("the tile's words for money and days", () => {
  it("writes ₹38.25 lakh as ₹38.2 lakh, ₹41 lakh as ₹41 lakh, ₹1.2 crore and ₹45,000 as they are", () => {
    expect(shortRupees(38_25_000)).toBe("₹38.2 lakh");
    expect(shortRupees(41_00_000)).toBe("₹41 lakh");
    expect(shortRupees(1_20_00_000)).toBe("₹1.2 crore");
    expect(shortRupees(45_000)).toBe("₹45,000");
  });

  it("never reads as paid in full while money is owed: ₹38,20,000 of ₹38,29,000 is ₹38.2 lakh of ₹38.3 lakh", () => {
    expect(shortRupees(38_20_000)).toBe("₹38.2 lakh");
    expect(shortRupees(38_29_000, "up")).toBe("₹38.3 lakh");
    expect(shortRupees(9_99_00_000)).toBe("₹9.9 crore");
    expect(shortRupees(9_99_00_000, "up")).toBe("₹10 crore");
    expect(shortRupees(45_000.5)).toBe("₹45,000");
    expect(shortRupees(45_000.5, "up")).toBe("₹45,001");
  });

  it("the tile reads ₹38,20,000 paid of ₹38,29,000 fallen due as ₹38.2 lakh of ₹38.3 lakh", () => {
    expect(tileRupees(38_20_000, 38_29_000)).toEqual({ paid: "₹38.2 lakh", due: "₹38.3 lakh" });
    expect(tileRupees(41_00_000, 41_00_000)).toEqual({ paid: "₹41 lakh", due: "₹41 lakh" });
  });

  it("a school paid in full reads alike on both sides, also when the amount is not a round tenth: ₹38.3 lakh of ₹38.3 lakh, ₹1.3 crore of ₹1.3 crore", () => {
    expect(tileRupees(38_29_000, 38_29_000)).toEqual({ paid: "₹38.3 lakh", due: "₹38.3 lakh" });
    expect(tileRupees(1_23_45_678, 1_23_45_678)).toEqual({ paid: "₹1.3 crore", due: "₹1.3 crore" });
    expect(tileRupees(45_000.5, 45_000.5)).toEqual({ paid: "₹45,001", due: "₹45,001" });
    expect(tileRupees(1_23_45_677, 1_23_45_678).paid).toBe("₹1.2 crore");
  });

  it("an amount that is exactly a tenth reads the same either way: ₹38.2 lakh, ₹41 lakh, ₹1.2 crore", () => {
    for (const [n, words] of [[38_20_000, "₹38.2 lakh"], [41_00_000, "₹41 lakh"], [1_20_00_000, "₹1.2 crore"]] as const) {
      expect(shortRupees(n)).toBe(words);
      expect(shortRupees(n, "up")).toBe(words);
    }
  });

  it("counts Rohan 62 days late on 11 December for October's due day", () => {
    expect(daysLate("2026-10-10", "2026-12-11")).toBe(62);
  });
});

describe("the late months in a few words", () => {
  it("writes October to December as Oct to Dec 2026, a gap as a list, and a run across the new year with both years", () => {
    expect(lateMonthsWords(["2026-12-01", "2026-10-01", "2026-11-01"])).toBe("Oct to Dec 2026");
    expect(lateMonthsWords(["2026-10-01", "2026-12-01"])).toBe("Oct, Dec 2026");
    expect(lateMonthsWords(["2026-12-01", "2027-01-01"])).toBe("Dec 2026 to Jan 2027");
    expect(lateMonthsWords(["2026-12-01"])).toBe("Dec 2026");
    expect(lateMonthsWords(["2026-11-01", "2027-01-01"])).toBe("Nov 2026, Jan 2027");
  });
});

describe("a month whose heads fall due on different days (Tuition on the 10th, Transport on the 20th)", () => {
  // fee_school_months() gives such a month as two lines, one a due day.
  const december: SchoolMonth[] = [
    { student_id: "kabir", month: "2026-12-01", due: 5000, due_on: "2026-12-10", paid: 5000, waiting: 0 },
    { student_id: "kabir", month: "2026-12-01", due: 2000, due_on: "2026-12-20", paid: 0, waiting: 0 },
  ];

  it("on 15 December Kabir's family, who paid December's tuition, is not late, and only tuition has fallen due", () => {
    expect(notPaid(december, [], "2026-12-15").late).toEqual([]);
    expect(paidOfDue(december, "2026-12-15")).toEqual({ paid: 5000, due: 5000 });
  });

  it("on 21 December the family is late for ₹2,000 of transport since the 20th", () => {
    const { late } = notPaid(december, [], "2026-12-21");
    expect(late).toEqual([{ children: ["kabir"], months: ["2026-12-01"], since: "2026-12-20", owed: 2000, waiting: 0 }]);
    expect(paidOfDue(december, "2026-12-21")).toEqual({ paid: 5000, due: 7000 });
  });
});
