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
const RPC = "rpc.parent_child_remarks";
const OWN = { "rpc.parent_children_display": { data: [{ student_id: STUDENT, school_id: "s1", school_name: "Dev School", class_label: "4-A" }] } };
const NOVEMBER = "2026-11-21T10:00:00.123456+00:00";
const AUGUST = "2026-08-14T09:30:00+00:00";

function row(over: Record<string, unknown> = {}) {
  return {
    remark_id: "r1",
    written_by: "Priya Teacher",
    subject: null,
    body: "Aarav settles quickly and helps others.",
    written_at: "2026-11-10T05:30:00Z",
    shared_at: NOVEMBER,
    ...over,
  };
}

function signedIn(responses: MockResponses = {}, userId = `p-${Math.random()}`) {
  const supabase = createMockSupabase({ user: { id: userId }, responses });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "bearer" });
  return supabase;
}

function req(): Request {
  return new Request(`http://localhost/api/parent/children/${STUDENT}/remarks`);
}

function params(studentId: string) {
  return { params: Promise.resolve({ studentId }) };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("GET /api/parent/children/[studentId]/remarks", () => {
  it("401s when signed out", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    const res = await GET(req(), params(STUDENT));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ ok: false, error: "Sign in again." });
  });

  it("groups the remarks by the meeting they were shared after, newest first, in the function's order", async () => {
    signedIn({
      ...OWN,
      [RPC]: {
        data: [
          row(),
          row({ remark_id: "r2", written_by: "Ravi Teacher", subject: "Mathematics", body: "Works carefully." }),
          row({ remark_id: "r3", written_by: "Priya Teacher", body: "A good start to the year.", shared_at: AUGUST }),
        ],
      },
    });

    const res = await GET(req(), params(STUDENT));

    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await res.json()).toEqual({
      ok: true,
      remarks: {
        meetings: [
          {
            sharedAt: NOVEMBER,
            remarks: [
              { remarkId: "r1", writtenBy: "Priya Teacher", subject: null, body: "Aarav settles quickly and helps others.", writtenAt: "2026-11-10T05:30:00Z" },
              { remarkId: "r2", writtenBy: "Ravi Teacher", subject: "Mathematics", body: "Works carefully.", writtenAt: "2026-11-10T05:30:00Z" },
            ],
          },
          {
            sharedAt: AUGUST,
            remarks: [{ remarkId: "r3", writtenBy: "Priya Teacher", subject: null, body: "A good start to the year.", writtenAt: "2026-11-10T05:30:00Z" }],
          },
        ],
      },
    });
  });

  it("hands on only the named fields, whatever the function returns", async () => {
    signedIn({ ...OWN, [RPC]: { data: [row({ writer_staff_id: "st1", shared_by: "u1", student_id: STUDENT })] } });

    const res = await GET(req(), params(STUDENT));
    const body = (await res.json()) as { remarks: { meetings: { remarks: Record<string, unknown>[] }[] } };

    expect(Object.keys(body.remarks.meetings[0]!).sort()).toEqual(["remarks", "sharedAt"]);
    expect(Object.keys(body.remarks.meetings[0]!.remarks[0]!).sort()).toEqual(["body", "remarkId", "subject", "writtenAt", "writtenBy"]);
  });

  it("answers 200 with nothing for the caller's own child with nothing shared yet", async () => {
    signedIn({ ...OWN, [RPC]: { data: [] } });

    const res = await GET(req(), params(STUDENT));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, remarks: { meetings: [] } });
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

  it("asks the function about the requested child", async () => {
    const supabase = signedIn({ ...OWN, [RPC]: { data: [] } });

    await GET(req(), params(STUDENT));

    expect(supabase.callsFor(RPC)).toEqual([
      expect.objectContaining({ method: "rpc", args: [{ stu: STUDENT }] }),
    ]);
  });

  it("hands on every remark about the child, page after page, in the function's order: 1,001 shared remarks over the years (audit F-267)", async () => {
    // A teacher may write several remarks in a subject through the term (Harsh, 5 December 2026, audit F-267),
    // so a child's remarks over the years can pass the 1,000 rows one request answers; the oldest meeting must not drop off.
    const all = [...Array.from({ length: 1000 }, (_, i) => row({ remark_id: `n${i}`, subject: "Mathematics" })), row({ remark_id: "oldest", shared_at: AUGUST })];
    // Like the server: a request with no range of its own is answered with its first 1,000 rows only.
    const supabase = signedIn({
      ...OWN,
      [RPC]: (calls: { method: string }[]) => ({ data: calls.some((c) => c.method === "range") ? all : all.slice(0, 1000) }),
    });

    const res = await GET(req(), params(STUDENT));
    const body = (await res.json()) as { remarks: { meetings: { sharedAt: string; remarks: { remarkId: string }[] }[] } };

    expect(body.remarks.meetings.map((m) => [m.sharedAt, m.remarks.length])).toEqual([
      [NOVEMBER, 1000],
      [AUGUST, 1],
    ]);
    expect(body.remarks.meetings[1]!.remarks[0]!.remarkId).toBe("oldest");
    expect(supabase.callsFor(RPC).filter((c) => c.method === "rpc")).toHaveLength(3);
  });

  it("says a failed read is a failure, never an empty list", async () => {
    signedIn({ ...OWN, [RPC]: { data: null, error: { message: "boom" } } });

    const res = await GET(req(), params(STUDENT));

    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ ok: false, error: "Couldn't load right now. Try again in a moment." });
  });
});
