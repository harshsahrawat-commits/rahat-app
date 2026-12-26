import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

// Telling a child's Class teacher (docs/admissions.md, step 12): whom it
// writes to, what it says it knows, and that it never throws.
const { mockSend, mockSendCorrection, mockSignInAddress, mockToday } = vi.hoisted(() => ({
  mockSend: vi.fn(),
  mockSendCorrection: vi.fn(),
  mockSignInAddress: vi.fn(),
  mockToday: vi.fn(),
}));
vi.mock("@/lib/email/new-child", () => ({ sendNewChildEmail: mockSend }));
vi.mock("@/lib/email/child-not-joining", () => ({ sendChildNotJoiningEmail: mockSendCorrection }));
vi.mock("./parent-sign-in-state", () => ({ signInAddress: mockSignInAddress }));
vi.mock("@/lib/attendance/register", () => ({ todayInIndia: mockToday }));

import { TEACHER_TOLD_WORDS } from "./teacher-told";
import { tellClassTeacher, tellClassTeacherTakenBack } from "./tell-class-teacher";

const SCHOOL = "school-1";
const CHILD = { studentId: "stu-1", sectionId: "sec-4a", childName: "Riya Newfamily" };

const answers = (over: MockResponses = {}): MockResponses => ({
  "enrollments.select": { data: { valid_from: "2026-10-06", session_id: "sess-1" } },
  "sections.select": { data: { name: "A", class_levels: { name: "Class IV", short_name: "4" } } },
  "schools.select": { data: { name: "Dev School" } },
  "responsibility_assignments.select": { data: { staff_id: "staff-tarun" } },
  "academic_sessions.select": { data: { starts_on: "2026-04-01" } },
  "staff.select": { data: { full_name: "Tarun Teacher Test", email: "tarun.record@dev-school.test", user_id: "user-tarun", left_on: null } },
  ...over,
});
const actor = (over: MockResponses = {}) => ({
  supabase: createMockSupabase({ user: { id: "office" }, responses: answers(over) }) as never,
  schoolId: SCHOOL,
  staffId: "staff-office",
});
const ledger = (office: ReturnType<typeof actor>) =>
  (office.supabase as unknown as ReturnType<typeof createMockSupabase>).callsFor("events").filter((c) => c.method === "insert");

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockToday.mockReturnValue("2026-10-06");
  mockSignInAddress.mockResolvedValue("tarun@dev-school.test");
  mockSend.mockResolvedValue({ ok: true });
  mockSendCorrection.mockResolvedValue({ ok: true });
});

describe("telling the Class teacher", () => {
  it("writes to the address the Class teacher signs in with, naming the Section, the first day and mid-session", async () => {
    const office = actor();
    expect(await tellClassTeacher(office, CHILD)).toBe("sent");
    expect(mockSignInAddress).toHaveBeenCalledWith("user-tarun");
    expect(mockSend).toHaveBeenCalledWith({
      to: "tarun@dev-school.test",
      teacherName: "Tarun Teacher Test",
      childName: "Riya Newfamily",
      section: "4-A",
      school: "Dev School",
      firstDay: "6 Oct 2026",
      later: false,
      midSession: true,
      signsIn: true,
    });
    // The Class teacher on the child's first day (today here), of that Section.
    const held = (office.supabase as unknown as ReturnType<typeof createMockSupabase>).callsFor("responsibility_assignments");
    expect(held).toContainEqual(expect.objectContaining({ method: "eq", args: ["section_id", "sec-4a"] }));
    expect(held).toContainEqual(expect.objectContaining({ method: "lte", args: ["valid_from", "2026-10-06"] }));
  });

  it("uses the school's record of the email for a teacher without a sign-in, and leaves out the Rahat home", async () => {
    expect(
      await tellClassTeacher(actor({ "staff.select": { data: { full_name: "Tarun Teacher Test", email: "tarun.record@dev-school.test", user_id: null, left_on: null } } }), CHILD),
    ).toBe("sent");
    expect(mockSignInAddress).not.toHaveBeenCalled();
    expect(mockSend).toHaveBeenCalledWith(expect.objectContaining({ to: "tarun.record@dev-school.test", signsIn: false }));
  });

  it("looks for the Class teacher of a later place on its first day, and says it is still to come", async () => {
    const office = actor({ "enrollments.select": { data: { valid_from: "2027-04-01", session_id: "sess-2" } }, "academic_sessions.select": { data: { starts_on: "2027-04-01" } } });
    expect(await tellClassTeacher(office, CHILD)).toBe("sent");
    expect(mockSend).toHaveBeenCalledWith(expect.objectContaining({ firstDay: "1 Apr 2027", later: true, midSession: false }));
    const held = (office.supabase as unknown as ReturnType<typeof createMockSupabase>).callsFor("responsibility_assignments");
    expect(held).toContainEqual(expect.objectContaining({ method: "lte", args: ["valid_from", "2027-04-01"] }));
  });

  it("writes to nobody when the Section has no Class teacher, or theirs has left", async () => {
    expect(await tellClassTeacher(actor({ "responsibility_assignments.select": { data: null } }), CHILD)).toBe("no_class_teacher");
    expect(
      await tellClassTeacher(actor({ "staff.select": { data: { full_name: "Gone", email: "gone@x.test", user_id: null, left_on: "2026-09-30" } } }), CHILD),
    ).toBe("no_class_teacher");
    expect(mockSend).not.toHaveBeenCalled();
  });

  it("writes to nobody while the Section's Class teacher, Mrs Iyer, has a joining day still ahead, and says there is no Class teacher at work yet; from that day it writes to her (#1760)", async () => {
    const iyer = (joinedOn: string | null, role = "teacher") => ({
      "staff.select": { data: { full_name: "Mrs Iyer", email: "iyer@dev-school.test", user_id: null, left_on: null, joined_on: joinedOn, role } },
    });
    expect(await tellClassTeacher(actor(iyer("2026-10-07")), CHILD)).toBe("no_class_teacher");
    // 4-A does have a Class teacher, so the office is not told that it has none.
    expect(TEACHER_TOLD_WORDS.no_class_teacher).toBe("Their Section has no Class teacher at work yet, so nobody was emailed about the new child.");
    // Also for a child who starts after she joins: she has not started when the email would reach her.
    expect(
      await tellClassTeacher(actor({ ...iyer("2026-10-07"), "enrollments.select": { data: { valid_from: "2026-10-12", session_id: "sess-1" } } }), CHILD),
    ).toBe("no_class_teacher");
    expect(await tellClassTeacherTakenBack(actor(iyer("2026-10-07")), { ...CHILD, firstDay: "2026-10-12" })).toBe("no_class_teacher");
    expect(mockSend).not.toHaveBeenCalled();
    expect(mockSendCorrection).not.toHaveBeenCalled();
    expect(await tellClassTeacher(actor(iyer("2026-10-06")), CHILD)).toBe("sent");
    // The admin account works before its joining day (#1580).
    expect(await tellClassTeacher(actor(iyer("2026-10-07", "admin")), CHILD)).toBe("sent");
  });

  it("writes how it went in the ledger, with ids and the outcome and never an address (#324)", async () => {
    const office = actor();
    expect(await tellClassTeacher(office, CHILD)).toBe("sent");
    const noTeacher = actor({ "responsibility_assignments.select": { data: null } });
    expect(await tellClassTeacher(noTeacher, CHILD)).toBe("no_class_teacher");
    const line = (told: string) => ({
      school_id: SCHOOL,
      actor_id: "staff-office",
      entity_type: "student",
      entity_id: "stu-1",
      action: "student.class_teacher_told",
      payload: { section_id: "sec-4a", told },
      source_document_id: null,
    });
    expect(ledger(office)).toEqual([expect.objectContaining({ args: [line("sent")] })]);
    expect(ledger(noTeacher)).toEqual([expect.objectContaining({ args: [line("no_class_teacher")] })]);
  });

  it("never throws: a failed read or send is only 'not sent'", async () => {
    expect(await tellClassTeacher(actor({ "enrollments.select": { error: { code: "08006" } } }), CHILD)).toBe("not_sent");
    mockSend.mockResolvedValue({ ok: false, skipped: true });
    expect(await tellClassTeacher(actor(), CHILD)).toBe("not_sent");
    mockSend.mockRejectedValue(new Error("network"));
    expect(await tellClassTeacher(actor(), CHILD)).toBe("not_sent");
  });
});

// The correction when an admission is taken back as entered in error (#575; the owner, 20 November 2026).
describe("telling the Class teacher a child is not joining after all", () => {
  const BACK = { ...CHILD, firstDay: "2026-10-06" };

  it("writes the same Class teacher a correction naming the child and the Section, and nothing about a new child", async () => {
    const office = actor();
    expect(await tellClassTeacherTakenBack(office, BACK)).toBe("sent");
    expect(mockSendCorrection).toHaveBeenCalledWith({
      to: "tarun@dev-school.test",
      teacherName: "Tarun Teacher Test",
      childName: "Riya Newfamily",
      section: "4-A",
      school: "Dev School",
      signsIn: true,
    });
    expect(mockSend).not.toHaveBeenCalled();
    // The place no longer stands, so it is not read: the first day comes from the take-back itself.
    expect((office.supabase as unknown as ReturnType<typeof createMockSupabase>).callsFor("enrollments")).toEqual([]);
  });

  it("looks for the Class teacher on the first day when it is still to come, and today once it has passed", async () => {
    const later = actor();
    await tellClassTeacherTakenBack(later, { ...BACK, firstDay: "2027-04-01" });
    expect((later.supabase as unknown as ReturnType<typeof createMockSupabase>).callsFor("responsibility_assignments")).toContainEqual(
      expect.objectContaining({ method: "lte", args: ["valid_from", "2027-04-01"] }),
    );
    const past = actor();
    await tellClassTeacherTakenBack(past, { ...BACK, firstDay: "2026-04-01" });
    expect((past.supabase as unknown as ReturnType<typeof createMockSupabase>).callsFor("responsibility_assignments")).toContainEqual(
      expect.objectContaining({ method: "lte", args: ["valid_from", "2026-10-06"] }),
    );
  });

  it("writes how it went in the ledger under its own name, and to nobody when the Section has no Class teacher", async () => {
    const office = actor();
    expect(await tellClassTeacherTakenBack(office, BACK)).toBe("sent");
    const noTeacher = actor({ "responsibility_assignments.select": { data: null } });
    expect(await tellClassTeacherTakenBack(noTeacher, BACK)).toBe("no_class_teacher");
    const line = (told: string) => ({
      school_id: SCHOOL,
      actor_id: "staff-office",
      entity_type: "student",
      entity_id: "stu-1",
      action: "student.class_teacher_corrected",
      payload: { section_id: "sec-4a", told },
      source_document_id: null,
    });
    expect(ledger(office)).toEqual([expect.objectContaining({ args: [line("sent")] })]);
    expect(ledger(noTeacher)).toEqual([expect.objectContaining({ args: [line("no_class_teacher")] })]);
    expect(mockSendCorrection).toHaveBeenCalledTimes(1);
  });

  it("never throws: a failed read or send is only 'not sent'", async () => {
    expect(await tellClassTeacherTakenBack(actor({ "sections.select": { error: { code: "08006" } } }), BACK)).toBe("not_sent");
    mockSendCorrection.mockResolvedValue({ ok: false, skipped: true });
    expect(await tellClassTeacherTakenBack(actor(), BACK)).toBe("not_sent");
    mockSendCorrection.mockRejectedValue(new Error("network"));
    expect(await tellClassTeacherTakenBack(actor(), BACK)).toBe("not_sent");
  });
});
