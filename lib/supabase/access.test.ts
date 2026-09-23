import { describe, it, expect, vi, beforeEach } from "vitest";

// access.ts imports the server client module for its type; mock it so the
// next/headers-backed real module never loads in the node test env. The owns*
// helpers under test take the supabase client as an argument, so nothing here
// ever calls the mocked createClient.
const { mockCreateClient } = vi.hoisted(() => ({ mockCreateClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: mockCreateClient }));

import {
  COULDNT_REACH,
  actorForAction,
  canAccessClass,
  currentSchool,
  currentStaff,
  ownsClass,
  ownsStudent,
  ownsStudentInClass,
  schoolBySlug,
} from "./access";
import {
  createMockSupabase,
  type MockResponses,
  type MockSupabase,
} from "@/lib/test-utils/supabase-mock";

// The ownership predicates take the client as an argument. The session-bound
// helpers (currentStaff, schoolBySlug, …) get theirs from createClient(),
// mocked per test below.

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

// ---- A failed read is not "no school" (issue #33) ---------------------------
// For each helper: the read fails, the read succeeds empty, the read finds a
// row. A failure must be told apart from "no membership": pages throw to the
// "couldn't load" screen, actions answer COULDNT_REACH.

const DOWN = { data: null, error: { message: "connection refused", code: "08006" } };
const STAFF_ROW = { id: "st1", school_id: "school-1", role: "teacher" };

function signedIn(responses: MockResponses) {
  const supabase = createMockSupabase({ user: { id: "u1" }, responses });
  mockCreateClient.mockResolvedValue(supabase as never);
  return supabase;
}

describe("currentStaff", () => {
  it("throws when the read fails, instead of answering 'no school'", async () => {
    signedIn({ "staff.select": DOWN });
    await expect(currentStaff()).rejects.toThrow(/read failed/);
  });

  it("answers [] for a person with no school (a parent)", async () => {
    signedIn({ "staff.select": { data: [], error: null } });
    expect(await currentStaff()).toEqual([]);
  });

  it("answers the membership rows", async () => {
    signedIn({ "staff.select": { data: [STAFF_ROW], error: null } });
    expect(await currentStaff()).toEqual([STAFF_ROW]);
  });

  it("answers [] when nobody is signed in, without reading", async () => {
    const supabase = createMockSupabase({ user: null });
    mockCreateClient.mockResolvedValue(supabase as never);
    expect(await currentStaff()).toEqual([]);
    expect(supabase.callsFor("staff")).toHaveLength(0);
  });
});

describe("schoolBySlug", () => {
  it("throws when the read fails, so it never shows 'Page not found' on your own school", async () => {
    signedIn({ "schools.select": DOWN });
    await expect(schoolBySlug("dev-school")).rejects.toThrow(/read failed/);
  });

  it("answers null for a school that is not yours, or not a school", async () => {
    signedIn({ "schools.select": { data: null, error: null } });
    expect(await schoolBySlug("not-mine")).toBeNull();
  });

  it("answers the school", async () => {
    signedIn({ "schools.select": { data: { id: "school-1", slug: "dev-school" }, error: null } });
    expect(await schoolBySlug("dev-school")).toEqual({ id: "school-1", slug: "dev-school" });
  });
});

describe("currentSchool", () => {
  it("throws when the membership read fails, so /app never sends a teacher to the parent page", async () => {
    signedIn({ "staff.select": DOWN });
    await expect(currentSchool()).rejects.toThrow(/read failed/);
  });

  it("throws when the school's own read fails", async () => {
    signedIn({ "staff.select": { data: [STAFF_ROW], error: null }, "schools.select": DOWN });
    await expect(currentSchool()).rejects.toThrow(/read failed/);
  });

  it("answers null for a person with no school", async () => {
    signedIn({ "staff.select": { data: [], error: null } });
    expect(await currentSchool()).toBeNull();
  });

  it("answers the school with the person's account kind there", async () => {
    signedIn({
      "staff.select": { data: [STAFF_ROW], error: null },
      "schools.select": { data: { slug: "dev-school" }, error: null },
    });
    expect(await currentSchool()).toEqual({ id: "school-1", slug: "dev-school", role: "teacher" });
  });
});

describe("canAccessClass", () => {
  it("throws when the class read fails, instead of saying the class is gone", async () => {
    signedIn({ "staff.select": { data: [STAFF_ROW], error: null }, "classes.select": DOWN });
    await expect(canAccessClass("c-down")).rejects.toThrow(/read failed/);
  });

  it("answers false for a class that is not there", async () => {
    signedIn({ "staff.select": { data: [STAFF_ROW], error: null }, "classes.select": { data: null, error: null } });
    expect(await canAccessClass("c-missing")).toBe(false);
  });

  it("answers true for a live class in the person's school", async () => {
    signedIn({
      "staff.select": { data: [STAFF_ROW], error: null },
      "classes.select": { data: { id: "c1", archived_at: null }, error: null },
    });
    expect(await canAccessClass("c-live")).toBe(true);
  });
});

describe("actorForAction — what a server action hears", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("a failed read is 'try again', never 'sign in again'", async () => {
    signedIn({ "staff.select": DOWN });
    expect(await actorForAction()).toEqual({ ok: false, error: COULDNT_REACH });
    expect(COULDNT_REACH).toBe("Couldn't reach Rahat just now. Try again.");
  });

  it("no school is 'sign in again', in the caller's own words when given", async () => {
    signedIn({ "staff.select": { data: [], error: null } });
    expect(await actorForAction()).toEqual({ ok: false, error: "Sign in again." });
    expect(await actorForAction({ signInAgain: "Please sign in again." })).toEqual({
      ok: false,
      error: "Please sign in again.",
    });
  });

  it("checks the roles first, as the requireRole() calls it replaced did", async () => {
    signedIn({ "staff.select": { data: [STAFF_ROW], error: null } });
    expect(
      await actorForAction({ roles: ["principal", "office"], notAllowed: "Only the office can do this." }),
    ).toEqual({ ok: false, error: "Only the office can do this." });
  });

  it("lets an admin through every role list, as the database does", async () => {
    signedIn({ "staff.select": { data: [{ ...STAFF_ROW, role: "admin" }], error: null } });
    expect(await actorForAction({ roles: ["principal", "office"] })).toEqual({
      ok: true,
      schoolId: "school-1",
      staffId: "st1",
      role: "admin",
    });
  });

  it("answers the school, staff row and role", async () => {
    signedIn({ "staff.select": { data: [STAFF_ROW], error: null } });
    expect(await actorForAction()).toEqual({ ok: true, schoolId: "school-1", staffId: "st1", role: "teacher" });
  });
});
