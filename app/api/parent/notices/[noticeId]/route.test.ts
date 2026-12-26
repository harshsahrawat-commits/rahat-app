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
const OTHER = "dddddddd-0000-4000-8000-000000000002";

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
    due_on: "2026-10-31",
    lead_days: 2,
    level: "waiting",
    asks_reply: false,
    replies_close_on: null,
    withdrawn_at: null,
    done_at: null,
    reply_text: null,
    replied_at: null,
    reminded_at: null,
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

const req = (id = NOTICE) => new Request(`http://localhost/api/parent/notices/${id}`);
const params = (noticeId: string) => ({ params: Promise.resolve({ noticeId }) });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("GET /api/parent/notices/[noticeId]", () => {
  it("401s when signed out", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    const res = await GET(req(), params(NOTICE));
    expect(res.status).toBe(401);
  });

  it("gives the notice once for the family, with every child it reached", async () => {
    signedIn({ ...NAMES, "rpc.parent_notices": { data: [row(), row({ student_id: ARJUN }), row({ notice_id: OTHER, title: "Other" })] } });
    const res = await GET(req(), params(NOTICE));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await res.json()).toEqual({
      ok: true,
      notice: {
        id: NOTICE,
        schoolId: SCHOOL,
        title: "Sports day on Saturday",
        body: "Sports uniform.",
        senderName: "Priya Principal",
        audienceLabel: "Parents of the whole school",
        sentAt: "2026-10-28T04:30:00Z",
        dueOn: "2026-10-31",
        leadDays: 2,
        level: "waiting",
        withdrawnAt: null,
        withdrawnByName: null,
        // Closed by its sender after its deadline (should-have a46): not this one.
        closedAt: null,
        closedByName: null,
        children: [
          { id: ARJUN, name: "Arjun Sharma" },
          { id: RIYA, name: "Riya Sharma" },
        ],
        doneAt: null,
        asksReply: false,
        repliesCloseOn: null,
        reply: null,
        remindedAt: null,
      },
      carries: [],
      photo: false,
      files: [],
    });
  });

  it("lists the zoo trip's form and photo Mrs Rao added, in her order, never which upload or where it is kept (Harsh, 22 December 2026)", async () => {
    const files = [
      { id: "eeeeeeee-0000-4000-8000-0000000000f1", name: "Zoo trip form.pdf" },
      { id: "eeeeeeee-0000-4000-8000-0000000000f2", name: "Zoo map.jpg" },
    ];
    const supabase = signedIn({ ...NAMES, "rpc.parent_notices": { data: [row()] }, "notice_added_files.select": { data: files } });
    expect((await (await GET(req(), params(NOTICE))).json()).files).toEqual(files);
    expect(supabase.callsFor("notice_added_files").find((c) => c.method === "select")!.args[0]).toBe("id, name");
  });

  it("a withdrawn notice lists no files, and a failed read of them is a 502, never a notice that seems to have none", async () => {
    const files = { data: [{ id: "eeeeeeee-0000-4000-8000-0000000000f1", name: "Zoo trip form.pdf" }] };
    signedIn({ ...NAMES, "rpc.parent_notices": { data: [row({ withdrawn_at: "2026-10-28T06:00:00Z" })] }, "notice_added_files.select": files });
    expect((await (await GET(req(), params(NOTICE))).json()).files).toEqual([]);
    signedIn({ ...NAMES, "rpc.parent_notices": { data: [row()] }, "notice_added_files.select": { error: { message: "timeout" } } });
    expect((await GET(req(), params(NOTICE))).status).toBe(502);
  });

  it("says what the notice asks of the family for each child, and never where a file is kept", async () => {
    const supabase = signedIn({
      "rpc.my_signature_image": { data: [{ file_id: "eeeeeeee-0000-4000-8000-0000000000f9", storage_path: "SECRET-PATH/sig.png", saved_at: "2026-11-01T00:00:00Z" }] },
      ...NAMES,
      "rpc.parent_notices": { data: [row()] },
      "rpc.family_notice_items": {
        data: [
          {
            notice_id: NOTICE,
            school_id: SCHOOL,
            student_id: RIYA,
            title: "Sports day on Saturday",
            due_on: "2026-10-31",
            withdrawn: false,
            issue_id: "eeeeeeee-0000-4000-8000-0000000000f1",
            issue_number: "DEV/CR/2026-27/0007",
            issue_title: "Sports day consent",
            issue_path: "SECRET-PATH/form.pdf",
            families_sign: 1,
            copy_id: null,
            signatures_done: 0,
            copy_path: null,
            copy_completed_at: null,
            asks_file: null,
            file_given_at: null,
            done_at: null,
            // No slip signed on paper recorded (a80, migration 20261223060000).
            paper_at: null,
            paper_answer: null,
          },
        ],
      },
    });
    const res = await GET(req(), params(NOTICE));
    const body = await res.json();
    expect(body.carries).toEqual([
      {
        studentId: RIYA,
        document: { issueId: "eeeeeeee-0000-4000-8000-0000000000f1", number: "DEV/CR/2026-27/0007", title: "Sports day consent" },
        sign: { needed: 1, done: 0, copyId: null, completedAt: null, paper: null },
        asksFile: null,
        fileGivenAt: null,
      },
    ]);
    expect(JSON.stringify(body)).not.toContain("SECRET-PATH");
    // A form still to sign: whether the parent keeps a signature photo at the school, so the card can offer it.
    expect(body.photo).toBe(true);
    expect(supabase.callsFor("rpc.my_signature_image")[0]!.args[0]).toEqual({ p_school_id: SCHOOL });
  });

  it("offers no photo when the parent keeps none, or the read of it fails, and asks nothing when there is no form to sign", async () => {
    const items = (over: Record<string, unknown> = {}) => ({
      data: [
        {
          notice_id: NOTICE, school_id: SCHOOL, student_id: RIYA, title: "Sports day on Saturday", due_on: "2026-10-31", withdrawn: false,
          issue_id: null, issue_number: null, issue_title: null, issue_path: null, families_sign: 1, copy_id: null, signatures_done: 0,
          copy_path: null, copy_completed_at: null, asks_file: null, file_given_at: null, done_at: null, ...over,
        },
      ],
    });
    signedIn({ ...NAMES, "rpc.parent_notices": { data: [row()] }, "rpc.family_notice_items": items(), "rpc.my_signature_image": { data: [] } });
    expect((await (await GET(req(), params(NOTICE))).json()).photo).toBe(false);
    signedIn({ ...NAMES, "rpc.parent_notices": { data: [row()] }, "rpc.family_notice_items": items(), "rpc.my_signature_image": { error: { code: "XX000", message: "down" } } });
    const failed = await GET(req(), params(NOTICE));
    expect(failed.status).toBe(200);
    expect((await failed.json()).photo).toBe(false);
    const asked = signedIn({ ...NAMES, "rpc.parent_notices": { data: [row()] }, "rpc.family_notice_items": items({ families_sign: null, asks_file: "A photo" }) });
    expect((await (await GET(req(), params(NOTICE))).json()).photo).toBe(false);
    expect(asked.callsFor("rpc.my_signature_image")).toHaveLength(0);
  });

  it("answers a stranger's notice, a made-up id and a malformed one with the same 404", async () => {
    for (const id of [OTHER, "not-an-id"]) {
      signedIn({ ...NAMES, "rpc.parent_notices": { data: [row()].filter(() => id !== OTHER) } });
      const res = await GET(req(id), params(id));
      expect(res.status, id).toBe(404);
      expect(await res.json()).toEqual({ ok: false, error: "That notice wasn't sent to your family." });
    }
  });

  it("never hands on the text of a withdrawn notice", async () => {
    signedIn({ ...NAMES, "rpc.parent_notices": { data: [row({ withdrawn_at: "2026-10-29T05:00:00Z", body: "SECRET-TEXT" })] } });
    const text = await (await GET(req(), params(NOTICE))).text();
    expect(text).not.toContain("SECRET-TEXT");
  });

  it("is a 502 when a read fails", async () => {
    for (const broken of ["rpc.parent_notices", "rpc.family_notice_items", "students.select"]) {
      signedIn({ ...NAMES, "rpc.parent_notices": { data: [row()] }, [broken]: { error: { message: "boom" } } });
      const res = await GET(req(), params(NOTICE));
      expect(res.status, broken).toBe(502);
    }
  });
});
