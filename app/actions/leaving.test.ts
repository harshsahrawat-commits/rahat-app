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

import { correctLastDay, previewLastDay, recordLeaving } from "./leaving";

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
      // The wrong sentence here until #1871: it said the day was before the child's place or admission began.
      [{ code: "23514", hint: "place_would_strand_attendance" }, w.attendanceAfter],
      [{ code: "23514", hint: "membership_outside_session" }, w.nextSession],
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

describe("correctLastDay and previewLastDay (#1871)", () => {
  const CORRECTION = { studentId: CHILD, from: "2026-11-10", lastDay: "2026-11-20", why: " The family's letter  says the 20th " };
  const SECTION = id(11);
  const HINDI = id(12);
  const CHESS = id(13);
  const ANSWER = {
    changes: [
      { item: "place", ref: SECTION, title: null, was: "2026-11-10", now: "2026-11-20" },
      { item: "group", ref: HINDI, title: null, was: "2026-11-10", now: "2026-11-20" },
      { item: "group", ref: CHESS, title: null, was: null, now: "2026-11-20" },
      { item: "student_group", ref: id(14), title: "Nilgiri", was: "2026-11-10", now: "2026-11-20" },
      { item: "bus", ref: CHILD, title: "to_home", was: "infinity", now: "2026-11-20" },
    ],
    missing: [
      { item: "bus", ref: CHILD, title: "to_school", why: "full" },
      { item: "move", ref: SECTION, title: "2026-11-16", why: "called_off" },
    ],
  };
  const NAMES: MockResponses = {
    "sections.select": { data: [{ id: SECTION, name: "B", class_levels: { name: "Class 3", short_name: "3" } }], error: null },
    "teaching_groups.select": {
      data: [
        { id: HINDI, kind: "whole_section", name: null, subjects: { name: "Hindi" } },
        { id: CHESS, kind: "custom", name: "Chess", subjects: { name: "Games" } },
      ],
      error: null,
    },
  };
  const READ = {
    changes: [
      { item: "place", name: "3-B", was: "2026-11-10", now: "2026-11-20" },
      { item: "group", name: "Hindi", was: "2026-11-10", now: "2026-11-20" },
      { item: "group", name: "Chess", was: null, now: "2026-11-20" },
      { item: "student_group", name: "Nilgiri", was: "2026-11-10", now: "2026-11-20" },
      { item: "bus", name: "to_home", was: "infinity", now: "2026-11-20" },
    ],
    missing: [
      { item: "bus", name: "to_school", on: null, why: "full" },
      { item: "move", name: "3-B", on: "2026-11-16", why: "called_off" },
    ],
  };

  it("moves the last day as the person, with the tidied reason and the day the page showed, and says in names what changed and what could not come back", async () => {
    const db = setup({ ...NAMES, "rpc.correct_last_day": { data: ANSWER, error: null } });
    expect(await correctLastDay("sunrise", CORRECTION)).toEqual({ ok: true, change: READ });
    expect(rpcs(db)).toEqual([["rpc.correct_last_day", { p_student: CHILD, p_from: "2026-11-10", p_on: "2026-11-20", p_why: "The family's letter says the 20th" }]]);
    expect(db.callsFor("students")).toContainEqual(expect.objectContaining({ method: "eq", args: ["school_id", SCHOOL] }));
    expect(mockRevalidatePath).toHaveBeenCalledWith(`/sunrise/students/${CHILD}`);
  });

  it("a correction that was saved is said to be saved, even when the names could not be read after it", async () => {
    setup({ "rpc.correct_last_day": { data: ANSWER, error: null }, "sections.select": { data: null, error: { message: "connection lost", code: "08006" } } });
    expect(await correctLastDay("sunrise", CORRECTION)).toEqual({ ok: true, change: null });
    // With everything given back there is nothing to look after, so nobody is asked to.
    setup({ "rpc.correct_last_day": { data: { ...ANSWER, missing: [] }, error: null }, "sections.select": { data: null, error: { message: "connection lost", code: "08006" } } });
    expect(await correctLastDay("sunrise", CORRECTION)).toEqual({ ok: true, change: { changes: [], missing: [] } });
    expect(mockRevalidatePath).toHaveBeenCalledWith(`/sunrise/students/${CHILD}`);
  });

  it("shows the same list before saving, with no reason asked and nothing refreshed", async () => {
    const db = setup({ ...NAMES, "rpc.preview_last_day": { data: ANSWER, error: null } });
    expect(await previewLastDay("sunrise", { studentId: CHILD, from: "2026-11-10", lastDay: "2026-11-20" })).toEqual({ ok: true, change: READ });
    expect(rpcs(db)).toEqual([["rpc.preview_last_day", { p_student: CHILD, p_from: "2026-11-10", p_on: "2026-11-20" }]]);
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("asks for a real day, one at most two months ahead and not the one recorded, and a reason, before anything is sent", async () => {
    const db = setup();
    expect(await correctLastDay("sunrise", { ...CORRECTION, lastDay: "20/11/2026" })).toEqual({ ok: false, error: w.day });
    expect(await correctLastDay("sunrise", { ...CORRECTION, lastDay: "2027-03-01" })).toEqual({ ok: false, error: w.ahead });
    expect(await correctLastDay("sunrise", { ...CORRECTION, lastDay: "2026-11-10" })).toEqual({ ok: false, error: w.sameDay });
    expect(await correctLastDay("sunrise", { ...CORRECTION, why: "  " })).toEqual({ ok: false, error: w.why });
    expect(await correctLastDay("sunrise", { ...CORRECTION, from: "10 November" })).toEqual({ ok: false, error: w.changedSince });
    expect(await previewLastDay("sunrise", { ...CORRECTION, lastDay: "2027-03-01" })).toEqual({ ok: false, error: w.ahead });
    expect(await previewLastDay("sunrise", { ...CORRECTION, studentId: "not-a-child" })).toEqual({ ok: false, error: w.notRecorded });
    expect(rpcs(db)).toEqual([]);
    expect(mockStaffForAction).not.toHaveBeenCalled();
  });

  it("is only for whoever admits children, and only for a child of the school in the address", async () => {
    const teacher = setup({}, ["pupils.details"]);
    expect(await correctLastDay("sunrise", CORRECTION)).toEqual({ ok: false, error: w.notAllowed });
    expect(await previewLastDay("sunrise", CORRECTION)).toEqual({ ok: false, error: w.notAllowed });
    expect(rpcs(teacher)).toEqual([]);
    const elsewhere = setup({ "students.select": { data: null, error: null } });
    expect(await correctLastDay("sunrise", CORRECTION)).toEqual({ ok: false, error: w.notRecorded });
    expect(rpcs(elsewhere)).toEqual([]);
  });

  it("says the database's refusals in words, before saving as after", async () => {
    const cases: [object, string][] = [
      [{ code: "23514", hint: "last_day_not_recorded" }, w.notRecorded],
      [{ code: "23514", hint: "last_day_changed" }, w.changedSince],
      [{ code: "23514", hint: "last_day_same" }, w.sameDay],
      [{ code: "23514", hint: "last_day_needs_reason" }, w.why],
      [{ code: "23514", hint: "place_would_strand_attendance" }, w.attendanceAfter],
      [{ code: "23514", hint: "membership_would_strand_marks" }, w.marksAfter],
      [{ code: "23514", message: "violates check constraint enrollments_dates_check" }, w.tooEarly],
      [{ code: "42501", hint: "leaving_not_allowed" }, w.notAllowed],
      [{ code: "08006" }, w.tryAgain],
    ];
    for (const [error, words] of cases) {
      setup({ "rpc.correct_last_day": { data: null, error }, "rpc.preview_last_day": { data: null, error } });
      expect(await correctLastDay("sunrise", CORRECTION)).toEqual({ ok: false, error: words });
      expect(await previewLastDay("sunrise", CORRECTION)).toEqual({ ok: false, error: words });
    }
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });
});
