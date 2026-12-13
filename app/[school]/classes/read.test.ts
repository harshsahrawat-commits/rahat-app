import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import type { StaffActor } from "@/lib/school/staff-actor";

/**
 * What Classes reads (Harsh, 3 November 2026), with the database mocked:
 * every Class in its order with its Sections this session and the children
 * placed in them today; one Class's Sections with each one's Class teacher,
 * children and today's register; and who reaches it. Which rows come back is
 * the database's, proven in the tenant-isolation suite.
 */

const mocks = vi.hoisted(() => ({ schoolCalendars: vi.fn(), readSchoolCalendars: vi.fn() }));
vi.mock("../calendar-reads", () => ({ schoolCalendars: mocks.schoolCalendars }));
vi.mock("@/lib/calendar/read", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/calendar/read")>()),
  readSchoolCalendars: mocks.readSchoolCalendars,
}));

import { classesWords } from "./copy";
import { readClass, readClasses, readSectionView, readsSectionAttendance, seesClasses } from "./read";
import { DEFAULT_TERMS, termsFor } from "@/lib/terms";

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const SESSION = "cccccccc-0000-4000-8000-000000000001";
const NURSERY = "dddddddd-0000-4000-8000-000000000001";
const CLASS4 = "dddddddd-0000-4000-8000-000000000004";
const CLASS12 = "dddddddd-0000-4000-8000-000000000012";
const S4A = "bbbbbbbb-0000-4000-8000-000000000001";
const S4B = "bbbbbbbb-0000-4000-8000-000000000002";
const SN = "bbbbbbbb-0000-4000-8000-000000000003";
const TUESDAY = "2026-11-03";
const SUNDAY = "2026-11-08";

function actor(responses: MockResponses) {
  const supabase = createMockSupabase({
    user: { id: "x" },
    responses: { "schools.select": { data: { current_session_id: SESSION } }, ...responses },
  });
  return {
    actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: "s", role: "principal", fullName: "Meera Iyer", codes: [] } as unknown as StaffActor,
    supabase,
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.schoolCalendars.mockResolvedValue([]);
  mocks.readSchoolCalendars.mockResolvedValue([]);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("seesClasses", () => {
  it("is the principal's and the admin's, and nobody else's", () => {
    expect(seesClasses("principal")).toBe(true);
    expect(seesClasses("admin")).toBe(true);
    for (const role of ["teacher", "office", "counselor", "custom", null, undefined]) expect(seesClasses(role), String(role)).toBe(false);
  });
});

describe("who opens a Section's read-only attendance page (F-035; Harsh, 5 December 2026)", () => {
  it("is the principal and the admin from Classes, and Mrs Das (office), who is sent a link to 4-A's page", () => {
    for (const role of ["principal", "admin", "office"]) expect(readsSectionAttendance(role), role).toBe(true);
  });

  it("is not Mr Dev (teacher; Maths, Class 6), the counsellor, a school's own kind of account or someone with no role", () => {
    for (const role of ["teacher", "counselor", "custom", null, undefined]) expect(readsSectionAttendance(role), String(role)).toBe(false);
  });

  it("does not put Classes in Mrs Das's menu: she opens this one page by its link, and every other Classes page stays the principal's and the admin's", () => {
    expect(seesClasses("office")).toBe(false);
  });

  it("tells whoever may not open it that the page is for the principal, the school's admin and the office", () => {
    const words = classesWords(DEFAULT_TERMS);
    expect(words.attendanceNotForYou).toBe("This page is for the principal, the school's admin and the office.");
    expect(words.notForYou).toBe("This page is for the principal and the school's admin.");
  });
});

describe("readClasses", () => {
  it("lists every Class in its order, with its Sections this session and each child placed in them today once", async () => {
    const { actor: a, supabase } = actor({
      "class_levels.select": {
        data: [
          { id: CLASS12, name: "Class 12", sort_order: 15 },
          { id: CLASS4, name: "Class 4", sort_order: 7 },
          { id: NURSERY, name: "Nursery", sort_order: 1 },
        ],
      },
      "sections.select": {
        data: [
          { id: S4A, class_level_id: CLASS4 },
          { id: S4B, class_level_id: CLASS4 },
          { id: SN, class_level_id: NURSERY },
        ],
      },
      "enrollments.select": {
        data: [
          { id: "e1", section_id: S4A, student_id: "c1" },
          { id: "e2", section_id: S4A, student_id: "c2" },
          // Two rows for one child the same day count once.
          { id: "e3", section_id: S4A, student_id: "c2" },
          { id: "e4", section_id: S4B, student_id: "c3" },
          { id: "e5", section_id: SN, student_id: "c4" },
        ],
      },
    });
    expect(await readClasses(a, TUESDAY)).toEqual([
      { id: NURSERY, name: "Nursery", sections: 1, children: 1 },
      { id: CLASS4, name: "Class 4", sections: 2, children: 3 },
      { id: CLASS12, name: "Class 12", sections: 0, children: 0 },
    ]);
    // This session's Sections, and the children placed in them today.
    expect(supabase.callsFor("sections").some((c) => c.method === "eq" && c.args[0] === "session_id" && c.args[1] === SESSION)).toBe(true);
    const placements = supabase.callsFor("enrollments");
    expect(placements.some((c) => c.method === "lte" && c.args[0] === "valid_from" && c.args[1] === TUESDAY)).toBe(true);
    expect(placements.some((c) => c.method === "or" && c.args[0] === `valid_to.is.null,valid_to.gte.${TUESDAY}`)).toBe(true);
  });

  it("is nothing when the school has no current session, and throws when a read fails", async () => {
    expect(await readClasses(actor({ "schools.select": { data: { current_session_id: null } } }).actor, TUESDAY)).toBeNull();
    await expect(
      readClasses(actor({ "class_levels.select": { data: null, error: { message: "boom" } }, "sections.select": { data: [] } }).actor, TUESDAY),
    ).rejects.toThrow();
  });
});

describe("readClass", () => {
  const class4 = {
    "class_levels.select": { data: { id: CLASS4, name: "Class 4", short_name: "4" } },
    "sections.select": {
      data: [
        { id: S4B, name: "B" },
        { id: S4A, name: "A" },
      ],
    },
    "enrollments.select": {
      data: [
        { id: "e1", section_id: S4A, student_id: "c1" },
        { id: "e2", section_id: S4A, student_id: "c2" },
        { id: "e3", section_id: S4A, student_id: "c3" },
        { id: "e4", section_id: S4B, student_id: "c4" },
      ],
    },
    "attendance.select": {
      data: [
        { id: "a1", section_id: S4A, student_id: "c1", status: "present" },
        { id: "a2", section_id: S4A, student_id: "c2", status: "absent" },
        { id: "a3", section_id: S4A, student_id: "c3", status: "medical_leave" },
        // A mark for a child no longer placed here counts for nobody.
        { id: "a4", section_id: S4B, student_id: "c9", status: "present" },
      ],
    },
    "responsibility_assignments.select": {
      data: [
        { section_id: S4A, valid_from: "2026-04-01", staff: { full_name: "Anita Rao" } },
        { section_id: S4A, valid_from: "2026-06-01", staff: { full_name: "Anita Rao" } },
      ],
    },
  };

  it("gives each Section in its name's order with its Class teacher, children and today's register", async () => {
    const { actor: a, supabase } = actor(class4);
    expect(await readClass(a, CLASS4, TUESDAY)).toEqual({
      id: CLASS4,
      name: "Class 4",
      sessionId: SESSION,
      openToday: true,
      sections: [
        { id: S4A, label: "4-A", classTeachers: ["Anita Rao"], counts: { present: 1, absent: 1, onLeave: 1, notMarked: 0, total: 3 } },
        { id: S4B, label: "4-B", classTeachers: [], counts: { present: 0, absent: 0, onLeave: 0, notMarked: 1, total: 1 } },
      ],
    });
    expect(supabase.callsFor("attendance").some((c) => c.method === "eq" && c.args[0] === "day" && c.args[1] === TUESDAY)).toBe(true);
    expect(supabase.callsFor("sections").some((c) => c.method === "eq" && c.args[0] === "class_level_id" && c.args[1] === CLASS4)).toBe(true);
    expect(supabase.callsFor("responsibility_assignments").some((c) => c.method === "eq" && c.args[0] === "code" && c.args[1] === "class_teacher")).toBe(true);
  });

  it("knows when today is no school day for the Class", async () => {
    expect((await readClass(actor(class4).actor, CLASS4, SUNDAY))?.openToday).toBe(false);
  });

  it("is nothing for a Class that isn't the school's, and has no Sections without a session", async () => {
    expect(await readClass(actor({ "class_levels.select": { data: null } }).actor, CLASS4, TUESDAY)).toBeNull();
    const { actor: a, supabase } = actor({ ...class4, "schools.select": { data: { current_session_id: null } } });
    expect(await readClass(a, CLASS4, TUESDAY)).toEqual({ id: CLASS4, name: "Class 4", sessionId: null, openToday: true, sections: [] });
    expect(supabase.callsFor("enrollments")).toHaveLength(0);
  });
});

describe("the words of Classes", () => {
  const words = classesWords(DEFAULT_TERMS);
  const counts = (present: number, absent: number, onLeave: number, notMarked: number) => ({ present, absent, onLeave, notMarked, total: present + absent + onLeave + notMarked });

  it("say how a Section's register stands today in a few words", () => {
    expect(words.today(counts(28, 2, 0, 0), true)).toBe("28 present, 2 absent.");
    expect(words.today(counts(27, 2, 1, 0), true)).toBe("27 present, 2 absent, 1 on leave.");
    expect(words.today(counts(10, 0, 0, 22), true)).toBe("Attendance: 10 of 32 marked.");
    expect(words.today(counts(0, 0, 0, 32), true)).toBe("Attendance not taken yet.");
    expect(words.today(counts(0, 0, 0, 32), false)).toBe("No school today.");
    expect(words.today(counts(0, 0, 0, 0), true)).toBe("No children are in this class today.");
  });

  it("name a Class and a Section in the school's own words", () => {
    expect(words.tile(3, 96)).toBe("3 Sections · 96 children");
    expect(words.tile(1, 1)).toBe("1 Section · 1 child");
    expect(words.tile(0, 0)).toBe("No Sections this session");
    const grades = classesWords(termsFor({ termForClass: "Grade", termForSection: "Division" }));
    expect(grades.heading).toBe("Grades");
    expect(grades.tile(2, 60)).toBe("2 Divisions · 60 children");
  });
});

describe("readSectionView", () => {
  const section4a = {
    "sections.select": { data: { id: S4A, name: "A", session_id: SESSION, class_levels: { id: CLASS4, name: "Class 4", short_name: "4" } } },
    "enrollments.select": {
      data: [
        { student_id: "c10", roll_no: "10", students: { full_name: "Kabir Shah" } },
        { student_id: "c2", roll_no: "2", students: { full_name: "Aarav Test" } },
        { student_id: "c2", roll_no: "2", students: { full_name: "Aarav Test" } },
        { student_id: "c3", roll_no: "3", students: { full_name: "Diya Kapoor" } },
      ],
    },
    "attendance.select": {
      data: [
        { student_id: "c3", status: "absent", marked_at: "2026-11-03T03:50:00Z", marker: { full_name: "Meera Nair" } },
        { student_id: "c2", status: "present", marked_at: "2026-11-03T03:40:00Z", marker: { full_name: "Anita Rao" } },
        // A mark nobody signed in made names nobody; one for a child placed elsewhere now counts for nobody.
        { student_id: "c10", status: "present", marked_at: "2026-11-03T03:41:00Z", marker: null },
        { student_id: "c9", status: "present", marked_at: "2026-11-03T03:30:00Z", marker: { full_name: "Someone Else" } },
      ],
    },
    "responsibility_assignments.select": { data: [{ valid_from: "2026-04-01", staff: { full_name: "Anita Rao" } }] },
  };

  it("gives the Section's Class, Class teacher, children by roll number with today's mark, and who took the register", async () => {
    const { actor: a, supabase } = actor(section4a);
    expect(await readSectionView(a, S4A, TUESDAY)).toEqual({
      id: S4A,
      label: "4-A",
      classId: CLASS4,
      className: "Class 4",
      sessionId: SESSION,
      classTeachers: ["Anita Rao"],
      openToday: true,
      children: [
        { studentId: "c2", name: "Aarav Test", rollNo: "2", status: "present" },
        { studentId: "c3", name: "Diya Kapoor", rollNo: "3", status: "absent" },
        { studentId: "c10", name: "Kabir Shah", rollNo: "10", status: "present" },
      ],
      counts: { present: 2, absent: 1, onLeave: 0, notMarked: 0, total: 3 },
      takenBy: ["Anita Rao", "Meera Nair"],
    });
    expect(supabase.callsFor("attendance").some((c) => c.method === "eq" && c.args[0] === "day" && c.args[1] === TUESDAY)).toBe(true);
    expect(supabase.callsFor("enrollments").some((c) => c.method === "eq" && c.args[0] === "section_id" && c.args[1] === S4A)).toBe(true);
  });

  it("reads the school calendar through the caller's own client, so a bearer-token request (the handover PDF) is not read signed out", async () => {
    const { actor: a, supabase } = actor(section4a);
    await readSectionView(a, S4A, TUESDAY);
    expect(mocks.readSchoolCalendars).toHaveBeenCalledWith(supabase, SCHOOL);
    expect(mocks.schoolCalendars).not.toHaveBeenCalled();
  });

  it("is nothing for a Section that isn't the school's, and throws when a read fails", async () => {
    expect(await readSectionView(actor({ "sections.select": { data: null } }).actor, S4A, TUESDAY)).toBeNull();
    await expect(readSectionView(actor({ ...section4a, "attendance.select": { data: null, error: { message: "boom" } } }).actor, S4A, TUESDAY)).rejects.toThrow();
  });
});

describe("the words of a Section's page", () => {
  const words = classesWords(DEFAULT_TERMS);
  const counts = (present: number, absent: number, onLeave: number, notMarked: number) => ({ present, absent, onLeave, notMarked, total: present + absent + onLeave + notMarked });

  it("sum up today's register in a big line and a small one", () => {
    expect(words.attendanceLead(counts(28, 2, 2, 0), true)).toBe("28 present");
    expect(words.attendanceLine(counts(28, 2, 2, 0), true, ["Anita Rao"])).toBe("2 absent, 2 on leave, taken by Anita Rao");
    expect(words.attendanceLine(counts(32, 0, 0, 0), true, ["Anita Rao"])).toBe("Taken by Anita Rao");
    expect(words.attendanceLead(counts(10, 0, 0, 22), true)).toBe("10 of 32 marked");
    expect(words.attendanceLead(counts(0, 0, 0, 32), true)).toBe("Not taken yet");
    expect(words.attendanceLead(counts(0, 0, 0, 32), false)).toBe("No school today");
    expect(words.attendanceLine(counts(0, 0, 0, 32), false, [])).toBe("Who is present, absent or on leave");
    expect(words.attendanceLine(counts(0, 0, 0, 32), true, [])).toBe("Who is present, absent or on leave");
  });

  it("say on the read-only attendance page who took the register, or why nobody has", () => {
    expect(words.attendanceTitle("4-A")).toBe("Attendance in 4-A today");
    expect(words.takenBy(["Anita Rao", "Tarun Mehta"])).toBe("Taken by Anita Rao and Tarun Mehta.");
    // Said under "Attendance not taken yet.", so it doesn't say so again.
    expect(words.today({ present: 0, absent: 0, onLeave: 0, notMarked: 32, total: 32 }, true)).toBe("Attendance not taken yet.");
    expect(words.notTaken).toBe("The staff who take this class's attendance mark it in the register.");
    expect(classesWords(termsFor({ termForClass: "Grade", termForSection: "Division" })).closedToday).toBe("No school today for this Grade, by the school calendar.");
  });

  it("put the report cards waiting for her first, and the term beside what else stands", () => {
    expect(words.reportCardsLead(3, 28)).toBe("3 waiting for you");
    expect(words.reportCardsLine("Term II", 28, 1, 3)).toBe("Term II · 28 issued · 1 sent back");
    expect(words.reportCardsLead(0, 28)).toBe("28 issued");
    expect(words.reportCardsLine("Term II", 28, 0, 0)).toBe("Term II");
    expect(words.reportCardsLead(0, 0)).toBe("None sent yet");
    expect(words.reportCardsLine(null, 0, 0, 0)).toBe("No term is set for this session yet");
  });

  it("count the published results and name the latest test", () => {
    expect(words.resultsLead(5, 19)).toBe("5 subjects, 19 tests");
    expect(words.resultsLead(1, 1)).toBe("1 subject, 1 test");
    expect(words.resultsLead(0, 0)).toBe("None published yet");
    expect(words.resultsLine({ subject: "Mathematics", test: "Unit test 3" })).toBe("Latest: Mathematics, Unit test 3");
    expect(words.sectionFacts(["Anita Rao"], 32)).toBe("Class teacher: Anita Rao · 32 children");
    expect(words.sectionFacts([], 1)).toBe("No Class teacher set · 1 child");
  });
});
