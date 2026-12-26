import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

const { mockResolveApiSession } = vi.hoisted(() => ({ mockResolveApiSession: vi.fn() }));
vi.mock("@/lib/supabase/api-session", () => ({ resolveApiSession: mockResolveApiSession }));

import { POST } from "./route";

/**
 * A parent telling the school about an absence (R7), with the session and the
 * database mocked: what is checked first and in what order, what
 * send_request() is asked, that a reason closes at once and a correction
 * does not, and the refusals in words. Who may write to whom is proven in
 * the tenant-isolation suite.
 */

const SCHOOL = "00000000-0000-4000-8000-000000000001";
const CHILD = "11111111-2222-4333-8444-555555555555";
const TEACHER = "00000000-0000-4000-8000-0000000000b1";
const KEY = "00000000-0000-4000-8000-0000000000aa";
const REQUEST = "00000000-0000-4000-8000-0000000000cc";
// Tuesday 10 November 2026, 11 am in India: outside the quiet hours.
const NOW = new Date("2026-11-10T05:30:00Z");
const TODAY = "2026-11-10";

const CLASS_TEACHER = { kind: "staff", staff_id: TEACHER, student_id: null, name: "Ritu Sharma", label: "Class teacher of 3-A", via: "class_teacher", sort_order: 1 };
const OFFICE = { kind: "office", staff_id: null, student_id: null, name: "The office", label: null, via: "office", sort_order: 3 };

const responses = (over: MockResponses = {}): MockResponses => ({
  "rpc.my_own_children": { data: [{ student_id: CHILD, school_id: SCHOOL, on_parent_side: true }] },
  "students.select": { data: [{ id: CHILD, school_id: SCHOOL, full_name: "Aarav Mehta" }] },
  "rpc.parent_child_attendance": { data: [{ day: TODAY, status: "absent" }, { day: "2026-11-04", status: "absent" }, { day: "2026-11-09", status: "present" }] },
  "requests.select": { data: [] },
  "rpc.request_people": { data: [CLASS_TEACHER, OFFICE] },
  "rpc.send_request": { data: [{ request_id: REQUEST, recipient_name: "Ritu Sharma", recipient_label: "Class teacher of 3-A" }] },
  ...over,
});

function signedIn(over: MockResponses = {}) {
  const userId = `p-${Math.random()}`;
  const supabase = createMockSupabase({ user: { id: userId }, responses: responses(over) });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "cookie" });
  return supabase;
}

const post = (body: unknown) =>
  new Request("http://localhost/api/parent/requests/absence", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const reason = { requestKey: KEY, childId: CHILD, day: TODAY, answer: "unwell" };

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
});

describe("POST /api/parent/requests/absence", () => {
  it("401s when signed out", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    expect((await POST(post(reason))).status).toBe(401);
  });

  it("tells the Class teacher a reason about the day, and closes it at once", async () => {
    const supabase = signedIn();
    const res = await POST(post(reason));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await res.json()).toEqual({ ok: true, id: REQUEST, recipientName: "Ritu Sharma", quiet: null });
    expect(supabase.callsFor("rpc.send_request")[0]?.args[0]).toEqual({
      p_school_id: SCHOOL,
      p_request_key: KEY,
      p_side: "parent",
      p_to_kind: "staff",
      p_to_staff_id: TEACHER,
      p_kind: "question",
      p_title: "Aarav was unwell on 10 November",
      p_body: "Unwell.",
      p_about_student_id: CHILD,
      p_about_on: TODAY,
    });
    expect(supabase.callsFor("rpc.mark_request_done").map((c) => c.args[0])).toEqual([{ p_request_id: REQUEST }]);
    expect(supabase.callsFor("rpc.request_people")[0]?.args[0]).toEqual({ s: SCHOOL, p_side: "parent", p_student: CHILD });
  });

  it("takes no note about a child whose record was taken back as entered in error (#1593)", async () => {
    const supabase = signedIn({ "rpc.my_own_children": { data: [{ student_id: CHILD, school_id: SCHOOL, on_parent_side: false }] } });
    expect((await POST(post(reason))).status).toBe(404);
    expect(supabase.callsFor("rpc.send_request")).toEqual([]);
  });

  it("sends Other in the parent's words, and needs them", async () => {
    const supabase = signedIn();
    expect((await POST(post({ ...reason, answer: "other", words: "  A wedding in Jaipur " }))).status).toBe(200);
    expect(supabase.callsFor("rpc.send_request")[0]?.args[0]).toMatchObject({ p_title: "Aarav was absent on 10 November", p_body: "A wedding in Jaipur" });
    const empty = await POST(post({ ...reason, answer: "other", words: " " }));
    expect(empty.status).toBe(400);
    expect(await empty.json()).toEqual({ ok: false, error: "Say why, in up to 500 characters.", field: "words" });
  });

  it("asks the Class teacher to check the register for a correction, needed by the day's last open day, and leaves it open", async () => {
    const supabase = signedIn();
    expect((await POST(post({ ...reason, day: "2026-11-04", answer: "present" }))).status).toBe(200);
    expect(supabase.callsFor("rpc.send_request")[0]?.args[0]).toMatchObject({
      p_title: "Aarav was present on 4 November",
      p_body: "Aarav was at school on 4 November, but the register shows absent. Could you check it?",
      p_about_on: "2026-11-04",
      p_needed_by: TODAY,
    });
    expect(supabase.callsFor("rpc.mark_request_done")).toEqual([]);
  });

  it("goes to the office when the child's Class has no Class teacher", async () => {
    const supabase = signedIn({ "rpc.request_people": { data: [OFFICE] }, "rpc.send_request": { data: [{ request_id: REQUEST, recipient_name: "The office", recipient_label: null }] } });
    expect((await POST(post(reason))).status).toBe(200);
    expect(supabase.callsFor("rpc.send_request")[0]?.args[0]).toMatchObject({ p_to_kind: "office", p_to_staff_id: null });
  });

  it("checks the press, the words and the day before reading anything", async () => {
    const supabase = signedIn();
    expect((await POST(post({ ...reason, requestKey: "x" }))).status).toBe(400);
    expect((await POST(post({ ...reason, answer: "late" }))).status).toBe(400);
    expect((await POST(post({ ...reason, day: "10/11/2026" }))).status).toBe(400);
    expect((await POST(post({ ...reason, answer: "present", words: "x".repeat(501) }))).status).toBe(400);
    const late = await POST(post({ ...reason, day: "2026-11-03", answer: "present" }));
    expect(late.status).toBe(409);
    expect((await late.json()).error).toBe("That day's register can't be changed any more, so there's nothing to correct.");
    expect((await POST(post({ ...reason, day: "2026-10-01" }))).status).toBe(409);
    expect(supabase.callsFor("rpc.my_own_children")).toEqual([]);
  });

  it("refuses a child who isn't the parent's, and a day the register doesn't show absent", async () => {
    let supabase = signedIn();
    expect((await POST(post({ ...reason, childId: "99999999-2222-4333-8444-555555555555" }))).status).toBe(404);
    supabase = signedIn();
    const present = await POST(post({ ...reason, day: "2026-11-09" }));
    expect(present.status).toBe(409);
    expect((await present.json()).error).toBe("Rahat's register doesn't show Aarav absent on that day.");
    expect(supabase.callsFor("rpc.send_request")).toEqual([]);
  });

  it("refuses a second note of the same kind about the day, whichever parent sent the first", async () => {
    const earlier = { id: REQUEST, title: "Aarav was unwell on 10 November", asker_kind: "family", about_student_id: CHILD, about_on: TODAY, needed_by: null, state: "done" };
    const supabase = signedIn({ "requests.select": { data: [earlier] } });
    const res = await POST(post({ ...reason, answer: "travelling" }));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ ok: false, error: "Your family already sent this: Aarav was unwell on 10 November.", id: REQUEST });
    expect(supabase.callsFor("requests")).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ method: "eq", args: ["about_student_id", CHILD] }),
        expect.objectContaining({ method: "eq", args: ["about_on", TODAY] }),
      ]),
    );
    // A correction is another kind of note.
    expect((await POST(post({ ...reason, answer: "present" }))).status).toBe(200);
  });

  it("says when there is nobody at the school to tell", async () => {
    signedIn({ "rpc.request_people": { data: [] } });
    const res = await POST(post(reason));
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("There's nobody at Aarav's school on Rahat to tell yet.");
  });

  it("says the database's refusals in words, and a failed read or write is a 502", async () => {
    signedIn({ "rpc.send_request": { data: null, error: { code: "42501", hint: "request_not_parent" } } });
    expect((await POST(post(reason))).status).toBe(403);
    signedIn({ "rpc.parent_child_attendance": { data: null, error: { message: "down" } } });
    expect((await POST(post(reason))).status).toBe(502);
    signedIn({ "rpc.send_request": { data: null, error: { code: "XX000", message: "boom" } } });
    expect((await POST(post(reason))).status).toBe(502);
  });

  it("still answers sent when closing the reason fails: it was sent, and waits like any question", async () => {
    signedIn({ "rpc.mark_request_done": { data: null, error: { message: "down" } } });
    const res = await POST(post(reason));
    expect(res.status).toBe(200);
    expect((await res.json()).id).toBe(REQUEST);
  });
});
