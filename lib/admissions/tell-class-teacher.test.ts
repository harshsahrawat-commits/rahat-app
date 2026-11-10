import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

// Telling a child's Class teacher (docs/admissions.md, step 12): whom it
// writes to, what it says it knows, and that it never throws.
const { mockSend, mockSignInAddress, mockToday } = vi.hoisted(() => ({
  mockSend: vi.fn(),
  mockSignInAddress: vi.fn(),
  mockToday: vi.fn(),
}));
vi.mock("@/lib/email/new-child", () => ({ sendNewChildEmail: mockSend }));
vi.mock("./parent-sign-in-state", () => ({ signInAddress: mockSignInAddress }));
vi.mock("@/lib/attendance/register", () => ({ todayInIndia: mockToday }));

import { tellClassTeacher } from "./tell-class-teacher";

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
