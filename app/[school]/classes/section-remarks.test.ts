import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CalendarDay, DatedCalendar } from "@/lib/calendar/days";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import type { StaffActor } from "@/lib/school/staff-actor";
import { DEFAULT_TERMS } from "@/lib/terms";
import { classesWords } from "./copy";
import type { SectionView } from "./read";
import { meetingsOf, meetingToShow, nextMeeting, readSectionRemarks, type RemarkRow } from "./section-remarks";

/**
 * A Section's remarks in Classes (Harsh, 3 November 2026, option C): only
 * those shared with the families after a parent-teacher meeting, by meeting
 * and child, and the next meeting from the school calendar. The database is
 * mocked; which remarks the principal and the admin may read is the table
 * rule's, proven in the tenant-isolation suite.
 */

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const SESSION = "cccccccc-0000-4000-8000-000000000001";
const CLASS4 = "dddddddd-0000-4000-8000-000000000004";
const CLASS5 = "dddddddd-0000-4000-8000-000000000005";
const MATHS = "eeeeeeee-0000-4000-8000-000000000001";
const HINDI = "eeeeeeee-0000-4000-8000-000000000002";
const TODAY = "2026-11-03";

function actor(responses: MockResponses) {
  const supabase = createMockSupabase({ user: { id: "x" }, responses });
  return {
    actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: "s", role: "principal", fullName: "Meera Iyer", codes: [] } as unknown as StaffActor,
    supabase,
  };
}

const children = [
  { studentId: "c2", name: "Aarav Test", rollNo: "2", status: null },
  { studentId: "c3", name: "Diya Kapoor", rollNo: "3", status: null },
  { studentId: "c10", name: "Kabir Shah", rollNo: "10", status: null },
];
const view: SectionView = {
  id: "bbbbbbbb-0000-4000-8000-000000000001",
  label: "4-A",
  classId: CLASS4,
  className: "Class 4",
  sessionId: SESSION,
  classTeachers: ["Anita Rao"],
  openToday: true,
  children,
  counts: { present: 0, absent: 0, onLeave: 0, notMarked: 3, total: 3 },
  takenBy: [],
};

const subjects = new Map([
  [MATHS, "Mathematics"],
  [HINDI, "Hindi"],
]);

const remark = (student: string, sharedAt: string, more: Partial<RemarkRow> = {}): RemarkRow => ({
  student_id: student,
  writer_name: "Anita Rao",
  subject_id: null,
  body: "Works hard.",
  written_at: "2026-07-01T05:30:00Z",
  shared_at: sharedAt,
  ...more,
});

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("meetingsOf", () => {
  it("groups the shared remarks by the day in India they were shared, newest first, each child by roll number with the remark about them as a whole first", () => {
    const rows = [
      remark("c10", "2026-07-12T08:00:00Z", { subject_id: MATHS, writer_name: "Ravi Kumar", body: "Neat working." }),
      remark("c2", "2026-07-12T08:00:00Z", { subject_id: HINDI, writer_name: "Sunita Joshi" }),
      remark("c2", "2026-07-12T08:00:00Z"),
      remark("c2", "2026-07-12T08:00:00Z", { subject_id: MATHS, writer_name: "Ravi Kumar" }),
      // 19:00 in London on 2 November is 00:30 on 3 November in India.
      remark("c3", "2026-11-02T19:00:00Z"),
    ];
    const meetings = meetingsOf(rows, children, subjects);
    expect(meetings.map((m) => [m.day, m.children.map((c) => c.studentId), m.remarks])).toEqual([
      ["2026-11-03", ["c3"], 1],
      ["2026-07-12", ["c2", "c10"], 4],
    ]);
    expect(meetings[1]!.children[0]!.remarks).toEqual([
      { subject: null, writer: "Anita Rao", body: "Works hard.", writtenAt: "2026-07-01T05:30:00Z" },
      { subject: "Hindi", writer: "Sunita Joshi", body: "Works hard.", writtenAt: "2026-07-01T05:30:00Z" },
      { subject: "Mathematics", writer: "Ravi Kumar", body: "Works hard.", writtenAt: "2026-07-01T05:30:00Z" },
    ]);
    expect(meetings[1]!.children[1]).toMatchObject({ name: "Kabir Shah", rollNo: "10" });
  });

  it("lists Mrs Sharma's two English remarks about Aarav, written on 10 and 17 December, in the order she wrote them, each with its day (Harsh, 5 December 2026, audit F-267)", () => {
    const ENGLISH = "english";
    const rows = [
      // The database hands them back in id order, which says nothing about when they were written.
      remark("c2", "2026-12-19T08:00:00Z", { subject_id: ENGLISH, writer_name: "Meena Sharma", body: "Reads aloud well now.", written_at: "2026-12-17T05:30:00Z" }),
      remark("c2", "2026-12-19T08:00:00Z", { subject_id: ENGLISH, writer_name: "Meena Sharma", body: "Spelling needs practice.", written_at: "2026-12-10T05:30:00Z" }),
    ];
    const meetings = meetingsOf(rows, children, new Map([[ENGLISH, "English"]]));
    expect(meetings[0]!.children[0]!.remarks).toEqual([
      { subject: "English", writer: "Meena Sharma", body: "Spelling needs practice.", writtenAt: "2026-12-10T05:30:00Z" },
      { subject: "English", writer: "Meena Sharma", body: "Reads aloud well now.", writtenAt: "2026-12-17T05:30:00Z" },
    ]);
  });

  it("leaves out a child no longer in the Section, and names no subject it can't find", () => {
    const meetings = meetingsOf(
      [remark("gone", "2026-07-12T08:00:00Z"), remark("c3", "2026-07-12T08:00:00Z", { subject_id: "unknown" })],
      children,
      subjects,
    );
    expect(meetings).toHaveLength(1);
    expect(meetings[0]!.children.map((c) => c.studentId)).toEqual(["c3"]);
    expect(meetings[0]!.children[0]!.remarks[0]!.subject).toBeNull();
    expect(meetingsOf([], children, subjects)).toEqual([]);
  });
});

describe("meetingToShow", () => {
  const meetings = meetingsOf([remark("c2", "2026-11-01T08:00:00Z"), remark("c2", "2026-07-12T08:00:00Z")], children, subjects);
  it("shows the meeting asked for by its day, else the latest; none when nothing was shared", () => {
    expect(meetingToShow(meetings, "2026-07-12")?.day).toBe("2026-07-12");
    expect(meetingToShow(meetings, undefined)?.day).toBe("2026-11-01");
    expect(meetingToShow(meetings, "2026-01-01")?.day).toBe("2026-11-01");
    expect(meetingToShow(meetings, ["2026-07-12"])?.day).toBe("2026-11-01");
    expect(meetingToShow([], undefined)).toBeNull();
  });
});

describe("readSectionRemarks", () => {
  it("asks only for shared remarks about the Section's children since the session began", async () => {
    const { actor: a, supabase } = actor({
      "remarks.select": { data: [remark("c2", "2026-07-12T08:00:00Z", { subject_id: MATHS })] },
      "subjects.select": { data: [{ id: MATHS, name: "Mathematics" }] },
    });
    const meetings = await readSectionRemarks(a, view, "2026-04-01");
    expect(meetings).toHaveLength(1);
    expect(meetings[0]!.children[0]!.remarks[0]!.subject).toBe("Mathematics");
    const calls = supabase.callsFor("remarks");
    expect(String(calls.find((c) => c.method === "select")?.args[0])).not.toContain("writer_staff_id");
    expect(String(calls.find((c) => c.method === "select")?.args[0])).toContain("written_at");
    expect(calls).toContainEqual({ table: "remarks", method: "not", args: ["shared_at", "is", null] });
    expect(calls).toContainEqual({ table: "remarks", method: "gte", args: ["shared_at", "2026-04-01T00:00:00+05:30"] });
    expect(calls).toContainEqual({ table: "remarks", method: "in", args: ["student_id", ["c2", "c3", "c10"]] });
    expect(calls).toContainEqual({ table: "remarks", method: "eq", args: ["school_id", SCHOOL] });
  });

  it("reads nothing for a Section with no children, and throws when a read fails", async () => {
    const none = actor({});
    expect(await readSectionRemarks(none.actor, { ...view, children: [] }, "2026-04-01")).toEqual([]);
    expect(none.supabase.callsFor("remarks")).toEqual([]);
    const broken = actor({ "remarks.select": { data: null, error: { message: "boom" } }, "subjects.select": { data: [] } });
    await expect(readSectionRemarks(broken.actor, view, "2026-04-01")).rejects.toThrow();
  });
});

describe("nextMeeting", () => {
  const day = (id: string, startsOn: string, more: Partial<CalendarDay> = {}): CalendarDay => ({
    id,
    kind: "ptm",
    name: id,
    startsOn,
    endsOn: startsOn,
    wholeSchool: true,
    classLevelIds: [],
    marksDueOn: null,
    createdAt: "2026-04-01T00:00:00Z",
    ...more,
  });
  const calendar = (days: CalendarDay[]): DatedCalendar => ({
    startsOn: "2026-04-01",
    endsOn: "2027-03-31",
    calendar: { saturdays: "all", classSaturdays: new Map(), days },
  });

  it("is the first parent-teacher meeting from today for the Class or the whole school, however far off", () => {
    const days = [
      day("Over", "2026-07-11"),
      day("Class 5 PTM", "2026-11-21", { wholeSchool: false, classLevelIds: [CLASS5] }),
      day("Sports day", "2026-11-14", { kind: "event" }),
      day("Class 4 PTM", "2027-02-20", { wholeSchool: false, classLevelIds: [CLASS4] }),
      day("Whole school PTM", "2026-12-12"),
    ];
    expect(nextMeeting([calendar(days)], CLASS4, TODAY)?.id).toBe("Whole school PTM");
    expect(nextMeeting([calendar([day("Today", TODAY)])], CLASS4, TODAY)?.id).toBe("Today");
    expect(nextMeeting([calendar([day("Over", "2026-07-11")])], CLASS4, TODAY)).toBeNull();
    expect(nextMeeting([], CLASS4, TODAY)).toBeNull();
  });
});

describe("the words of the Remarks card and page", () => {
  const words = classesWords(DEFAULT_TERMS);

  it("say when remarks were last shared, or when the next meeting is", () => {
    expect(words.remarksLead("2026-07-12")).toBe("Shared on 12 July 2026");
    expect(words.remarksLead(null)).toBe("None shared yet");
    expect(words.remarksLine({ children: 28, remarks: 160 }, "21 November 2026")).toBe("160 remarks about 28 children");
    expect(words.remarksLine({ children: 1, remarks: 1 }, null)).toBe("1 remark about 1 child");
    expect(words.remarksLine(null, "21 November 2026")).toBe("Next meeting: 21 November 2026");
    expect(words.remarksLine(null, null)).toBe("Shared by the Class teacher after the meeting");
  });

  it("describe a meeting and a child's remarks", () => {
    expect(words.meetingHeading("2026-07-12")).toBe("Shared on 12 July 2026");
    expect(words.meetingFacts({ children: 28, remarks: 160 }, "21 November 2026")).toBe("160 remarks about 28 children · next meeting 21 November 2026");
    expect(words.meetingFacts({ children: 2, remarks: 3 }, null)).toBe("3 remarks about 2 children");
    expect(words.childRemarks("2", 4)).toBe("Roll 2 · 4 remarks");
    expect(words.childRemarks(null, 1)).toBe("No roll number · 1 remark");
    expect(words.remarksNoneHint("21 November 2026")).toBe("The next parent-teacher meeting is on 21 November 2026. The Class teacher shares the remarks after it.");
  });
});
