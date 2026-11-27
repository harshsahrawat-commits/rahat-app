/**
 * Two small made-up lists for the tests of a staff list's and a student
 * list's reading on the case file (list-proposals.test.ts,
 * propose-lists.test.ts, the screen's and the action's tests): a staff list
 * with a post Rahat cannot place, a phone that is not one and the admin; a
 * student list with a brother and sister, a child with no admission day and
 * a Class written as a name of the school's own. No real person is in them.
 */

export const STAFF_ROWS: string[][] = [
  ["Green Valley Public School, Staff List 2026-27", "", "", "", "", ""],
  ["", "", "", "", "", ""],
  ["S.No.", "Emp. Code", "Name of Employee", "Designation", "Mobile No.", "Date of Joining"],
  ["1", "GV001", "Mrs. Sunita Kapoor", "Principal", "98100 00001", "01/04/2010"],
  ["2", "GV002", "Mrs Meena Sharma", "P.G.T. (Physics)", "+91 98100 00002", "15-07-2015"],
  ["3", "GV003", "Mr. Arun Verma", "TGT Maths", "09810000003", "1 Jul 2018"],
  ["4", "GV004", "Ms. Priya Iyer", "Art & Craft", "", ""],
  ["5", "GV010", "Mr. Rakesh Gupta", "Accountant", "98100", ""],
  ["6", "GV013", "Mr. Vikram Rao", "School Administrator", "9810000013", ""],
];

export const STUDENT_HEADINGS = ["S.No.", "Adm. No.", "Student's Name", "Class", "Section", "Date of Admission", "Father's Name", "Father's Mobile No."];

export const STUDENT_ROWS: string[][] = [
  ["Green Valley Public School, Students 2026-27"],
  [],
  STUDENT_HEADINGS,
  ["1", "GV/2019/014", "Aarav Sharma", "VIII", "B", "01/04/2019", "Mr. Rajesh Sharma", "98100 00001"],
  ["2", "GV/2021/101", "Diya Sharma", "Class V", "A", "05/04/2021", "Mr. Rajesh Sharma", "9810000001"],
  ["3", "GV/2026/007", "Kabir Khan", "8th", "b", "", "Imran Khan", ""],
  ["4", "GV/2026/008", "Meera Nair", "Daffodils", "Rose", "06/04/2026", "", ""],
];

/** A sheet's rows as a CSV file's text: every cell quoted, so a comma in a name stays in its cell. */
export function csvText(rows: readonly (readonly string[])[]): string {
  return rows.map((row) => row.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(",")).join("\n") + "\n";
}

export const SESSION_ASK = { sessionName: "2026-27", sessionStartsOn: "2026-04-01" } as const;
