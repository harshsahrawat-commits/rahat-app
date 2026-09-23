import { describe, it, expect, vi, beforeEach } from "vitest";

// Mocks must be declared before importing the modules that use them.
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import {
  markAttendance,
  markAllPresent,
  type AttendanceStatus,
} from "./attendance";
import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";
import {
  createMockSupabase,
  type MockSupabase,
} from "@/lib/test-utils/supabase-mock";

const mockedCreateClient = vi.mocked(createClient);
const mockedRevalidatePath = vi.mocked(revalidatePath);

function setupClient(supabase: MockSupabase) {
  mockedCreateClient.mockResolvedValue(supabase as never);
}

beforeEach(() => {
  mockedCreateClient.mockReset();
  mockedRevalidatePath.mockReset();
  // Suppress the action's console.error on negative-path tests; we assert
  // the returned microcopy, not the log output.
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("markAttendance", () => {
  it("returns 'Sign in again.' when no user", async () => {
    const supabase = createMockSupabase({ user: null });
    setupClient(supabase);

    const result = await markAttendance({
      classId: "c1",
      studentId: "s1",
      day: "2026-05-03",
      status: "present",
    });

    expect(result).toEqual({ ok: false, error: "Sign in again." });
    // Auth-gated: must NOT touch the attendance table.
    expect(supabase.callsFor("attendance")).toHaveLength(0);
    expect(mockedRevalidatePath).not.toHaveBeenCalled();
  });

  it("rejects an unknown status string before any DB call", async () => {
    // The TS literal type is compile-time only — a stolen-session caller
    // can forge anything. Action-layer validation pairs with the database's
    // `attendance_status_vocab` trigger (20260629160000_status_vocab.sql),
    // which replaced the CHECK from 20260508104746_status_check_constraints.sql.
    const supabase = createMockSupabase({ user: { id: "t1" } });
    setupClient(supabase);

    const r = await markAttendance({
      classId: "c1",
      studentId: "s1",
      day: "2026-05-03",
      status: "totally-bogus" as AttendanceStatus,
    });

    expect(r).toEqual({
      ok: false,
      error: "That status doesn't look right.",
    });
    expect(supabase.callsFor("attendance")).toHaveLength(0);
  });

  it("rejects over-long notes before any DB call", async () => {
    // notes limit is 500. 501 chars triggers the cap. Notes check runs
    // after auth / date / status validation, so no attendance writes fire.
    const supabase = createMockSupabase({ user: { id: "t1" } });
    setupClient(supabase);

    const r = await markAttendance({
      classId: "c1",
      studentId: "s1",
      day: "2026-05-03",
      status: "present",
      notes: "x".repeat(501),
    });

    expect(r).toEqual({ ok: false, error: "Those notes are too long." });
    expect(supabase.callsFor("attendance")).toHaveLength(0);
  });

  it("rejects malformed dates with the date-specific microcopy", async () => {
    const supabase = createMockSupabase({ user: { id: "teacher-1" } });
    setupClient(supabase);

    const r = await markAttendance({
      classId: "c1",
      studentId: "s1",
      day: "2026-13-99",
      status: "present",
    });

    expect(r).toEqual({ ok: false, error: "That date doesn't look right." });
    expect(supabase.callsFor("attendance")).toHaveLength(0);
  });

  it("upserts with the correct shape and revalidates the attendance page", async () => {
    const supabase = createMockSupabase({
      user: { id: "teacher-1" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "enrollments.select": { data: { division: "primary" } },
        "attendance.upsert": { error: null },
      },
    });
    setupClient(supabase);

    const r = await markAttendance({
      classId: "c1",
      studentId: "s1",
      day: "2026-05-03",
      status: "present",
      notes: "  arrived late  ",
    });

    expect(r).toEqual({ ok: true });

    const upsert = supabase
      .callsFor("attendance")
      .find((c) => c.method === "upsert");
    expect(upsert?.args[0]).toEqual({
      class_id: "c1",
      student_id: "s1",
      school_id: "school-1",
      division: "primary",
      day: "2026-05-03",
      status: "present",
      notes: "arrived late", // trimmed
    });
    expect(upsert?.args[1]).toEqual({
      onConflict: "class_id,student_id,day",
    });

    expect(mockedRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("records an attendance.recorded event carrying division but NOT the status", async () => {
    // Attendance is division-private, so the ledger event must not carry the
    // status. It carries `division`, so any future read of the ledger can be
    // scoped by it (none is allowed today: migration 20260801220000).
    const supabase = createMockSupabase({
      user: { id: "teacher-1" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "enrollments.select": { data: { division: "primary" } },
        "attendance.upsert": { data: { id: "att9" }, error: null },
        "events.insert": { error: null },
      },
    });
    setupClient(supabase);

    const r = await markAttendance({
      classId: "c1",
      studentId: "s1",
      day: "2026-05-03",
      status: "absent",
    });
    expect(r).toEqual({ ok: true });

    const event = supabase
      .callsFor("events")
      .find((c) => c.method === "insert");
    expect(event).toBeTruthy();
    expect(event!.args[0]).toMatchObject({
      school_id: "school-1",
      actor_id: "st1",
      entity_type: "attendance",
      action: "attendance.recorded",
      payload: {
        class_id: "c1",
        student_id: "s1",
        day: "2026-05-03",
        division: "primary",
      },
    });
    // The status value must never reach the ledger.
    expect(
      (event!.args[0] as { payload: Record<string, unknown> }).payload,
    ).not.toHaveProperty("status");
  });

  it("coerces empty/whitespace notes to null (so DB doesn't store '')", async () => {
    const supabase = createMockSupabase({
      user: { id: "teacher-1" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "enrollments.select": { data: { division: "primary" } },
        "attendance.upsert": { error: null },
      },
    });
    setupClient(supabase);

    await markAttendance({
      classId: "c1",
      studentId: "s1",
      day: "2026-05-03",
      status: "present",
      notes: "   ",
    });

    const upsert = supabase
      .callsFor("attendance")
      .find((c) => c.method === "upsert");
    expect((upsert?.args[0] as { notes: unknown }).notes).toBeNull();
  });

  it("returns generic save microcopy when the DB errors", async () => {
    const supabase = createMockSupabase({
      user: { id: "teacher-1" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "enrollments.select": { data: { division: "primary" } },
        "attendance.upsert": { error: { message: "rls violation" } },
      },
    });
    setupClient(supabase);

    const r = await markAttendance({
      classId: "c1",
      studentId: "s1",
      day: "2026-05-03",
      status: "present",
    });

    expect(r).toEqual({
      ok: false,
      error: "Couldn't save. Try again in a moment.",
    });
    // On error, the attendance page is NOT revalidated (would re-render stale data).
    expect(mockedRevalidatePath).not.toHaveBeenCalled();
  });

  it("rejects when the student isn't in the class (cross-tenant / forged id)", async () => {
    // ownsStudentInClass returns null → a forged classId/studentId combo (or a
    // student from another class/teacher) is refused before any attendance write.
    const supabase = createMockSupabase({
      user: { id: "teacher-1" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "enrollments.select": { data: null }, // ownership lookup finds nothing
      },
    });
    setupClient(supabase);

    const r = await markAttendance({
      classId: "c1",
      studentId: "s-not-mine",
      day: "2026-05-03",
      status: "present",
    });

    expect(r).toEqual({ ok: false, error: "That student isn't in this class." });
    // No write happens.
    expect(
      supabase.callsFor("attendance").filter((c) => c.method === "upsert"),
    ).toHaveLength(0);
    expect(mockedRevalidatePath).not.toHaveBeenCalled();
  });
});

describe("markAllPresent", () => {
  it("returns 'Sign in again.' when no user", async () => {
    const supabase = createMockSupabase({ user: null });
    setupClient(supabase);

    const r = await markAllPresent("c1", "2026-05-03");

    expect(r).toEqual({ ok: false, error: "Sign in again." });
    expect(supabase.callsFor("class_roster")).toHaveLength(0);
    expect(supabase.callsFor("attendance")).toHaveLength(0);
  });

  it("rejects malformed dates", async () => {
    const supabase = createMockSupabase({ user: { id: "t1" } });
    setupClient(supabase);

    const r = await markAllPresent("c1", "not-a-date");

    expect(r).toEqual({ ok: false, error: "That date doesn't look right." });
  });

  it("returns roster-load error if the students fetch errors", async () => {
    const supabase = createMockSupabase({
      user: { id: "t1" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "classes.select": { data: { division: "primary" }, error: null },
        "class_roster.select": { data: null, error: { message: "boom" } },
      },
    });
    setupClient(supabase);

    const r = await markAllPresent("c1", "2026-05-03");

    expect(r).toEqual({ ok: false, error: "Couldn't load the roster." });
    expect(supabase.callsFor("attendance")).toHaveLength(0);
  });

  it("returns 'Add students before marking attendance.' on empty roster", async () => {
    const supabase = createMockSupabase({
      user: { id: "t1" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "classes.select": { data: { division: "primary" }, error: null },
        "class_roster.select": { data: [], error: null },
      },
    });
    setupClient(supabase);

    const r = await markAllPresent("c1", "2026-05-03");

    expect(r).toEqual({
      ok: false,
      error: "Add students before marking attendance.",
    });
    expect(supabase.callsFor("attendance")).toHaveLength(0);
  });

  it("upserts one row per student with status=present and revalidates", async () => {
    const supabase = createMockSupabase({
      user: { id: "t1" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "classes.select": { data: { division: "primary" }, error: null },
        "class_roster.select": {
          data: [{ id: "s1" }, { id: "s2" }, { id: "s3" }],
          error: null,
        },
        // No prior attendance for this day — every student gets a row.
        "attendance.select": { data: [], error: null },
        "attendance.upsert": { error: null },
      },
    });
    setupClient(supabase);

    const r = await markAllPresent("c1", "2026-05-03");

    expect(r).toEqual({ ok: true, count: 3 });

    const upsert = supabase
      .callsFor("attendance")
      .find((c) => c.method === "upsert");
    expect(upsert?.args[0]).toEqual([
      {
        class_id: "c1",
        student_id: "s1",
        school_id: "school-1",
        division: "primary",
        day: "2026-05-03",
        status: "present",
        notes: null,
      },
      {
        class_id: "c1",
        student_id: "s2",
        school_id: "school-1",
        division: "primary",
        day: "2026-05-03",
        status: "present",
        notes: null,
      },
      {
        class_id: "c1",
        student_id: "s3",
        school_id: "school-1",
        division: "primary",
        day: "2026-05-03",
        status: "present",
        notes: null,
      },
    ]);
    expect(upsert?.args[1]).toEqual({
      onConflict: "class_id,student_id,day",
      ignoreDuplicates: true,
    });

    expect(mockedRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("preserves prior absent / leave statuses (only marks unmarked students present)", async () => {
    // The whole point of this fix: a teacher who marks Rohan absent and
    // then taps "Mark all present" must NOT have Rohan flipped to present.
    const supabase = createMockSupabase({
      user: { id: "t1" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "classes.select": { data: { division: "primary" }, error: null },
        "class_roster.select": {
          data: [{ id: "s1" }, { id: "s2" }, { id: "s3" }],
          error: null,
        },
        // s1 was already marked (absent / leave / whatever); s2 and s3
        // have no row yet. Only s2 and s3 should land in the upsert.
        "attendance.select": {
          data: [{ student_id: "s1" }],
          error: null,
        },
        "attendance.upsert": { error: null },
      },
    });
    setupClient(supabase);

    const r = await markAllPresent("c1", "2026-05-03");

    expect(r).toEqual({ ok: true, count: 2 });

    const upsert = supabase
      .callsFor("attendance")
      .find((c) => c.method === "upsert");
    const rows = upsert?.args[0] as Array<{ student_id: string }>;
    expect(rows.map((r) => r.student_id)).toEqual(["s2", "s3"]);
  });

  it("is idempotent — returns count=0 when every student already has a status, and skips the write", async () => {
    const supabase = createMockSupabase({
      user: { id: "t1" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "classes.select": { data: { division: "primary" }, error: null },
        "class_roster.select": {
          data: [{ id: "s1" }, { id: "s2" }],
          error: null,
        },
        "attendance.select": {
          data: [{ student_id: "s1" }, { student_id: "s2" }],
          error: null,
        },
      },
    });
    setupClient(supabase);

    const r = await markAllPresent("c1", "2026-05-03");

    expect(r).toEqual({ ok: true, count: 0 });

    // No upsert when there's nothing to mark — saves a round-trip and
    // (more importantly) avoids a stale revalidatePath that would refetch
    // the page for nothing.
    expect(
      supabase.callsFor("attendance").filter((c) => c.method === "upsert"),
    ).toHaveLength(0);
    expect(mockedRevalidatePath).not.toHaveBeenCalled();
  });

  it("returns a generic save error if the existing-rows fetch errors", async () => {
    const supabase = createMockSupabase({
      user: { id: "t1" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "classes.select": { data: { division: "primary" }, error: null },
        "class_roster.select": {
          data: [{ id: "s1" }],
          error: null,
        },
        "attendance.select": {
          data: null,
          error: { message: "boom" },
        },
      },
    });
    setupClient(supabase);

    const r = await markAllPresent("c1", "2026-05-03");

    expect(r).toEqual({
      ok: false,
      error: "Couldn't save. Try again in a moment.",
    });
    expect(
      supabase.callsFor("attendance").filter((c) => c.method === "upsert"),
    ).toHaveLength(0);
    expect(mockedRevalidatePath).not.toHaveBeenCalled();
  });

  it("returns generic save error if the bulk upsert fails", async () => {
    const supabase = createMockSupabase({
      user: { id: "t1" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "classes.select": { data: { division: "primary" }, error: null },
        "class_roster.select": { data: [{ id: "s1" }], error: null },
        "attendance.upsert": { error: { message: "boom" } },
      },
    });
    setupClient(supabase);

    const r = await markAllPresent("c1", "2026-05-03");

    expect(r).toEqual({
      ok: false,
      error: "Couldn't save. Try again in a moment.",
    });
    expect(mockedRevalidatePath).not.toHaveBeenCalled();
  });

  it("scopes the roster fetch by school_id (defense-in-depth, in addition to RLS)", async () => {
    const supabase = createMockSupabase({
      user: { id: "teacher-xyz" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "classes.select": { data: { division: "primary" }, error: null },
        "class_roster.select": { data: [{ id: "s1" }], error: null },
        "attendance.upsert": { error: null },
      },
    });
    setupClient(supabase);

    await markAllPresent("c1", "2026-05-03");

    const eqCalls = supabase
      .callsFor("class_roster")
      .filter((c) => c.method === "eq");
    expect(eqCalls.map((c) => c.args)).toContainEqual([
      "school_id",
      "school-1",
    ]);
    expect(eqCalls.map((c) => c.args)).toContainEqual(["class_id", "c1"]);
    // And filters out archived rows:
    const isCalls = supabase
      .callsFor("class_roster")
      .filter((c) => c.method === "is");
    expect(isCalls.map((c) => c.args)).toContainEqual(["archived_at", null]);
  });
});
