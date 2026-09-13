import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { upsertMark, clearMark, type MarkStatus } from "./marks";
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
  vi.spyOn(console, "error").mockImplementation(() => {});
});

const baseInput = {
  assessmentId: "a1",
  studentId: "s1",
  classId: "c1",
};

describe("upsertMark", () => {
  it("returns 'Sign in again.' when no user", async () => {
    const supabase = createMockSupabase({ user: null });
    setupClient(supabase);

    const r = await upsertMark({
      ...baseInput,
      obtainedMarks: 30,
      status: "submitted",
    });

    expect(r).toEqual({ ok: false, error: "Sign in again." });
    expect(supabase.callsFor("marks")).toHaveLength(0);
    expect(supabase.callsFor("assessments")).toHaveLength(0);
  });

  it("rejects an unknown status string before any DB call", async () => {
    // The TS literal type is compile-time only — a direct caller could
    // pass garbage. Action-layer validation gates the row before it hits
    // the analysis page's `status === "submitted"` filter.
    const supabase = createMockSupabase({ user: { id: "t1" } });
    setupClient(supabase);

    const r = await upsertMark({
      ...baseInput,
      obtainedMarks: 30,
      status: "garbage" as MarkStatus,
    });

    expect(r).toEqual({
      ok: false,
      error: "That status doesn't look right.",
    });
    expect(supabase.callsFor("marks")).toHaveLength(0);
    expect(supabase.callsFor("assessments")).toHaveLength(0);
  });

  it("rejects over-long notes before any DB call", async () => {
    // notes limit is 500. 501 chars triggers the cap. Notes validation
    // runs before the assessment lookup, so no DB calls fire.
    const supabase = createMockSupabase({ user: { id: "t1" } });
    setupClient(supabase);

    const r = await upsertMark({
      ...baseInput,
      obtainedMarks: 30,
      status: "submitted",
      notes: "x".repeat(501),
    });

    expect(r).toEqual({ ok: false, error: "Those notes are too long." });
    expect(supabase.callsFor("marks")).toHaveLength(0);
    expect(supabase.callsFor("assessments")).toHaveLength(0);
  });

  it("rejects null obtainedMarks when status=submitted", async () => {
    const supabase = createMockSupabase({ user: { id: "t1" } });
    setupClient(supabase);

    const r = await upsertMark({
      ...baseInput,
      obtainedMarks: null,
      status: "submitted",
    });

    expect(r).toEqual({ ok: false, error: "Enter a number, or mark absent." });
    // Validation rejects before any DB call.
    expect(supabase.callsFor("assessments")).toHaveLength(0);
    expect(supabase.callsFor("marks")).toHaveLength(0);
  });

  it("rejects negative marks before fetching the assessment", async () => {
    const supabase = createMockSupabase({ user: { id: "t1" } });
    setupClient(supabase);

    const r = await upsertMark({
      ...baseInput,
      obtainedMarks: -1,
      status: "submitted",
    });

    expect(r).toEqual({ ok: false, error: "Marks can't be negative." });
    expect(supabase.callsFor("assessments")).toHaveLength(0);
  });

  it("rejects non-finite marks (NaN, Infinity)", async () => {
    const supabase = createMockSupabase({ user: { id: "t1" } });
    setupClient(supabase);

    const r = await upsertMark({
      ...baseInput,
      obtainedMarks: NaN,
      status: "submitted",
    });

    expect(r).toEqual({ ok: false, error: "Enter a number, or mark absent." });
  });

  it("returns 'That assessment doesn't exist.' when the assessment lookup is empty", async () => {
    const supabase = createMockSupabase({
      user: { id: "t1" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "assessments.select": { data: null, error: null },
      },
    });
    setupClient(supabase);

    const r = await upsertMark({
      ...baseInput,
      obtainedMarks: 30,
      status: "submitted",
    });

    expect(r).toEqual({ ok: false, error: "That assessment doesn't exist." });
    expect(supabase.callsFor("marks")).toHaveLength(0);
  });

  it("rejects marks above max_marks with the actual ceiling in the message", async () => {
    const supabase = createMockSupabase({
      user: { id: "t1" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "assessments.select": { data: { max_marks: 40, class_id: "c1" }, error: null },
        "enrollments.select": { data: { division: "primary" }, error: null },
      },
    });
    setupClient(supabase);

    const r = await upsertMark({
      ...baseInput,
      obtainedMarks: 41,
      status: "submitted",
    });

    expect(r).toEqual({ ok: false, error: "Marks can't exceed 40." });
    expect(supabase.callsFor("marks")).toHaveLength(0);
  });

  it("upserts with correct shape on a successful submitted mark", async () => {
    const supabase = createMockSupabase({
      user: { id: "t1" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "assessments.select": { data: { max_marks: 40, class_id: "c1" }, error: null },
        "enrollments.select": { data: { division: "primary" }, error: null },
        "marks.upsert": { error: null },
      },
    });
    setupClient(supabase);

    const r = await upsertMark({
      ...baseInput,
      obtainedMarks: 35,
      status: "submitted",
      notes: "  good  ",
    });

    expect(r).toEqual({ ok: true });

    const upsert = supabase
      .callsFor("marks")
      .find((c) => c.method === "upsert");
    expect(upsert?.args[0]).toEqual({
      assessment_id: "a1",
      student_id: "s1",
      school_id: "school-1",
      division: "primary",
      obtained_marks: 35,
      status: "submitted",
      notes: "good", // trimmed
    });
    expect(upsert?.args[1]).toEqual({
      onConflict: "assessment_id,student_id",
    });

    expect(mockedRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("records a mark.recorded event carrying division but NOT the academic value (#8)", async () => {
    // The events ledger is school-wide-readable for non-academic events, so a
    // mark event must not carry obtained_marks/status (division-private). It
    // carries `division` instead, which the division-scoped read policy uses.
    const supabase = createMockSupabase({
      user: { id: "t1" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "assessments.select": { data: { max_marks: 40, class_id: "c1" }, error: null },
        "enrollments.select": { data: { division: "primary" }, error: null },
        "marks.upsert": { data: { id: "m9" }, error: null },
        "events.insert": { error: null },
      },
    });
    setupClient(supabase);

    const r = await upsertMark({
      ...baseInput,
      obtainedMarks: 35,
      status: "submitted",
    });
    expect(r).toEqual({ ok: true });

    const event = supabase
      .callsFor("events")
      .find((c) => c.method === "insert");
    expect(event).toBeTruthy();
    expect(event!.args[0]).toMatchObject({
      school_id: "school-1",
      actor_id: "st1",
      entity_type: "mark",
      action: "mark.recorded",
      payload: {
        assessment_id: "a1",
        student_id: "s1",
        division: "primary",
      },
    });
    // The sensitive value must never reach the school-wide ledger.
    const payload = (event!.args[0] as { payload: Record<string, unknown> }).payload;
    expect(payload).not.toHaveProperty("obtained_marks");
    expect(payload).not.toHaveProperty("status");
  });

  it("does not enforce max_marks when status=absent and stores obtained_marks=null", async () => {
    // The absent path still verifies ownership (assessment + enrollment) but skips
    // the numeric ceiling — a stray obtainedMarks is dropped to null regardless.
    const supabase = createMockSupabase({
      user: { id: "t1" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "assessments.select": { data: { max_marks: 40, class_id: "c1" }, error: null },
        "enrollments.select": { data: { division: "primary" }, error: null },
        "marks.upsert": { error: null },
      },
    });
    setupClient(supabase);

    const r = await upsertMark({
      ...baseInput,
      obtainedMarks: 999, // far above max_marks, but the absent path never checks it
      status: "absent",
    });

    expect(r).toEqual({ ok: true });

    const upsert = supabase
      .callsFor("marks")
      .find((c) => c.method === "upsert");
    expect((upsert?.args[0] as { obtained_marks: unknown }).obtained_marks).toBeNull();
    expect((upsert?.args[0] as { status: unknown }).status).toBe("absent");
  });

  it("rejects the absent path too when the assessment isn't the teacher's", async () => {
    // Pre-fix, the absent path skipped the ownership lookup entirely. Now a
    // forged assessmentId is refused before any write, on both paths.
    const supabase = createMockSupabase({
      user: { id: "t1" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "assessments.select": { data: null, error: null },
      },
    });
    setupClient(supabase);

    const r = await upsertMark({
      ...baseInput,
      obtainedMarks: null,
      status: "absent",
    });

    expect(r).toEqual({ ok: false, error: "That assessment doesn't exist." });
    expect(supabase.callsFor("marks")).toHaveLength(0);
  });

  it("rejects a school student who isn't enrolled in the assessment's class", async () => {
    // #22: the assessment is the school's, but the student holds no ACTIVE
    // enrollment in that class (transferred out / never enrolled) →
    // ownsStudentInClass returns null → refused before any write, so a stray
    // mark can't skew the class analysis stats.
    const supabase = createMockSupabase({
      user: { id: "t1" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "assessments.select": { data: { max_marks: 40, class_id: "c1" }, error: null },
        "enrollments.select": { data: null },
      },
    });
    setupClient(supabase);

    const r = await upsertMark({
      ...baseInput,
      obtainedMarks: 30,
      status: "submitted",
    });

    expect(r).toEqual({ ok: false, error: "That student isn't in this class." });
    expect(supabase.callsFor("marks")).toHaveLength(0);
  });

  it("scopes the enrollment check to the assessment's actual class, not input.classId", async () => {
    // #22: enrollment is verified against the assessment's real class_id (from
    // the assessment row), not the caller-supplied input.classId — so a forged
    // classId can't smuggle a mark past the roster check.
    const supabase = createMockSupabase({
      user: { id: "t1" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "assessments.select": { data: { max_marks: 40, class_id: "real-class" }, error: null },
        "enrollments.select": { data: { division: "primary" }, error: null },
        "marks.upsert": { error: null },
      },
    });
    setupClient(supabase);

    const r = await upsertMark({
      ...baseInput,
      classId: "forged-class-id",
      obtainedMarks: 30,
      status: "submitted",
    });

    expect(r).toEqual({ ok: true });
    // The enrollment lookup keys off the assessment's class_id, not input.classId.
    const eqCalls = supabase
      .callsFor("enrollments")
      .filter((c) => c.method === "eq");
    expect(eqCalls.map((c) => c.args)).toContainEqual(["class_id", "real-class"]);
    expect(eqCalls.map((c) => c.args)).not.toContainEqual([
      "class_id",
      "forged-class-id",
    ]);
  });

  it("returns generic save microcopy on DB upsert failure (not the underlying error)", async () => {
    const supabase = createMockSupabase({
      user: { id: "t1" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "assessments.select": { data: { max_marks: 40, class_id: "c1" }, error: null },
        "enrollments.select": { data: { division: "primary" }, error: null },
        "marks.upsert": { error: { message: "duplicate key" } },
      },
    });
    setupClient(supabase);

    const r = await upsertMark({
      ...baseInput,
      obtainedMarks: 35,
      status: "submitted",
    });

    expect(r).toEqual({
      ok: false,
      error: "Couldn't save. Try again in a moment.",
    });
    expect(mockedRevalidatePath).not.toHaveBeenCalled();
  });

  it("scopes the assessment lookup by school_id (defense-in-depth)", async () => {
    const supabase = createMockSupabase({
      user: { id: "teacher-zzz" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "assessments.select": { data: { max_marks: 40, class_id: "c1" }, error: null },
        "enrollments.select": { data: { division: "primary" }, error: null },
        "marks.upsert": { error: null },
      },
    });
    setupClient(supabase);

    await upsertMark({
      ...baseInput,
      obtainedMarks: 30,
      status: "submitted",
    });

    const eqCalls = supabase
      .callsFor("assessments")
      .filter((c) => c.method === "eq");
    expect(eqCalls.map((c) => c.args)).toContainEqual([
      "school_id",
      "school-1",
    ]);
    expect(eqCalls.map((c) => c.args)).toContainEqual(["id", "a1"]);
  });
});

describe("clearMark", () => {
  it("returns 'Sign in again.' when no user", async () => {
    const supabase = createMockSupabase({ user: null });
    setupClient(supabase);

    const r = await clearMark("a1", "s1");

    expect(r).toEqual({ ok: false, error: "Sign in again." });
    expect(supabase.callsFor("marks")).toHaveLength(0);
  });

  it("issues delete scoped by assessment, student, and school; revalidates on success", async () => {
    const supabase = createMockSupabase({
      user: { id: "teacher-1" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "marks.delete": { data: [{ id: "m1" }], error: null },
      },
    });
    setupClient(supabase);

    const r = await clearMark("a1", "s1");

    expect(r).toEqual({ ok: true });

    const eqCalls = supabase
      .callsFor("marks")
      .filter((c) => c.method === "eq");
    // The action chains three .eq() calls — assessment, student, school.
    expect(eqCalls.map((c) => c.args)).toContainEqual([
      "assessment_id",
      "a1",
    ]);
    expect(eqCalls.map((c) => c.args)).toContainEqual(["student_id", "s1"]);
    expect(eqCalls.map((c) => c.args)).toContainEqual([
      "school_id",
      "school-1",
    ]);

    expect(mockedRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("records an actor-attributed mark.cleared event when a row was actually deleted", async () => {
    const supabase = createMockSupabase({
      user: { id: "teacher-1" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "marks.delete": { data: [{ id: "m1", division: "primary" }], error: null },
        "events.insert": { error: null },
      },
    });
    setupClient(supabase);

    const r = await clearMark("a1", "s1");

    expect(r).toEqual({ ok: true });

    const event = supabase
      .callsFor("events")
      .find((c) => c.method === "insert");
    expect(event).toBeTruthy();
    // Same shape as upsertMark's mark.recorded event: school + actor + entity,
    // payload carries non-PII ids + division (so the division-scoped events read
    // policy can scope it), never the academic value.
    expect(event!.args[0]).toMatchObject({
      school_id: "school-1",
      actor_id: "st1",
      entity_type: "mark",
      entity_id: "m1",
      action: "mark.cleared",
      payload: {
        assessment_id: "a1",
        student_id: "s1",
        division: "primary",
      },
    });
  });

  it("returns generic clear-error microcopy on DB failure", async () => {
    const supabase = createMockSupabase({
      user: { id: "t1" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "marks.delete": { error: { message: "boom" } },
      },
    });
    setupClient(supabase);

    const r = await clearMark("a1", "s1");

    expect(r).toEqual({ ok: false, error: "Couldn't clear. Try again." });
    expect(mockedRevalidatePath).not.toHaveBeenCalled();
  });

  it("returns ok even when the delete matches zero rows (intentional idempotency)", async () => {
    // Unlike updateStudent/restoreStudent, clearMark is an idempotent delete:
    // its goal is "no mark remains". A zero-row delete (already cleared, never
    // entered) leaves the screen's empty field matching the DB, so it is a
    // success, not a phantom one. This locks the gotcha #18 exception.
    const supabase = createMockSupabase({
      user: { id: "t1" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "marks.delete": { data: [], error: null },
      },
    });
    setupClient(supabase);

    const r = await clearMark("a1", "s-already-clear");

    expect(r).toEqual({ ok: true });
    expect(mockedRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
    // Nothing was deleted, so there is nothing to audit — no ledger event.
    expect(
      supabase.callsFor("events").some((c) => c.method === "insert"),
    ).toBe(false);
  });
});
