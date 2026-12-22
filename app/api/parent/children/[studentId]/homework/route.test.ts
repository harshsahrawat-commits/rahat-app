import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
const RPC = "rpc.parent_child_homework";
const HANDED_IN = "rpc.parent_child_handed_in";
const OWN = { "rpc.parent_children_display": { data: [{ student_id: STUDENT, school_id: "s1", school_name: "Dev School", class_label: "4-A" }] } };
// 20:00 UTC on 4 January is 1:30 am on 5 January in India.
const NOW = new Date("2027-01-04T20:00:00Z");
const TODAY = "2027-01-05";

function row(over: Record<string, unknown> = {}) {
  return {
    homework_id: "h1",
    subject: "Hindi",
    body: "Write page 12 again.",
    due_on: "2027-01-07",
    set_by_name: "Mrs Rao",
    set_at: "2027-01-04T05:30:00+00:00",
    changed_at: null,
    not_done_at: null,
    files: [],
    ...over,
  };
}
/** Beside a piece: whether it can be handed in through Rahat, and what was. */
const beside = (over: Record<string, unknown> = {}) => ({ homework_id: "h1", can_hand_in: true, handed_in_at: null, changed_at: null, files: [], ...over });

function signedIn(responses: MockResponses = {}, userId = `p-${Math.random()}`) {
  const supabase = createMockSupabase({ user: { id: userId }, responses });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "bearer" });
  return supabase;
}

function req(): Request {
  return new Request(`http://localhost/api/parent/children/${STUDENT}/homework`);
}

function params(studentId: string) {
  return { params: Promise.resolve({ studentId }) };
}

afterEach(() => vi.useRealTimers());
beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("GET /api/parent/children/[studentId]/homework", () => {
  it("401s when signed out", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    const res = await GET(req(), params(STUDENT));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ ok: false, error: "Sign in again." });
  });

  it("hands on each piece with its subject, day, teacher and worksheets, and the day it is in India", async () => {
    signedIn({
      ...OWN,
      [RPC]: {
        data: [
          row({ files: [{ id: "f1", name: "Page 12.pdf", type: "application/pdf" }] }),
          row({ homework_id: "h2", subject: "Mathematics", body: "Sums 1 to 5.", set_by_name: "Ravi Teacher", changed_at: "2027-01-04T09:00:00+00:00" }),
        ],
      },
    });

    const res = await GET(req(), params(STUDENT));

    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await res.json()).toEqual({
      ok: true,
      homework: {
        today: TODAY,
        homework: [
          {
            homeworkId: "h1",
            subject: "Hindi",
            body: "Write page 12 again.",
            dueOn: "2027-01-07",
            setBy: "Mrs Rao",
            setAt: "2027-01-04T05:30:00+00:00",
            changedAt: null,
            notDoneAt: null,
            files: [{ fileId: "f1", name: "Page 12.pdf", type: "application/pdf" }],
            canHandIn: false,
            handedIn: null,
          },
          {
            homeworkId: "h2",
            subject: "Mathematics",
            body: "Sums 1 to 5.",
            dueOn: "2027-01-07",
            setBy: "Ravi Teacher",
            setAt: "2027-01-04T05:30:00+00:00",
            changedAt: "2027-01-04T09:00:00+00:00",
            notDoneAt: null,
            files: [],
            canHandIn: false,
            handedIn: null,
          },
        ],
      },
    });
  });

  it("hands on only the named fields, whatever the function returns", async () => {
    signedIn({
      ...OWN,
      [RPC]: { data: [row({ set_by: "st1", teaching_group_id: "g1", files: [{ id: "f1", name: "a.pdf", type: "application/pdf", storage_path: "s1/a" }] })] },
      [HANDED_IN]: { data: [beside({ handed_in_at: "2027-01-04T10:00:00+00:00", given_by: "u1", files: [{ id: "g1", file: "u1", name: "b.jpg", type: "image/jpeg", storage_path: "s1/b" }] })] },
    });

    const res = await GET(req(), params(STUDENT));
    const body = (await res.json()) as {
      homework: { homework: (Record<string, unknown> & { files: Record<string, unknown>[]; handedIn: Record<string, unknown> & { files: Record<string, unknown>[] } })[] };
    };

    const piece = body.homework.homework[0]!;
    expect(Object.keys(piece).sort()).toEqual(["body", "canHandIn", "changedAt", "dueOn", "files", "handedIn", "homeworkId", "notDoneAt", "setAt", "setBy", "subject"]);
    expect(Object.keys(piece.files[0]!).sort()).toEqual(["fileId", "name", "type"]);
    expect(Object.keys(piece.handedIn).sort()).toEqual(["at", "changedAt", "files"]);
    expect(Object.keys(piece.handedIn.files[0]!).sort()).toEqual(["fileId", "name", "type", "uploadId"]);
  });

  it("in a school on Online too, says which piece can be handed in and what was, and calls nothing missing", async () => {
    signedIn({
      ...OWN,
      [RPC]: { data: [row(), row({ homework_id: "h2", subject: "Mathematics" })] },
      [HANDED_IN]: {
        data: [
          beside({ homework_id: "h2" }),
          beside({ handed_in_at: "2027-01-06T14:00:00+00:00", changed_at: "2027-01-07T03:00:00+00:00", files: [{ id: "g1", file: "u1", name: "Page 12.jpg", type: "image/jpeg" }] }),
        ],
      },
    });

    const { homework } = (await (await GET(req(), params(STUDENT))).json()) as { homework: { homework: { homeworkId: string; canHandIn: boolean; handedIn: unknown }[] } };

    expect(homework.homework.map(({ homeworkId, canHandIn, handedIn }) => ({ homeworkId, canHandIn, handedIn }))).toEqual([
      {
        homeworkId: "h1",
        canHandIn: true,
        handedIn: { at: "2027-01-06T14:00:00+00:00", changedAt: "2027-01-07T03:00:00+00:00", files: [{ fileId: "g1", uploadId: "u1", name: "Page 12.jpg", type: "image/jpeg" }] },
      },
      { homeworkId: "h2", canHandIn: true, handedIn: null },
    ]);
  });

  it("answers 200 with nothing for the caller's own child with nothing set", async () => {
    signedIn({ ...OWN, [RPC]: { data: [] } });

    const res = await GET(req(), params(STUDENT));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, homework: { today: TODAY, homework: [] } });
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

  it("says a failed read is a failure, never an empty list, nor homework with nothing handed in", async () => {
    for (const broken of [RPC, HANDED_IN]) {
      signedIn({ ...OWN, [RPC]: { data: [row()] }, [broken]: { data: null, error: { message: "boom" } } });

      const res = await GET(req(), params(STUDENT));

      expect(res.status, broken).toBe(502);
      expect(await res.json()).toEqual({ ok: false, error: "Couldn't load right now. Try again in a moment." });
    }
  });
});
