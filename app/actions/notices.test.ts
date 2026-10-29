import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * Sending and withdrawing a notice, Done on one, and the Hide switch of
 * "What's happening in school", with the staff check and the database mocked:
 * what is checked first, what the database is asked, and the refusals in
 * words. Who may write to whom, who a notice
 * reaches and who may withdraw it are proven in the tenant-isolation suite.
 */

const { mockStaffForAction, mockRevalidatePath } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  mockRevalidatePath: vi.fn(),
}));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
vi.mock("@/lib/attendance/register", () => ({ todayInIndia: () => "2026-10-29" }));

import { markNoticeDone, sendNotice, showSchoolNews, withdrawNotice } from "./notices";

const SCHOOL = "00000000-0000-4000-8000-000000000001";
const KEY = "00000000-0000-4000-8000-0000000000aa";
const SECTION = "00000000-0000-4000-8000-0000000000b8";
const NOTICE = "00000000-0000-4000-8000-0000000000cc";
const input = { audience: "section", targets: [SECTION], title: "Science fair", body: "Bring your model.", dueOn: "2026-11-14", leadDays: "3", urgent: false };

function asStaff(responses: MockResponses = {}) {
  const supabase = createMockSupabase({ user: { id: "u" }, responses });
  mockStaffForAction.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: "st", role: "teacher", codes: ["notices.send"] } });
  return supabase;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("sending a notice", () => {
  it("asks send_notice() for the school in the address, with the form's key, and redraws the pages", async () => {
    const supabase = asStaff({ "rpc.send_notice": { data: [{ notice_id: NOTICE, recipient_count: 34, no_sign_in_count: 2 }] } });
    expect(await sendNotice("sunrise", KEY, input)).toEqual({ ok: true, id: NOTICE, recipients: 34, noSignIn: 2 });
    expect(mockStaffForAction).toHaveBeenCalledWith("sunrise");
    expect(supabase.callsFor("rpc.send_notice")[0]?.args[0]).toEqual({
      p_school_id: SCHOOL,
      p_request_key: KEY,
      p_audience: "section",
      p_targets: [SECTION],
      p_title: "Science fair",
      p_body: "Bring your model.",
      p_due_on: "2026-11-14",
      p_lead_days: 3,
      p_urgent: false,
      p_asks_reply: false,
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("asks one child's parents for a reply, and refuses the switch on any other audience", async () => {
    const CHILD = "00000000-0000-4000-8000-0000000000c1";
    const supabase = asStaff({ "rpc.send_notice": { data: [{ notice_id: NOTICE, recipient_count: 1, no_sign_in_count: 0 }] } });
    await sendNotice("sunrise", KEY, { ...input, audience: "child", targets: [CHILD], asksReply: true });
    expect((supabase.callsFor("rpc.send_notice")[0]?.args[0] as Record<string, unknown>).p_asks_reply).toBe(true);
    expect(await sendNotice("sunrise", KEY, { ...input, asksReply: true })).toEqual({
      ok: false,
      field: "audience",
      error: "Only a notice to one child's parents can ask for a reply.",
    });
    asStaff({ "rpc.send_notice": { error: { code: "23514", hint: "notice_reply_only_child", message: "refused" } } });
    expect(await sendNotice("sunrise", KEY, { ...input, audience: "child", targets: [CHILD], asksReply: true })).toEqual({
      ok: false,
      field: "audience",
      error: "Only a notice to one child's parents can ask for a reply.",
    });
  });

  it("leaves out a deadline and days of work it was not given", async () => {
    const supabase = asStaff({ "rpc.send_notice": { data: [{ notice_id: NOTICE, recipient_count: 1, no_sign_in_count: 0 }] } });
    await sendNotice("sunrise", KEY, { ...input, audience: "school", targets: [], dueOn: "", leadDays: "", urgent: true });
    const args = supabase.callsFor("rpc.send_notice")[0]?.args[0] as Record<string, unknown>;
    expect(args).not.toHaveProperty("p_due_on");
    expect(args).not.toHaveProperty("p_lead_days");
    expect(args.p_urgent).toBe(true);
  });

  it("refuses a notice that fails its checks before asking who is asking", async () => {
    expect(await sendNotice("sunrise", KEY, { ...input, title: "  " })).toEqual({ ok: false, field: "title", error: "Give it a title." });
    expect(await sendNotice("sunrise", KEY, { ...input, dueOn: "2026-10-01" })).toMatchObject({ ok: false, field: "dueOn" });
    expect(await sendNotice("sunrise", "not-a-key", input)).toMatchObject({ ok: false });
    expect(mockStaffForAction).not.toHaveBeenCalled();
  });

  it("says the database's refusals in words, beside their field", async () => {
    for (const [hint, field, error] of [
      ["notice_out_of_reach", "targets", "That group isn't one you can write to any more. Reload the page and choose again."],
      ["notice_no_recipients", "targets", "Nobody is in that group today, so there's no one to send it to."],
      ["notice_due", "dueOn", "The deadline can't be before today."],
      ["notice_not_staff", undefined, "Only the school's staff send notices."],
    ] as const) {
      asStaff({ "rpc.send_notice": { error: { code: "23514", hint, message: "refused" } } });
      const result = await sendNotice("sunrise", KEY, input);
      expect(result, hint).toEqual(field ? { ok: false, error, field } : { ok: false, error });
    }
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("says why when the person is signed out, not staff there, or Rahat can't be reached", async () => {
    mockStaffForAction.mockResolvedValueOnce({ ok: false, refusal: "sign_in" });
    expect(await sendNotice("sunrise", KEY, input)).toMatchObject({ error: "Your sign-in has ended. Sign in again, then send it." });
    mockStaffForAction.mockResolvedValueOnce({ ok: false, refusal: "not_staff" });
    expect(await sendNotice("sunrise", KEY, input)).toMatchObject({ error: "Only the school's staff send notices." });
    asStaff({ "rpc.send_notice": { error: { code: "08006", message: "connection failure" } } });
    expect(await sendNotice("sunrise", KEY, input)).toMatchObject({ error: "Couldn't send it just now. Try again." });
  });
});

describe("withdrawing a notice", () => {
  it("asks withdraw_notice() and redraws the pages", async () => {
    const supabase = asStaff();
    expect(await withdrawNotice("sunrise", NOTICE)).toEqual({ ok: true });
    expect(supabase.callsFor("rpc.withdraw_notice")[0]?.args[0]).toEqual({ p_notice_id: NOTICE });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("says why it can't: not theirs, already withdrawn, or Rahat can't be reached", async () => {
    asStaff({ "rpc.withdraw_notice": { error: { code: "42501", hint: "notice_not_yours", message: "x" } } });
    expect(await withdrawNotice("sunrise", NOTICE)).toEqual({ ok: false, error: "Only the person who sent a notice can withdraw it." });
    asStaff({ "rpc.withdraw_notice": { error: { code: "23514", hint: "notice_withdrawn", message: "x" } } });
    expect(await withdrawNotice("sunrise", NOTICE)).toEqual({ ok: false, error: "This notice was already withdrawn." });
    asStaff({ "rpc.withdraw_notice": { error: { code: "08006", message: "x" } } });
    expect(await withdrawNotice("sunrise", NOTICE)).toEqual({ ok: false, error: "Couldn't withdraw it just now. Try again." });
    expect(await withdrawNotice("sunrise", "nope")).toEqual({ ok: false, error: "Only the person who sent a notice can withdraw it." });
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });
});

describe("Done or I know on a notice", () => {
  it("asks mark_notice_done() and redraws the pages", async () => {
    const supabase = asStaff({ "rpc.mark_notice_done": { data: 1 } });
    expect(await markNoticeDone("sunrise", NOTICE)).toEqual({ ok: true });
    expect(mockStaffForAction).toHaveBeenCalledWith("sunrise");
    expect(supabase.callsFor("rpc.mark_notice_done")[0]?.args[0]).toEqual({ p_notice_id: NOTICE });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("says why it can't: a bad address, signed out, or Rahat can't be reached", async () => {
    expect(await markNoticeDone("sunrise", "nope")).toEqual({ ok: false, error: "Couldn't save that just now. Try again." });
    expect(mockStaffForAction).not.toHaveBeenCalled();
    mockStaffForAction.mockResolvedValueOnce({ ok: false, refusal: "sign_in" });
    expect(await markNoticeDone("sunrise", NOTICE)).toEqual({ ok: false, error: "Your sign-in has ended. Sign in again, then try it." });
    asStaff({ "rpc.mark_notice_done": { error: { code: "08006", message: "x" } } });
    expect(await markNoticeDone("sunrise", NOTICE)).toEqual({ ok: false, error: "Couldn't save that just now. Try again." });
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });
});

describe("hiding What's happening in school", () => {
  it("writes the person's own switch at the school in the address, and redraws the pages", async () => {
    const supabase = asStaff();
    expect(await showSchoolNews("sunrise", false)).toEqual({ ok: true });
    const upserts = () => supabase.callsFor("person_state").filter((c) => c.method === "upsert");
    const call = upserts()[0];
    expect(call?.args[0]).toEqual({ school_id: SCHOOL, hides_school_news: true });
    expect(call?.args[1]).toEqual({ onConflict: "user_id,school_id" });
    await showSchoolNews("sunrise", true);
    expect(upserts()[1]?.args[0]).toEqual({ school_id: SCHOOL, hides_school_news: false });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("says why it can't: not staff there, or Rahat can't be reached", async () => {
    mockStaffForAction.mockResolvedValueOnce({ ok: false, refusal: "not_staff" });
    expect(await showSchoolNews("sunrise", false)).toEqual({ ok: false, error: "This isn't a school you work at." });
    asStaff({ "person_state.upsert": { error: { code: "08006", message: "x" } } });
    expect(await showSchoolNews("sunrise", false)).toEqual({ ok: false, error: "Couldn't reach Rahat just now. Try again." });
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });
});
