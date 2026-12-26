import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

// The session resolver is exercised on its own in lib/supabase/api-session.test.ts;
// here it is mocked so these cases test the HANDLER — the auth gate, the rate
// limit, the shape of the query, the payload, and the cache header.
const { mockResolveApiSession } = vi.hoisted(() => ({
  mockResolveApiSession: vi.fn(),
}));
vi.mock("@/lib/supabase/api-session", () => ({
  resolveApiSession: mockResolveApiSession,
}));

import { GET } from "./route";

const SCHOOL = "school-1";

function row(over: Record<string, unknown> = {}) {
  return {
    id: "stu-1",
    full_name: "Meera Iyer",
    school_id: SCHOOL,
    verified_at: null,
    ...over,
  };
}

/** One row of the display projection (migration 20260805130000). */
function label(over: Record<string, unknown> = {}) {
  return {
    student_id: "stu-1",
    school_id: SCHOOL,
    school_name: "Sunrise Public School",
    class_label: "Class 4",
    last_day: null,
    reads_until: null,
    at_school: true,
    ...over,
  };
}

/** Sign a parent in with a mocked RLS client. Each test gets its own user id so
 *  the module-level rate limiter (which persists across cases in this file)
 *  doesn't bleed between them. */
function signedIn(responses: MockResponses = {}, userId = `p-${Math.random()}`) {
  const supabase = createMockSupabase({ user: { id: userId }, responses });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "cookie" });
  return supabase;
}

function req(): Request {
  return new Request("http://localhost/api/parent/children");
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("GET /api/parent/children", () => {
  it("401s when signed out and never touches the database", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    const res = await GET(req());
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ ok: false, error: "Sign in again." });
  });

  it("returns the caller's children, shaped for a UI rather than as raw rows", async () => {
    signedIn({
      "students.select": {
        data: [
          row(),
          row({ id: "stu-2", full_name: "Arjun Iyer", verified_at: "2026-07-01T00:00:00Z" }),
        ],
      },
      "rpc.parent_children_display": {
        data: [
          label(),
          // A child between enrolments: no current class, still listed. He
          // left on 15 December, and his family reads him until 15 March
          // (the leaving plan, Part 8).
          label({ student_id: "stu-2", class_label: null, last_day: "2026-12-15", reads_until: "2027-03-15", at_school: false }),
        ],
      },
    });

    const res = await GET(req());

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      staff: false,
      children: [
        {
          id: "stu-1",
          fullName: "Meera Iyer",
          schoolId: SCHOOL,
          schoolName: "Sunrise Public School",
          classLabel: "Class 4",
          identityConfirmed: false,
          identityConfirmedAt: null,
          lastDay: null,
          readsUntil: null,
          atSchool: true,
          fees: false,
          library: false,
        },
        {
          id: "stu-2",
          fullName: "Arjun Iyer",
          schoolId: SCHOOL,
          schoolName: "Sunrise Public School",
          classLabel: null,
          identityConfirmed: true,
          identityConfirmedAt: "2026-07-01T00:00:00Z",
          lastDay: "2026-12-15",
          readsUntil: "2027-03-15",
          atSchool: false,
          fees: false,
          library: false,
        },
      ],
    });
  });

  it("says which children's schools keep fees in Rahat, so Fees shows in the side menu only then (check 10)", async () => {
    const supabase = signedIn({
      "students.select": { data: [row()] },
      "rpc.parent_children_display": { data: [label()] },
      "rpc.fees_on": { data: true },
    });
    const body = await (await GET(req())).json();
    expect(body.children[0].fees).toBe(true);
    expect(supabase.callsFor("rpc.fees_on")[0]!.args[0]).toEqual({ s: SCHOOL });
  });

  it("says which children's schools keep their library in Rahat, so Library shows in the side menu only then", async () => {
    const supabase = signedIn({
      "students.select": { data: [row()] },
      "rpc.parent_children_display": { data: [label()] },
      "rpc.library_on": { data: true },
    });
    const body = await (await GET(req())).json();
    expect(body.children[0]).toMatchObject({ library: true, fees: false });
    expect(supabase.callsFor("rpc.library_on")[0]!.args[0]).toEqual({ s: SCHOOL });
  });

  it("answers null, never that the school keeps no library, when that can't be read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    signedIn({
      "students.select": { data: [row()] },
      "rpc.parent_children_display": { data: [label()] },
      "rpc.library_on": { error: { message: "boom" } },
    });
    expect((await (await GET(req())).json()).children[0].library).toBeNull();
  });

  it("hides Fees when the school's fees can't be read, and still lists the children", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    signedIn({
      "students.select": { data: [row()] },
      "rpc.parent_children_display": { data: [label()] },
      "rpc.fees_on": { error: { message: "boom" } },
    });
    const res = await GET(req());
    expect(res.status).toBe(200);
    expect((await res.json()).children[0].fees).toBe(false);
  });

  it("spans every school the parent is a guardian in", async () => {
    // Two schools in one payload: the row's own school_id travels with it, and
    // nothing in the handler collapses the list to a single school.
    signedIn({
      "students.select": {
        data: [row(), row({ id: "stu-9", school_id: "school-2" })],
      },
      "rpc.parent_children_display": {
        data: [
          label(),
          label({ student_id: "stu-9", school_id: "school-2", school_name: "Grace Academy" }),
        ],
      },
    });

    const res = await GET(req());
    const body = (await res.json()) as {
      children: Array<{ schoolId: string; schoolName: string | null }>;
    };
    expect(body.children.map((c) => c.schoolId)).toEqual([SCHOOL, "school-2"]);
    // The whole point of the projection: two schools, two names, so a switcher
    // showing both children can tell them apart.
    expect(body.children.map((c) => c.schoolName)).toEqual([
      "Sunrise Public School",
      "Grace Academy",
    ]);
  });

  it("lists only the caller's own children, by the display function, never a whole school (#202)", async () => {
    // A member of staff reads every child of their school through row-level
    // security, so "every student I can read" is not "my children". The list
    // is limited to the ids parent_children_display() names, and no school is
    // hard-coded: a second school's child still comes through.
    const supabase = signedIn({
      "staff.select": { data: [{ id: "staff-1" }] },
      "rpc.parent_children_display": {
        data: [label(), label({ student_id: "stu-9", school_id: "school-2" })],
      },
      "students.select": { data: [row()] },
    });

    const res = await GET(req());

    const calls = supabase.callsFor("students");
    expect(calls).toContainEqual(expect.objectContaining({ method: "in", args: ["id", ["stu-1", "stu-9"]] }));
    expect(calls.map((c) => c.method)).not.toContain("eq");
    const body = (await res.json()) as { staff: boolean; children: Array<{ id: string }> };
    expect(body.staff).toBe(true);
    expect(body.children.map((c) => c.id)).toEqual(["stu-1"]);
  });

  it("offers the staff side to Ramesh (driver) whose own child is at the school, until his last day has passed", async () => {
    const onBus = { school_id: "school-1", slug: "sunrise", name: "Sunrise Public School", staff_id: "st-9", full_name: "Ramesh Kumar", kind: "driver", left_on: null, has_left: false };
    const asRamesh = (row9: object) =>
      signedIn({
        "staff.select": { data: [] },
        "rpc.my_bus_schools": { data: [row9] },
        "rpc.parent_children_display": { data: [label()] },
        "students.select": { data: [row()] },
      });

    asRamesh(onBus);
    expect(((await (await GET(req())).json()) as { staff: boolean }).staff).toBe(true);
    asRamesh({ ...onBus, left_on: "2026-12-20", has_left: true });
    expect(((await (await GET(req())).json()) as { staff: boolean }).staff).toBe(false);
  });

  it("reads no students at all for someone with no children of their own, and says whether they are staff", async () => {
    const supabase = signedIn({
      "staff.select": { data: [{ id: "staff-1" }] },
      "rpc.parent_children_display": { data: [] },
      // Row-level security would hand a member of staff their whole school.
      "students.select": { data: [row(), row({ id: "stu-2" })] },
    });

    const res = await GET(req());

    expect(await res.json()).toEqual({ ok: true, staff: true, children: [] });
    expect(supabase.callsFor("students")).toHaveLength(0);
  });

  it("hides archived students and orders by name", async () => {
    const supabase = signedIn({
      "rpc.parent_children_display": { data: [label()] },
      "students.select": { data: [] },
    });

    await GET(req());

    const calls = supabase.callsFor("students");
    expect(calls).toContainEqual(
      expect.objectContaining({ method: "is", args: ["archived_at", null] }),
    );
    expect(calls).toContainEqual(
      expect.objectContaining({
        method: "order",
        args: ["full_name", { ascending: true }],
      }),
    );
  });

  it("returns an empty list, not an error, for a parent with no children yet", async () => {
    signedIn({ "students.select": { data: null } });
    const res = await GET(req());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, staff: false, children: [] });
  });

  it("gives an unconfirmed parent an empty list — the gate is the database, not this handler", async () => {
    // Slice 2a's headline, seen from the endpoint: a parent who has followed
    // their invitation but not answered yet holds a real session, and both
    // reads return nothing to them. The handler has no confirmation check in
    // it and must never grow one — `students_select_parent` and
    // `parent_children_display()` (migration 20260806120000) are what refuse,
    // and the real refusal is proven against Postgres in the RLS suite. What
    // this case pins is that zero rows are answered as an empty list rather
    // than an error, so the parent screens can route to the confirmation
    // screen instead of showing a failure.
    const supabase = signedIn({
      "students.select": { data: [] },
      "rpc.parent_children_display": { data: [] },
    });

    const res = await GET(req());

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, staff: false, children: [] });
    expect(supabase.callsFor("students")).toHaveLength(0);
  });

  it("502s with calm microcopy when the read fails", async () => {
    signedIn({
      "rpc.parent_children_display": { data: [label()] },
      "students.select": { error: { message: "boom" } },
    });
    const res = await GET(req());
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({
      ok: false,
      error: "Couldn't load right now. Try again in a moment.",
    });
  });

  it("502s when the display projection fails rather than serving unlabelled children", async () => {
    // For a family with children at two schools an unlabelled switcher is two
    // identical-looking rows; "couldn't load" is the honest answer.
    signedIn({
      "students.select": { data: [row()] },
      "rpc.parent_children_display": { error: { message: "boom" } },
    });
    const res = await GET(req());
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({
      ok: false,
      error: "Couldn't load right now. Try again in a moment.",
    });
  });

  it("reads the display projection with no arguments — there is nothing to probe with", async () => {
    const supabase = signedIn({ "students.select": { data: [] } });

    await GET(req());

    const rpc = supabase.callsFor("rpc.parent_children_display");
    expect(rpc).toHaveLength(1);
    expect(rpc[0]!.args).toEqual([undefined]);
  });

  it("502s when the staff read fails rather than guessing who is asking", async () => {
    signedIn({
      "staff.select": { error: { message: "boom" } },
      "rpc.parent_children_display": { data: [label()] },
    });
    const res = await GET(req());
    expect(res.status).toBe(502);
  });

  it("502s when it cannot tell whether the person is a driver or a marshal", async () => {
    signedIn({ "rpc.my_bus_schools": { error: { message: "boom" } }, "rpc.parent_children_display": { data: [label()] } });
    expect((await GET(req())).status).toBe(502);
  });

  it("gives the name the school recorded on the caller's own guardian record (#446)", async () => {
    const supabase = signedIn({
      "rpc.parent_children_display": { data: [label()] },
      "students.select": { data: [row()] },
      "guardians.select": { data: [{ full_name: "  " }, { full_name: "Sunita Iyer" }] },
    });

    const res = await GET(req());

    const body = (await res.json()) as { name?: string };
    expect(body.name).toBe("Sunita Iyer");
    const calls = supabase.callsFor("guardians");
    expect(calls).toContainEqual(expect.objectContaining({ method: "eq", args: ["user_id", expect.any(String)] }));
  });

  it("leaves the name out when none is recorded, or the read of it fails, and still answers the family", async () => {
    signedIn({ "rpc.parent_children_display": { data: [] }, "guardians.select": { data: [] } });
    expect(await (await GET(req())).json()).toEqual({ ok: true, staff: false, children: [] });

    signedIn({
      "rpc.parent_children_display": { data: [label()] },
      "students.select": { data: [row()] },
      "guardians.select": { error: { message: "boom" } },
    });
    const res = await GET(req());
    expect(res.status).toBe(200);
    const body = (await res.json()) as { name?: string; children: unknown[] };
    expect(body.name).toBeUndefined();
    expect(body.children).toHaveLength(1);
  });

  it("marks every response private and uncacheable", async () => {
    signedIn({ "students.select": { data: [row()] } });
    const res = await GET(req());
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
  });

  it("429s with a Retry-After once the per-user limit is spent", async () => {
    const userId = "rate-limited-parent";
    let res = new Response();
    // The limiter allows 30 calls a minute per user; the 31st must be refused.
    for (let i = 0; i < 31; i++) {
      signedIn({ "students.select": { data: [] } }, userId);
      res = await GET(req());
    }
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("Retry-After"))).toBeGreaterThan(0);
    expect(await res.json()).toEqual({
      ok: false,
      error: "Too many at once. Wait a moment.",
    });
  });
});
