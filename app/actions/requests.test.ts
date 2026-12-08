import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * A member of staff's requests by hand, with the staff check and the
 * database mocked: what is checked first, what the database is asked, the
 * quiet-hours line, and the refusals in words. Who may write to whom, who
 * reads a conversation and who may close it are proven in the
 * tenant-isolation suite.
 */

const { mockStaffForAction, mockRevalidatePath, mockKeep, mockAdmin } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockKeep: vi.fn(),
  mockAdmin: vi.fn(),
}));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
vi.mock("@/lib/requests/standing-keep", () => ({ keepStandingAnswer: mockKeep }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: mockAdmin }));

import {
  acceptRequest,
  claimRequest,
  declineRequest,
  handRequest,
  markRequestDone,
  releaseRequest,
  replyToRequest,
  sendRequest,
  withdrawRequest,
} from "./requests";

const SCHOOL = "00000000-0000-4000-8000-000000000001";
const KEY = "00000000-0000-4000-8000-0000000000aa";
const TO = "00000000-0000-4000-8000-0000000000b1";
const REQUEST = "00000000-0000-4000-8000-0000000000cc";
const input = { kind: "question", toKind: "staff", toStaffId: TO, title: "Hindi test", body: "Which chapters are in next week's test?" };
const SENT = { data: [{ request_id: REQUEST, recipient_name: "Ritu Sharma", recipient_label: "Class teacher of 3-A" }] };

function asStaff(responses: MockResponses = {}) {
  const supabase = createMockSupabase({ user: { id: "u" }, responses });
  mockStaffForAction.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: "st", role: "teacher", codes: [] } });
  return supabase;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useRealTimers();
  mockKeep.mockResolvedValue("kept");
  mockAdmin.mockReturnValue({ admin: true });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("sending a request", () => {
  it("asks send_request() for the school in the address, as staff, with the form's key, and redraws the pages", async () => {
    vi.useFakeTimers({ now: new Date("2026-11-09T10:00:00+05:30"), toFake: ["Date"] });
    const supabase = asStaff({ "rpc.send_request": SENT, "school_settings.select": { data: [] } });
    expect(await sendRequest("sunrise", KEY, input)).toEqual({ ok: true, id: REQUEST, recipientName: "Ritu Sharma", recipientLabel: "Class teacher of 3-A", warning: null });
    expect(mockStaffForAction).toHaveBeenCalledWith("sunrise");
    expect(supabase.callsFor("rpc.send_request")[0]?.args[0]).toEqual({
      p_school_id: SCHOOL,
      p_request_key: KEY,
      p_side: "staff",
      p_to_kind: "staff",
      p_to_staff_id: TO,
      p_kind: "question",
      p_title: "Hindi test",
      p_body: "Which chapters are in next week's test?",
      p_drafted: false,
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("sends inside the school's quiet hours, and says when the other person will most likely see it", async () => {
    vi.useFakeTimers({ now: new Date("2026-11-09T22:00:00+05:30"), toFake: ["Date"] });
    asStaff({ "rpc.send_request": SENT, "school_settings.select": { data: [{ key: "quiet_hours", value: { from: "20:00", to: "07:00" } }] } });
    const sent = await sendRequest("sunrise", KEY, input);
    expect(sent).toMatchObject({ ok: true, warning: "It's after 8 pm, so Ritu Sharma will most likely see this after 7 am tomorrow. It's sent." });
  });

  it("still answers sent when the quiet hours can't be read", async () => {
    asStaff({ "rpc.send_request": SENT, "school_settings.select": { data: null, error: { message: "down" } } });
    expect(await sendRequest("sunrise", KEY, input)).toMatchObject({ ok: true, warning: null });
  });

  it("checks the words before asking anyone", async () => {
    expect(await sendRequest("sunrise", KEY, { ...input, title: "" })).toMatchObject({ ok: false, field: "title" });
    expect(await sendRequest("sunrise", "not-a-key", input)).toEqual({ ok: false, error: "Couldn't do that right now. Try again in a moment." });
    expect(mockStaffForAction).not.toHaveBeenCalled();
  });

  it("says the database's refusals in words, beside their field", async () => {
    asStaff({ "rpc.send_request": { data: null, error: { code: "23514", hint: "request_nobody" } } });
    expect(await sendRequest("sunrise", KEY, input)).toEqual({ ok: false, error: "Nobody is there to answer it today. Try the office.", field: "to" });
    asStaff({ "rpc.send_request": { data: null, error: { code: "XX000", message: "boom" } } });
    expect(await sendRequest("sunrise", KEY, input)).toEqual({ ok: false, error: "Couldn't do that right now. Try again in a moment." });
    expect(console.error).toHaveBeenCalled();
  });

  it("refuses someone who is not the school's staff", async () => {
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "not_staff" });
    expect(await sendRequest("sunrise", KEY, input)).toEqual({ ok: false, error: "Only the school's staff can do that here." });
  });
});

describe("asking a colleague to take a Section's attendance register: teachers only (Harsh, 8 December 2026)", () => {
  const SECTION = "00000000-0000-4000-8000-0000000000d1";
  const cover = {
    kind: "task",
    toKind: "staff",
    toStaffId: TO,
    title: "Take 3-A's attendance today",
    body: "Could you take 3-A's attendance today?",
    aboutSectionId: SECTION,
    aboutOn: "2026-12-09",
    neededBy: "2026-12-09",
    closesBy: "register",
  };
  const sent = (supabase: ReturnType<typeof asStaff>) => supabase.calls.filter((c) => c.table === "rpc.send_request");

  it("Mrs Sharma's request to take 3-A's attendance, sent to Mr Kapoor of the office, is refused in words beside Who takes it, and nothing is sent", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-09T08:00:00+05:30"), toFake: ["Date"] });
    const supabase = asStaff({ "staff.select": { data: { role: "office" } }, "rpc.send_request": SENT });
    expect(await sendRequest("sunrise", KEY, cover)).toEqual({ ok: false, error: "Only a teacher can take a register. Choose a teacher.", field: "to" });
    expect(sent(supabase)).toEqual([]);
  });

  it("the same request sent to Mr Arun the teacher, or Mrs Kapoor the principal, goes", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-09T08:00:00+05:30"), toFake: ["Date"] });
    for (const role of ["teacher", "principal"]) {
      const supabase = asStaff({ "staff.select": { data: { role } }, "rpc.send_request": SENT, "school_settings.select": { data: [] } });
      expect(await sendRequest("sunrise", KEY, cover), role).toMatchObject({ ok: true, id: REQUEST });
      expect(sent(supabase), role).toHaveLength(1);
    }
  });

  it("a colleague Rahat cannot find is refused as not a teacher, and a failed read asks to try again; neither sends anything", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-09T08:00:00+05:30"), toFake: ["Date"] });
    let supabase = asStaff({ "staff.select": { data: null }, "rpc.send_request": SENT });
    expect(await sendRequest("sunrise", KEY, cover)).toEqual({ ok: false, error: "Only a teacher can take a register. Choose a teacher.", field: "to" });
    expect(sent(supabase)).toEqual([]);
    supabase = asStaff({ "staff.select": { data: null, error: { code: "XX000", message: "boom" } }, "rpc.send_request": SENT });
    expect(await sendRequest("sunrise", KEY, cover)).toEqual({ ok: false, error: "Couldn't do that right now. Try again in a moment." });
    expect(sent(supabase)).toEqual([]);
  });

  it("an ordinary request to Mr Kapoor of the office is not held to it", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-09T08:00:00+05:30"), toFake: ["Date"] });
    const supabase = asStaff({ "staff.select": { data: { role: "office" } }, "rpc.send_request": SENT, "school_settings.select": { data: [] } });
    expect(await sendRequest("sunrise", KEY, input)).toMatchObject({ ok: true });
    expect(supabase.callsFor("staff")).toEqual([]);
  });
});

describe("after sending", () => {
  it("writes again with the screen's key, and a button's code when one was pressed", async () => {
    const supabase = asStaff({ "rpc.reply_to_request": { data: "m1" } });
    expect(await replyToRequest("sunrise", REQUEST, KEY, "  Chapters 3 to 5.  ")).toEqual({ ok: true });
    expect(await replyToRequest("sunrise", REQUEST, KEY, "Yes", "yes", true)).toEqual({ ok: true });
    expect(supabase.callsFor("rpc.reply_to_request").map((c) => c.args[0])).toEqual([
      { p_request_id: REQUEST, p_message_key: KEY, p_body: "Chapters 3 to 5.", p_drafted: false },
      { p_request_id: REQUEST, p_message_key: KEY, p_body: "Yes", p_choice: "yes", p_drafted: true },
    ]);
    expect(await replyToRequest("sunrise", REQUEST, KEY, "Yes", "Yes!")).toMatchObject({ ok: false });
    expect(await replyToRequest("sunrise", REQUEST, KEY, " ")).toEqual({ ok: false, error: "Write your message first." });
  });

  it("keeps words the person typed as a standing answer, and never a button or Rahat's draft", async () => {
    const supabase = asStaff({ "rpc.reply_to_request": { data: "msg-1" } });
    expect(await replyToRequest("sunrise", REQUEST, KEY, "Chapters 4 to 7.")).toEqual({ ok: true });
    expect(mockKeep).toHaveBeenCalledWith(supabase, { admin: true }, { schoolId: SCHOOL, requestId: REQUEST, messageId: "msg-1" });
    mockKeep.mockClear();
    expect(await replyToRequest("sunrise", REQUEST, KEY, "Yes", "yes")).toEqual({ ok: true });
    expect(await replyToRequest("sunrise", REQUEST, KEY, "Chapters 4 to 7.", null, true)).toEqual({ ok: true });
    expect(mockKeep).not.toHaveBeenCalled();
  });

  it("still answers when the standing answer can't be kept", async () => {
    asStaff({ "rpc.reply_to_request": { data: "msg-1" } });
    mockKeep.mockRejectedValue(new Error("couldn't keep the standing answer: permission denied"));
    expect(await replyToRequest("sunrise", REQUEST, KEY, "Chapters 4 to 7.")).toEqual({ ok: true });
    expect(console.error).toHaveBeenCalledWith("[requests] couldn't keep the standing answer:", "couldn't keep the standing answer: permission denied");
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("says a closed conversation in words", async () => {
    asStaff({ "rpc.reply_to_request": { data: null, error: { code: "23514", hint: "request_closed" } } });
    expect(await replyToRequest("sunrise", REQUEST, KEY, "Thanks")).toEqual({ ok: false, error: "This conversation has closed." });
  });

  it("takes on, closes and takes back with the request's id alone", async () => {
    const supabase = asStaff();
    expect(await acceptRequest("sunrise", REQUEST)).toEqual({ ok: true });
    expect(await markRequestDone("sunrise", REQUEST)).toEqual({ ok: true });
    expect(await withdrawRequest("sunrise", REQUEST)).toEqual({ ok: true });
    for (const fn of ["accept_request", "mark_request_done", "withdraw_request"]) {
      expect(supabase.callsFor(`rpc.${fn}`)[0]?.args[0]).toEqual({ p_request_id: REQUEST });
    }
    expect(await acceptRequest("sunrise", "nope")).toMatchObject({ ok: false });
  });

  it("declines with a reason, and words only when given", async () => {
    const supabase = asStaff();
    expect(await declineRequest("sunrise", REQUEST, "ask_office")).toEqual({ ok: true });
    expect(await declineRequest("sunrise", REQUEST, "other", "I'm on leave this week")).toEqual({ ok: true });
    expect(supabase.callsFor("rpc.decline_request").map((c) => c.args[0])).toEqual([
      { p_request_id: REQUEST, p_reason: "ask_office" },
      { p_request_id: REQUEST, p_reason: "other", p_words: "I'm on leave this week" },
    ]);
    expect(await declineRequest("sunrise", REQUEST, "other", "")).toEqual({ ok: false, error: "Say why, in up to 500 characters." });
  });

  it("tells a clerk who has an office request, and whether it is them", async () => {
    asStaff({ "rpc.claim_request": { data: [{ claimed_by_name: "Sunita Rao", mine: false }] } });
    expect(await claimRequest("sunrise", REQUEST)).toEqual({ ok: true, claimedBy: "Sunita Rao", mine: false });
    asStaff({ "rpc.claim_request": { data: [] } });
    expect(await claimRequest("sunrise", REQUEST)).toEqual({ ok: true, claimedBy: null, mine: false });
    asStaff({ "rpc.claim_request": { data: null, error: { code: "23514", hint: "request_not_office" } } });
    expect(await claimRequest("sunrise", REQUEST)).toEqual({ ok: false, error: "That conversation isn't the office's." });
  });

  it("hands a department's message to someone else in it, and redraws the pages", async () => {
    const supabase = asStaff();
    expect(await handRequest("sunrise", REQUEST, TO)).toEqual({ ok: true });
    expect(mockStaffForAction).toHaveBeenCalledWith("sunrise");
    expect(supabase.callsFor("rpc.hand_request")[0]?.args[0]).toEqual({ p_request_id: REQUEST, p_to_staff_id: TO });
    expect(mockRevalidatePath).toHaveBeenCalled();
    expect(await handRequest("sunrise", REQUEST, "nope")).toEqual({ ok: false, error: expect.any(String) });
    asStaff({ "rpc.hand_request": { data: null, error: { code: "42501", hint: "request_not_head" } } });
    expect(await handRequest("sunrise", REQUEST, TO)).toEqual({ ok: false, error: "Only the department's head, or the admin, can hand it to someone." });
    asStaff({ "rpc.hand_request": { data: null, error: { code: "23514", hint: "request_hand_to" } } });
    expect(await handRequest("sunrise", REQUEST, TO)).toEqual({
      ok: false,
      error: "Choose someone else who is in the department today. It can't go to whoever asked it.",
    });
  });

  it("puts a department's message back for the others without redrawing the page it was pressed on", async () => {
    const supabase = asStaff();
    expect(await releaseRequest("sunrise", REQUEST)).toEqual({ ok: true });
    expect(supabase.callsFor("rpc.release_request")[0]?.args[0]).toEqual({ p_request_id: REQUEST });
    // Redrawing the conversation would open it again, and opening one nobody is handling claims it.
    expect(mockRevalidatePath).not.toHaveBeenCalled();
    asStaff({ "rpc.release_request": { data: null, error: { code: "42501", hint: "request_not_department" } } });
    expect(await releaseRequest("sunrise", REQUEST)).toEqual({ ok: false, error: "That conversation isn't one of your departments'." });
    expect(await releaseRequest("sunrise", "nope")).toEqual({ ok: false, error: expect.any(String) });
  });
});
