import { describe, expect, it } from "vitest";
import { codeKey, matchRows, nameKey, type StaffForMatch } from "./match";

/**
 * Matching the month sheet's rows to the staff (docs/pay.md, "Uploading the
 * month's sheet"; pull request 4): a row is matched only when what it gives
 * points to exactly one person on the staff that month.
 */

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const staff: StaffForMatch[] = [
  { id: id(1), name: "Asha Verma", email: "asha@school.in" },
  { id: id(2), name: "Ravi Kumar", email: null },
  { id: id(3), name: "Ravi Kumar", email: "ravi.k@school.in" },
  { id: id(4), name: "Sunita Sharma", email: "sunita@school.in" },
];
const codes = new Map([
  [codeKey("E-014"), id(1)],
  [codeKey("E-099"), id(9)],
]);
const ask = (row: number, name: string | null, code: string | null = null, email: string | null = null) => ({ row, name, code, email });

describe("names and codes", () => {
  it("compares names without titles, dots, case or extra spaces, and codes without case or spaces", () => {
    expect(nameKey("Smt.  Sunita Sharma")).toBe("sunita sharma");
    expect(nameKey("DR. A. K. Singh")).toBe("a k singh");
    expect(nameKey("Mrs Asha Verma")).toBe("asha verma");
    expect(codeKey(" e-014 ")).toBe("E-014");
    // Excel drops a number cell's leading zeros.
    expect(codeKey("0014")).toBe(codeKey("14"));
    expect(codeKey("0")).toBe("0");
  });
});

describe("matching each row", () => {
  it("matches by email, by an employee code an earlier payslip gave, or by the one person called that", () => {
    expect(matchRows([ask(2, null, null, "ASHA@school.in")], staff, codes)).toEqual([{ row: 2, staffId: id(1) }]);
    expect(matchRows([ask(2, null, "e-014")], staff, codes)).toEqual([{ row: 2, staffId: id(1) }]);
    expect(matchRows([ask(2, "Smt. Sunita Sharma")], staff, codes)).toEqual([{ row: 2, staffId: id(4) }]);
  });

  it("never guesses between two people with the same name, unless the email or code says which", () => {
    expect(matchRows([ask(5, "Ravi Kumar")], staff, codes)).toEqual([{ row: 5, problem: "sameName", words: "Ravi Kumar" }]);
    expect(matchRows([ask(5, "Ravi Kumar", null, "ravi.k@school.in")], staff, codes)).toEqual([{ row: 5, staffId: id(3) }]);
  });

  it("refuses a row whose name, email and code point to different people", () => {
    expect(matchRows([ask(6, "Sunita Sharma", null, "asha@school.in")], staff, codes)).toEqual([{ row: 6, problem: "disagree" }]);
    expect(matchRows([ask(6, "Sunita Sharma", "E-014")], staff, codes)).toEqual([{ row: 6, problem: "disagree" }]);
  });

  it("finds no one for a name not on the staff that month, or a code of someone not on it", () => {
    expect(matchRows([ask(7, "Meena Joshi")], staff, codes)).toEqual([{ row: 7, problem: "notFound", words: "Meena Joshi" }]);
    expect(matchRows([ask(7, null, "E-099")], staff, codes)).toEqual([{ row: 7, problem: "notFound", words: "E-099" }]);
  });

  it("never passes a row to a namesake when its email or code names someone not on the staff that month", () => {
    // Sunita Sharma of id(8) left before the month; her old code and email still name her.
    const school = [...staff, { id: id(8), name: "Sunita Sharma", email: "sunita.old@school.in", here: false }];
    const withOld = new Map([...codes, [codeKey("E-007"), id(8)]]);
    expect(matchRows([ask(3, "Sunita Sharma", "E-007")], school, withOld)).toEqual([{ row: 3, problem: "disagree" }]);
    expect(matchRows([ask(3, "Sunita Sharma", null, "sunita.old@school.in")], school, withOld)).toEqual([{ row: 3, problem: "disagree" }]);
    expect(matchRows([ask(3, null, null, "sunita.old@school.in")], school, withOld)).toEqual([
      { row: 3, problem: "notFound", words: "sunita.old@school.in" },
    ]);
    // Someone not on the staff that month is never matched by name, and makes no one's name shared.
    expect(matchRows([ask(3, "Sunita Sharma")], school, withOld)).toEqual([{ row: 3, staffId: id(4) }]);
  });

  it("names the second row for the same person, pointing at the first", () => {
    expect(matchRows([ask(2, "Asha Verma"), ask(9, null, "E-014")], staff, codes)).toEqual([
      { row: 2, staffId: id(1) },
      { row: 9, problem: "twice", other: 2 },
    ]);
  });
});
