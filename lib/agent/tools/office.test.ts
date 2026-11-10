import { describe, expect, it, vi } from "vitest";
import type { ParentOnRecord } from "@/lib/admissions/parent-sign-in-state";
import { CARD_WAITING } from "../cards";
import type { ServerSupabase, StaffToolContext, StaffWho } from "./context";
import { applicationButton, applicationsNamed, classNamed, officeTools, type AcceptContext, type ApplicationDetail, type OfficeApplication, type OfficeClass, type OfficeReads } from "./office";
import type { AnyRahatTool } from "./shape";

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const OFFICE: StaffWho = { admin: false, codes: ["pupils.admit"] };
const ADMIN: StaffWho = { admin: true, codes: ["setup.school"] };
const TEACHER: StaffWho = { admin: false, codes: ["attendance.take"] };
const ctxFor = (who: StaffWho): StaffToolContext => ({ db: {} as ServerSupabase, userId: "user-sharma", schoolId: "school-dev", slug: "dev-school", today: "2026-11-04", sections: async () => [], who });

const CLASSES: OfficeClass[] = [
  { id: uid(4), name: "Class IV", shortName: "4", standardLevel: 4 },
  { id: uid(8), name: "Class VIII", shortName: "8", standardLevel: 8 },
  { id: uid(9), name: "Class IX", shortName: "9", standardLevel: 9 },
];

const app = (n: number, over: Partial<OfficeApplication>): OfficeApplication => ({
  id: uid(100 + n),
  reference: `ADM-5EED-000${n}`,
  kind: "application",
  status: "submitted",
  child: "Anaya Kapoor",
  firstName: "Anaya",
  lastName: "Kapoor",
  dateOfBirth: "2013-04-11",
  classId: uid(8),
  className: "Class VIII",
  standardLevel: 8,
  sessionId: uid(26),
  session: "2026-27",
  submittedAt: "2026-11-02T05:00:00Z",
  ageOutsideRule: false,
  contact: { name: "Ritika Kapoor", phone: "9810000001" },
  documents: 0,
  ...over,
});

const ANAYA = app(1, {});
const VIHAAN = app(2, { kind: "waiting_list", status: "waiting_list", child: "Vihaan Mehta", firstName: "Vihaan", lastName: "Mehta", dateOfBirth: "2017-09-23", classId: uid(4), className: "Class IV", standardLevel: 4, contact: { name: "Karan Mehta", phone: "9810000003" } });
const ANIKA = app(3, { child: "Anika Test", firstName: "Anika", lastName: "Test", dateOfBirth: "2013-06-02" });
const KABIR = app(4, { child: "Kabir Rao", firstName: "Kabir", lastName: "Rao", classId: uid(9), className: "Class IX", standardLevel: 9, status: "under_review" });

const DETAIL: ApplicationDetail = {
  gender: "girl",
  address: "14 Sector 9, Rohini",
  locality: "Rohini",
  pincode: "110085",
  firstTimeInSchool: false,
  previousSchool: "Bal Bharati Public School",
  previousBoard: "CBSE",
  previousClass: "VII",
  previousResult: null,
  stream: null,
  testResult: null,
  admittedChildId: null,
  entryLevel: false,
  people: [{ relation: "mother", name: "Ritika Kapoor", phone: "9810000001", email: "ritika.kapoor@example.test", mainContact: true, chosenForSignIn: true }],
  history: [{ at: "2026-11-03T05:00:00Z", from: "submitted", to: "under_review", isTestResult: false, testResult: null, note: null, by: "Omkar Office Test" }],
};

const parent = (n: number, over: Partial<ParentOnRecord>): ParentOnRecord => ({
  guardianId: uid(200 + n),
  name: "Neha Test",
  relation: "mother",
  email: "neha@example.test",
  isPrimary: true,
  signsIn: false,
  signInEmail: null,
  signInMadeAt: null,
  signInUsedAt: null,
  state: "none",
  at: null,
  ...over,
});

const SEC_8A = uid(81);
const SEC_8B = uid(82);
const ACCEPTING: AcceptContext = {
  entryLevel: false,
  people: [
    { id: uid(301), name: "Ritika Kapoor", email: "ritika.kapoor@example.test", forSignIn: true },
    { id: uid(302), name: "Sameer Kapoor", email: null, forSignIn: false },
  ],
  known: [],
  sections: [
    { id: SEC_8A, label: "8-A", capacity: 35, children: 31, nextRoll: "32" },
    { id: SEC_8B, label: "8-B", capacity: 35, children: 34, nextRoll: "35" },
  ],
  suggestedAdmissionNo: "2026/015",
};

function officeReads(over: Partial<OfficeReads> = {}) {
  return {
    classes: vi.fn(async () => CLASSES),
    applications: vi.fn(async () => [ANIKA, VIHAAN, ANAYA, KABIR]),
    detail: vi.fn(async () => DETAIL),
    children: vi.fn(async () => ({ children: [{ id: uid(1), name: "Aarav Test", admissionNo: "DEV-001", where: "4-A" }], more: false })),
    acceptContext: vi.fn(async () => ACCEPTING),
    sameChildren: vi.fn(async () => []),
    parents: vi.fn(async () => [parent(1, {}), parent(2, { name: "Vikram Test", relation: "father", email: null, isPrimary: false, signsIn: true, signInEmail: "vikram@example.test", state: "confirmed", at: "2026-10-01" })]),
    ...over,
  } satisfies OfficeReads;
}

const tool = (name: string, reads: OfficeReads = officeReads(), who: StaffWho = OFFICE): AnyRahatTool => officeTools(ctxFor(who), reads).find((t) => t.name === name)!;

describe("finding an application and a Class", () => {
  const rows = [ANIKA, VIHAAN, ANAYA, KABIR];
  it("finds one by reference, with or without its ADM, or by the words of the child's name", () => {
    expect(applicationsNamed(rows, "ADM-5EED-0002")).toEqual([VIHAAN]);
    expect(applicationsNamed(rows, "5eed 0002")).toEqual([VIHAAN]);
    expect(applicationsNamed(rows, "vihaan")).toEqual([VIHAAN]);
    expect(applicationsNamed(rows, "Anaya Kapoor")).toEqual([ANAYA]);
    expect(applicationsNamed(rows, "an")).toEqual([ANIKA, ANAYA]);
    expect(applicationsNamed(rows, "  ")).toEqual([]);
  });

  it("finds a Class by its name, short name or standard, and not when none fits", () => {
    expect(classNamed(CLASSES, "class viii")).toEqual(CLASSES[1]);
    expect(classNamed(CLASSES, "8")).toEqual(CLASSES[1]);
    expect(classNamed(CLASSES, "Class 8")).toEqual(CLASSES[1]);
    expect(classNamed(CLASSES, "Class X")).toBeNull();
  });
});

describe("the office's reads", () => {
  it("say plainly to a teacher that applications are not their work, and read nothing", async () => {
    const reads = officeReads();
    for (const name of ["applications", "application", "parent_sign_ins", "move_application", "record_test_result", "give_parent_sign_in", "accept_application"]) {
      const done = await tool(name, reads, TEACHER).run(
        { status: null, className: null, search: null, application: "Anaya", child: "Aarav", parent: "mother", email: null, to: "under_review", note: null, result: "Pass", section: null, notPlacedYet: false, admissionNo: null, admittedOn: null, notTheSameChild: false },
        undefined,
      );
      expect(done.output, name).toEqual({ notForThisPerson: expect.stringContaining("staff who admit children") });
      expect(done.card, name).toBeUndefined();
    }
    expect(reads.applications).not.toHaveBeenCalled();
    expect(reads.parents).not.toHaveBeenCalled();
  });

  it("list the applications newest first with how many stand at each step, filtered by Class and step", async () => {
    const all = await tool("applications").run({ status: null, className: null, search: null }, undefined);
    expect(all.output).toMatchObject({ byStep: { New: 2, "Under review": 1, "Waiting list": 1 }, total: 4 });
    const eight = await tool("applications").run({ status: "submitted", className: "Class VIII", search: null }, undefined);
    expect(eight.output).toMatchObject({ byStep: { New: 2 }, atThisStep: 2 });
    expect((eight.output as { applications: { child: string; status: string }[] }).applications).toEqual([
      expect.objectContaining({ child: "Anika Test", status: "New", class: "Class VIII", mainContact: "Ritika Kapoor" }),
      expect.objectContaining({ child: "Anaya Kapoor", status: "New" }),
    ]);
    const noClass = await tool("applications").run({ status: null, className: "Class XII", search: null }, undefined);
    expect(noClass.output).toEqual({ notFound: 'No Class called "Class XII".', classes: ["Class IV", "Class VIII", "Class IX"] });
  });

  it("let the admin read them, as the list page does", async () => {
    const done = await tool("applications", officeReads(), ADMIN).run({ status: null, className: null, search: "vihaan" }, undefined);
    expect(done.output).toMatchObject({ total: 1, applications: [expect.objectContaining({ child: "Vihaan Mehta", status: "Waiting list", from: "the waiting-list form" })] });
  });

  it("read one application with its family, history and next steps, and ask which when a name fits two", async () => {
    const one = await tool("application").run({ application: "anaya" }, undefined);
    expect(one.output).toMatchObject({
      reference: "ADM-5EED-0001",
      stands: "Anaya Kapoor's application is new: it has come in, and the office has not moved it on yet.",
      child: { name: "Anaya Kapoor", dateOfBirth: "2013-04-11", gender: "girl" },
      schooling: "Bal Bharati Public School, CBSE, Class VII",
      family: DETAIL.people,
      history: [expect.objectContaining({ did: "New to Under review", by: "Omkar Office Test" })],
      canNextBe: ["put under review", "moved to the waiting list", "declined, which emails the family", "marked withdrawn, when the family no longer wants a place"],
    });
    // Where it stands and what comes next as a person says them, never the step's label (#616).
    expect(JSON.stringify(one.output)).not.toMatch(/"(step|nextSteps)"/);
    expect(one.output).not.toHaveProperty("testResult");
    // A button to the application's own page, where Accept and the next steps are (#623).
    expect(one.links).toEqual([{ href: `/dev-school/admissions/${ANAYA.id}`, title: "Open Anaya Kapoor's application" }]);
    const two = await tool("application").run({ application: "an" }, undefined);
    expect(two.output).toEqual({ several: expect.stringContaining("Ask the person which"), applications: ["Anika Test, Class VIII, 2026-27, New (ADM-5EED-0003)", "Anaya Kapoor, Class VIII, 2026-27, New (ADM-5EED-0001)"] });
    // Which one is still being asked, so there is no page to open yet.
    expect(two.links).toBeUndefined();
    const nine = await tool("application").run({ application: "Kabir" }, undefined);
    expect(nine.output).toMatchObject({ testResult: "not recorded" });
  });

  it("name the application's button for the child, cut short on a long name", () => {
    expect(applicationButton("dev-school", VIHAAN)).toEqual({ href: `/dev-school/admissions/${VIHAAN.id}`, title: "Open Vihaan Mehta's application" });
    const long = applicationButton("dev-school", { id: uid(9), child: "Aarav Venkataraghavan Subramaniam Iyer Krishnamurthy" });
    expect(long.title).toBe("Open Aarav Venkataraghavan Subramaniam Iyer Krishnamur…'s application");
    expect(long.title.length).toBeLessThanOrEqual(80);
  });

  it("read a child's parents with whether each signs in", async () => {
    const done = await tool("parent_sign_ins").run({ child: "Aarav" }, undefined);
    expect(done.output).toEqual({
      child: "Aarav Test",
      where: "4-A",
      parents: [
        { name: "Neha Test", relation: "mother", mainContact: true, emailOnRecord: "neha@example.test", signIn: "does not sign in to Rahat" },
        { name: "Vikram Test", relation: "father", emailOnRecord: null, signsInWith: "vikram@example.test", signIn: expect.stringMatching(/^signs in to Rahat, and confirmed Aarav Test on /) },
      ],
    });
  });
});

describe("move_application", () => {
  it("proposes the move as a card and changes nothing; a move the office's steps walk back can be undone", async () => {
    const done = await tool("move_application").run({ application: "Vihaan", to: "under_review", note: null }, undefined);
    expect(done.card).toEqual({
      tool: "move_application",
      title: "Move Vihaan Mehta's application to Under review",
      cannotUndo: false,
      proposal: { applicationId: uid(102), reference: "ADM-5EED-0002", child: "Vihaan Mehta", className: "Class IV", session: "2026-27", from: "waiting_list", to: "under_review", note: null },
    });
    expect(done.output).toEqual({ waiting: CARD_WAITING, application: "Vihaan Mehta (ADM-5EED-0002)", from: "Waiting list", to: "Under review" });
  });

  it("says a decline, a seat offered, or a step with no way back cannot be undone", async () => {
    const decline = await tool("move_application").run({ application: "Anaya", to: "declined", note: "No seats left in Class VIII." }, undefined);
    expect(decline.card).toMatchObject({ title: "Decline Anaya Kapoor's application", cannotUndo: true, proposal: { from: "submitted", to: "declined", note: "No seats left in Class VIII." } });
    const offer = await tool("move_application").run({ application: "Vihaan", to: "offered", note: null }, undefined);
    expect(offer.card).toMatchObject({ title: "Offer Vihaan Mehta a seat", cannotUndo: true });
    const review = await tool("move_application").run({ application: "Anaya", to: "under_review", note: null }, undefined);
    expect(review.card?.cannotUndo).toBe(true);
  });

  it("refuses a step the office does not take from there, one already taken, and the admin, who only sees", async () => {
    const offer = await tool("move_application").run({ application: "Anaya", to: "offered", note: null }, undefined);
    expect(offer.output).toEqual({ notProposed: "From New an application goes only to: Under review, Waiting list, Declined, Withdrawn." });
    expect(offer.card).toBeUndefined();
    const same = await tool("move_application").run({ application: "Vihaan", to: "waiting_list", note: null }, undefined);
    expect(same.output).toEqual({ notProposed: "Vihaan Mehta's application is already at Waiting list." });
    const admin = await tool("move_application", officeReads(), ADMIN).run({ application: "Vihaan", to: "under_review", note: null }, undefined);
    expect(admin.output).toEqual({ notProposed: expect.stringContaining("as the admin") });
    expect(admin.card).toBeUndefined();
  });
});

describe("record_test_result", () => {
  it("proposes a Class IX result with what stood before, and refuses a Class that holds no test", async () => {
    const done = await tool("record_test_result").run({ application: "Kabir", result: " Passed,  72% " }, undefined);
    expect(done.card).toEqual({
      tool: "record_test_result",
      title: "Record Kabir Rao's admission test result",
      cannotUndo: false,
      proposal: { applicationId: uid(104), reference: "ADM-5EED-0004", child: "Kabir Rao", className: "Class IX", session: "2026-27", before: null, result: "Passed, 72%" },
    });
    const eight = await tool("record_test_result").run({ application: "Anaya", result: "Passed" }, undefined);
    expect(eight.output).toEqual({ notProposed: "Only Classes IX and XI hold an admission test; Anaya Kapoor applied for Class VIII." });
    const same = await tool("record_test_result", officeReads({ detail: vi.fn(async () => ({ ...DETAIL, testResult: "Passed" })) })).run({ application: "Kabir", result: "Passed" }, undefined);
    expect(same.output).toEqual({ notProposed: 'The test result is already "Passed".' });
  });
});

describe("give_parent_sign_in", () => {
  it("proposes the sign-in for the email on record, says the other parent lets go, and cannot be undone", async () => {
    const done = await tool("give_parent_sign_in").run({ child: "Aarav", parent: "mother", email: null }, undefined);
    expect(done.card).toEqual({
      tool: "give_parent_sign_in",
      title: "Give Neha Test their sign-in",
      cannotUndo: true,
      proposal: { studentId: uid(1), child: "Aarav Test", guardianId: uid(201), parent: "Neha Test", relation: "mother", email: "neha@example.test", signsInWith: null, movesFrom: ["Vikram Test"] },
    });
  });

  it("corrects the address of a parent who signs in, by name, and refuses the address they already use", async () => {
    const fix = await tool("give_parent_sign_in").run({ child: "Aarav", parent: "Vikram", email: "Vikram.T@example.test" }, undefined);
    expect(fix.card?.proposal).toMatchObject({ parent: "Vikram Test", email: "vikram.t@example.test", signsInWith: "vikram@example.test", movesFrom: [] });
    const same = await tool("give_parent_sign_in").run({ child: "Aarav", parent: "father", email: "vikram@example.test" }, undefined);
    expect(same.output).toEqual({ notProposed: "Vikram Test already signs in with vikram@example.test." });
  });

  it("asks for an address when the record has none, and which parent or child when it can't tell", async () => {
    const none = await tool("give_parent_sign_in").run({ child: "Aarav", parent: "father", email: null }, undefined);
    expect(none.output).toEqual({ notProposed: "Vikram Test has no email on record. Ask the person for the address." });
    const bad = await tool("give_parent_sign_in").run({ child: "Aarav", parent: "mother", email: "neha at example" }, undefined);
    expect(bad.output).toEqual({ notProposed: '"neha at example" doesn\'t look like an email address.' });
    const nobody = await tool("give_parent_sign_in").run({ child: "Aarav", parent: "grandmother", email: null }, undefined);
    expect(nobody.output).toEqual({ notProposed: 'No parent of Aarav Test matches "grandmother".', parents: ["Neha Test (mother)", "Vikram Test (father)"] });
    const two = await tool(
      "give_parent_sign_in",
      officeReads({ children: vi.fn(async () => ({ children: [{ id: uid(1), name: "Aarav Test", admissionNo: "DEV-001", where: "4-A" }, { id: uid(2), name: "Aarav Singh", admissionNo: "DEV-009", where: "6-B" }], more: false })) }),
    ).run({ child: "Aarav", parent: "mother", email: null }, undefined);
    expect(two.output).toEqual({ several: expect.stringContaining("Ask the person which"), children: ["Aarav Test, 4-A, admission no. DEV-001", "Aarav Singh, 6-B, admission no. DEV-009"] });
    expect(two.card).toBeUndefined();
  });
});

describe("accept_application", () => {
  const ASK = { application: "Anaya", section: null, notPlacedYet: false, admissionNo: null, admittedOn: null, notTheSameChild: false };

  it("proposes the Section with the most free seats, the next admission and roll numbers and today, and cannot be undone", async () => {
    const reads = officeReads();
    const done = await tool("accept_application", reads).run(ASK, undefined);
    expect(done.card).toEqual({
      tool: "accept_application",
      title: "Accept Anaya Kapoor and admit",
      cannotUndo: true,
      proposal: {
        applicationId: uid(101),
        reference: "ADM-5EED-0001",
        from: "submitted",
        fullName: "Anaya Kapoor",
        dateOfBirth: "2013-04-11",
        classLevelId: uid(8),
        className: "Class VIII",
        session: "2026-27",
        sectionId: SEC_8A,
        sections: [
          { id: SEC_8A, label: "8-A", seats: "31 of 35" },
          { id: SEC_8B, label: "8-B", seats: "34 of 35" },
        ],
        admissionNo: "2026/015",
        rollNo: "32",
        admittedOn: "2026-11-04",
        links: [],
        differentFrom: [],
        signIn: { name: "Ritika Kapoor", email: "ritika.kapoor@example.test", joins: false },
      },
    });
    expect(done.output).toEqual({ waiting: CARD_WAITING, application: "Anaya Kapoor (ADM-5EED-0001)", into: "8-A", admissionNo: "2026/015" });
    expect(reads.sameChildren).toHaveBeenCalledWith(expect.anything(), "Anaya Kapoor", "2013-04-11", "2026/015");
  });

  it("takes the Section, number and day the person gave, or no Section, and links a parent the school already has", async () => {
    const known = officeReads({
      acceptContext: vi.fn(async () => ({ ...ACCEPTING, known: [{ personId: uid(301), guardianId: uid(401), name: "Ritika Kapoor", by: "email" as const, signsIn: true, children: [] }] })),
    });
    const named = await tool("accept_application", known).run({ ...ASK, section: "8 b", admissionNo: "2026/020", admittedOn: "2026-11-06" }, undefined);
    expect(named.card?.proposal).toMatchObject({ sectionId: SEC_8B, rollNo: "35", admissionNo: "2026/020", admittedOn: "2026-11-06", links: [{ personId: uid(301), guardianId: uid(401), name: "Ritika Kapoor" }], signIn: { joins: true } });
    const later = await tool("accept_application").run({ ...ASK, notPlacedYet: true }, undefined);
    expect(later.card?.proposal).toMatchObject({ sectionId: null, rollNo: null });
    const none = await tool("accept_application").run({ ...ASK, section: "8-C" }, undefined);
    expect(none.output).toEqual({ notProposed: 'Class VIII has no Section called "8-C" in 2026-27.', sections: ["8-A", "8-B"] });
  });

  it("asks first when a child with the same name and date of birth is on the register, and refuses a number another child has", async () => {
    const twin = officeReads({ sameChildren: vi.fn(async () => [{ id: uid(500), name: "Anaya Kapoor", admissionNo: "2025/002", place: "7-A", sameNumber: false }]) });
    const asked = await tool("accept_application", twin).run(ASK, undefined);
    expect(asked.output).toEqual({ notProposed: expect.stringContaining("Ask the person whether this is a different child"), children: ["Anaya Kapoor, 7-A, admission no. 2025/002"] });
    expect(asked.card).toBeUndefined();
    const told = await tool("accept_application", twin).run({ ...ASK, notTheSameChild: true }, undefined);
    expect(told.card?.proposal).toMatchObject({ differentFrom: [{ id: uid(500), name: "Anaya Kapoor", place: "7-A" }] });
    const taken = officeReads({ sameChildren: vi.fn(async () => [{ id: uid(501), name: "Riya Sharma", admissionNo: "2026/015", place: "3-A", sameNumber: true }]) });
    const refused = await tool("accept_application", taken).run(ASK, undefined);
    expect(refused.output).toEqual({ notProposed: expect.stringMatching(/^Admission number 2026\/015 is already Riya Sharma's/) });
  });

  it("refuses an application already accepted, one to reopen first, and an entry-level child", async () => {
    const done = officeReads({ applications: vi.fn(async () => [{ ...ANAYA, status: "accepted" as const }]) });
    expect((await tool("accept_application", done).run(ASK, undefined)).output).toEqual({ notProposed: "Anaya Kapoor has already been admitted from this application." });
    const declined = officeReads({ applications: vi.fn(async () => [{ ...ANAYA, status: "declined" as const }]) });
    expect((await tool("accept_application", declined).run(ASK, undefined)).output).toEqual({ notProposed: "Anaya Kapoor's application is declined. To accept it, reopen it first." });
    const entry = officeReads({ acceptContext: vi.fn(async () => ({ ...ACCEPTING, entryLevel: true })) });
    expect((await tool("accept_application", entry).run(ASK, undefined)).output).toEqual({ notProposed: expect.stringContaining("admitted from the lists") });
  });
});
