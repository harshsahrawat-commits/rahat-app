import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

const { mockResolveApiSession, mockCountNotWhatAsked } = vi.hoisted(() => ({ mockResolveApiSession: vi.fn(), mockCountNotWhatAsked: vi.fn() }));
vi.mock("@/lib/supabase/api-session", () => ({ resolveApiSession: mockResolveApiSession }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ admin: true }) }));
vi.mock("@/lib/requests/standing-reads", () => ({ countNotWhatAsked: mockCountNotWhatAsked }));

import { GET, POST } from "./route";

/**
 * The family's conversations and a parent writing to the school, with the
 * session and the database mocked: whose children, what is checked first,
 * what send_request() is asked, and the refusals in words. Who may write to
 * whom and who reads what are proven in the tenant-isolation suite.
 */

const SCHOOL = "00000000-0000-4000-8000-000000000001";
const CHILD = "11111111-2222-4333-8444-555555555555";
const TEACHER = "00000000-0000-4000-8000-0000000000b1";
const KEY = "00000000-0000-4000-8000-0000000000aa";
const REQUEST = "00000000-0000-4000-8000-0000000000cc";

const FAMILY: MockResponses = {
  "rpc.my_own_children": { data: [{ student_id: CHILD, school_id: SCHOOL, on_parent_side: true }] },
};

/** The family's one open conversation, sent to Aarav's Class teacher. */
const LIST: MockResponses = {
  ...FAMILY,
  // The list reads the open conversations first, then the rest (#949): this one is open.
  "requests.select": (chain) => ({
    data: !chain.some((c) => c.method === "eq" && c.args[0] === "state") ? [] : [
      {
        id: REQUEST,
        school_id: SCHOOL,
        kind: "question",
        title: "Homework",
        state: "open",
        asker_kind: "family",
        asker_name: "Priya Mehta",
        asker_staff_id: null,
        asker_student_id: CHILD,
        about_student_id: CHILD,
        about_section_id: null,
        about_on: null,
        needed_by: null,
        sent_at: "2026-11-09T04:00:00Z",
        sent_on: "2026-11-09",
        last_message_at: "2026-11-09T04:00:00Z",
        last_message_side: "asker",
        expires_on: "2026-11-16",
        closed_at: null,
        closed_side: null,
        decline_reason: null,
        decline_words: null,
      },
    ],
  }),
  "request_recipients.select": { data: [{ request_id: REQUEST, kind: "staff", staff_id: TEACHER, student_id: null, name: "Ritu Sharma", label: "Class teacher of 3-A", claimed_by: null, accepted_at: null, first_reply_at: null, reached_at: "2026-11-09T04:00:00Z" }] },
};

function signedIn(responses: MockResponses = {}, userId = `p-${Math.random()}`) {
  const supabase = createMockSupabase({ user: { id: userId }, responses });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "cookie" });
  return supabase;
}

const post = (body: unknown) =>
  new Request("http://localhost/api/parent/requests", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const get = () => new Request("http://localhost/api/parent/requests");
const message = { requestKey: KEY, childId: CHILD, toKind: "staff", toStaffId: TEACHER, title: "Homework", body: "Aarav missed the maths homework. What was it?" };

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("GET /api/parent/requests", () => {
  it("401s when signed out", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    expect((await GET(get())).status).toBe(401);
  });

  it("reads the family's conversations at their children's schools, the family's side on each", async () => {
    const supabase = signedIn(LIST);
    const res = await GET(get());
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    const body = await res.json();
    expect(body.requests.map((r: { id: string; side: string; recipient: { name: string } }) => [r.id, r.side, r.recipient.name])).toEqual([[REQUEST, "asker", "Ritu Sharma"]]);
    expect(supabase.callsFor("requests")).toContainEqual(expect.objectContaining({ method: "in", args: ["school_id", [SCHOOL]] }));
  });

  it("answers an empty list for a parent with no children on Rahat, without reading requests", async () => {
    const supabase = signedIn({ "rpc.my_own_children": { data: [] } });
    expect((await (await GET(get())).json()).requests).toEqual([]);
    expect(supabase.callsFor("requests")).toEqual([]);
  });

  it("Aarav's record was taken back as entered in error: what his mother wrote about him stays hers in the list, and she can't write a new message about him (#1593)", async () => {
    const offRecord = { "rpc.my_own_children": { data: [{ student_id: CHILD, school_id: SCHOOL, on_parent_side: false }] } };
    signedIn({ ...LIST, ...offRecord });
    expect((await (await GET(get())).json()).requests.map((r: { id: string; side: string }) => [r.id, r.side])).toEqual([[REQUEST, "asker"]]);
    const supabase = signedIn(offRecord);
    expect((await POST(post(message))).status).toBe(404);
    expect(supabase.callsFor("rpc.send_request")).toEqual([]);
  });

  it("Ms Rao (teacher; Aarav's mother) finds only her family's conversations here, never one she holds as a teacher (#1942)", async () => {
    const SANJAY = "00000000-0000-4000-8000-0000000000d1";
    const OFFICE_ASKED = "00000000-0000-4000-8000-0000000000d2";
    const COLLEAGUE = "00000000-0000-4000-8000-0000000000d3";
    const RIYA = "11111111-2222-4333-8444-666666666666";
    const row = (id: string, over: Record<string, unknown>) => ({
      id,
      school_id: SCHOOL,
      kind: "question",
      title: "Homework",
      state: "open",
      asker_kind: "staff",
      asker_name: "Meena Das",
      asker_staff_id: "s-das",
      asker_student_id: null,
      about_student_id: CHILD,
      about_section_id: null,
      about_on: null,
      needed_by: null,
      sent_at: "2026-11-09T04:00:00Z",
      sent_on: "2026-11-09",
      last_message_at: "2026-11-09T04:00:00Z",
      last_message_side: "asker",
      expires_on: "2026-11-16",
      closed_at: null,
      closed_side: null,
      decline_reason: null,
      decline_words: null,
      ...over,
    });
    const to = (id: string, over: Record<string, unknown>) => ({ request_id: id, kind: "staff", staff_id: TEACHER, student_id: null, name: "Ms Rao", label: null, claimed_by: null, accepted_at: null, first_reply_at: null, reached_at: "2026-11-09T04:00:00Z", ...over });
    const rows = [
      // Sanjay Shah asked her, as a teacher, about his daughter Riya.
      row(SANJAY, { asker_kind: "family", asker_name: "Sanjay Shah", asker_staff_id: null, asker_student_id: RIYA, about_student_id: RIYA }),
      // The office asked Aarav's family about the relay.
      row(OFFICE_ASKED, { title: "Sports day" }),
      // A colleague asked her, as a teacher, about Aarav.
      row(COLLEAGUE, { title: "Aarav's marks" }),
    ];
    const supabase = signedIn({
      ...FAMILY,
      "requests.select": (chain) => ({ data: chain.some((c) => c.method === "eq" && c.args[0] === "state") ? rows : [] }),
      "request_recipients.select": { data: [to(SANJAY, {}), to(OFFICE_ASKED, { kind: "family", staff_id: null, student_id: CHILD, name: "Aarav Mehta's parents" }), to(COLLEAGUE, {})] },
    });
    const body = await (await GET(get())).json();
    expect(body.requests.map((r: { id: string; side: string }) => [r.id, r.side])).toEqual([[OFFICE_ASKED, "recipient"]]);
    // Asked of the database too, so the school's own closed ones never push the family's out of the newest 200.
    expect(supabase.callsFor("requests").filter((c) => c.method === "in" && c.args[0] === "about_student_id").map((c) => c.args[1])).toEqual([[CHILD], [CHILD]]);
  });

  it("502s on a failed read, never an empty list", async () => {
    signedIn({ ...FAMILY, "requests.select": { data: null, error: { message: "down" } } });
    expect((await GET(get())).status).toBe(502);
  });
});

describe("POST /api/parent/requests", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("sends a question about the child, at the child's school, with the form's key", async () => {
    // 11:00 in India: outside the quiet hours, so no line.
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-11-10T05:30:00Z") });
    const supabase = signedIn({ ...FAMILY, "rpc.send_request": { data: [{ request_id: REQUEST, recipient_name: "Ritu Sharma", recipient_label: "Class teacher of 3-A" }] } });
    const res = await POST(post(message));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, id: REQUEST, recipientName: "Ritu Sharma", recipientLabel: "Class teacher of 3-A", quiet: null });
    expect(supabase.callsFor("rpc.send_request")[0]?.args[0]).toEqual({
      p_school_id: SCHOOL,
      p_request_key: KEY,
      p_side: "parent",
      p_to_kind: "staff",
      p_to_staff_id: TEACHER,
      p_kind: "question",
      p_title: "Homework",
      p_body: "Aarav missed the maths homework. What was it?",
      p_about_student_id: CHILD,
    });
  });

  it("tells a parent who writes at 8:30 pm to a school whose quiet hours are 8 pm to 7 am that the teacher will most likely see it after 7 am (#707)", async () => {
    // 20:30 in India.
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-11-10T15:00:00Z") });
    const supabase = signedIn({
      ...FAMILY,
      "rpc.send_request": { data: [{ request_id: REQUEST, recipient_name: "Ritu Sharma", recipient_label: "Class teacher of 3-A" }] },
      "rpc.family_quiet_hours": { data: { from: "20:00", to: "07:00" } },
    });
    const body = await (await POST(post(message))).json();
    expect(body.quiet).toBe("It's after 8 pm, so Ritu Sharma will most likely see this after 7 am tomorrow. It's sent.");
    expect(supabase.callsFor("rpc.family_quiet_hours")[0]?.args[0]).toEqual({ p_school_id: SCHOOL });
  });

  it("keeps Rahat's 9 pm to 6 am for a school that never changed its quiet hours", async () => {
    // 22:30 in India.
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-11-10T17:00:00Z") });
    signedIn({
      ...FAMILY,
      "rpc.send_request": { data: [{ request_id: REQUEST, recipient_name: "Ritu Sharma", recipient_label: "Class teacher of 3-A" }] },
      "rpc.family_quiet_hours": { data: null },
    });
    const body = await (await POST(post(message))).json();
    expect(body.quiet).toBe("It's after 9 pm, so Ritu Sharma will most likely see this after 6 am tomorrow. It's sent.");
  });

  it("still sends, with no line, when the school's quiet hours can't be read", async () => {
    // 22:30 in India.
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-11-10T17:00:00Z") });
    signedIn({
      ...FAMILY,
      "rpc.send_request": { data: [{ request_id: REQUEST, recipient_name: "Ritu Sharma", recipient_label: "Class teacher of 3-A" }] },
      "rpc.family_quiet_hours": { data: null, error: { message: "down" } },
    });
    const res = await POST(post(message));
    expect(res.status).toBe(200);
    expect((await res.json()).quiet).toBeNull();
  });

  it("writes to the office with no member of staff named", async () => {
    const supabase = signedIn({ ...FAMILY, "rpc.send_request": { data: [{ request_id: REQUEST, recipient_name: "The office", recipient_label: null }] } });
    expect((await POST(post({ ...message, toKind: "office", toStaffId: undefined }))).status).toBe(200);
    expect(supabase.callsFor("rpc.send_request")[0]?.args[0]).toMatchObject({ p_to_kind: "office", p_to_staff_id: null });
  });

  it("checks the words, the key and the child before asking the database", async () => {
    const supabase = signedIn(FAMILY);
    const empty = await POST(post({ ...message, body: "  " }));
    expect(empty.status).toBe(400);
    expect(await empty.json()).toEqual({ ok: false, error: "Write your message first.", field: "body" });
    expect((await POST(post({ ...message, toKind: "family", toStaffId: undefined }))).status).toBe(400);
    expect((await POST(post({ ...message, requestKey: "x" }))).status).toBe(400);
    const notMine = await POST(post({ ...message, childId: "99999999-2222-4333-8444-555555555555" }));
    expect(notMine.status).toBe(404);
    expect(supabase.callsFor("rpc.send_request")).toEqual([]);
  });

  it("counts a message sent from \"Not what you asked?\" on the teacher's kept answer, once, and sends it even if the count fails", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-11-10T05:30:00Z") });
    const KEPT = "00000000-0000-4000-8000-0000000000d1";
    const SENT = { "rpc.send_request": { data: [{ request_id: REQUEST, recipient_name: "Ritu Sharma", recipient_label: "Class teacher of 3-A" }] } };
    mockCountNotWhatAsked.mockResolvedValue(true);
    const supabase = signedIn({ ...FAMILY, ...SENT, "requests.select": { data: { sent_at: "2026-11-10T05:29:58Z" } } });
    expect((await POST(post({ ...message, kept: KEPT }))).status).toBe(200);
    expect(mockCountNotWhatAsked).toHaveBeenCalledWith(supabase, { admin: true }, { keptId: KEPT, schoolId: SCHOOL, childId: CHILD, toStaffId: TEACHER });

    // The same key sent again a minute later answers with the first request: not counted twice.
    mockCountNotWhatAsked.mockClear();
    signedIn({ ...FAMILY, ...SENT, "requests.select": { data: { sent_at: "2026-11-10T05:28:30Z" } } });
    expect((await POST(post({ ...message, kept: KEPT }))).status).toBe(200);
    expect(mockCountNotWhatAsked).not.toHaveBeenCalled();

    // A count that fails is logged; the parent's message is still sent.
    mockCountNotWhatAsked.mockRejectedValueOnce(new Error("down"));
    signedIn({ ...FAMILY, ...SENT, "requests.select": { data: { sent_at: "2026-11-10T05:29:58Z" } } });
    expect(await (await POST(post({ ...message, kept: KEPT }))).json()).toMatchObject({ ok: true, id: REQUEST });

    // Without a kept answer named, or with one that isn't an id, nothing is counted.
    mockCountNotWhatAsked.mockClear();
    signedIn({ ...FAMILY, ...SENT, "requests.select": { data: { sent_at: "2026-11-10T05:29:58Z" } } });
    await POST(post(message));
    await POST(post({ ...message, kept: "k1" }));
    expect(mockCountNotWhatAsked).not.toHaveBeenCalled();
  });

  it("says the database's refusals in words", async () => {
    signedIn({ ...FAMILY, "rpc.send_request": { data: null, error: { code: "42501", hint: "request_out_of_reach" } } });
    const res = await POST(post(message));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ ok: false, error: "That's not someone you can write to about this.", field: "to" });
    signedIn({ ...FAMILY, "rpc.send_request": { data: null, error: { code: "23514", hint: "request_nobody" } } });
    expect((await POST(post(message))).status).toBe(409);
    signedIn({ ...FAMILY, "rpc.send_request": { data: null, error: { code: "XX000", message: "boom" } } });
    expect((await POST(post(message))).status).toBe(502);
  });
});
