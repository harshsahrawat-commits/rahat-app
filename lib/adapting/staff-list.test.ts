import { describe, expect, it } from "vitest";
import { checkRecord, STAFF_KINDS as PACKAGE_STAFF_KINDS } from "../../scripts/school-import/package.mjs";
import {
  columnProblems,
  findHeadings,
  guessColumn,
  isPlaceholderPhone,
  placePost,
  postKey,
  readColumns,
  readPhone,
  readPost,
  readStaffList,
  STAFF_KINDS,
  STAFF_LIST_MAX_ROWS,
  type Placement,
} from "./staff-list";

/** Read a whole list as the case file's wiring will: find the headings, guess the columns, read the rows. */
function read(rows: string[][], kinds?: Map<string, Placement>) {
  const headings = findHeadings(rows);
  if (headings === null) throw new Error("no headings");
  const columns = readColumns(rows[headings]!);
  expect(columnProblems(columns)).toEqual([]);
  return readStaffList(rows, headings, columns, { kinds });
}

// A list the way an Indian school's office keeps one: a title above the
// headings, the teaching and non-teaching staff under their own group rows,
// the headings printed again on the second page, and a vacant post.
const LIST: string[][] = [
  ["Green Valley Public School, Staff List 2026-27", "", "", "", "", "", ""],
  ["", "", "", "", "", "", ""],
  ["S.No.", "Emp. Code", "Name of Employee", "Designation", "Mobile No.", "E-mail ID", "Date of Joining"],
  ["TEACHING STAFF", "", "", "", "", "", ""],
  ["1", "GV001", "Mrs. Sunita Kapoor", "Principal", "98100 00001", "principal@gvps.test", "01/04/2010"],
  ["2", "GV002", "Mrs Meena  Sharma", "P.G.T. (Physics)", "+91 98100 00002", "MEENA@GVPS.TEST", "15-07-2015"],
  ["3", "GV003", "Mr. Arun Verma", "TGT Maths", "09810000003", "NA", "1 Jul 2018"],
  ["4", "GV004", "Ms. Priya Iyer", "Art & Craft", "", "", ""],
  ["5", "", "Vacant", "PRT", "", "", ""],
  ["S.No.", "Emp. Code", "Name of Employee", "Designation", "Mobile No.", "E-mail ID", "Date of Joining"],
  ["NON-TEACHING STAFF", "", "", "", "", "", ""],
  ["6", "GV010", "Mr. Rakesh Gupta", "Accountant", "9810000010", "", "31/02/2019"],
  ["7", "GV011", "Mr. Ramesh Singh", "Lab Asst.", "98100", "", ""],
  ["8", "GV012", "Mr. Ramesh Singh", "Driver", "9810000012", "ramesh@", ""],
  ["9", "GV012", "Mr. Suresh Pal", "Peon", "", "", ""],
  ["10", "GV013", "Mr. Vikram Rao", "School Administrator", "9810000013", "", ""],
  ["11", "GV014", "Mrs. Kavita Das", "Ayah", "", "", ""],
  ["", "", "", "", "", "", ""],
];

describe("finding the headings and the columns", () => {
  it("finds the headings under a title and guesses what each column holds", () => {
    expect(findHeadings(LIST)).toBe(2);
    expect(readColumns(LIST[2]!).map((c) => c.role)).toEqual(["skip", "code", "name", "post", "phone", "email", "joinedOn"]);
  });

  it("reads the headings staff registers use", () => {
    expect(guessColumn("Staff ID")).toBe("code");
    expect(guessColumn("Date of Relieving")).toBe("leftOn");
    expect(guessColumn("DOJ")).toBe("joinedOn");
    expect(guessColumn("Contact No.")).toBe("phone");
    expect(guessColumn("Surname")).toBe("lastName");
    expect(guessColumn("Teaching / Non-Teaching")).toBe("category");
    expect(guessColumn("Date of Birth")).toBe("skip");
    expect(guessColumn("Constructor")).toBe("skip");
  });

  it("finds no headings in a sheet with no column naming the person", () => {
    expect(findHeadings([["Designation", "Mobile"], ["PGT", "9810000001"]])).toBeNull();
  });

  it("takes the Rahat team's own choice of columns, one per column", () => {
    const columns = readColumns(["Name", "Wing"], ["name", "department"]);
    expect(columns.map((c) => c.role)).toEqual(["name", "department"]);
    // A choice that does not fit the columns is not used.
    expect(readColumns(["Name", "Wing"], ["name"]).map((c) => c.role)).toEqual(["name", "department"]);
  });

  it("names what is wrong with the columns before any row is read", () => {
    expect(columnProblems(readColumns(["Designation", "Mobile"]))).toEqual([{ kind: "noName" }]);
    expect(columnProblems(readColumns(["Name", "Mobile", "Phone"]))).toEqual([{ kind: "twoColumns", role: "phone" }]);
    expect(columnProblems(readColumns(["Name", "First Name"]))).toEqual([{ kind: "twoColumns", role: "name" }]);
  });
});

describe("placing a post", () => {
  it("writes a known post title as Rahat writes it", () => {
    expect(placePost("P.G.T. (Physics)")).toEqual({ kind: "teacher", title: "PGT" });
    expect(placePost("TGT Maths")).toEqual({ kind: "teacher", title: "TGT" });
    expect(placePost("Trained Graduate Teacher")).toEqual({ kind: "teacher", title: "TGT" });
    expect(placePost("Vice-Principal")).toEqual({ kind: "principal", title: "Vice Principal" });
    expect(placePost("Multi-Tasking Staff (Peon)")).toEqual({ kind: "support", title: "Multi-Tasking Staff (Peon)" });
    expect(placePost("Counsellor & Wellness Teacher")).toEqual({ kind: "counselor", title: "Counsellor & Wellness Teacher" });
  });

  it("places other posts by their words, keeping the school's title", () => {
    expect(placePost("Computer Teacher")).toEqual({ kind: "teacher", title: "Computer Teacher" });
    expect(placePost("HOD English")).toEqual({ kind: "teacher", title: "HOD English" });
    expect(placePost("Accounts Clerk")).toEqual({ kind: "accounts", title: "Accounts Clerk" });
    expect(placePost("Lab Asst.")).toEqual({ kind: "library_lab", title: "Lab Asst." });
    // Driver and Marshal are two user types of their own (Harsh, 22 December 2026).
    expect(placePost("School Bus Driver")).toEqual({ kind: "driver", title: "School Bus Driver" });
    expect(placePost("Bus Attendant")).toEqual({ kind: "marshal", title: "Bus Attendant" });
    expect(placePost("PA to Principal")).toEqual({ kind: "office", title: "PA to Principal" });
    expect(placePost("Chowkidar")).toEqual({ kind: "support", title: "Chowkidar" });
    expect(placePost("School Nurse")).toEqual({ kind: "medical", title: "School Nurse" });
    expect(placePost("Admin")).toEqual({ kind: "admin", title: "Admin" });
  });

  it("places a nursery teacher as NTT, though PRT's words sit inside hers", () => {
    expect(placePost("Pre-Primary Teacher")).toEqual({ kind: "teacher", title: "NTT" });
    expect(placePost("Primary Teacher")).toEqual({ kind: "teacher", title: "PRT" });
  });

  it("places a post as the principal's only when the whole title is one", () => {
    expect(placePost("Principal")).toEqual({ kind: "principal", title: "Principal" });
    expect(placePost("Officiating Principal")).toEqual({ kind: "principal", title: "Officiating Principal" });
    expect(placePost("Headmistress (Primary)")).toEqual({ kind: "principal", title: "Headmistress" });
    expect(placePost("Steno to Principal")).toEqual({ kind: "office", title: "Steno to Principal" });
    expect(placePost("Clerk to the Principal")).toEqual({ kind: "office", title: "Clerk to the Principal" });
    expect(placePost("Principal's Driver")).toEqual({ kind: "driver", title: "Principal's Driver" });
    expect(placePost("Assistant to Principal")).toBeNull();
  });

  it("places a coordinator or an instructor by their work before calling them a teacher", () => {
    expect(placePost("Transport Coordinator")).toEqual({ kind: "transport", title: "Transport Coordinator" });
    expect(placePost("Admission Coordinator")).toEqual({ kind: "office", title: "Admission Coordinator" });
    expect(placePost("Accounts Coordinator")).toEqual({ kind: "accounts", title: "Accounts Coordinator" });
    expect(placePost("Lab Instructor")).toEqual({ kind: "library_lab", title: "Lab Instructor" });
    expect(placePost("Activity Coordinator")).toEqual({ kind: "teacher", title: "Activity Coordinator" });
    expect(placePost("Yoga Instructor")).toEqual({ kind: "teacher", title: "Yoga Instructor" });
  });

  it("never places an everyday post under a kind that sees more than the job", () => {
    for (const post of ["Admission Counsellor", "Admissions Counsellor", "Receptionist cum Admission Counsellor"]) {
      expect(placePost(post)?.kind, post).toBe("office");
    }
    for (const post of ["Office Boy", "Office Peon", "Office Attendant", "Accounts Peon"]) {
      expect(placePost(post)?.kind, post).toBe("support");
    }
    expect(placePost("Accountancy Faculty")?.kind).toBe("teacher");
    expect(placePost("Faculty - Accountancy")?.kind).toBe("teacher");
    expect(placePost("Accountancy")).toBeNull();
    expect(placePost("Accountant")?.kind).toBe("accounts");
    expect(placePost("Accounts Clerk")?.kind).toBe("accounts");
    expect(placePost("School Counsellor")?.kind).toBe("counselor");
    // A commerce teacher, however the list writes "accounts".
    for (const post of ["Accounts Faculty", "Faculty - Accounts", "Faculty (Accounts)", "Commerce Faculty (Accounts & BST)", "Faculty (Finance)"]) {
      expect(placePost(post)?.kind, post).toBe("teacher");
    }
    for (const post of ["Accounting Clerk", "Accounting Assistant"]) {
      expect(placePost(post)?.kind, post).toBe("accounts");
    }
    for (const post of ["Peon (Accounts)", "Peon (Office)", "Attender", "Chaprasi", "Safai Karamchari", "Aaya", "Cook"]) {
      expect(placePost(post)?.kind, post).toBe("support");
    }
    expect(placePost("Cyber Security Teacher")?.kind).toBe("teacher");
  });

  it("leaves a title whose bracket and job read differently for the Rahat team, naming both readings", () => {
    const unclear: [string, Placement[]][] = [
      ["In-charge (Transport)", ["transport", "principal"]],
      ["Coordinator (Transport)", ["transport", "teacher"]],
      ["Teacher (Counsellor)", ["counselor", "teacher"]],
      ["Teacher (Admission In-charge)", ["office", "teacher"]],
      ["Attendant (Infirmary)", ["medical", "support"]],
      ["Principal (Medical Leave)", ["medical", "principal"]],
      ["Vice Principal (Transport)", ["transport", "principal"]],
      ["Clerk (Accounts)", ["accounts", "office"]],
      ["Peon (Admission Cell)", ["office", "support"]],
      ["Sweeper (Medical Room)", ["medical", "support"]],
      ["Peon (Library)", ["library_lab", "support"]],
      // Only the job places these, and the bracket names work Rahat does not know.
      ["In-charge (Examination)", ["principal"]],
      ["In-charge (Hostel)", ["principal"]],
      // Only the bracket places these, and the job is one Rahat does not know.
      ["Assistant (Accounts)", ["accounts"]],
      ["Tailor (Medical Room)", ["medical"]],
      // A post only ever on record, named beside another kind's work: two jobs.
      ["Medical Room Sweeper", ["medical", "support"]],
      ["Admission Office Peon", ["office", "support"]],
      ["Peon to Secretary", ["office", "support"]],
      ["Library Peon", ["library_lab", "support"]],
      ["Library Driver", ["library_lab", "driver"]],
      ["Transport In-charge cum Driver", ["transport", "driver"]],
      ["Driver cum Conductor", ["driver", "marshal"]],
      ["Driver cum Electrician", ["driver", "support"]],
      ["Library Bus Conductor", ["library_lab", "marshal"]],
      ["Nurse cum Ayah", ["medical", "support"]],
      ["Lab Attendant cum Peon", ["library_lab", "support"]],
      ["Medical Attendant", ["medical", "support"]],
      ["Medical Room Guard", ["medical", "support"]],
      ["Transport Helper", ["transport", "support"]],
      ["Accountant cum Peon", ["accounts", "support"]],
      ["Clerk cum Peon", ["office", "support"]],
      ["Accounts Clerk cum Peon", ["accounts", "support"]],
      ["Accounts Assistant cum Peon", ["accounts", "support"]],
      ["Office Assistant cum Peon", ["office", "support"]],
      // One half of a "cum" title Rahat cannot place: still not a guess.
      ["Sports Coach cum Guard", ["support"]],
    ];
    for (const [post, couldBe] of unclear) {
      expect(readPost(post), post).toEqual({ placed: null, couldBe });
      expect(placePost(post), post).toBeNull();
    }
    // A rule that names the whole post, or a place of work beside a post on record, is one job.
    for (const [post, kind] of [
      ["Laboratory Attendant", "library_lab"],
      ["Computer Lab Attendant", "library_lab"],
      ["Library Attendant", "library_lab"],
      ["Library Helper", "library_lab"],
      // User types of their own (Harsh, 22 December 2026), whatever says where
      // they work.
      ["Bus Helper", "marshal"],
      ["Transport Driver", "driver"],
      ["Driver (Transport)", "driver"],
      ["Conductor (School Bus)", "marshal"],
      ["Marshal", "marshal"],
      ["Bus Marshal", "marshal"],
      ["Transport Marshal", "marshal"],
      ["Marshal (Transport)", "marshal"],
      ["Office Attendant", "support"],
      ["Accounts Peon", "support"],
      ["Security Guard", "support"],
      ["Security Coordinator", "support"],
      ["Principal's Peon", "support"],
      ["Electrician cum Plumber", "support"],
      ["Receptionist cum Admission Counsellor", "office"],
    ]) {
      expect(placePost(post!)?.kind, post).toBe(kind);
    }
    expect(readPost("Estate Manager")).toEqual({ placed: null, couldBe: [] });
    expect(readPost("Estate Manager (Senior)")).toEqual({ placed: null, couldBe: [] });
  });

  it("reads a bracket after a teaching grade as the subject, and a qualifying bracket as no part of the post", () => {
    expect(postKey("P.G.T. (Physics)")).toBe("pgt");
    expect(postKey("In-charge (Transport)")).toBe("in charge transport");
    expect(placePost("PGT (Computer Science)")).toEqual({ kind: "teacher", title: "PGT" });
    expect(placePost("Vice Principal (Acting)")?.kind).toBe("principal");
    expect(placePost("Multi-Tasking Staff")?.title).toBe("Multi-Tasking Staff (Peon)");
    // A wing or a level only qualifies the post.
    expect(placePost("Vice Principal (Primary Wing)")).toEqual({ kind: "principal", title: "Vice Principal" });
    expect(placePost("Headmaster (Sr. Sec.)")).toEqual({ kind: "principal", title: "Headmaster" });
    expect(placePost("Principal (Officiating)")).toEqual({ kind: "principal", title: "Principal" });
    expect(placePost("In-charge (Primary Wing)")?.kind).toBe("principal");
    expect(placePost("Principal (I/C)")).toEqual({ kind: "principal", title: "Principal" });
    expect(placePost("Teacher (In-charge)")?.kind).toBe("teacher");
    expect(placePost("Peon (In-charge)")?.kind).toBe("support");
    expect(placePost("Principal (Hr. Sec.)")?.kind).toBe("principal");
    // And at a title's end, a status word only says how the post is held.
    expect(placePost("Principal I/C")).toEqual({ kind: "principal", title: "Principal" });
    expect(placePost("Vice Principal Acting")?.kind).toBe("principal");
    expect(placePost("Lab Attender")?.kind).toBe("library_lab");
    expect(placePost("Bus Attender")?.kind).toBe("marshal");
  });

  it("reads a title joined by a hyphenated cum or a slash as two posts, and a cum inside a bracket or I/C as one", () => {
    expect(readPost("Clerk-cum-Peon")).toEqual({ placed: null, couldBe: ["office", "support"] });
    expect(readPost("Receptionist-cum-Peon")).toEqual({ placed: null, couldBe: ["office", "support"] });
    expect(readPost("Clerk/Peon")).toEqual({ placed: null, couldBe: ["office", "support"] });
    expect(readPost("Computer Operator / Peon")).toEqual({ placed: null, couldBe: ["office", "support"] });
    expect(readPost("Lab Asst./Peon")).toEqual({ placed: null, couldBe: ["library_lab", "support"] });
    // Two posts of one kind are still that kind.
    expect(placePost("TGT/PGT")?.kind).toBe("teacher");
    expect(placePost("Electrician-cum-Plumber")?.kind).toBe("support");
    // A cum inside a bracket joins subjects or ways of holding a post, not two posts.
    expect(placePost("Teacher (Hindi cum Sanskrit)")?.kind).toBe("teacher");
    expect(placePost("Vice Principal (Acting cum Officiating)")?.kind).toBe("principal");
    // But each place a bracket names is read on its own, so a second place never settles what the first leaves open.
    expect(readPost("Clerk (Accounts cum Admission)")).toEqual({ placed: null, couldBe: ["office", "accounts"] });
    expect(readPost("Clerk (Admission & Accounts)")).toEqual({ placed: null, couldBe: ["office", "accounts"] });
    expect(readPost("In-charge (Transport cum Admission)")).toEqual({ placed: null, couldBe: ["office", "transport", "principal"] });
    expect(placePost("Teacher (Maths cum Accounts)")?.kind).toBe("teacher");
    expect(placePost("Peon (Accounts cum Office)")?.kind).toBe("support");
    expect(placePost("Teacher (Maths, Science)")?.kind).toBe("teacher");
    expect(placePost("Principal (I/C)")).toEqual({ kind: "principal", title: "Principal" });
    // The slash in I/C or A/c, or between digits, is not two posts, and leaves a join beside it standing.
    expect(placePost("Principal I/C")?.kind).toBe("principal");
    expect(placePost("Principal I./C.")?.kind).toBe("principal");
    expect(placePost("Class 1/2 Teacher")?.kind).toBe("teacher");
    expect(placePost("Class I/II Teacher")?.kind).toBe("teacher");
    expect(placePost("Std. I / II Teacher")?.kind).toBe("teacher");
    expect(placePost("Class X/XII Teacher")?.kind).toBe("teacher");
    expect(readPost("Principal I/C cum Accountant")).toEqual({ placed: null, couldBe: ["principal", "accounts"] });
    expect(readPost("Clerk cum Peon I/C")).toEqual({ placed: null, couldBe: ["office", "support"] });
    expect(readPost("Clerk (Accounts cum Admission I/C)")).toEqual({ placed: null, couldBe: ["office", "accounts"] });
    expect(readPost("Clerk (Admission, Accounts I/C)")).toEqual({ placed: null, couldBe: ["office", "accounts"] });
    // A dotted short form is not a single letter.
    expect(placePost("P.G.T./T.G.T.")).toEqual({ kind: "teacher", title: "P.G.T./T.G.T." });
  });

  it("reads words joined before one post as that post, and an unknown post beside a known one as unsettled", () => {
    for (const [post, kind] of [
      ["Hindi/Sanskrit Teacher", "teacher"],
      ["Hindi-cum-Sanskrit Teacher", "teacher"],
      ["Hindi/Sanskrit/Urdu Teacher", "teacher"],
      ["Hindi/Sanskrit Teacher (Senior)", "teacher"],
      ["Physics/Chemistry Lab Assistant", "library_lab"],
      ["Sr./Jr. Clerk", "office"],
      ["Male/Female Guard", "support"],
      ["Senior/Junior Accountant", "accounts"],
      ["Upper/Lower Division Clerk", "office"],
      ["Asst./Head Teacher", "teacher"],
      ["Eng./Hindi Teacher", "teacher"],
      ["Computer/IT Teacher", "teacher"],
      ["Accountancy/Commerce Teacher", "teacher"],
      ["Phy./Chem. Lab Assistant", "library_lab"],
      ["Dy./Asst. Accountant", "accounts"],
      ["Nepali/Hindi Teacher", "teacher"],
      ["Arabic/Urdu Teacher", "teacher"],
    ]) {
      expect(placePost(post!)?.kind, post).toBe(kind);
    }
    expect(readPost("Estate Manager cum Peon")).toEqual({ placed: null, couldBe: ["support"] });
    expect(readPost("Estate Manager / Security Guard")).toEqual({ placed: null, couldBe: ["support"] });
    expect(readPost("Estate Manager / Senior Accountant")).toEqual({ placed: null, couldBe: ["accounts"] });
    expect(readPost("TGT (Science) / Lab In-charge")).toEqual({ placed: null, couldBe: ["teacher"] });
    // Only a subject, a level or whom the post serves is shared, never a post Rahat does not know.
    for (const [post, kind] of [
      ["Warden/Senior Accountant", "accounts"],
      ["Warden cum Chief Accountant", "accounts"],
      ["Estate Manager / Senior Head Accountant", "accounts"],
      ["Warden / Head Clerk", "office"],
      ["Store Keeper/Junior Assistant Clerk", "office"],
      ["Warden/Head Driver", "driver"],
      ["Warden/Staff Nurse", "medical"],
    ]) {
      expect(readPost(post!), post).toEqual({ placed: null, couldBe: [kind] });
    }
  });

  it("leaves a title with A/c to the Rahat team, since it can be accounts or air conditioning", () => {
    expect(readPost("Clerk (A/c)")).toEqual({ placed: null, couldBe: ["office", "accounts"] });
    expect(readPost("A/c Clerk")).toEqual({ placed: null, couldBe: ["office", "accounts"] });
    expect(readPost("Clerk (A/c cum Admission)")).toEqual({ placed: null, couldBe: ["office", "accounts"] });
    expect(readPost("A/C Mechanic")).toEqual({ placed: null, couldBe: ["accounts"] });
    expect(readPost("Clerk A/c")).toEqual({ placed: null, couldBe: ["office", "accounts"] });
    // Sections A and C written with "&", and a dotted short form, are not A/c.
    expect(placePost("Teacher (Section A & C)")?.kind).toBe("teacher");
    expect(placePost("Steno (P.A./C.O.)")?.kind).toBe("office");
    expect(readPost("A/cs Clerk")).toEqual({ placed: null, couldBe: ["office", "accounts"] });
    // A dot that ends the word before, or a word after, leaves A/c standing.
    expect(readPost("Clerk (Sr.A/c)")).toEqual({ placed: null, couldBe: ["office", "accounts"] });
    expect(readPost("Clerk (A/c.Sec)")).toEqual({ placed: null, couldBe: ["office", "accounts"] });
    expect(placePost("Accountant (A/c)")?.kind).toBe("accounts");
  });

  it("does not place a post its words do not settle", () => {
    expect(placePost("Art & Craft")).toBeNull();
    expect(placePost("Estate Manager")).toBeNull();
    expect(placePost("System Administrator")).toBeNull();
    expect(placePost("")).toBeNull();
  });

  it("keeps the package's kinds of account", () => {
    expect([...STAFF_KINDS]).toEqual(PACKAGE_STAFF_KINDS);
  });
});

describe("readPhone", () => {
  it("keeps a phone's digits, a mobile's +91 or leading 0 dropped", () => {
    expect(readPhone("98100 00001")).toBe("9810000001");
    expect(readPhone("+91-98100-00002")).toBe("9810000002");
    expect(readPhone("09810000003")).toBe("9810000003");
    expect(readPhone("011-2345 6789")).toBe("01123456789");
    // A landline written with a city code that starts 6 to 9 keeps its 0.
    expect(readPhone("080-2345 6789")).toBe("08023456789");
    expect(readPhone("0612 234 5678")).toBe("06122345678");
    expect(readPhone("098100 00003")).toBe("9810000003");
  });

  it("reads a number a spreadsheet wrote as a decimal as the number, never with the 0 added", () => {
    expect(readPhone("9810000001.0")).toBe("9810000001");
    expect(readPhone("919810000001.00")).toBe("9810000001");
    expect(readPhone("98100.00001")).toBe("9810000001");
    expect(readPhone("981000000.0")).toBe("bad");
  });

  it("reads an empty or 'not available' cell as no phone, and anything else not 10 to 15 digits as wrong", () => {
    expect(readPhone("")).toBeNull();
    expect(readPhone("N/A")).toBeNull();
    expect(readPhone("Nil")).toBeNull();
    expect(readPhone("98100")).toBe("bad");
    expect(readPhone("98100 00001 / 98100 00002")).toBe("bad");
    expect(readPhone("call office")).toBe("bad");
  });
});

describe("isPlaceholderPhone", () => {
  it("knows a number an office types where it has none: one digit repeated, or the digits in order", () => {
    for (const phone of ["9999999999", "0000000000", "1111111111", "1234567890", "0123456789", "9876543210"]) expect(isPlaceholderPhone(phone)).toBe(true);
    for (const phone of ["9810000001", "9999999998", "01123456789"]) expect(isPlaceholderPhone(phone)).toBe(false);
  });
});

describe("readStaffList", () => {
  const reading = read(LIST);
  const person = (row: number) => reading.people.find((p) => p.row === row)!;

  it("reads each person's row, leaving out group rows, the repeated headings and a vacant post", () => {
    expect(reading.people.map((p) => p.row)).toEqual([5, 6, 7, 8, 12, 13, 14, 15, 16, 17]);
    expect(reading.notes).toContainEqual({ kind: "group", row: 4, words: "TEACHING STAFF" });
    expect(reading.notes).toContainEqual({ kind: "group", row: 11, words: "NON-TEACHING STAFF" });
    expect(reading.notes).toContainEqual({ kind: "vacant", row: 9 });
    expect(reading.cutShort).toBe(false);
  });

  it("tidies spaces, writes an email in small letters and a phone as its digits", () => {
    expect(person(6)).toMatchObject({
      id: "GV002",
      name: "Mrs Meena Sharma",
      post: "P.G.T. (Physics)",
      kind: "teacher",
      title: "PGT",
      email: "meena@gvps.test",
      phone: "9810000002",
      joinedOn: "2015-07-15",
    });
    expect(person(7)).toMatchObject({ email: null, phone: "9810000003", joinedOn: "2018-07-01" });
  });

  it("places a post it cannot read under the group the row sits in, and notes the guess", () => {
    // "Art & Craft" says nothing by itself; the row is under TEACHING STAFF.
    expect(person(8)).toMatchObject({ kind: "teacher", title: "Art & Craft", placedBy: "group" });
    expect(reading.notes).toContainEqual({ kind: "guessed", row: 8, placedBy: "group" });
    expect(person(6).placedBy).toBe("title");
  });

  it("leaves a phone that is nobody's off the person, and names its rows", () => {
    const listed = read([
      ["Name", "Designation", "Mobile"],
      ["Asha Rani", "TGT Maths", "9999999999"],
      ["Ravi Kumar", "PRT", "+91 98765 43210"],
      ["Meena Arora", "Accountant", "0000000000"],
      ["Sunil Das", "Clerk", "98100 00001"],
    ]);
    expect(listed.people.map((p) => p.phone)).toEqual([null, null, null, "9810000001"]);
    expect(listed.notes).toContainEqual({ kind: "placeholderPhone", rows: [2, 3, 4] });
    expect(listed.problems).toEqual([]);
    expect(reading.notes.filter((n) => n.kind === "placeholderPhone")).toEqual([]);
  });

  it("names every row that does not fit, with why", () => {
    expect(reading.problems).toEqual([
      { row: 12, kind: "day", heading: "Date of Joining", words: "31/02/2019" },
      { row: 13, kind: "phone", words: "98100" },
      { row: 14, kind: "email", words: "ramesh@" },
      { row: 14, kind: "sameCode", code: "GV012" },
      { row: 15, kind: "sameCode", code: "GV012" },
      { row: 16, kind: "admin" },
    ]);
  });

  it("notes two people with the same name and never merges them", () => {
    expect(reading.notes).toContainEqual({ kind: "sameName", name: "Mr. Ramesh Singh", rows: [13, 14] });
  });

  it("keeps the admin out of the records and gives their name for school:create", () => {
    expect(reading.adminName).toBe("Mr. Vikram Rao");
    expect(reading.records.map((r) => r.id)).not.toContain("GV013");
  });

  it("gives the rows that fit as import records the loader's own check passes", () => {
    expect(reading.records.map((r) => r.id)).toEqual(["GV001", "GV002", "GV003", "GV004", "GV014"]);
    expect(reading.records[0]).toEqual({
      id: "GV001",
      full_name: "Mrs. Sunita Kapoor",
      kind: "principal",
      designation: "Principal",
      joined_on: "2010-04-01",
      email: "principal@gvps.test",
      phone: "9810000001",
    });
    expect(reading.records[4]).toEqual({ id: "GV014", full_name: "Mrs. Kavita Das", kind: "support", designation: "Ayah" });
    for (const record of reading.records) expect(checkRecord("staff", record)).toEqual([]);
  });

  it("lists each post title once, for the Rahat team to place", () => {
    const art = reading.posts.find((p) => p.key === postKey("Art & Craft"))!;
    expect(art).toEqual({ post: "Art & Craft", key: "art craft", kind: null, title: "Art & Craft", chosen: false, rows: [8] });
    expect(reading.posts.find((p) => p.key === "pgt")).toMatchObject({ kind: "teacher", title: "PGT", rows: [6] });
  });

  it("takes the Rahat team's kind for a post title over its own", () => {
    const chosen = read(LIST, new Map<string, Placement>([[postKey("Ayah"), "transport"], [postKey("School Administrator"), "office"]]));
    expect(chosen.people.find((p) => p.row === 17)).toMatchObject({ kind: "transport", title: "Ayah" });
    expect(chosen.records.find((r) => r.id === "GV013")).toEqual({
      id: "GV013",
      full_name: "Mr. Vikram Rao",
      kind: "office",
      designation: "School Administrator",
      phone: "9810000013",
    });
    expect(chosen.adminName).toBeNull();
    expect(chosen.posts.find((p) => p.key === "ayah")).toMatchObject({ kind: "transport", chosen: true });
    expect(chosen.people.find((p) => p.row === 17)?.placedBy).toBe("chosen");
  });

  it("writes the same title in the list of posts as in the rows, when the Rahat team places a post elsewhere", () => {
    const chosen = read(LIST, new Map<string, Placement>([["pgt", "counselor"]]));
    expect(chosen.people.find((p) => p.row === 6)).toMatchObject({ kind: "counselor", title: "P.G.T. (Physics)" });
    expect(chosen.posts.find((p) => p.key === "pgt")).toMatchObject({ kind: "counselor", title: "P.G.T. (Physics)", chosen: true });
  });
});

describe("readStaffList, other lists", () => {
  it("joins a name kept in parts, and gives a row its own id when the list has no codes", () => {
    const reading = read([
      ["First Name", "Last Name", "Designation", "Category"],
      ["Neha", "Joshi", "Estate Manager", "Non-Teaching"],
      ["Rohit", "Mehra", "Yoga", "Teaching"],
    ]);
    expect(reading.people.map((p) => [p.id, p.name, p.kind])).toEqual([
      ["row-2", "Neha Joshi", null],
      ["row-3", "Rohit Mehra", "teacher"],
    ]);
    expect(reading.problems).toEqual([{ row: 2, kind: "post", words: "Estate Manager" }]);
    expect(reading.notes).toEqual([{ kind: "guessed", row: 3, placedBy: "category" }]);
  });

  it("places a post by the row's department when its words do not", () => {
    const reading = read([
      ["Name", "Designation", "Department"],
      ["Anil Kumar", "Assistant", "Accounts"],
      ["Rekha Devi", "Assistant", "Library"],
      ["Sunil Rana", "Assistant", ""],
    ]);
    expect(reading.people.map((p) => p.kind)).toEqual(["accounts", "library_lab", null]);
    expect(reading.notes).toEqual([
      { kind: "guessed", row: 2, placedBy: "department" },
      { kind: "guessed", row: 3, placedBy: "department" },
    ]);
    expect(reading.posts).toEqual([{ post: "Assistant", key: "assistant", kind: null, title: "Assistant", chosen: false, rows: [2, 3, 4] }]);
  });

  it("names a row with details but no name, a day left before joined, a long post and a long name", () => {
    const long = "Senior Administrative Coordinator for Co-curricular Activities";
    const reading = read([
      ["Name", "Designation", "Phone", "Date of Joining", "Date of Leaving"],
      ["", "PRT", "9810000001", "", ""],
      ["Kiran Bedi", "PRT", "", "01/04/2020", "31/03/2019"],
      ["Mohan Lal", long, "", "", ""],
      ["x".repeat(130), "PRT", "", "", ""],
      ["Asha Rani", "PRT", "", "NA", "-"],
    ]);
    expect(reading.problems).toEqual([
      { row: 2, kind: "noName" },
      { row: 3, kind: "leftBeforeJoined" },
      { row: 4, kind: "longPost", words: long },
      { row: 5, kind: "longName", words: "x".repeat(120) },
    ]);
    expect(reading.records.map((r) => r.full_name)).toEqual(["Asha Rani"]);
  });

  it("reads a lone cell as a group heading only when it names a group in the first or the name column", () => {
    const reading = read([
      ["S.No.", "Name", "Designation", "Email"],
      ["TEACHING STAFF", "", "", ""],
      ["", "9810000001", "", ""],
      ["", "", "", "office@school.test"],
      ["", "", "PRT", ""],
      ["", "Ravi Kumar", "", ""],
      ["", "Primary wing", "", ""],
      ["", "Art & Craft", "Art & Craft", ""],
    ]);
    expect(reading.notes.filter((n) => n.kind === "group")).toEqual([
      { kind: "group", row: 2, words: "TEACHING STAFF" },
      { kind: "group", row: 7, words: "Primary wing" },
    ]);
    expect(reading.problems).toEqual([
      { row: 3, kind: "noName" },
      { row: 3, kind: "post", words: "" },
      { row: 4, kind: "noName" },
      { row: 4, kind: "post", words: "" },
      { row: 5, kind: "noName" },
      { row: 6, kind: "post", words: "" },
      { row: 8, kind: "post", words: "Art & Craft" },
    ]);
    // A row with no post is never placed by its group's heading alone: it may be a footer or a heading Rahat did not know.
    expect(reading.people.find((p) => p.row === 6)).toMatchObject({ name: "Ravi Kumar", kind: null, placedBy: null });
    expect(reading.notes).not.toContainEqual({ kind: "guessed", row: 6, placedBy: "group" });
    // "Primary wing" says nothing of teaching, so the next row's post is not placed.
    expect(reading.people.find((p) => p.row === 8)).toMatchObject({ kind: null });
  });

  it("never makes a person of a footer or of a department's heading under a teaching group", () => {
    const reading = read([
      ["Name", "Designation"],
      ["TEACHING STAFF", ""],
      ["Asha Rani", "PRT"],
      ["ACCOUNTS", ""],
      ["Gopal Das", "Assistant"],
      ["Prepared by: Head Clerk", ""],
    ]);
    expect(reading.notes.filter((n) => n.kind === "group").map((n) => n.row)).toEqual([2, 4]);
    expect(reading.records.map((r) => [r.full_name, r.kind])).toEqual([
      ["Asha Rani", "teacher"],
      ["Gopal Das", "accounts"],
    ]);
    expect(reading.notes).toContainEqual({ kind: "guessed", row: 5, placedBy: "group" });
    expect(reading.problems).toEqual([{ row: 6, kind: "post", words: "" }]);
  });

  it("reads non-academic staff as not teaching, and a health and physical education department as sports", () => {
    const reading = read([
      ["Name", "Designation", "Category", "Department"],
      ["NON-ACADEMIC STAFF", "", "", ""],
      ["Raju Kumar", "Tailor", "", ""],
      ["Sita Devi", "Warden", "Non-Academic", ""],
      ["Mini Roy", "Coach", "", "Health & Physical Education"],
    ]);
    expect(reading.people.map((p) => p.kind)).toEqual([null, null, null]);
    expect(reading.problems.map((p) => p.kind)).toEqual(["post", "post", "post"]);
  });

  it("reads '-', a dash or 'NA' in the code or the post column as none", () => {
    const reading = read([
      ["Emp Code", "Name", "Designation"],
      ["GV1", "Asha Rani", "PRT"],
      ["-", "Ravi Kumar", "TGT"],
      ["\u2014", "Meena Joshi", "Clerk"],
      ["NA", "Sunil Rao", "-"],
      ["\u2013", "Kiran Bala", "\u2014"],
    ]);
    expect(reading.people.map((p) => p.code)).toEqual(["GV1", null, null, null, null]);
    expect(reading.records.map((r) => r.id)).toEqual(["GV1", "row-3", "row-4"]);
    expect(reading.people[3]).toMatchObject({ post: null, title: null, kind: null });
    expect(reading.people[4]).toMatchObject({ post: null, title: null, kind: null });
    expect(reading.problems).toEqual([
      { row: 5, kind: "post", words: "" },
      { row: 6, kind: "post", words: "" },
    ]);
  });

  it("leaves every spelling of a title to the Rahat team when any spelling of it is read two ways", () => {
    const reading = read([
      ["Name", "Designation"],
      ["Neha Joshi", "Teacher Counsellor"],
      ["Rohit Mehra", "Teacher (Counsellor)"],
      ["Asha Rani", "Accounts Clerk"],
    ]);
    expect(reading.people.map((p) => p.kind)).toEqual([null, null, "accounts"]);
    expect(reading.problems).toEqual([
      { row: 2, kind: "post", words: "Teacher Counsellor", couldBe: ["counselor", "teacher"] },
      { row: 3, kind: "post", words: "Teacher (Counsellor)", couldBe: ["counselor", "teacher"] },
    ]);
    expect(reading.posts.find((p) => p.key === postKey("Teacher (Counsellor)"))).toMatchObject({ kind: null, couldBe: ["counselor", "teacher"], rows: [2, 3] });
    // Alone, the spelling with no bracket is placed; a vacant post's title does not count.
    expect(read([["Name", "Designation"], ["Neha Joshi", "Teacher Counsellor"]]).people[0]?.kind).toBe("counselor");
    expect(read([["Name", "Designation"], ["Vacant", "Teacher (Counsellor)"], ["Neha Joshi", "Teacher Counsellor"]]).people[0]?.kind).toBe("counselor");
    // Two spellings that read the same way are placed together.
    const both = read([["Name", "Designation"], ["Asha Rani", "Principal (I/C)"], ["Neha Joshi", "Principal I/C"]]);
    expect(both.people.map((p) => p.kind)).toEqual(["principal", "principal"]);
  });

  it("makes no guess for a title it reads two ways, and names both readings until the Rahat team places it", () => {
    const rows = [
      ["Name", "Designation", "Department", "Category"],
      ["TEACHING STAFF"],
      ["Neha Joshi", "Teacher (Counsellor)", "", "Teaching"],
      ["Rohit Mehra", "Attendant (Infirmary)", "Medical", "Non-Teaching"],
    ];
    const reading = read(rows);
    expect(reading.people.map((p) => [p.kind, p.placedBy])).toEqual([
      [null, null],
      [null, null],
    ]);
    expect(reading.notes.filter((n) => n.kind === "guessed")).toEqual([]);
    expect(reading.problems).toEqual([
      { row: 3, kind: "post", words: "Teacher (Counsellor)", couldBe: ["counselor", "teacher"] },
      { row: 4, kind: "post", words: "Attendant (Infirmary)", couldBe: ["medical", "support"] },
    ]);
    expect(reading.records).toEqual([]);
    expect(reading.posts.find((p) => p.post === "Teacher (Counsellor)")).toEqual({
      post: "Teacher (Counsellor)",
      key: postKey("Teacher (Counsellor)"),
      kind: null,
      title: "Teacher (Counsellor)",
      chosen: false,
      couldBe: ["counselor", "teacher"],
      rows: [3],
    });

    const placed = read(rows, new Map<string, Placement>([[postKey("Teacher (Counsellor)"), "teacher"]]));
    expect(placed.people[0]).toMatchObject({ kind: "teacher", placedBy: "chosen", title: "Teacher (Counsellor)" });
    expect(placed.problems.map((p) => p.row)).toEqual([4]);
    expect(placed.posts.find((p) => p.post === "Teacher (Counsellor)")).not.toHaveProperty("couldBe");
  });

  it("reads no more than STAFF_LIST_MAX_ROWS rows, and says the list was cut short", () => {
    const rows = [["Name", "Designation"], ...Array.from({ length: STAFF_LIST_MAX_ROWS + 5 }, (_, i) => [`Person ${i}`, "PRT"])];
    const reading = read(rows);
    expect(reading.people).toHaveLength(STAFF_LIST_MAX_ROWS);
    expect(reading.cutShort).toBe(true);
  });

  it("does not call a list cut short when only empty rows lie past the limit", () => {
    const rows = [
      ["Name", "Designation"],
      ...Array.from({ length: STAFF_LIST_MAX_ROWS }, (_, i) => [`Person ${i}`, "PRT"]),
      ...Array.from({ length: 10 }, () => ["", " "]),
    ];
    expect(read(rows).cutShort).toBe(false);
  });

  it("names an employee code longer than an import id may be, counted as the loader counts", () => {
    const reading = read([
      ["Name", "Emp Code", "Designation"],
      ["Gita Rao", "𝒜".repeat(150), "PRT"],
    ]);
    expect(reading.problems.map((p) => p.kind)).toEqual(["longCode"]);
  });
});

describe("titles the first readings left to the Rahat team or placed too readily (issue #954)", () => {
  it("reads two posts joined by '&' or 'and' as two, only when each side is a post on its own", () => {
    for (const post of ["Accountant & Peon", "Clerk & Accountant", "Nurse and Receptionist", "Teacher & Counsellor"]) {
      expect(readPost(post).placed).toBeNull();
    }
    expect(readPost("Accountant & Peon").couldBe).toEqual(["accounts", "support"]);
    expect(placePost("Electrician & Plumber")).toEqual({ kind: "support", title: "Electrician & Plumber" });
    // "&" and "and" also join subjects before one post, and a preset title holds one.
    expect(placePost("Health & Physical Education Teacher")?.kind).toBe("teacher");
    expect(placePost("Hindi and Sanskrit Teacher")?.kind).toBe("teacher");
    expect(placePost("Counsellor & Wellness Teacher")).toEqual({ kind: "counselor", title: "Counsellor & Wellness Teacher" });
  });

  it("reads the room or the subjects shared by a slash as one post, before the post or after it", () => {
    expect(placePost("Lab/Library Assistant")).toEqual({ kind: "library_lab", title: "Lab/Library Assistant" });
    expect(placePost("Library/Lab Assistant")?.kind).toBe("library_lab");
    for (const post of ["TGT Maths/Science", "PGT Physics/Chemistry", "TGT - Maths/Science", "LKG/UKG Teacher", "Games/Sports Teacher"]) {
      expect(readPost(post), post).toEqual({ placed: { kind: "teacher", title: post }, couldBe: [] });
    }
    // An unknown word after a post is still not a subject.
    expect(placePost("Teacher/Warden")).toBeNull();
  });

  it("reads a lone 'I' or 'C' at the end of a title as part of it, and only the pair 'I/C' as in charge", () => {
    expect(placePost("Vice Principal I")).toBeNull();
    expect(placePost("Vice Principal II")).toBeNull();
    expect(placePost("Principal I/C")?.kind).toBe("principal");
    expect(placePost("Vice Principal Acting")?.kind).toBe("principal");
    expect(placePost("Principal IC")?.kind).toBe("principal");
  });

  it("reads a lone cell that names a department as a heading, unless it is a note on the sheet like \"Office copy\"", () => {
    const reading = read([
      ["Name", "Designation"],
      ["Office copy", ""],
      ["ACCOUNTS", ""],
      ["Gopal Das", "Assistant"],
      ["Library & Lab", ""],
      ["FRONT OFFICE", ""],
      ["Ravi Kumar", "Assistant"],
      ["ADMISSION CELL", ""],
    ]);
    expect(reading.notes.filter((n) => n.kind === "group").map((n) => n.words)).toEqual(["ACCOUNTS", "Library & Lab", "FRONT OFFICE", "ADMISSION CELL"]);
    expect(reading.problems).toEqual([{ row: 2, kind: "post", words: "" }]);
  });

  it("places a title read two ways by the row's department when every reading that places it gives that department", () => {
    const reading = read([
      ["Name", "Designation", "Department"],
      ["Ravi Kumar", "Supervisor (Transport)", "Transport"],
      ["Sita Devi", "Supervisor (Transport)", "Accounts"],
    ]);
    expect(reading.people.map((p) => [p.kind, p.placedBy])).toEqual([
      ["transport", "department"],
      [null, null],
    ]);
    expect(reading.notes).toContainEqual({ kind: "guessed", row: 2, placedBy: "department" });
    expect(reading.problems).toEqual([{ row: 3, kind: "post", words: "Supervisor (Transport)", couldBe: ["transport"] }]);
  });

  it("does not read a cell far too long to be a post, and names it", () => {
    const brackets = "(".repeat(15_000) + ")".repeat(15_000);
    expect(readPost(brackets)).toEqual({ placed: null, couldBe: [] });
    const reading = read([
      ["Name", "Designation"],
      ["Ravi Kumar", brackets],
    ]);
    expect(reading.problems).toContainEqual({ row: 2, kind: "longPost", words: brackets });
  });

  it("marks a head the list ties to one part of the school, for the Rahat team to give its Classes", () => {
    const reading = read([
      ["Name", "Designation", "Department"],
      ["Meena Arora", "In-charge (Primary Wing)", ""],
      ["Ravi Gupta", "Vice Principal (Sr. Sec.)", ""],
      ["Asha Rao", "Head Mistress (K.G. Section)", ""],
      ["Kamal Jain", "Vice Principal (Senior)", ""],
      ["Usha Nair", "Headmistress", "Pre-Primary"],
      ["Anita Bose", "Principal", "Administration"],
      ["Gita Sen", "Vice Principal (Acting)", ""],
      ["Deepa Roy", "PRT (Primary Wing)", ""],
    ]);
    // Each is still on the principal's side: only the Classes are left to the Rahat team.
    expect(reading.people.map((p) => p.kind)).toEqual(["principal", "principal", "principal", "principal", "principal", "principal", "principal", "teacher"]);
    expect(reading.notes.filter((n) => n.kind === "partOfSchool")).toEqual([
      { kind: "partOfSchool", row: 2, words: "Primary Wing", from: "post" },
      { kind: "partOfSchool", row: 3, words: "Sr. Sec.", from: "post" },
      { kind: "partOfSchool", row: 4, words: "K.G. Section", from: "post" },
      { kind: "partOfSchool", row: 5, words: "Senior", from: "post" },
      { kind: "partOfSchool", row: 6, words: "Pre-Primary", from: "department" },
    ]);
  });

  it("reads a part of the school from a wing column or a group heading, but not from seniority", () => {
    const byWing = read([
      ["Name", "Designation", "Wing"],
      ["Meena Arora", "Headmistress", "Senior"],
      ["Ravi Gupta", "Principal", "-"],
      ["Anita Kapoor", "Principal", "All"],
      ["Sunil Mehta", "Vice Principal", "Whole School"],
      ["Kavita Rao", "Headmistress", "Administration"],
      ["Rohan Das", "Vice Principal", "Admin"],
      ["Neha Jain", "Headmistress", "LKG-UKG"],
      ["Arjun Sen", "Vice Principal", "Montessori"],
      ["Pooja Iyer", "Headmistress", "Classes I-V"],
      ["Vikram Bose", "Vice Principal", "Office"],
      ["Sara Khan", "Headmistress", "School"],
    ]);
    expect(byWing.notes.filter((n) => n.kind === "partOfSchool")).toEqual([
      { kind: "partOfSchool", row: 2, words: "Senior", from: "department" },
      { kind: "partOfSchool", row: 8, words: "LKG-UKG", from: "department" },
      { kind: "partOfSchool", row: 9, words: "Montessori", from: "department" },
      { kind: "partOfSchool", row: 10, words: "Classes I-V", from: "department" },
    ]);
    const byGroup = read([
      ["Name", "Designation"],
      ["SENIOR MANAGEMENT STAFF"],
      ["Anita Bose", "Principal"],
      ["JUNIOR WING"],
      ["Meena Arora", "Headmistress"],
    ]);
    expect(byGroup.notes.filter((n) => n.kind === "group").map((n) => n.words)).toEqual(["SENIOR MANAGEMENT STAFF", "JUNIOR WING"]);
    expect(byGroup.notes.filter((n) => n.kind === "partOfSchool")).toEqual([{ kind: "partOfSchool", row: 5, words: "JUNIOR WING", from: "group" }]);
    const chosen = read(
      [
        ["Name", "Designation"],
        ["Meena Arora", "Junior Wing Head"],
        ["Ravi Gupta", "Senior Head"],
      ],
      new Map<string, Placement>([
        ["junior wing head", "principal"],
        ["senior head", "principal"],
      ]),
    );
    expect(chosen.notes.filter((n) => n.kind === "partOfSchool")).toEqual([{ kind: "partOfSchool", row: 2, words: "Junior Wing Head", from: "post" }]);
  });
});
