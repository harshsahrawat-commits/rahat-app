import { describe, it, expect, vi, beforeEach } from "vitest";

// access.ts imports the server client module for its type; mock it so the
// next/headers-backed real module never loads in the node test env. The owns*
// helpers under test take the supabase client as an argument, so nothing here
// ever calls the mocked createClient.
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

import { ownsClass, ownsStudent, ownsStudentInClass } from "./access";
import {
  createMockSupabase,
  type MockSupabase,
} from "@/lib/test-utils/supabase-mock";

// The cookie/session-bound helpers (currentStaff, currentSchoolId, …) need
// RSC/request context and are exercised through the action tests; only the
// pure ownership predicates are unit-tested here.

beforeEach(() => {
  vi.clearAllMocks();
});

function eqArgs(supabase: MockSupabase, table: string) {
  return supabase
    .callsFor(table)
    .filter((c) => c.method === "eq")
    .map((c) => c.args);
}

describe("ownsClass", () => {
  it("returns the class's division when it exists in the active school", async () => {
    const supabase = createMockSupabase({
      responses: {
        "classes.select": { data: { division: "secondary" }, error: null },
      },
    });

    const r = await ownsClass(supabase as never, "school-1", "c1");

    expect(r).toEqual({ division: "secondary" });
    // The lookup is scoped by BOTH id and school_id — the tenancy check.
    expect(eqArgs(supabase, "classes")).toContainEqual(["id", "c1"]);
    expect(eqArgs(supabase, "classes")).toContainEqual([
      "school_id",
      "school-1",
    ]);
  });

  it("returns null when the class is missing or belongs to another school", async () => {
    const supabase = createMockSupabase({
      responses: { "classes.select": { data: null, error: null } },
    });

    const r = await ownsClass(supabase as never, "school-1", "c-forged");

    expect(r).toBeNull();
  });
});

describe("ownsStudent", () => {
  it("returns the student's division when they exist in the active school", async () => {
    const supabase = createMockSupabase({
      responses: {
        "students.select": { data: { division: "primary" }, error: null },
      },
    });

    const r = await ownsStudent(supabase as never, "school-1", "s1");

    expect(r).toEqual({ division: "primary" });
    expect(eqArgs(supabase, "students")).toContainEqual(["id", "s1"]);
    expect(eqArgs(supabase, "students")).toContainEqual([
      "school_id",
      "school-1",
    ]);
  });

  it("returns null when the student is missing or belongs to another school", async () => {
    const supabase = createMockSupabase({
      responses: { "students.select": { data: null, error: null } },
    });

    const r = await ownsStudent(supabase as never, "school-1", "s-elsewhere");

    expect(r).toBeNull();
  });
});

describe("ownsStudentInClass", () => {
  it("returns the enrollment's division for an active enrollment in this school", async () => {
    const supabase = createMockSupabase({
      responses: {
        "enrollments.select": { data: { division: "primary" }, error: null },
      },
    });

    const r = await ownsStudentInClass(supabase as never, "school-1", "s1", "c1");

    expect(r).toEqual({ division: "primary" });
    expect(eqArgs(supabase, "enrollments")).toContainEqual(["student_id", "s1"]);
    expect(eqArgs(supabase, "enrollments")).toContainEqual(["class_id", "c1"]);
    expect(eqArgs(supabase, "enrollments")).toContainEqual([
      "school_id",
      "school-1",
    ]);
  });

  it("requires an ACTIVE enrollment — filters on valid_to IS NULL", async () => {
    const supabase = createMockSupabase({
      responses: {
        "enrollments.select": { data: { division: "primary" }, error: null },
      },
    });

    await ownsStudentInClass(supabase as never, "school-1", "s1", "c1");

    const isCalls = supabase
      .callsFor("enrollments")
      .filter((c) => c.method === "is")
      .map((c) => c.args);
    expect(isCalls).toContainEqual(["valid_to", null]);
  });

  it("returns null when no active enrollment links the student to the class", async () => {
    const supabase = createMockSupabase({
      responses: { "enrollments.select": { data: null, error: null } },
    });

    const r = await ownsStudentInClass(
      supabase as never,
      "school-1",
      "s1",
      "c-other",
    );

    expect(r).toBeNull();
  });
});
