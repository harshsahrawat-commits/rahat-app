// The staff handover package's words (lib/leaving/handover-package.ts), from the L16 answer key Harsh approved on
// 3 December 2026 (/mnt/project-files/planning/leaving/L16-plan-3-dec.md). Who sees which part is the database's
// answer, tested in supabase/rls.integration.test.ts; these cases word the rows it gives.
import { describe, expect, it } from "vitest";
import { HANDOVER_WORDS, handoverLines, noteRefusal, notesLine, packageParts, writesNotes, type PackageRow, type PartNames } from "./handover-package";

const NAMES: PartNames = {
  groups: new Map([
    ["g6a", "Hindi, 6-A"],
    ["g6b", "Hindi, 6-B"],
    ["g6c", "Hindi, 6-C"],
    ["g7a", "Hindi, 7-A"],
    ["g7b", "Hindi, 7-B"],
  ]),
  sections: new Map([["s6b", "6-B"]]),
  departments: new Map([["fin", "Finance"]]),
  jobs: new Map([["pay", "Payslips"]]),
};
const row = (part: PackageRow["part"], ref: string, holder: [string, string, string] | null = null, note: string | null = null, deptId: string | null = null): PackageRow => ({
  part,
  ref,
  deptId,
  holderId: holder?.[0] ?? null,
  holderName: holder?.[1] ?? null,
  opensOn: holder?.[2] ?? null,
  note,
});
const VERMA: [string, string, string] = ["v", "Rohit Verma", "2027-01-01"];
const IYER: [string, string, string] = ["i", "Meena Iyer", "2027-01-01"];
const NOTE = "Unit Test 2 answer sheets are in the staff room cupboard";

describe("the staff handover package's words", () => {
  it("check 1: before her last day, Mrs Gupta's home page asks her for her handover notes, counting the parts that have one", () => {
    const rows = [row("group", "g6a"), row("group", "g6b"), row("group", "g6c"), row("group", "g7a"), row("group", "g7b"), row("class_teacher", "s6b", null, NOTE)];
    expect(notesLine("ngps", "gupta", rows)).toEqual({
      key: "handover-notes",
      what: "Write your handover notes",
      detail: "1 of 6 parts have a note",
      href: "/ngps/handover/gupta",
      action: "Write notes",
    });
    expect(notesLine("ngps", "gupta", [])).toBeNull();
  });

  it("check 1: she writes her notes until the end of Thursday 31 December, and not from Friday 1 January", () => {
    expect(writesNotes(true, "2026-12-31", "2026-12-14")).toBe(true);
    expect(writesNotes(true, "2026-12-31", "2026-12-31")).toBe(true);
    expect(writesNotes(true, "2026-12-31", "2027-01-01")).toBe(false);
    expect(writesNotes(false, "2026-12-31", "2026-12-14")).toBe(false);
  });

  it("check 2: Mr Verma's page shows Hindi in 6-A and 6-C, each taken by him from Friday 1 January, with her note", () => {
    const parts = packageParts([row("group", "g6c", VERMA), row("group", "g6a", VERMA, "Chapter 7 is half-done")], NAMES);
    expect(parts.map((p) => [p.title, p.takers, p.note])).toEqual([
      ["Hindi, 6-A", ["Taken by Rohit Verma from Friday, 1 January 2027"], "Chapter 7 is half-done"],
      ["Hindi, 6-C", ["Taken by Rohit Verma from Friday, 1 January 2027"], null],
    ]);
  });

  it("check 2: on his first day the line on Mr Verma's home page reads Sunita Gupta's handover for you, 2 parts, from Friday 1 January", () => {
    expect(handoverLines("ngps", [{ leaverId: "gupta", leaverName: "Sunita Gupta", opensOn: "2027-01-01", parts: 2 }])).toEqual([
      { key: "handover:gupta", what: "Sunita Gupta's handover for you", detail: "2 parts · from Friday, 1 January 2027", href: "/ngps/handover/gupta", action: "Open" },
    ]);
  });

  it("check 4: the admin sees all six parts, the Class teacher post first, and the three nobody has taken say they wait with the admin", () => {
    const parts = packageParts(
      [row("group", "g6a", VERMA), row("group", "g6c", VERMA), row("group", "g7a", IYER), row("group", "g6b"), row("group", "g7b"), row("class_teacher", "s6b", null, NOTE)],
      NAMES,
    );
    expect(parts.map((p) => p.title)).toEqual(["Class teacher of 6-B", "Hindi, 6-A", "Hindi, 6-B", "Hindi, 6-C", "Hindi, 7-A", "Hindi, 7-B"]);
    expect(parts.filter((p) => p.takers[0] === HANDOVER_WORDS.waiting).map((p) => p.title)).toEqual(["Class teacher of 6-B", "Hindi, 6-B", "Hindi, 7-B"]);
  });

  it("check 7: Mrs Nair's package words her Finance headship and her Payslips job", () => {
    const BOSE: [string, string, string] = ["b", "Arun Bose", "2027-01-01"];
    const parts = packageParts([row("job", "pay", BOSE, "December's sheet is saved but not ticked paid", "fin"), row("head", "fin", BOSE, null, "fin")], NAMES);
    expect(parts.map((p) => [p.title, p.note])).toEqual([
      ["Head of Finance", null],
      ["Payslips, Finance", "December's sheet is saved but not ticked paid"],
    ]);
  });

  it("a part two people took lists both, once", () => {
    const parts = packageParts([row("group", "g6a", VERMA), row("group", "g6a", ["k", "Asha Kapoor", "2027-01-11"])], NAMES);
    expect(parts).toHaveLength(1);
    expect(parts[0]!.takers).toEqual(["Taken by Rohit Verma from Friday, 1 January 2027", "Taken by Asha Kapoor from Monday, 11 January 2027"]);
  });

  it("the database's refusals of a note are put in words", () => {
    expect(noteRefusal("handover_not_leaving")).toBe(HANDOVER_WORDS.errors.notLeaving);
    expect(noteRefusal("handover_not_her_part")).toBe(HANDOVER_WORDS.errors.notYours);
    expect(noteRefusal("handover_note_too_long")).toBe(HANDOVER_WORDS.errors.tooLong);
    expect(noteRefusal(null)).toBe(HANDOVER_WORDS.errors.tryAgain);
  });
});
