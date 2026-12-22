import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

const { mockResolveApiSession } = vi.hoisted(() => ({
  mockResolveApiSession: vi.fn(),
}));
vi.mock("@/lib/supabase/api-session", () => ({
  resolveApiSession: mockResolveApiSession,
}));

import { GET } from "./route";

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const RIYA = "11111111-2222-3333-4444-555555555555";
const ARJUN = "99999999-8888-7777-6666-555555555555";
const NOTICE = "dddddddd-0000-4000-8000-000000000001";
const OLDER = "dddddddd-0000-4000-8000-000000000002";

function row(over: Record<string, unknown> = {}) {
  return {
    notice_id: NOTICE,
    school_id: SCHOOL,
    student_id: RIYA,
    audience_label: "Parents of the whole school",
    sender_name: "Priya Principal",
    title: "Sports day on Saturday",
    body: "Sports uniform.",
    sent_at: "2026-10-28T04:30:00Z",
    due_on: null,
    lead_days: null,
    level: "waiting",
    asks_reply: false,
    replies_close_on: null,
    withdrawn_at: null,
    done_at: null,
    reply_text: null,
    replied_at: null,
    ...over,
  };
}

const NAMES: MockResponses = {
  "students.select": {
    data: [
      { id: ARJUN, full_name: "Arjun Sharma" },
      { id: RIYA, full_name: "Riya Sharma" },
    ],
  },
};

function signedIn(responses: MockResponses = {}, userId = `p-${Math.random()}`) {
  const supabase = createMockSupabase({ user: { id: userId }, responses });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "cookie" });
  return supabase;
}

const req = () => new Request("http://localhost/api/parent/notices");

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("GET /api/parent/notices", () => {
  it("401s when signed out", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    const res = await GET(req());
    expect(res.status).toBe(401);
  });

  it("gives the family's notices newest first, one each for every child it reached", async () => {
    signedIn({
      ...NAMES,
      "rpc.parent_notices": {
        data: [
          row(),
          row({ student_id: ARJUN }),
          row({ notice_id: OLDER, title: "PTM on Saturday", sent_at: "2026-09-02T04:30:00Z", level: "information" }),
        ],
      },
    });
    const res = await GET(req());
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    const body = (await res.json()) as { ok: boolean; notices: { id: string; title: string; children: { name: string }[] }[] };
    expect(body.ok).toBe(true);
    expect(body.notices.map((n) => [n.id, n.title, n.children.map((c) => c.name)])).toEqual([
      [NOTICE, "Sports day on Saturday", ["Arjun Sharma", "Riya Sharma"]],
      [OLDER, "PTM on Saturday", ["Riya Sharma"]],
    ]);
  });

  it("marks one with no deadline that this parent cleared from their own list, asking only about those, and never one with a deadline (Harsh, 22 December 2026)", async () => {
    const supabase = signedIn({
      ...NAMES,
      "rpc.parent_notices": { data: [row(), row({ notice_id: OLDER, title: "Bring colours", due_on: "2026-10-30", sent_at: "2026-10-27T04:30:00Z" })] },
      "cleared_items.select": { data: [{ item_key: `notice:${NOTICE}` }] },
    });
    const body = (await (await GET(req())).json()) as { notices: { title: string; cleared?: boolean }[] };
    expect(body.notices.map((n) => [n.title, n.cleared])).toEqual([
      ["Sports day on Saturday", true],
      ["Bring colours", undefined],
    ]);
    expect(supabase.callsFor("cleared_items")).toContainEqual(expect.objectContaining({ method: "in", args: ["item_key", [`notice:${NOTICE}`]] }));
  });

  it("keeps a withdrawn notice's title and leaves out its text", async () => {
    signedIn({ ...NAMES, "rpc.parent_notices": { data: [row({ withdrawn_at: "2026-10-29T04:30:00Z" })] } });
    const body = (await (await GET(req())).json()) as { notices: { title: string; body: string | null; withdrawnAt: string | null }[] };
    expect(body.notices).toEqual([expect.objectContaining({ title: "Sports day on Saturday", body: null, withdrawnAt: "2026-10-29T04:30:00Z" })]);
  });

  it("answers an empty list, without reading names, when the school sent the family nothing", async () => {
    const supabase = signedIn({ ...NAMES, "rpc.parent_notices": { data: [] } });
    expect(await (await GET(req())).json()).toEqual({ ok: true, notices: [] });
    expect(supabase.callsFor("students")).toHaveLength(0);
  });

  it("reads the children's names only for the children the notices reached", async () => {
    const supabase = signedIn({ ...NAMES, "rpc.parent_notices": { data: [row()] } });
    await GET(req());
    expect(supabase.callsFor("students")).toContainEqual(expect.objectContaining({ method: "in", args: ["id", [RIYA]] }));
  });

  it("502s rather than answering an empty list when a read fails", async () => {
    signedIn({ "rpc.parent_notices": { error: { message: "boom" } } });
    let res = await GET(req());
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ ok: false, error: "Couldn't load right now. Try again in a moment." });

    signedIn({ "rpc.parent_notices": { data: [row()] }, "students.select": { error: { message: "boom" } } });
    res = await GET(req());
    expect(res.status).toBe(502);

    signedIn({ ...NAMES, "rpc.parent_notices": { data: [row()] }, "cleared_items.select": { error: { message: "boom" } } });
    res = await GET(req());
    expect(res.status).toBe(502);
  });
});
