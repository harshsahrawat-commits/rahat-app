import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { LEAVING_COPY } from "@/app/[school]/students/[studentId]/copy";

/**
 * "Record leaving" on a child's page (the signing tail, S3), as a server
 * action with Supabase and "who is asking" mocked: only whoever admits
 * children, a last day and a reason checked before anything is sent, a
 * child of the school in the address, the database's refusals in words, and
 * the child's page refreshed. What withdraw_student() ends, and who may run
 * it, is the database's (migration 20261001120000, the tenant-isolation
 * suite).
 */

const { mockStaffForAction, mockRevalidatePath } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  mockRevalidatePath: vi.fn(),
}));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
vi.mock("@/lib/attendance/register", () => ({ todayInIndia: () => "2026-11-11" }));

import { recordLeaving } from "./leaving";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const CHILD = id(2);
const w = LEAVING_COPY.errors;
const INPUT = { studentId: CHILD, lastDay: "2026-11-14", reason: "  Family moving to  Pune " };

function setup(responses: MockResponses = {}, codes: string[] = ["pupils.admit"]) {
  const supabase = createMockSupabase({
    user: { id: id(3) },
    responses: { "students.select": { data: { id: CHILD }, error: null }, ...responses },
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
});

describe("recordLeaving", () => {
  it("records the last day and the tidied reason as the person, and refreshes the child's page", async () => {
    const db = setup();
    expect(await recordLeaving("sunrise", INPUT)).toEqual({ ok: true });
    expect(rpcs(db)).toEqual([["rpc.withdraw_student", { p_student_id: CHILD, p_on: "2026-11-14", p_reason: "Family moving to Pune" }]]);
    expect(db.callsFor("students")).toContainEqual(expect.objectContaining({ method: "eq", args: ["school_id", SCHOOL] }));
    expect(mockRevalidatePath).toHaveBeenCalledWith(`/sunrise/students/${CHILD}`);
  });

  it("is only for whoever admits children", async () => {
    const db = setup({}, ["pupils.details"]);
    expect(await recordLeaving("sunrise", INPUT)).toEqual({ ok: false, error: w.notAllowed });
    expect(rpcs(db)).toEqual([]);
  });

  it("asks for a day and a reason before anything is sent", async () => {
    const db = setup();
    expect(await recordLeaving("sunrise", { ...INPUT, lastDay: "14/11/2026" })).toEqual({ ok: false, error: w.day });
    expect(await recordLeaving("sunrise", { ...INPUT, lastDay: "2027-03-01" })).toEqual({ ok: false, error: w.ahead });
    expect(await recordLeaving("sunrise", { ...INPUT, reason: "  " })).toEqual({ ok: false, error: w.reason });
    expect(await recordLeaving("sunrise", { ...INPUT, studentId: "not-a-child" })).toEqual({ ok: false, error: w.notAdmitted });
    expect(rpcs(db)).toEqual([]);
    expect(mockStaffForAction).not.toHaveBeenCalled();
  });

  it("refuses a child of another school before asking the database to withdraw them", async () => {
    const db = setup({ "students.select": { data: null, error: null } });
    expect(await recordLeaving("sunrise", INPUT)).toEqual({ ok: false, error: w.notAdmitted });
    expect(rpcs(db)).toEqual([]);
  });

  it("says the database's refusals in words", async () => {
    const cases: [object, string][] = [
      [{ code: "23514", hint: "not_admitted" }, w.notAdmitted],
      [{ code: "23514", hint: "place_after_leaving" }, w.placeAfter],
      [{ code: "23514", hint: "membership_would_strand_marks" }, w.marksAfter],
      [{ code: "23514", hint: "membership_has_undated_marks" }, w.marksUndated],
      [{ code: "23514", message: "violates check constraint enrollments_dates_check" }, w.tooEarly],
      [{ code: "42501" }, w.notAllowed],
      [{ code: "08006" }, w.tryAgain],
    ];
    for (const [error, words] of cases) {
      setup({ "rpc.withdraw_student": { data: null, error } });
      expect(await recordLeaving("sunrise", INPUT)).toEqual({ ok: false, error: words });
    }
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("asks a person whose sign-in ended to sign in again", async () => {
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "sign_in" });
    expect(await recordLeaving("sunrise", INPUT)).toEqual({ ok: false, error: w.signIn });
  });
});
