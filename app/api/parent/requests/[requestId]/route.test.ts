import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

const { mockResolveApiSession } = vi.hoisted(() => ({ mockResolveApiSession: vi.fn() }));
vi.mock("@/lib/supabase/api-session", () => ({ resolveApiSession: mockResolveApiSession }));

import { GET, POST } from "./route";

/**
 * One of the family's conversations and the family's steps on it, with the
 * session and the database mocked. Which side may take which step is the
 * database's, proven in the tenant-isolation suite.
 */

const SCHOOL = "00000000-0000-4000-8000-000000000001";
const CHILD = "11111111-2222-4333-8444-555555555555";
const REQUEST = "00000000-0000-4000-8000-0000000000cc";
const KEY = "00000000-0000-4000-8000-0000000000aa";
const FAMILY: MockResponses = {
  "rpc.my_own_children": { data: [{ student_id: CHILD, school_id: SCHOOL, on_parent_side: true }] },
};

function signedIn(responses: MockResponses = {}, userId = `p-${Math.random()}`) {
  const supabase = createMockSupabase({ user: { id: userId }, responses });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "cookie" });
  return supabase;
}

const url = `http://localhost/api/parent/requests/${REQUEST}`;
const post = (body: unknown) => new Request(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const params = (requestId: string) => ({ params: Promise.resolve({ requestId }) });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("GET /api/parent/requests/[requestId]", () => {
  it("gives the conversation with the family's side and its messages", async () => {
    signedIn({
      ...FAMILY,
      "requests.select": {
        data: {
          id: REQUEST,
          school_id: SCHOOL,
          kind: "question",
          title: "Sports day",
          state: "open",
          asker_kind: "staff",
          asker_name: "Ritu Sharma",
          asker_staff_id: "t1",
          asker_student_id: null,
          about_student_id: CHILD,
          about_section_id: null,
          about_on: null,
          needed_by: "2026-11-12",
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
      },
      "request_recipients.select": { data: { request_id: REQUEST, kind: "family", staff_id: null, student_id: CHILD, name: "Aarav Mehta's parents", label: null, claimed_by: null, accepted_at: null, first_reply_at: null, reached_at: "2026-11-09T04:00:00Z" } },
      "request_messages.select": { data: [{ id: "m1", side: "asker", author_name: "Ritu Sharma", author_user_id: "u-ritu", body: "Can Aarav run the relay?", choice: null, drafted: false, line: null, sent_at: "2026-11-09T04:00:00Z" }] },
    });
    const res = await GET(new Request(url), params(REQUEST));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.request).toMatchObject({ id: REQUEST, side: "recipient", recipient: { kind: "family", name: "Aarav Mehta's parents" } });
    expect(body.messages).toHaveLength(1);
    expect(body.messages[0].mine).toBe(false);
    expect(body.quiet).toBeNull();
  });

  it("Ms Rao (teacher; Aarav's mother) opens another family's question to her on the staff side alone: here it answers as a made-up id does (#1942)", async () => {
    const asked = {
      id: REQUEST,
      school_id: SCHOOL,
      kind: "question",
      title: "Riya Shah's homework",
      state: "open",
      asker_kind: "family",
      asker_name: "Sanjay Shah",
      asker_staff_id: null,
      asker_student_id: "11111111-2222-4333-8444-666666666666",
      about_student_id: "11111111-2222-4333-8444-666666666666",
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
    };
    signedIn({
      ...FAMILY,
      "requests.select": { data: asked },
      "request_recipients.select": { data: { request_id: REQUEST, kind: "staff", staff_id: "t1", student_id: null, name: "Ms Rao", label: null, claimed_by: null, accepted_at: null, first_reply_at: null, reached_at: "2026-11-09T04:00:00Z" } },
      "request_messages.select": { data: [] },
    });
    const theirs = await GET(new Request(url), params(REQUEST));
    expect(theirs.status).toBe(404);
    signedIn({ ...FAMILY, "requests.select": { data: null } });
    expect(await theirs.json()).toEqual(await (await GET(new Request(url), params(REQUEST))).json());
  });

  it("says which messages this parent wrote, and just after sending inside quiet hours, when the teacher will most likely see it", async () => {
    // Sent at 22:30 in India, read a minute later.
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-11-10T17:01:00Z") });
    try {
      signedIn({
        ...FAMILY,
        "requests.select": {
          data: {
            id: REQUEST,
            school_id: SCHOOL,
            kind: "question",
            title: "Homework",
            state: "open",
            asker_kind: "family",
            asker_name: "Sunita Mehta",
            asker_staff_id: null,
            asker_student_id: CHILD,
            about_student_id: CHILD,
            about_section_id: null,
            about_on: null,
            needed_by: null,
            sent_at: "2026-11-10T17:00:00Z",
            sent_on: "2026-11-10",
            last_message_at: "2026-11-10T17:00:00Z",
            last_message_side: "asker",
            expires_on: "2026-11-17",
            closed_at: null,
            closed_side: null,
            decline_reason: null,
            decline_words: null,
          },
        },
        "request_recipients.select": { data: { request_id: REQUEST, kind: "staff", staff_id: "t1", student_id: null, name: "Ritu Sharma", label: "Class teacher of 3-A", claimed_by: null, accepted_at: null, first_reply_at: null, reached_at: "2026-11-10T17:00:00Z" } },
        "request_messages.select": { data: [{ id: "m1", side: "asker", author_name: "Sunita Mehta", author_user_id: "u-sunita", body: "What was the homework?", choice: null, drafted: false, line: null, sent_at: "2026-11-10T17:00:00Z" }] },
      }, "u-sunita");
      const sent = await (await GET(new Request(`${url}?sent=1`), params(REQUEST))).json();
      expect(sent.messages[0].mine).toBe(true);
      expect(sent.quiet).toBe("It's after 9 pm, so Ritu Sharma will most likely see this after 6 am tomorrow. It's sent.");
      // Without ?sent=1 the page is not just after sending.
      expect((await (await GET(new Request(url), params(REQUEST))).json()).quiet).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("answers a conversation that isn't the family's, and a malformed id, with the same 404", async () => {
    signedIn({ ...FAMILY, "requests.select": { data: null } });
    const res = await GET(new Request(url), params(REQUEST));
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ ok: false, error: "That conversation isn't yours." });
    expect((await GET(new Request(url), params("nope"))).status).toBe(404);
  });
});

describe("POST /api/parent/requests/[requestId]", () => {
  it("writes a reply with the screen's key, and a button's code when one was pressed", async () => {
    const supabase = signedIn({ "rpc.reply_to_request": { data: "m2" } });
    expect((await POST(post({ action: "reply", messageKey: KEY, body: " Yes, he can. ", choice: "yes" }), params(REQUEST))).status).toBe(200);
    expect(supabase.callsFor("rpc.reply_to_request")[0]?.args[0]).toEqual({ p_request_id: REQUEST, p_message_key: KEY, p_body: "Yes, he can.", p_choice: "yes" });
  });

  it("closes, takes back and takes on with the conversation's id alone", async () => {
    const supabase = signedIn();
    for (const [action, fn] of [
      ["done", "mark_request_done"],
      ["withdraw", "withdraw_request"],
      ["accept", "accept_request"],
    ]) {
      expect((await POST(post({ action }), params(REQUEST))).status, action).toBe(200);
      expect(supabase.callsFor(`rpc.${fn}`)[0]?.args[0]).toEqual({ p_request_id: REQUEST });
    }
  });

  it("declines with a reason, and words for Other", async () => {
    const supabase = signedIn();
    expect((await POST(post({ action: "decline", reason: "other", words: "We're travelling that week." }), params(REQUEST))).status).toBe(200);
    expect(supabase.callsFor("rpc.decline_request")[0]?.args[0]).toEqual({ p_request_id: REQUEST, p_reason: "other", p_words: "We're travelling that week." });
    expect((await POST(post({ action: "decline", reason: "other" }), params(REQUEST))).status).toBe(400);
  });

  it("checks the step and the words before asking the database", async () => {
    const supabase = signedIn();
    expect((await POST(post({ action: "delete" }), params(REQUEST))).status).toBe(400);
    expect((await POST(post({ action: "reply", messageKey: KEY, body: "" }), params(REQUEST))).status).toBe(400);
    expect((await POST(post({ action: "reply", messageKey: "x", body: "Hi" }), params(REQUEST))).status).toBe(400);
    expect((await POST(post({ action: "reply", messageKey: KEY, body: "Hi", choice: "Yes!" }), params(REQUEST))).status).toBe(400);
    expect((await POST(post({ action: "done" }), params("nope"))).status).toBe(404);
    expect(supabase.calls).toEqual([]);
  });

  it("answers a conversation that isn't the family's with the 404, and a closed one in words", async () => {
    signedIn({ "rpc.mark_request_done": { data: null, error: { code: "42501", hint: "request_not_yours" } } });
    expect((await POST(post({ action: "done" }), params(REQUEST))).status).toBe(404);
    signedIn({ "rpc.reply_to_request": { data: null, error: { code: "23514", hint: "request_closed" } } });
    const closed = await POST(post({ action: "reply", messageKey: KEY, body: "Thanks" }), params(REQUEST));
    expect(closed.status).toBe(409);
    expect(await closed.json()).toEqual({ ok: false, error: "This conversation has closed." });
    signedIn({ "rpc.mark_request_done": { data: null, error: { code: "XX000", message: "boom" } } });
    expect((await POST(post({ action: "done" }), params(REQUEST))).status).toBe(502);
  });
});
