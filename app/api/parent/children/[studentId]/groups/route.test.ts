import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

const { mockResolveApiSession } = vi.hoisted(() => ({
  mockResolveApiSession: vi.fn(),
}));
vi.mock("@/lib/supabase/api-session", () => ({
  resolveApiSession: mockResolveApiSession,
}));

import { GET } from "./route";

const STUDENT = "11111111-2222-3333-4444-555555555555";
const OTHER_STUDENT = "99999999-8888-7777-6666-555555555555";
const RPC = "rpc.parent_child_groups";
const POINTS = "rpc.parent_child_house_points";
const OWN = { "rpc.parent_children_display": { data: [{ student_id: STUDENT, school_id: "s1", school_name: "Dev School", class_label: "4-A" }] } };

/** Meera's place in one group, as parent_child_groups() answers it. */
function row(over: Record<string, unknown> = {}) {
  return { group_id: "g1", kind: "house", name: "Udaigiri", colour: "green", note: null, post: "captain", in_charge: ["Sunita Rao"], ...over };
}

function signedIn(responses: MockResponses = {}, userId = `p-${Math.random()}`) {
  const supabase = createMockSupabase({ user: { id: userId }, responses });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "bearer" });
  return supabase;
}

function req(): Request {
  return new Request(`http://localhost/api/parent/children/${STUDENT}/groups`);
}

function params(studentId: string) {
  return { params: Promise.resolve({ studentId }) };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("GET /api/parent/children/[studentId]/groups", () => {
  it("401s when signed out", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    const res = await GET(req(), params(STUDENT));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ ok: false, error: "Sign in again." });
  });

  it("tells Meera's mother her house with its colour and its 35 points this year, that she is its captain, and her club with the school's line about it and who is in charge", async () => {
    signedIn({
      ...OWN,
      [POINTS]: { data: 35 },
      [RPC]: { data: [row(), row({ group_id: "g2", kind: "club", name: "Chess Club", colour: null, note: "Fridays, last period", post: null, in_charge: ["Ravi Kumar", "Sunita Rao"] })] },
    });

    const res = await GET(req(), params(STUDENT));

    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await res.json()).toEqual({
      ok: true,
      groups: [
        { id: "g1", kind: "house", name: "Udaigiri", colour: "green", note: null, post: "captain", inCharge: ["Sunita Rao"], points: 35 },
        { id: "g2", kind: "club", name: "Chess Club", colour: null, note: "Fridays, last period", post: null, inCharge: ["Ravi Kumar", "Sunita Rao"], points: null },
      ],
    });
  });

  it("hands on only the named fields, whatever the function returns, and the points of the child's own house alone", async () => {
    signedIn({ ...OWN, [RPC]: { data: [row({ points: 340, all_houses: [{ name: "Nilgiri", points: 10 }], student_id: STUDENT })] }, [POINTS]: { data: 35 } });

    const body = (await (await GET(req(), params(STUDENT))).json()) as { groups: Record<string, unknown>[] };

    expect(Object.keys(body.groups[0]!).sort()).toEqual(["colour", "id", "inCharge", "kind", "name", "note", "points", "post"]);
    expect(body.groups[0]!.points).toBe(35);
  });

  it("answers 200 with nothing for the caller's own child who is in no house, club or team", async () => {
    signedIn({ ...OWN, [RPC]: { data: [] } });

    const res = await GET(req(), params(STUDENT));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, groups: [] });
  });

  it("404s — never 403, never an empty list — for a child not on the caller's list, staff included", async () => {
    // A member of staff reads every child's row of their school, so only the
    // caller's own list tells a family's child from anyone else's (#202).
    signedIn({ ...OWN, [RPC]: { data: [] } });

    const res = await GET(req(), params(OTHER_STUDENT));

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ ok: false, error: "That child isn't on your list." });
  });

  it("answers a malformed id exactly as it answers a stranger's, and never queries", async () => {
    const supabase = signedIn();

    const res = await GET(req(), params("not-a-uuid"));

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ ok: false, error: "That child isn't on your list." });
    expect(supabase.callsFor(RPC)).toHaveLength(0);
    expect(supabase.callsFor("rpc.parent_children_display")).toHaveLength(0);
  });

  it("asks both functions about the requested child", async () => {
    const supabase = signedIn({ ...OWN, [RPC]: { data: [] } });

    await GET(req(), params(STUDENT));

    expect(supabase.callsFor(RPC)).toEqual([
      expect.objectContaining({ method: "rpc", args: [{ stu: STUDENT }] }),
    ]);
    expect(supabase.callsFor(POINTS)).toEqual([expect.objectContaining({ method: "rpc", args: [{ stu: STUDENT }] })]);
  });

  it("says a failed read is a failure, never an empty list", async () => {
    for (const down of [RPC, POINTS]) {
      signedIn({ ...OWN, [RPC]: { data: [row()] }, [down]: { data: null, error: { message: "boom" } } });

      const res = await GET(req(), params(STUDENT));

      expect(res.status, down).toBe(502);
      expect(await res.json()).toEqual({ ok: false, error: "Couldn't load right now. Try again in a moment." });
    }
  });

  it("when the family's own list can't be read, Pooja (parent; mother of Aarav) is asked to try again, never told that her son isn't on her list", async () => {
    signedIn({ "rpc.parent_children_display": { error: { message: "boom" } }, [RPC]: { data: [row()] } });

    const res = await GET(req(), params(STUDENT));

    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ ok: false, error: "Couldn't load right now. Try again in a moment." });
  });
});
