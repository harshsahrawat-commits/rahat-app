import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

const { mockResolveApiSession } = vi.hoisted(() => ({
  mockResolveApiSession: vi.fn(),
}));
vi.mock("@/lib/supabase/api-session", () => ({
  resolveApiSession: mockResolveApiSession,
}));

import { GET } from "./route";

const SCHOOL = "school-1";
const STUDENT = "11111111-2222-3333-4444-555555555555";
const OTHER_STUDENT = "99999999-8888-7777-6666-555555555555";

function childRow(over: Record<string, unknown> = {}) {
  return {
    id: STUDENT,
    full_name: "Meera Iyer",
    date_of_birth: "2017-06-01",
    father_name: "Karthik Iyer",
    mother_name: null,
    admission_no: "602001",
    school_id: SCHOOL,
    verified_at: null,
    ...over,
  };
}

/** The caller's own children, as parent_children_display() names them, the
 * child's details as child_record() gives them to the confirmed parent, and
 * the APAAR ID and PEN the office typed, as child_ids() gives them to her. */
const OWN: MockResponses = {
  "rpc.parent_children_display": { data: [{ student_id: STUDENT, school_id: "school-1", school_name: "Sunrise", class_label: "Class 4" }] },
  "rpc.child_record": {
    data: [{ student_id: STUDENT, sees_details: true, date_of_birth: "2017-06-01", sees_family: true, father_name: "Karthik Iyer", mother_name: null }],
  },
  "rpc.child_ids": { data: [{ apaar_id: "123456789012", pen: null }] },
};

function signedIn(responses: MockResponses = {}, userId = `p-${Math.random()}`) {
  const supabase = createMockSupabase({ user: { id: userId }, responses });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "bearer" });
  return supabase;
}

function req(): Request {
  return new Request(`http://localhost/api/parent/children/${STUDENT}`);
}

function params(studentId: string) {
  return { params: Promise.resolve({ studentId }) };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("GET /api/parent/children/[studentId]", () => {
  it("401s when signed out", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    const res = await GET(req(), params(STUDENT));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ ok: false, error: "Sign in again." });
  });

  it("reads the date of birth and parents' names through child_record, never from the child's row (#64)", async () => {
    const supabase = signedIn({ "students.select": { data: childRow() }, ...OWN });
    await GET(req(), params(STUDENT));
    const asked = supabase.callsFor("students").filter((c) => c.method === "select").map((c) => String(c.args[0]));
    expect(asked).toHaveLength(1);
    expect(asked[0]).not.toMatch(/date_of_birth|father_name|mother_name/);
    expect(supabase.callsFor("rpc.child_record")[0]!.args[0]).toEqual({ p_student: STUDENT });
  });

  it("reads the APAAR ID and PEN through child_ids, for this child only (the families-own-details plan, P6)", async () => {
    const supabase = signedIn({ "students.select": { data: childRow() }, ...OWN });
    await GET(req(), params(STUDENT));
    expect(supabase.callsFor("rpc.child_ids").map((c) => c.args[0])).toEqual([{ p_student: STUDENT }]);
  });

  it("502s rather than showing no APAAR ID when that read fails", async () => {
    signedIn({ "students.select": { data: childRow() }, ...OWN, "rpc.child_ids": { error: { message: "boom" } } });
    const res = await GET(req(), params(STUDENT));
    expect(res.status).toBe(502);
  });

  it("returns the identity fields the family holds the pen on", async () => {
    signedIn({ "students.select": { data: childRow() }, ...OWN });

    const res = await GET(req(), params(STUDENT));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      child: {
        id: STUDENT,
        schoolId: SCHOOL,
        fullName: "Meera Iyer",
        dateOfBirth: "2017-06-01",
        fatherName: "Karthik Iyer",
        motherName: null,
        admissionNo: "602001",
        // Check 8 of the families-own-details plan: his mother sees the APAAR ID the office typed.
        apaarId: "123456789012",
        pen: null,
        identityConfirmed: false,
        identityConfirmedAt: null,
      },
    });
  });

  it("reports a human-verified record as confirmed", async () => {
    signedIn({
      ...OWN,
      "students.select": { data: childRow({ verified_at: "2026-07-01T00:00:00Z" }) },
    });
    const res = await GET(req(), params(STUDENT));
    const body = (await res.json()) as { child: { identityConfirmed: boolean } };
    expect(body.child.identityConfirmed).toBe(true);
  });

  it("404s — never 403 — for a child the caller does not guard", async () => {
    // RLS returns zero rows for another family's child. A 403 would confirm the
    // id exists, turning this endpoint into a membership oracle over the
    // register; 404 keeps a real stranger's id and a made-up one identical.
    signedIn({ "students.select": { data: null } });

    const res = await GET(req(), params(OTHER_STUDENT));

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({
      ok: false,
      error: "That child isn't on your list.",
    });
  });

  it("404s for a child the caller can read but who is not theirs, such as staff reading their school (#202)", async () => {
    // Row-level security hands a member of staff every child of their school;
    // the parent record answers only for the caller's own child.
    signedIn({
      "students.select": { data: childRow() },
      "rpc.parent_children_display": { data: [] },
    });
    const res = await GET(req(), params(STUDENT));
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ ok: false, error: "That child isn't on your list." });
  });

  it("answers a malformed id exactly as it answers a stranger's, and never queries", async () => {
    const supabase = signedIn({ "students.select": { data: null } });

    const res = await GET(req(), params("not-a-uuid"));

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({
      ok: false,
      error: "That child isn't on your list.",
    });
    expect(supabase.callsFor("students")).toHaveLength(0);
  });

  it("scopes the read to the requested id and nothing else", async () => {
    const supabase = signedIn({ "students.select": { data: childRow() } });

    await GET(req(), params(STUDENT));

    const calls = supabase.callsFor("students");
    expect(calls).toContainEqual(
      expect.objectContaining({ method: "eq", args: ["id", STUDENT] }),
    );
    // No school filter: the parent has no single active school, and RLS already
    // answers whether this child is theirs.
    expect(
      calls.filter((c) => c.method === "eq").map((c) => c.args[0]),
    ).toEqual(["id"]);
  });

  it("hides an archived child, exactly as the list endpoint does", async () => {
    // The two endpoints must agree about what exists. An archived child absent
    // from the list but still readable by direct id is a contract that
    // contradicts itself the moment a surface caches an id.
    const supabase = signedIn({ "students.select": { data: null } });

    const res = await GET(req(), params(STUDENT));

    expect(supabase.callsFor("students")).toContainEqual(
      expect.objectContaining({ method: "is", args: ["archived_at", null] }),
    );
    // And an archived child answers exactly as a stranger's does.
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({
      ok: false,
      error: "That child isn't on your list.",
    });
  });

  it("502s with calm microcopy when the read fails", async () => {
    signedIn({ "students.select": { error: { message: "boom" } } });
    const res = await GET(req(), params(STUDENT));
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({
      ok: false,
      error: "Couldn't load right now. Try again in a moment.",
    });
  });

  it("marks every response private and uncacheable", async () => {
    signedIn({ "students.select": { data: childRow() } });
    const res = await GET(req(), params(STUDENT));
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
  });

  it("429s with a Retry-After once the per-user limit is spent", async () => {
    const userId = "rate-limited-parent";
    let res = new Response();
    // 60 calls a minute per user; the 61st must be refused.
    for (let i = 0; i < 61; i++) {
      signedIn({ "students.select": { data: childRow() } }, userId);
      res = await GET(req(), params(STUDENT));
    }
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("Retry-After"))).toBeGreaterThan(0);
    expect(await res.json()).toEqual({
      ok: false,
      error: "Too many at once. Wait a moment.",
    });
  });
});
