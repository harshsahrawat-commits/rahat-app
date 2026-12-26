import { describe, it, expect, vi, beforeEach } from "vitest";

// access.ts imports the server client module; mock it so the
// next/headers-backed real module never loads in the node test env.
const { mockCreateClient } = vi.hoisted(() => ({ mockCreateClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: mockCreateClient }));

import { COULDNT_REACH, hasTypedTeamCode, myBusSchools, mySchools, onTeamList, schoolBySlug, schoolExists, teamCodeStepDue } from "./access";
import {
  createMockSupabase,
  type MockResponses,
} from "@/lib/test-utils/supabase-mock";

// The session-bound helpers (schoolBySlug, mySchools, …) get their client
// from createClient(), mocked per test below.

beforeEach(() => {
  vi.clearAllMocks();
});

// ---- A failed read is not "no school" (issue #33) ---------------------------
// For each helper: the read fails, the read succeeds empty, the read finds a
// row. A failure must be told apart from "no membership": pages throw to the
// "couldn't load" screen, actions answer COULDNT_REACH.

const DOWN = { data: null, error: { message: "connection refused", code: "08006" } };
const MY_SCHOOL = {
  school_id: "school-1",
  slug: "dev-school",
  name: "Dev School",
  role: "teacher",
  left_on: null,
  has_left: false,
};

function signedIn(responses: MockResponses) {
  const supabase = createMockSupabase({ user: { id: "u1" }, responses });
  mockCreateClient.mockResolvedValue(supabase as never);
  return supabase;
}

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

describe("mySchools — every school the person is on the staff of (#312)", () => {
  it("throws when the read fails, so /app never sends a teacher to the parent page", async () => {
    signedIn({ "rpc.my_schools": DOWN });
    await expect(mySchools()).rejects.toThrow(/read failed/);
  });

  it("answers [] for a person with no school (a parent)", async () => {
    signedIn({ "rpc.my_schools": { data: [], error: null } });
    expect(await mySchools()).toEqual([]);
  });

  it("answers each school with the person's account kind and whether they have left it", async () => {
    signedIn({
      "rpc.my_schools": {
        data: [MY_SCHOOL, { ...MY_SCHOOL, school_id: "school-2", slug: "old-school", name: "Old School", left_on: "2026-05-31", has_left: true }],
        error: null,
      },
    });
    expect(await mySchools()).toEqual([
      { id: "school-1", slug: "dev-school", name: "Dev School", role: "teacher", leftOn: null, hasLeft: false },
      { id: "school-2", slug: "old-school", name: "Old School", role: "teacher", leftOn: "2026-05-31", hasLeft: true },
    ]);
  });

  it("answers [] when nobody is signed in, without asking", async () => {
    const supabase = createMockSupabase({ user: null });
    mockCreateClient.mockResolvedValue(supabase as never);
    expect(await mySchools()).toEqual([]);
    expect(supabase.callsFor("rpc.my_schools")).toHaveLength(0);
  });
});

describe("myBusSchools — every school the person is a driver or a marshal at", () => {
  const ROW = { school_id: "school-1", slug: "dev-school", name: "Dev School", staff_id: "st-1", full_name: "Ramesh Kumar", kind: "driver", left_on: null, has_left: false };

  it("throws when the read fails, so /app never sends Ramesh (driver) to the parent page", async () => {
    signedIn({ "rpc.my_bus_schools": DOWN });
    await expect(myBusSchools()).rejects.toThrow(/read failed/);
  });

  it("answers [] for everyone else: a teacher, a parent", async () => {
    signedIn({ "rpc.my_bus_schools": { data: [], error: null } });
    expect(await myBusSchools()).toEqual([]);
  });

  it("answers each school with the person's name, which of the two kinds they are, and whether they have left it", async () => {
    signedIn({
      "rpc.my_bus_schools": {
        data: [ROW, { ...ROW, school_id: "school-2", slug: "old-school", name: "Old School", kind: "marshal", left_on: "2026-12-20", has_left: true }],
        error: null,
      },
    });
    expect(await myBusSchools()).toEqual([
      { id: "school-1", slug: "dev-school", name: "Dev School", role: "driver", fullName: "Ramesh Kumar", leftOn: null, hasLeft: false },
      { id: "school-2", slug: "old-school", name: "Old School", role: "marshal", fullName: "Ramesh Kumar", leftOn: "2026-12-20", hasLeft: true },
    ]);
  });

  it("answers [] when nobody is signed in, without asking", async () => {
    const supabase = createMockSupabase({ user: null });
    mockCreateClient.mockResolvedValue(supabase as never);
    expect(await myBusSchools()).toEqual([]);
    expect(supabase.callsFor("rpc.my_bus_schools")).toHaveLength(0);
  });
});

describe("COULDNT_REACH", () => {
  it("is what an action says when it could not read who is asking", () => {
    expect(COULDNT_REACH).toBe("Couldn't reach Rahat just now. Try again.");
  });
});

describe("hasTypedTeamCode — the Rahat team's second step, the authenticator app's code (#1003)", () => {
  /** A sign-in whose checked claims say this level, or a check that failed. */
  function claims(answer: { data: { claims: { aal?: string } } | null; error: unknown }) {
    const getClaims = vi.fn().mockResolvedValue(answer);
    mockCreateClient.mockResolvedValue({ auth: { getClaims } } as never);
    return getClaims;
  }

  it("says yes once the code was typed after the password, which Supabase marks aal2", async () => {
    claims({ data: { claims: { aal: "aal2" } }, error: null });
    expect(await hasTypedTeamCode()).toBe(true);
  });

  it("says no to a sign-in that stopped after the password, aal1", async () => {
    claims({ data: { claims: { aal: "aal1" } }, error: null });
    expect(await hasTypedTeamCode()).toBe(false);
  });

  it("says no when the sign-in cannot be checked or nobody is signed in, so the password alone never opens the team's pages", async () => {
    claims({ data: null, error: { message: "invalid JWT" } });
    expect(await hasTypedTeamCode()).toBe(false);
    claims({ data: null, error: null });
    expect(await hasTypedTeamCode()).toBe(false);
  });
});

describe("teamCodeStepDue — a sign-in that still owes the authenticator app's code (#1003)", () => {
  function claims(answer: { data: { claims: { aal?: string; amr?: unknown } } | null; error: unknown }) {
    mockCreateClient.mockResolvedValue({ auth: { getClaims: vi.fn().mockResolvedValue(answer) } } as never);
  }
  const by = (...methods: string[]) => methods.map((method, i) => ({ method, timestamp: 1766300000 + i }));

  it("says yes to a sign-in that began with the password and has not typed the code, without asking the database who is on the team", async () => {
    claims({ data: { claims: { aal: "aal1", amr: by("password") } }, error: null });
    expect(await teamCodeStepDue()).toBe(true);
  });

  it("says no once the code was typed after the password", async () => {
    claims({ data: { claims: { aal: "aal2", amr: by("totp", "password") } }, error: null });
    expect(await teamCodeStepDue()).toBe(false);
  });

  it("says no to a member of staff or a parent who signed in with an emailed code", async () => {
    claims({ data: { claims: { aal: "aal1", amr: by("otp") } }, error: null });
    expect(await teamCodeStepDue()).toBe(false);
  });

  it("says no when the sign-in cannot be checked, nobody is signed in, or it lists no way it was proved", async () => {
    claims({ data: null, error: { message: "invalid JWT" } });
    expect(await teamCodeStepDue()).toBe(false);
    claims({ data: null, error: null });
    expect(await teamCodeStepDue()).toBe(false);
    claims({ data: { claims: { aal: "aal1" } }, error: null });
    expect(await teamCodeStepDue()).toBe(false);
  });
});

describe("onTeamList — whether the signed-in person is on the Rahat team's list, however they signed in (#1003)", () => {
  function signedIn(user: { id: string } | null, rpc: ReturnType<typeof vi.fn>) {
    mockCreateClient.mockResolvedValue({ auth: { getUser: vi.fn().mockResolvedValue({ data: { user } }) }, rpc } as never);
  }

  it("says yes to a member of the team, asked of team_member_name(), never of is_rahat_team(), which answers no until the code is typed", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: "Asha Rao", error: null });
    signedIn({ id: "u1" }, rpc);
    expect(await onTeamList()).toBe(true);
    expect(rpc).toHaveBeenCalledWith("team_member_name");
    expect(rpc).not.toHaveBeenCalledWith("is_rahat_team");
  });

  it("says no to someone who is not on the team, and to nobody signed in", async () => {
    signedIn({ id: "u2" }, vi.fn().mockResolvedValue({ data: null, error: null }));
    expect(await onTeamList()).toBe(false);
    const rpc = vi.fn();
    signedIn(null, rpc);
    expect(await onTeamList()).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("throws when the list cannot be read, rather than taking a member for someone else", async () => {
    signedIn({ id: "u1" }, vi.fn().mockResolvedValue({ data: null, error: { message: "connection refused" } }));
    await expect(onTeamList()).rejects.toThrow();
  });
});
