import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type CallRecord } from "@/lib/test-utils/supabase-mock";

/**
 * What a class part of a leaver's handover holds, read as the person looking (contents-read.ts), with a stand-in
 * database that answers the remarks read by the filters it is given. Who may read which remark is the database's
 * rule (remarks_read), proven in the tenant-isolation suite; here: which remarks the page asks for and counts, and
 * who is told instead that they cannot see them.
 */

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));
const { groupTests } = vi.hoisted(() => ({ groupTests: vi.fn() }));
vi.mock("@/app/[school]/marks/read", () => ({
  describeGroups: async (_actor: unknown, ids: string[]) => ids.map((id) => ({ id, label: id })),
  readGroupTests: groupTests,
}));
const UNIT_TEST_1 = [{ id: "t1", name: "Unit Test 1", conductedOn: "2026-07-20", publishedAt: "2026-07-30T10:00:00Z", sharedAt: null, counts: { marked: 5, absent: 0, missing: 0, total: 5 } }];

// A Class teacher part's Section, 6-B, and the reads it shares with other screens, which have tests of their own.
vi.mock("@/app/[school]/classes/read", () => ({
  readSectionView: async () => ({
    classId: "class-6",
    sessionId: "s",
    children: ["c1", "c2", "c3", "c4", "c5"].map((c, i) => ({ studentId: c, name: `Child ${c}`, rollNo: i + 1 })),
  }),
}));
vi.mock("@/app/[school]/classes/section-parts", () => ({ readTermAttendance: async () => ({ term: { name: "Term 2" }, days: 40, percent: 90, children: [] }) }));
vi.mock("@/lib/calendar/read", () => ({ readSchoolCalendars: async () => [] }));
// The Class's rule as Your Class counts it, over the school year: Child c4 is below 75%, Child c5 close but above it.
vi.mock("@/app/[school]/your-class/attendance-rules-read", () => ({
  readSectionRules: async () => ({
    rules: [
      {
        minPercent: 75,
        children: [
          { studentId: "c4", name: "Child c4", standing: { band: "below", percent: 71.2 } },
          { studentId: "c5", name: "Child c5", standing: { band: "close", percent: 76 } },
        ],
      },
    ],
  }),
}));

import { contentsViewer, readClassPart, readClassTeacherPart, readDepartmentPart } from "./contents-read";
import type { StaffActor } from "@/lib/school/staff-actor";

const VERMA = "staff-verma";
const GUPTA = "staff-gupta";
const HINDI = "subject-hindi";
const ENGLISH = "subject-english";
const TODAY = "2027-01-04";
const CHILDREN = ["c1", "c2", "c3", "c4", "c5"];
const GROUP = { id: "g6a", sessionId: "s", subjectId: HINDI, subject: "Hindi", label: "Hindi, 6-A", classLevelIds: [], sections: [], place: 0 };

// Remarks on 6-A's children: only c1's is Mr Verma's own, in Hindi, not yet shared.
const REMARKS = [
  { school_id: "school", student_id: "c1", subject_id: HINDI, writer_staff_id: VERMA, shared_at: null },
  { school_id: "school", student_id: "c2", subject_id: HINDI, writer_staff_id: GUPTA, shared_at: null },
  { school_id: "school", student_id: "c3", subject_id: HINDI, writer_staff_id: VERMA, shared_at: "2026-11-20T10:00:00Z" },
  { school_id: "school", student_id: "c4", subject_id: ENGLISH, writer_staff_id: VERMA, shared_at: null },
];

/** Applies the eq, is and in filters of a read to rows, as the database would. */
function filtered<T extends Record<string, unknown>>(rows: readonly T[], chain: CallRecord[]): T[] {
  return rows.filter((r) =>
    chain.every((c) => {
      const [col, value] = c.args as [string, unknown];
      if (c.method === "eq") return r[col] === value;
      if (c.method === "is") return r[col] === value;
      if (c.method === "in") return (value as unknown[]).includes(r[col]);
      return true;
    }),
  );
}

function actor(role: string, staffId: string, keeps: string[] = []): StaffActor {
  const supabase = createMockSupabase({
    responses: {
      "remarks.select": (chain) => ({ data: filtered(REMARKS, chain).map((r) => ({ student_id: r.student_id })), error: null }),
      "subject_enrollments.select": { data: CHILDREN.map((c) => ({ student_id: c })), error: null },
      "rpc.groups_i_mark": { data: keeps, error: null },
      // The admin's view of the class on Mrs Gupta's handover: her unpublished Unit Test 2 too.
      "rpc.handover_class_tests": {
        data: [
          { id: "t2", name: "Unit Test 2", conducted_on: "2026-12-18", published_at: null, shared_at: null, marked: 3, absent: 1, total: 5 },
          { id: "t1", name: "Unit Test 1", conducted_on: "2026-07-20", published_at: "2026-07-30T10:00:00Z", shared_at: null, marked: 5, absent: 0, total: 5 },
        ],
        error: null,
      },
    },
  });
  return { supabase, schoolId: "school", slug: "ngps", staffId, role, fullName: "", codes: [], userId: `user-${staffId}` } as unknown as StaffActor;
}

const remarksLine = async (viewer: ReturnType<typeof contentsViewer>) =>
  (await readClassPart(viewer, "ngps", GROUP as never, TODAY, GUPTA)).find((i) => i.key === "remarks")?.lines.map((l) => l.text);
const testLines = async (viewer: ReturnType<typeof contentsViewer>) =>
  (await readClassPart(viewer, "ngps", GROUP as never, TODAY, GUPTA)).find((i) => i.key === "tests")?.lines.map((l) => [l.text, l.href ?? null]);

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  groupTests.mockReset().mockResolvedValue(UNIT_TEST_1);
});

describe("the remarks still to write in a class part", () => {
  it("count only Mr Verma's own Hindi remarks not yet shared: Mrs Gupta's, a shared one and an English one do not count", async () => {
    expect(await remarksLine(contentsViewer(actor("teacher", VERMA), GUPTA))).toEqual(["4 of 5 children have no remark from you yet for the next parents' meeting."]);
  });

  it("tell the admin, who cannot read remarks not yet shared, who sees them instead of counting every child as missing one", async () => {
    expect(contentsViewer(actor("admin", "staff-rao"), GUPTA).seesOpenRemarks).toBe(false);
    expect(await remarksLine(contentsViewer(actor("admin", "staff-rao"), GUPTA))).toEqual(["Remarks not yet shared are seen only by the teacher who writes them."]);
  });

  it("count them for an admin who is the leaver herself, and for every teacher", async () => {
    expect(contentsViewer(actor("admin", GUPTA), GUPTA).seesOpenRemarks).toBe(true);
    expect(contentsViewer(actor("admin", GUPTA), "staff-nair").seesOpenRemarks).toBe(false);
    expect(contentsViewer(actor("teacher", VERMA), GUPTA).seesOpenRemarks).toBe(true);
    // Mrs Gupta, an admin who is the leaver, counts her own remark on c2.
    expect(await remarksLine(contentsViewer(actor("admin", GUPTA), GUPTA))).toEqual(["4 of 5 children have no remark from you yet for the next parents' meeting."]);
  });

  it("count her own for an admin who keeps the class's marks, because she writes its remarks too", async () => {
    expect(await remarksLine(contentsViewer(actor("admin", "staff-rao", ["g6a"]), GUPTA))).toEqual(["5 of 5 children have no remark from you yet for the next parents' meeting."]);
  });
});

describe("the tests in a class part", () => {
  it("are read for Mrs Rao, the admin, from Mrs Gupta's handover, so her unpublished Unit Test 2 is named with how far its marks have got, unlinked", async () => {
    const rao = actor("admin", "staff-rao");
    expect(await testLines(contentsViewer(rao, GUPTA))).toEqual([
      ["Unit Test 2, held Friday, 18 December 2026: marks entered for 4 of 5", null],
      ["Unit Test 1, held Monday, 20 July 2026: published", "/ngps/marks/tests/t1"],
    ]);
    const call = (rao.supabase as unknown as { callsFor: (t: string) => CallRecord[] }).callsFor("rpc.handover_class_tests")[0];
    expect(call?.args[0]).toEqual({ p_school: "school", p_leaver: GUPTA, p_group: "g6a" });
  });

  it("are read by the table rules, each linked, for an admin who keeps the class's marks, never from the handover", async () => {
    const rao = actor("admin", "staff-rao", ["g6a"]);
    expect(await testLines(contentsViewer(rao, GUPTA))).toEqual([["Unit Test 1, held Monday, 20 July 2026: published", "/ngps/marks/tests/t1"]]);
    expect((rao.supabase as unknown as { callsFor: (t: string) => CallRecord[] }).callsFor("rpc.handover_class_tests")).toEqual([]);
  });

  it("are read for Mr Verma, a teacher, by the table rules, never from the handover", async () => {
    const verma = actor("teacher", VERMA);
    expect(await testLines(contentsViewer(verma, GUPTA))).toEqual([["Unit Test 1, held Monday, 20 July 2026: published", "/ngps/marks/tests/t1"]]);
    expect((verma.supabase as unknown as { callsFor: (t: string) => CallRecord[] }).callsFor("rpc.handover_class_tests")).toEqual([]);
  });

  it("tell Mr Verma that Meera Nair isn't counted when the school has someone else enter her marks (#1672)", async () => {
    groupTests.mockResolvedValue([{ id: "t2", name: "Unit Test 2", conductedOn: "2026-12-18", publishedAt: null, sharedAt: null, counts: { marked: 4, absent: 0, missing: 0, total: 4, elsewhere: 1 } }]);
    expect(await testLines(contentsViewer(actor("teacher", VERMA), GUPTA))).toEqual([
      ["Unit Test 2, held Friday, 18 December 2026: marks entered for 4 of 4; 1 child isn't counted, because you don't enter their marks", "/ngps/marks/tests/t2"],
    ]);
  });
});

// ─── a Class teacher part and a department part ─────────────────────────────

const KAPOOR = "staff-kapoor";
const SIXB = "sec-6b";
const DEPT = "dept-finance";

// Whole-child remarks (no subject) on 6-B's children: only c1's is Ms Kapoor's own and not yet shared.
const CHILD_REMARKS = [
  { school_id: "school", student_id: "c1", subject_id: null, writer_staff_id: KAPOOR, shared_at: null },
  { school_id: "school", student_id: "c2", subject_id: null, writer_staff_id: GUPTA, shared_at: null },
  { school_id: "school", student_id: "c3", subject_id: null, writer_staff_id: KAPOOR, shared_at: "2026-11-20T10:00:00Z" },
];
// Notices: one to 6-B, one to Child c1, and one to a child of another Section, each due after today; and one to
// c1's family asking for a reply, its deadline passed and its replies still open until 6 January, that Mrs Gupta
// closed on 3 January (should-have a46), so no reply can come any more.
const NOTICES = [
  { school_id: "school", id: "n-sec", title: "Sports day kit", due_on: "2027-01-08", withdrawn_at: null, closed_at: null, section_id: SIXB, student_id: null, teaching_group_id: null, sent_at: "2026-12-30T05:00:00Z", asks_reply: false },
  { school_id: "school", id: "n-c1", title: "Fee receipt", due_on: "2027-01-06", withdrawn_at: null, closed_at: null, section_id: null, student_id: "c1", teaching_group_id: null, sent_at: "2026-12-30T05:00:00Z", asks_reply: false },
  { school_id: "school", id: "n-far", title: "Elsewhere", due_on: "2027-01-07", withdrawn_at: null, closed_at: null, section_id: null, student_id: "far", teaching_group_id: null, sent_at: "2026-12-30T05:00:00Z", asks_reply: false },
  { school_id: "school", id: "n-trip", title: "Trip consent", due_on: "2027-01-02", withdrawn_at: null, closed_at: "2027-01-03T05:00:00Z", section_id: null, student_id: "c1", teaching_group_id: null, sent_at: "2026-12-30T05:00:00Z", asks_reply: true },
];
const MESSAGES = [
  { school_id: "school", id: "m1", title: "Bus timing", asker_name: "Anita Sharma", state: "open", last_message_at: "2026-12-30T10:00:00Z", about_student_id: "c2", about_section_id: null },
];
// Requests to Finance: r1 is with Finance now; r2 was moved on to another department; r3 is answered.
const REQUESTS = [
  { school_id: "school", id: "r1", title: "Fee waiver", asker_name: "Ravi Rao", sent_on: "2026-12-20", state: "open", "request_recipients.current": true, "request_recipients.department_id": DEPT },
  { school_id: "school", id: "r2", title: "Moved on", asker_name: "Sita Iyer", sent_on: "2026-12-21", state: "open", "request_recipients.current": false, "request_recipients.department_id": DEPT },
  { school_id: "school", id: "r3", title: "Answered", asker_name: "Mohan Das", sent_on: "2026-12-22", state: "done", "request_recipients.current": true, "request_recipients.department_id": DEPT },
];

function partsActor(role: string, staffId: string, moreMessages: readonly Record<string, unknown>[] = []): StaffActor {
  const supabase = createMockSupabase({
    responses: {
      "remarks.select": (chain) => ({ data: filtered(CHILD_REMARKS, chain).map((r) => ({ student_id: r.student_id })), error: null }),
      "notices.select": (chain) => ({ data: filtered(NOTICES, chain), error: null }),
      "requests.select": (chain) => ({ data: filtered([...MESSAGES, ...moreMessages, ...REQUESTS], chain), error: null }),
      "rpc.handover_section_tests": { data: [{ teaching_group_id: "Hindi, 6-B", held: 2, published: 1, to_come: 3 }], error: null },
    },
  });
  return { supabase, schoolId: "school", slug: "ngps", staffId, role, fullName: "", codes: [], userId: `user-${staffId}` } as unknown as StaffActor;
}

const ctItem = async (viewer: ReturnType<typeof contentsViewer>, key: string) =>
  (await readClassTeacherPart(viewer, "ngps", SIXB, TODAY, GUPTA)).find((i) => i.key === key)?.lines.map((l) => l.text);

describe("a Class teacher part", () => {
  it("counts only Ms Kapoor's own whole-child remarks not yet shared: Mrs Gupta's and a shared one do not count", async () => {
    expect(await ctItem(contentsViewer(partsActor("teacher", KAPOOR), GUPTA), "remarks")).toEqual(["4 of 5 children have no remark as a whole yet for the next parents' meeting."]);
  });

  it("lists the notices to 6-B and to its children, never one to a child of another Section or one closed past its deadline (should-have a46), and the families' messages", async () => {
    expect(await ctItem(contentsViewer(partsActor("teacher", KAPOOR), GUPTA), "open")).toEqual([
      "Notice: Fee receipt, due Wednesday, 6 January 2027",
      "Notice: Sports day kit, due Friday, 8 January 2027",
      "Message: Bus timing, from Anita Sharma",
    ]);
  });

  it("reads the messages as Mrs Rao, the admin, so the database decides which she sees, and tells her who sees those sent to a teacher", async () => {
    const rao = partsActor("admin", "staff-rao");
    expect(await ctItem(contentsViewer(rao, GUPTA), "open")).toEqual([
      "Notice: Fee receipt, due Wednesday, 6 January 2027",
      "Notice: Sports day kit, due Friday, 8 January 2027",
      "Message: Bus timing, from Anita Sharma",
      "Messages sent to a teacher are seen only by that teacher.",
    ]);
  });

  it("names a substitution request nobody took by its day, never as today's: Take 6-B's attendance on Thursday, 31 December 2026 (#753)", async () => {
    // Mrs Gupta (teacher; Class teacher of 6-B) asked a colleague on 31 December to take 6-B's attendance that day; nobody did.
    const untaken = {
      school_id: "school",
      id: "m-sub",
      title: "Take 6-B's attendance today",
      asker_name: "Meena Gupta",
      state: "open",
      last_message_at: "2026-12-31T03:00:00Z",
      about_student_id: null,
      about_section_id: SIXB,
      about_on: "2026-12-31",
      closes_by: "register",
      sent_on: "2026-12-31",
    };
    const lines = await ctItem(contentsViewer(partsActor("teacher", KAPOOR, [untaken]), GUPTA), "open");
    expect(lines?.filter((t) => t.startsWith("Message: Take"))).toEqual(["Message: Take 6-B's attendance on Thursday, 31 December 2026, from Meena Gupta"]);
  });

  it("names the children below the Class's attendance rule as Your Class counts them over the school year, not by this term's figures", async () => {
    expect(await ctItem(contentsViewer(partsActor("teacher", KAPOOR), GUPTA), "attendance")).toEqual([
      "90.0% present in Term 2, over 40 days marked",
      "Child c4: 71.2% this school year, below 75%",
    ]);
  });

  it("gives each class of 6-B the counts handover_section_tests() returns for whoever holds the part", async () => {
    const kapoor = partsActor("teacher", KAPOOR);
    expect(await ctItem(contentsViewer(kapoor, GUPTA), "section-tests")).toEqual(["Hindi, 6-B: 2 tests held, 1 published; 3 to come"]);
    const call = (kapoor.supabase as unknown as { callsFor: (t: string) => CallRecord[] }).callsFor("rpc.handover_section_tests")[0];
    expect(call?.args[0]).toEqual({ p_school: "school", p_leaver: GUPTA, p_section: SIXB });
  });
});

describe("a department part", () => {
  it("lists the requests open with Finance now, never one moved on to someone else or one answered", async () => {
    const items = await readDepartmentPart(contentsViewer(partsActor("teacher", KAPOOR), GUPTA), "ngps", { part: "head", ref: DEPT, deptId: null }, "2026-12-22");
    expect(items.find((i) => i.key === "requests")?.lines).toEqual([{ text: "Fee waiver, from Ravi Rao, sent Sunday, 20 December 2026", href: "/ngps/messages/r1" }]);
  });

  it("names a substitution request that moved to Finance from a colleague who left by its day: Take 6-B's attendance on Monday, 21 December 2026 (#753)", async () => {
    // Mrs Gupta (teacher; Class teacher of 6-B) asked a colleague on 21 December to take 6-B's attendance that day; the colleague left, and Rahat moved it on.
    const moved = {
      school_id: "school",
      id: "r-sub",
      title: "Take 6-B's attendance today",
      asker_name: "Meena Gupta",
      sent_on: "2026-12-21",
      about_on: "2026-12-21",
      closes_by: "register",
      state: "open",
      "request_recipients.current": true,
      "request_recipients.department_id": DEPT,
    };
    const items = await readDepartmentPart(contentsViewer(partsActor("teacher", KAPOOR, [moved]), GUPTA), "ngps", { part: "head", ref: DEPT, deptId: null }, "2026-12-22");
    expect(items.find((i) => i.key === "requests")?.lines?.map((l) => l.text)).toContain("Take 6-B's attendance on Monday, 21 December 2026, from Meena Gupta, sent Monday, 21 December 2026");
  });
});
