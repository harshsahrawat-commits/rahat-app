import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * A child's documents for the family, with the session mocked: a stranger's
 * child and a malformed id get the same 404, a failed read is a 502 and
 * never an empty list, and the answer never says where a file is kept. What
 * a family may see is parent_child_documents()'s, proven in the
 * tenant-isolation suite.
 */

const { mockResolveApiSession } = vi.hoisted(() => ({ mockResolveApiSession: vi.fn() }));
vi.mock("@/lib/supabase/api-session", () => ({ resolveApiSession: mockResolveApiSession }));

import { GET } from "./route";

const STUDENT = "11111111-2222-3333-4444-555555555555";
const OTHER = "99999999-8888-7777-6666-555555555555";
const RPC = "rpc.parent_child_documents";
const OWN = { "rpc.parent_children_display": { data: [{ student_id: STUDENT, school_id: "s1", school_name: "Dev School", class_label: "4-A" }] } };

const row = (over: Record<string, unknown> = {}) => ({
  id: "i1",
  kind: "certificate",
  number: "DPS/CT/2026-27/0001",
  title: "Bonafide certificate",
  issued_on: "2026-11-03",
  storage_path: "s1/issued/i1.pdf",
  shown_at: "2026-11-03T06:00:00Z",
  replaces: null,
  replaced_by: null,
  term: null,
  ...over,
});

function signedIn(responses: MockResponses = {}, userId = `p-${Math.random()}`) {
  const supabase = createMockSupabase({ user: { id: userId }, responses });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "cookie" });
  return supabase;
}

const call = (studentId = STUDENT) =>
  GET(new Request(`http://localhost/api/parent/children/${studentId}/documents`), { params: Promise.resolve({ studentId }) });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("GET /api/parent/children/[studentId]/documents", () => {
  it("401s when signed out", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    const res = await call();
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ ok: false, error: "Sign in again." });
  });

  it("lists the child's documents, a replaced copy under its correction, and never where a file is kept", async () => {
    const supabase = signedIn({
      ...OWN,
      [RPC]: {
        data: [
          row({ id: "i2", number: "DPS/CT/2026-27/0002", replaces: "DPS/CT/2026-27/0001", storage_path: "s1/issued/i2.pdf" }),
          row({ replaced_by: "DPS/CT/2026-27/0002" }),
        ],
      },
    });
    const res = await call();
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.documents.map((d: { id: string; replaces: string | null; replacedBy: string | null }) => [d.id, d.replaces, d.replacedBy])).toEqual([
      ["i2", "DPS/CT/2026-27/0001", null],
      ["i1", null, "DPS/CT/2026-27/0002"],
    ]);
    expect(JSON.stringify(body)).not.toContain("issued/");
    expect(supabase.callsFor(RPC)[0]!.args[0]).toEqual({ p_student: STUDENT });
  });

  it("adds the forms the family signed, finished copies only, with their answers and never where a file is kept", async () => {
    const supabase = signedIn({
      ...OWN,
      [RPC]: { data: [] },
      "rpc.child_signed_copies": {
        data: [
          {
            copy_id: "c2",
            issue_id: "i9",
            issue_number: "DPS/CF/2026-27/0004",
            issue_title: "Trip consent",
            notice_id: "n2",
            notice_title: "Zoo trip",
            signatures_needed: 2,
            signatures_done: 1,
            answers: ["consent"],
            completed_at: null,
            storage_path: "s1/signing/c2/a.pdf",
          },
          {
            copy_id: "c1",
            issue_id: "i8",
            issue_number: "DPS/CF/2026-27/0003",
            issue_title: "Swimming consent",
            notice_id: "n1",
            notice_title: "Swimming",
            signatures_needed: 2,
            signatures_done: 2,
            answers: ["consent", "no_consent"],
            completed_at: "2026-11-12T05:00:00Z",
            storage_path: "s1/signing/c1/b.pdf",
          },
        ],
      },
    });
    const res = await call();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.documents).toEqual([]);
    expect(body.signed).toEqual([
      { id: "c1", number: "DPS/CF/2026-27/0003", title: "Swimming consent", completedAt: "2026-11-12T05:00:00Z", answers: ["consent", "no_consent"] },
    ]);
    expect(JSON.stringify(body)).not.toContain("signing/");
    expect(supabase.callsFor("rpc.child_signed_copies")[0]!.args[0]).toEqual({ p_student: STUDENT });
  });

  it("adds a slip the family signed in ink that the school recorded, newest first beside the copies, never where its photo is kept (a80)", async () => {
    const supabase = signedIn({
      ...OWN,
      [RPC]: { data: [] },
      "rpc.child_signed_copies": {
        data: [
          {
            copy_id: "c1",
            issue_id: "i8",
            issue_number: "DPS/CF/2026-27/0003",
            issue_title: "Swimming consent",
            notice_id: "n1",
            notice_title: "Swimming",
            signatures_needed: 1,
            signatures_done: 1,
            answers: ["consent"],
            completed_at: "2026-11-12T05:00:00Z",
            storage_path: "s1/signing/c1/b.pdf",
          },
        ],
      },
      "rpc.child_forms_signed_on_paper": {
        data: [
          {
            paper_id: "p1",
            notice_id: "n2",
            notice_title: "Zoo trip",
            issue_id: "i9",
            issue_number: "DPS/CF/2026-27/0004",
            issue_title: "Trip consent",
            answer: "no_consent",
            recorded_at: "2026-11-14T05:00:00Z",
            storage_path: "s1/uploads/u/slip.jpg",
            content_type: "image/jpeg",
          },
        ],
      },
    });
    const body = await (await call()).json();
    expect(body.signed).toEqual([
      { id: "p1", number: "DPS/CF/2026-27/0004", title: "Trip consent", completedAt: "2026-11-14T05:00:00Z", answers: ["no_consent"], paper: true },
      { id: "c1", number: "DPS/CF/2026-27/0003", title: "Swimming consent", completedAt: "2026-11-12T05:00:00Z", answers: ["consent"] },
    ]);
    expect(JSON.stringify(body)).not.toContain("uploads/");
    expect(supabase.callsFor("rpc.child_forms_signed_on_paper")[0]!.args[0]).toEqual({ p_student: STUDENT });
  });

  it("shows a parent who also teaches at the school and recorded an older slip only the slip that counts, with no Mistake, as every other family sees it (a80)", async () => {
    // child_forms_signed_on_paper() gives whoever may mark a slip a mistake the older
    // slips too, as replaced, and says they may mark it; the family's page shows neither.
    const slip = {
      notice_id: "n2",
      notice_title: "Zoo trip",
      issue_id: "i9",
      issue_number: "DPS/CF/2026-27/0004",
      issue_title: "Trip consent",
      storage_path: "s1/uploads/u/slip.jpg",
      content_type: "image/jpeg",
      can_mark_mistake: true,
    };
    signedIn({
      ...OWN,
      [RPC]: { data: [] },
      "rpc.child_signed_copies": { data: [] },
      "rpc.child_forms_signed_on_paper": {
        data: [
          { ...slip, paper_id: "p2", answer: "consent", recorded_at: "2026-11-15T05:00:00Z", replaced: false },
          { ...slip, paper_id: "p1", answer: "no_consent", recorded_at: "2026-11-14T05:00:00Z", replaced: true },
        ],
      },
    });
    const body = await (await call()).json();
    expect(body.signed).toEqual([
      { id: "p2", number: "DPS/CF/2026-27/0004", title: "Trip consent", completedAt: "2026-11-15T05:00:00Z", answers: ["consent"], paper: true },
    ]);
  });

  it("answers a child who is not the caller's, and a malformed id, with the same 404", async () => {
    signedIn({ ...OWN, [RPC]: { data: [] } });
    const stranger = await call(OTHER);
    expect(stranger.status).toBe(404);
    const body = await stranger.json();
    const malformed = await call("not-a-child");
    expect(malformed.status).toBe(404);
    expect(await malformed.json()).toEqual(body);
  });

  it("is a 502, never an empty list, when a read fails", async () => {
    signedIn({ ...OWN, [RPC]: { data: null, error: { message: "down" } } });
    const res = await call();
    expect(res.status).toBe(502);
    expect((await res.json()).ok).toBe(false);
  });

  it("is a 502 when the signed forms can't be read", async () => {
    signedIn({ ...OWN, [RPC]: { data: [] }, "rpc.child_signed_copies": { data: null, error: { message: "down" } } });
    const res = await call();
    expect(res.status).toBe(502);
  });

  it("is a 502 when the forms signed on paper can't be read", async () => {
    signedIn({ ...OWN, [RPC]: { data: [] }, "rpc.child_signed_copies": { data: [] }, "rpc.child_forms_signed_on_paper": { data: null, error: { message: "down" } } });
    const res = await call();
    expect(res.status).toBe(502);
  });
});
