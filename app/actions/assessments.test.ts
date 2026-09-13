import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { archiveAssessment, createAssessment } from "./assessments";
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

// Validation gates that fire before any DB call — auth, name presence, length
// cap, max_marks range. The class-ownership pre-check and the success path are
// covered in the "createAssessment — ownership + success" block below.
describe("createAssessment — validation failure paths", () => {
  it("returns 'Sign in again.' when no user", async () => {
    const supabase = createMockSupabase({ user: null });
    setupClient(supabase);

    const r = await createAssessment({
      classId: "c1",
      name: "PT1",
      maxMarks: 40,
      conductedOn: null,
    });

    expect(r).toEqual({ ok: false, error: "Sign in again." });
    expect(supabase.callsFor("assessments")).toHaveLength(0);
  });

  it("rejects empty / whitespace-only names with the required-field microcopy", async () => {
    const supabase = createMockSupabase({ user: { id: "t1" } });
    setupClient(supabase);

    const r = await createAssessment({
      classId: "c1",
      name: "   ",
      maxMarks: 40,
      conductedOn: null,
    });

    expect(r).toEqual({
      ok: false,
      error: "An assessment name is required.",
    });
  });

  it("rejects an over-long name (assessmentName limit is 80)", async () => {
    // 81 chars triggers the cap. Length check runs before the class
    // ownership lookup, so no DB calls fire.
    const supabase = createMockSupabase({ user: { id: "t1" } });
    setupClient(supabase);

    const r = await createAssessment({
      classId: "c1",
      name: "a".repeat(81),
      maxMarks: 40,
      conductedOn: null,
    });

    expect(r).toEqual({ ok: false, error: "That name is too long." });
    expect(supabase.callsFor("assessments")).toHaveLength(0);
    expect(supabase.callsFor("classes")).toHaveLength(0);
  });

  it("rejects out-of-range max_marks", async () => {
    const supabase = createMockSupabase({ user: { id: "t1" } });
    setupClient(supabase);

    const negative = await createAssessment({
      classId: "c1",
      name: "PT1",
      maxMarks: -1,
      conductedOn: null,
    });
    const tooBig = await createAssessment({
      classId: "c1",
      name: "PT1",
      maxMarks: 1000,
      conductedOn: null,
    });
    const notFinite = await createAssessment({
      classId: "c1",
      name: "PT1",
      maxMarks: NaN,
      conductedOn: null,
    });

    for (const r of [negative, tooBig, notFinite]) {
      expect(r).toEqual({
        ok: false,
        error: "Max marks should be between 1 and 999.",
      });
    }
  });

  it("rejects a malformed conductedOn before any DB call", async () => {
    // Without this gate the value reaches Postgres and returns the generic
    // "Try again in a moment.", which wrongly implies a transient failure.
    // Same microcopy as markAttendance's date gate. "2026-02-30" is
    // format-valid but not a real date — isValidISODate catches both.
    const supabase = createMockSupabase({ user: { id: "t1" } });
    setupClient(supabase);

    for (const conductedOn of ["not a date", "15-07-2026", "2026-02-30"]) {
      const r = await createAssessment({
        classId: "c1",
        name: "PT1",
        maxMarks: 40,
        conductedOn,
      });

      expect(r, conductedOn).toEqual({
        ok: false,
        error: "That date doesn't look right.",
      });
    }

    expect(
      supabase.callsFor("assessments").filter((c) => c.method === "insert"),
    ).toHaveLength(0);
    expect(supabase.callsFor("classes")).toHaveLength(0);
  });
});

describe("createAssessment — ownership + success", () => {
  it("inserts and returns the new id when the class belongs to the teacher", async () => {
    const supabase = createMockSupabase({
      user: { id: "t1" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "classes.select": { data: { division: "primary" } },
        "assessments.insert": { data: { id: "a1" }, error: null },
      },
    });
    setupClient(supabase);

    const r = await createAssessment({
      classId: "c1",
      name: "PT1",
      maxMarks: 40,
      conductedOn: null,
    });

    expect(r).toEqual({ ok: true, id: "a1" });

    const insert = supabase
      .callsFor("assessments")
      .find((c) => c.method === "insert");
    expect(insert?.args[0]).toEqual({
      class_id: "c1",
      school_id: "school-1",
      name: "PT1",
      max_marks: 40,
      conducted_on: null,
    });
    expect(mockedRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("accepts a real YYYY-MM-DD conductedOn and stores it as given", async () => {
    // The null case is covered by the insert test above (the column is
    // nullable); this pins the other accepted shape.
    const supabase = createMockSupabase({
      user: { id: "t1" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "classes.select": { data: { division: "primary" } },
        "assessments.insert": { data: { id: "a2" }, error: null },
      },
    });
    setupClient(supabase);

    const r = await createAssessment({
      classId: "c1",
      name: "PT1",
      maxMarks: 40,
      conductedOn: "2026-07-15",
    });

    expect(r).toEqual({ ok: true, id: "a2" });

    const insert = supabase
      .callsFor("assessments")
      .find((c) => c.method === "insert");
    expect(
      (insert?.args[0] as { conducted_on: unknown }).conducted_on,
    ).toBe("2026-07-15");
  });

  it("rejects when the class doesn't belong to the teacher (forged classId)", async () => {
    const supabase = createMockSupabase({
      user: { id: "t1" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "classes.select": { data: null },
      },
    });
    setupClient(supabase);

    const r = await createAssessment({
      classId: "c-not-mine",
      name: "PT1",
      maxMarks: 40,
      conductedOn: null,
    });

    expect(r).toEqual({ ok: false, error: "That class doesn't exist." });
    expect(
      supabase.callsFor("assessments").filter((c) => c.method === "insert"),
    ).toHaveLength(0);
    expect(mockedRevalidatePath).not.toHaveBeenCalled();
  });
});

describe("archiveAssessment", () => {
  it("returns 'Sign in again.' when no user", async () => {
    const supabase = createMockSupabase({ user: null });
    setupClient(supabase);

    const r = await archiveAssessment("a1");

    expect(r).toEqual({ ok: false, error: "Sign in again." });
    expect(supabase.callsFor("assessments")).toHaveLength(0);
    expect(mockedRevalidatePath).not.toHaveBeenCalled();
  });

  it("sets archived_at scoped by id and school_id and revalidates the marks list", async () => {
    const supabase = createMockSupabase({
      user: { id: "teacher-3" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "assessments.update": { data: [{ id: "a1" }], error: null },
      },
    });
    setupClient(supabase);

    const before = Date.now();
    const r = await archiveAssessment("a1");
    const after = Date.now();

    expect(r).toEqual({ ok: true });

    const update = supabase
      .callsFor("assessments")
      .find((c) => c.method === "update");
    const archivedAt = (update?.args[0] as { archived_at: string }).archived_at;
    const ts = Date.parse(archivedAt);
    expect(ts).toBeGreaterThanOrEqual(before);
    expect(ts).toBeLessThanOrEqual(after);

    const eqCalls = supabase
      .callsFor("assessments")
      .filter((c) => c.method === "eq");
    expect(eqCalls.map((c) => c.args)).toContainEqual(["id", "a1"]);
    expect(eqCalls.map((c) => c.args)).toContainEqual([
      "school_id",
      "school-1",
    ]);

    expect(mockedRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("returns 'Couldn't archive the assessment.' on DB error and skips revalidate", async () => {
    const supabase = createMockSupabase({
      user: { id: "t1" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "assessments.update": { error: { message: "boom" } },
      },
    });
    setupClient(supabase);

    const r = await archiveAssessment("a1");

    expect(r).toEqual({
      ok: false,
      error: "Couldn't archive the assessment.",
    });
    expect(mockedRevalidatePath).not.toHaveBeenCalled();
  });

  it("reports not-found when the update matches zero rows (no phantom success)", async () => {
    const supabase = createMockSupabase({
      user: { id: "t1" },
      responses: {
        "staff.select": {
          data: [{ id: "st1", school_id: "school-1", role: "principal" }],
          error: null,
        },
        "assessments.update": { data: [], error: null },
      },
    });
    setupClient(supabase);

    const r = await archiveAssessment("a-stale");

    expect(r).toEqual({
      ok: false,
      error: "That assessment no longer exists.",
    });
    expect(mockedRevalidatePath).not.toHaveBeenCalled();
  });
});
