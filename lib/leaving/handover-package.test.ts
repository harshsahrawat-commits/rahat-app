// The staff handover package's words (lib/leaving/handover-package.ts), from the L16 answer key Harsh approved on
// 3 December 2026 (/mnt/project-files/planning/leaving/L16-plan-3-dec.md). Who sees which part is the database's
// answer, tested in supabase/rls.integration.test.ts; these cases word the rows it gives.
import { describe, expect, it } from "vitest";
import { dayAfterLastDay, filesStillPassing, filesWith, HANDOVER_WORDS, handoverFilesLine, handoverLines, myOpenedParts, noteLine, noteRefusal, noteBoxes, packageParts, partsInWords, staffName, stillWorking, writesNotes, type PackageRow, type PartNames } from "./handover-package";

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
  it("check 1: on Monday 14 December, Mrs Gupta's Before your last day has a note box for each part of her work, Class teacher of 6-B first, with her note in 6-B's box", () => {
    const rows = [
      row("group", "g7b"),
      row("group", "g6a", VERMA),
      row("group", "g6c", VERMA),
      row("class_teacher", "s6b", null, NOTE),
      row("group", "g6b"),
      row("group", "g7a", IYER),
    ];
    expect(noteBoxes(rows, NAMES).map((b) => [b.title, b.note])).toEqual([
      ["Class teacher of 6-B", NOTE],
      ["Hindi, 6-A", null],
      ["Hindi, 6-B", null],
      ["Hindi, 6-C", null],
      ["Hindi, 7-A", null],
      ["Hindi, 7-B", null],
    ]);
    expect(HANDOVER_WORDS.before.intro(1, 6)).toBe("A few lines for each part of your work, for whoever takes it. 1 of 6 parts have a note.");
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

  it("check 2: on his first day the line on Mr Verma's home page names his parts, Sunita Gupta's handover for you: Hindi, 6-A and 6-C (question 1, option (a))", () => {
    expect(handoverLines("ngps", [{ leaverId: "gupta", leaverName: "Sunita Gupta", opensOn: "2027-01-01", partTitles: ["Hindi, 6-A", "Hindi, 6-C"] }])).toEqual([
      { key: "handover:gupta", what: "Sunita Gupta's handover for you: Hindi, 6-A and 6-C", detail: "From Friday, 1 January 2027", href: "/ngps/handover/gupta", action: "Open" },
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

  it("check 5: Ms Kapoor's line names the Class teacher post and her two classes apart", () => {
    expect(partsInWords(["Class teacher of 6-B", "Hindi, 6-B", "Hindi, 7-B"])).toBe("Class teacher of 6-B; Hindi, 6-B and 7-B");
    expect(partsInWords(["Hindi, 7-A"])).toBe("Hindi, 7-A");
  });

  it("the admin's home line names only the parts the admin took and that have opened: taking Mrs Nair's Payslips job from Friday 1 January, the admin's line on that day names Payslips alone, not her Finance headship", () => {
    const ADMIN: [string, string, string] = ["a", "Asha Rao", "2027-01-01"];
    const LATER: [string, string, string] = ["a", "Asha Rao", "2027-01-20"];
    const rows = [row("head", "fin", VERMA), row("job", "pay", ADMIN, null, "fin"), row("group", "g6a", LATER), row("group", "g6b")];
    const mine = myOpenedParts(rows, "a", "2027-01-01");
    expect(mine.map((r) => r.ref)).toEqual(["pay"]);
    expect(packageParts(mine, NAMES).map((p) => p.title)).toEqual(["Payslips, Finance"]);
    expect(myOpenedParts(rows, "a", "2027-01-20").map((r) => r.ref)).toEqual(["pay", "g6a"]);
  });

  it("names a member of staff with no name saved by their email: the admin reads her files went to ravi@school.in", () => {
    expect(staffName({ full_name: null, email: "ravi@school.in" })).toBe("ravi@school.in");
    expect(staffName({ full_name: "  ", email: "ravi@school.in" })).toBe("ravi@school.in");
    expect(staffName({ full_name: " Ravi Shah ", email: "ravi@school.in" })).toBe("Ravi Shah");
    expect(staffName(null)).toBeNull();
  });

  it("the database's refusals of a note are put in words", () => {
    expect(noteRefusal("handover_not_leaving")).toBe(HANDOVER_WORDS.errors.notLeaving);
    expect(noteRefusal("handover_not_her_part")).toBe(HANDOVER_WORDS.errors.notYours);
    expect(noteRefusal("handover_note_too_long")).toBe(HANDOVER_WORDS.errors.tooLong);
    expect(noteRefusal(null)).toBe(HANDOVER_WORDS.errors.tryAgain);
  });
});

describe("the admin's line on whom Mrs Gupta's working files are with (F-068)", () => {
  it("names the one colleague when all went to one, as before", () => {
    expect(HANDOVER_WORDS.filesAdmin([{ name: "Meena Iyer", count: 3 }])).toBe("3 working files passed to Meena Iyer. Only they open them.");
    expect(HANDOVER_WORDS.filesAdmin([{ name: "Meena Iyer", count: 1 }])).toBe("1 working file passed to Meena Iyer. Only they open them.");
  });

  it("names each colleague with how many when Rahat sent them to several parts' holders", () => {
    expect(
      HANDOVER_WORDS.filesAdmin([
        { name: "Rohit Verma", count: 3 },
        { name: "Asha Kapoor", count: 1 },
      ]),
    ).toBe("Working files passed on: 3 to Rohit Verma and 1 to Asha Kapoor. Only they open them.");
    expect(
      HANDOVER_WORDS.filesAdmin([
        { name: "Rohit Verma", count: 3 },
        { name: "Meena Iyer", count: 2 },
        { name: "Asha Kapoor", count: 1 },
      ]),
    ).toBe("Working files passed on: 3 to Rohit Verma, 2 to Meena Iyer and 1 to Asha Kapoor. Only they open them.");
  });

  it("counts each holder's files from handover_files(), most first, leaving out the person looking and a file with nobody", () => {
    const names = new Map([
      ["u-verma", "Rohit Verma"],
      ["u-kapoor", "Asha Kapoor"],
      ["u-admin", "Anil Mehta"],
    ]);
    const passed = [
      { document_id: "d1", passed_to: "u-kapoor" },
      { document_id: "d2", passed_to: "u-verma" },
      { document_id: "d3", passed_to: "u-verma" },
      { document_id: "d4", passed_to: "u-admin" },
      { document_id: "d5", passed_to: null },
      { document_id: "d6", passed_to: "u-gone" },
    ];
    expect(filesWith(passed, "u-admin", names)).toEqual([
      { name: "Rohit Verma", count: 2 },
      { name: "a colleague", count: 1 },
      { name: "Asha Kapoor", count: 1 },
    ]);
    expect(filesWith([], "u-admin", names)).toEqual([]);
  });
});

describe("the line under a colleague's or the admin's working files on Mrs Gupta's handover", () => {
  const none: { name: string; count: number }[] = [];

  it("tells Mr Verma none were passed to him, and says nothing under his list", () => {
    expect(handoverFilesLine({ admin: false, listed: 0, filesWith: none, stillHere: false })).toBe(HANDOVER_WORDS.noFilesYou);
    expect(handoverFilesLine({ admin: false, listed: 2, filesWith: none, stillHere: false })).toBeNull();
  });

  it("tells the admin whom the files are with, also under the files the admin holds for a part nobody took", () => {
    const withVerma = [{ name: "Rohit Verma", count: 3 }];
    expect(handoverFilesLine({ admin: true, listed: 0, filesWith: withVerma, stillHere: false })).toBe("3 working files passed to Rohit Verma. Only they open them.");
    expect(handoverFilesLine({ admin: true, listed: 1, filesWith: withVerma, stillHere: false })).toBe("3 working files passed to Rohit Verma. Only they open them.");
    expect(handoverFilesLine({ admin: true, listed: 0, filesWith: none, stillHere: false })).toBe(HANDOVER_WORDS.noFiles);
    expect(handoverFilesLine({ admin: true, listed: 1, filesWith: none, stillHere: false })).toBeNull();
  });

  // #1385: Anita (school admin) saved 31 December 2026 as Tarun's last day on 13 December.
  it("tells Anita, while Tarun is still working, that his working files pass on after his last day, not that none were passed", () => {
    expect(handoverFilesLine({ admin: true, listed: 0, filesWith: none, stillHere: true })).toBe("Any working files pass on after the last day.");
    expect(handoverFilesLine({ admin: false, listed: 0, filesWith: none, stillHere: true })).toBe("Any working files pass on after the last day.");
  });

  // #1391: Tarun's last day is Thursday 31 December 2026; Rahat's hourly clock passes his three files at 01:00 on Friday 1 January.
  it("tells Anita (school admin) at 00:20 on 1 January that Tarun's working files are still being passed on, not that none were passed (#1391)", () => {
    expect(handoverFilesLine({ admin: true, listed: 0, filesWith: none, stillHere: false, passing: true, dayAfter: true })).toBe("Working files are still being passed on. Look again soon.");
    // Once the clock has passed them, she reads whom they are with; with none to pass, that none were passed.
    expect(handoverFilesLine({ admin: true, listed: 0, filesWith: [{ name: "Rohit Verma", count: 3 }], stillHere: false, passing: false, dayAfter: true })).toBe("3 working files passed to Rohit Verma. Only they open them.");
    expect(handoverFilesLine({ admin: true, listed: 0, filesWith: none, stillHere: false, passing: false, dayAfter: true })).toBe(HANDOVER_WORDS.noFiles);
  });

  it("tells Mr Verma (teacher; took Tarun's Hindi, 7-B) on 1 January that no working files have reached him yet, and from 2 January that none were passed to him (#1391)", () => {
    expect(handoverFilesLine({ admin: false, listed: 0, filesWith: none, stillHere: false, passing: false, dayAfter: true })).toBe("No working files have reached you yet.");
    expect(handoverFilesLine({ admin: false, listed: 0, filesWith: none, stillHere: false, passing: false, dayAfter: false })).toBe(HANDOVER_WORDS.noFilesYou);
    expect(handoverFilesLine({ admin: false, listed: 2, filesWith: none, stillHere: false, passing: false, dayAfter: true })).toBeNull();
  });

  it("knows 1 January is the day after Tarun's last day of 31 December, and 2 January is not (#1391)", () => {
    expect(dayAfterLastDay("2026-12-31", "2027-01-01")).toBe(true);
    expect(dayAfterLastDay("2026-12-31", "2026-12-31")).toBe(false);
    expect(dayAfterLastDay("2026-12-31", "2027-01-02")).toBe(false);
    expect(dayAfterLastDay("2027-02-28", "2027-03-01")).toBe(true);
    expect(dayAfterLastDay(null, "2027-01-01")).toBe(false);
  });

  it("reads Tarun's files as still being passed on only while file_sort_for() lists his files and none has passed (#1391)", () => {
    expect(filesStillPassing([{ passed: false }, { passed: false }])).toBe(true);
    expect(filesStillPassing([{ passed: true }, { passed: true }])).toBe(false);
    expect(filesStillPassing([])).toBe(false);
  });
});

describe("the words under a part of Tarun's handover with no note (#1385)", () => {
  it("says there is no note yet until the end of his last day, and that none was left after it", () => {
    expect(stillWorking("2026-12-31", "2026-12-13")).toBe(true);
    expect(stillWorking("2026-12-31", "2026-12-31")).toBe(true);
    expect(stillWorking("2026-12-31", "2027-01-01")).toBe(false);
    expect(noteLine(null, true)).toBe("No note yet.");
    expect(noteLine(null, false)).toBe("No note was left for this part.");
    expect(noteLine("Unit Test 2 sheets are in the cupboard.", true)).toBe("Unit Test 2 sheets are in the cupboard.");
  });
});
