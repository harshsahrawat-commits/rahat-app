import { describe, it, expect, vi, beforeEach } from "vitest";

// access.ts imports the server client module; mock it so the
// next/headers-backed real module never loads in the node test env.
const { mockCreateClient } = vi.hoisted(() => ({ mockCreateClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: mockCreateClient }));

import {
  COULDNT_REACH,
  actorForAction,
  currentSchool,
  currentStaff,
  schoolBySlug,
  schoolExists,
} from "./access";
import {
  createMockSupabase,
  type MockResponses,
} from "@/lib/test-utils/supabase-mock";

// The session-bound helpers (currentStaff, schoolBySlug, …) get their client
// from createClient(), mocked per test below.

beforeEach(() => {
  vi.clearAllMocks();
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

describe("schoolExists", () => {
  it("answers whether the address is a school, for a signed-in person", async () => {
    signedIn({ "rpc.school_exists": { data: true, error: null } });
    expect(await schoolExists("other-school")).toBe(true);
  });

  it("answers false when the read fails, which reveals nothing", async () => {
    signedIn({ "rpc.school_exists": DOWN });
    expect(await schoolExists("other-school")).toBe(false);
  });

  it("answers false when nobody is signed in, without asking the database (#373)", async () => {
    const supabase = createMockSupabase({ user: null });
    mockCreateClient.mockResolvedValue(supabase as never);
    expect(await schoolExists("apply")).toBe(false);
    expect(supabase.callsFor("rpc.school_exists")).toHaveLength(0);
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
