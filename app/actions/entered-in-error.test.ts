import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { ERROR_COPY } from "@/app/[school]/students/[studentId]/copy";

/**
 * "Entered in error" on a child's page (#575), as a server action with
 * Supabase and "who is asking" mocked: only whoever admits children, a note
 * checked before anything is sent, a child of the school in the address, the
 * database's refusals in words, the pages refreshed and the application the
 * office goes back to. What enter_admission_in_error() does, and who may run
 * it, is the database's (migration 20261120200000, the tenant-isolation
 * suite).
 */

const { mockStaffForAction, mockRevalidatePath, mockTellTakenBack } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockTellTakenBack: vi.fn(),
}));
vi.mock("@/lib/admissions/tell-class-teacher", () => ({ tellClassTeacherTakenBack: mockTellTakenBack }));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));

import { enterAdmissionInError } from "./entered-in-error";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const CHILD = id(2);
const APPLICATION = id(5);
const SECTION = id(6);
const w = ERROR_COPY.errors;
const INPUT = { studentId: CHILD, note: "  Meant her twin,  Kavya " };

function setup(responses: MockResponses = {}, codes: string[] = ["pupils.admit"]) {
  const supabase = createMockSupabase({
    user: { id: id(3) },
    responses: {
      "students.select": { data: { id: CHILD, full_name: "Anaya Kapoor" }, error: null },
      "rpc.enter_admission_in_error": {
        data: { admission_id: id(4), section_id: SECTION, first_day: "2026-04-01", application_id: APPLICATION, application_status: "under_review" },
        error: null,
      },
      ...responses,
    },
  });
  mockStaffForAction.mockResolvedValue({
    ok: true,
    actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: id(7), role: "office", fullName: "Meena Clerk", codes },
  });
  return supabase;
}

const rpcs = (db: ReturnType<typeof createMockSupabase>) => db.calls.filter((c) => c.method === "rpc").map((c) => [c.table, c.args[0]]);

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockTellTakenBack.mockResolvedValue("sent");
});

describe("enterAdmissionInError", () => {
  it("takes the admission back as the person, with the tidied note, and answers with the application to go back to", async () => {
    const db = setup();
    expect(await enterAdmissionInError("sunrise", INPUT)).toEqual({ ok: true, applicationId: APPLICATION, teacher: "sent" });
    expect(rpcs(db)).toEqual([["rpc.enter_admission_in_error", { p_student_id: CHILD, p_note: "Meant her twin, Kavya" }]]);
    expect(db.callsFor("students")).toContainEqual(expect.objectContaining({ method: "eq", args: ["school_id", SCHOOL] }));
    expect(mockRevalidatePath).toHaveBeenCalledWith(`/sunrise/students/${CHILD}`);
    expect(mockRevalidatePath).toHaveBeenCalledWith("/sunrise/students");
    expect(mockRevalidatePath).toHaveBeenCalledWith(`/sunrise/admissions/${APPLICATION}`);
  });

  it("needs no note, and a child admitted without an application has none to go back to", async () => {
    const db = setup({ "rpc.enter_admission_in_error": { data: { admission_id: id(4), section_id: null, first_day: "2026-04-01", application_id: null }, error: null } });
    expect(await enterAdmissionInError("sunrise", { studentId: CHILD, note: "  " })).toEqual({ ok: true, applicationId: null, teacher: null });
    expect(rpcs(db)).toEqual([["rpc.enter_admission_in_error", { p_student_id: CHILD, p_note: undefined }]]);
    // In no Section, there is no Class teacher to correct.
    expect(mockTellTakenBack).not.toHaveBeenCalled();
  });

  it("sends the Class teacher of the child's Section the correction once the admission is taken back, and answers how it went", async () => {
    setup();
    mockTellTakenBack.mockResolvedValue("not_sent");
    expect(await enterAdmissionInError("sunrise", INPUT)).toEqual({ ok: true, applicationId: APPLICATION, teacher: "not_sent" });
    expect(mockTellTakenBack).toHaveBeenCalledTimes(1);
    expect(mockTellTakenBack).toHaveBeenCalledWith(expect.objectContaining({ schoolId: SCHOOL, staffId: id(7) }), {
      studentId: CHILD,
      sectionId: SECTION,
      childName: "Anaya Kapoor",
      firstDay: "2026-04-01",
    });
    // Nothing is sent for an admission the database refused to take back.
    mockTellTakenBack.mockClear();
    setup({ "rpc.enter_admission_in_error": { data: null, error: { code: "23514", hint: "admission_error_too_late" } } });
    expect(await enterAdmissionInError("sunrise", INPUT)).toEqual({ ok: false, error: w.tooLate });
    expect(mockTellTakenBack).not.toHaveBeenCalled();
  });

  it("is only for whoever admits children", async () => {
    const db = setup({}, ["pupils.details"]);
    expect(await enterAdmissionInError("sunrise", INPUT)).toEqual({ ok: false, error: w.notAllowed });
    expect(rpcs(db)).toEqual([]);
  });

  it("checks the child and the note before anything is sent", async () => {
    const db = setup();
    expect(await enterAdmissionInError("sunrise", { ...INPUT, studentId: "not-a-child" })).toEqual({ ok: false, error: w.notAdmitted });
    expect(await enterAdmissionInError("sunrise", { ...INPUT, note: "x".repeat(401) })).toEqual({ ok: false, error: w.note });
    expect(rpcs(db)).toEqual([]);
    expect(mockStaffForAction).not.toHaveBeenCalled();
  });

  it("refuses a child of another school before asking the database", async () => {
    const db = setup({ "students.select": { data: null, error: null } });
    expect(await enterAdmissionInError("sunrise", INPUT)).toEqual({ ok: false, error: w.notAdmitted });
    expect(rpcs(db)).toEqual([]);
  });

  it("says the database's refusals in words", async () => {
    const cases: [object, string][] = [
      [{ code: "23514", hint: "not_admitted" }, w.notAdmitted],
      [{ code: "23514", hint: "admission_error_has_history" }, w.hasHistory],
      [{ code: "23514", hint: "admission_error_too_late" }, w.tooLate],
      [{ code: "23514", hint: "admission_error_has_attendance" }, w.hasAttendance],
      [{ code: "23514", hint: "place_would_strand_attendance" }, w.hasAttendance],
      [{ code: "23514", hint: "admission_error_has_marks" }, w.hasMarks],
      [{ code: "23514", hint: "admission_error_note" }, w.note],
      [{ code: "42501", hint: "admission_error_not_allowed" }, w.notAllowed],
      [{ code: "42501" }, w.notAllowed],
      [{ code: "08006" }, w.tryAgain],
    ];
    for (const [error, words] of cases) {
      setup({ "rpc.enter_admission_in_error": { data: null, error } });
      expect(await enterAdmissionInError("sunrise", INPUT)).toEqual({ ok: false, error: words });
    }
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("asks a person whose sign-in ended to sign in again", async () => {
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "sign_in" });
    expect(await enterAdmissionInError("sunrise", INPUT)).toEqual({ ok: false, error: w.signIn });
  });
});
