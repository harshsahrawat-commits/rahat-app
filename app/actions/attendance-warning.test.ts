import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * The family warned about a child's attendance rule, with the staff check
 * and the database mocked: the letter goes as a message to the family about
 * the child and is then kept as the warning, both under the press's own key;
 * a warning given another way is kept in the person's words; and the
 * database's refusals come back in words. Who may keep a warning, and that a
 * second press keeps it once, are proven in the tenant-isolation suite.
 */

const { mockStaffForAction, mockRevalidatePath } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  mockRevalidatePath: vi.fn(),
}));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));

import { recordToldAnotherWay, sendAttendanceLetter } from "./attendance-warning";

const SCHOOL = "00000000-0000-4000-8000-000000000001";
const KEY = "00000000-0000-4000-8000-0000000000aa";
const RULE = "00000000-0000-4000-8000-0000000000b1";
const CHILD = "00000000-0000-4000-8000-0000000000c1";
const REQUEST = "00000000-0000-4000-8000-0000000000cc";
const letter = {
  requestKey: KEY,
  ruleId: RULE,
  studentId: CHILD,
  band: "close" as const,
  title: "Aarav's attendance",
  body: "Dear parent,\n\nAarav's attendance this school year is 76%.",
  drafted: true,
};
const SENT = { data: [{ request_id: REQUEST, recipient_name: "Aarav's family", recipient_label: "Family of Aarav Sharma" }] };

function asStaff(responses: MockResponses = {}) {
  const supabase = createMockSupabase({ user: { id: "u" }, responses });
  mockStaffForAction.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: "st", userId: "u", role: "teacher", codes: [] } });
  return supabase;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("sending the letter", () => {
  it("sends it to the child's family about the child under the press's key, then keeps it as the warning against that message", async () => {
    const supabase = asStaff({ "rpc.send_request": SENT, "rpc.record_attendance_warning": { data: "w-1" } });
    expect(await sendAttendanceLetter("sunrise", letter)).toEqual({ ok: true, requestId: REQUEST });
    expect(mockStaffForAction).toHaveBeenCalledWith("sunrise");
    expect(supabase.callsFor("rpc.send_request")[0]?.args[0]).toEqual({
      p_school_id: SCHOOL,
      p_request_key: KEY,
      p_side: "staff",
      p_to_kind: "family",
      p_to_staff_id: null,
      p_kind: "question",
      p_title: "Aarav's attendance",
      p_body: "Dear parent,\n\nAarav's attendance this school year is 76%.",
      p_about_student_id: CHILD,
      p_drafted: true,
    });
    expect(supabase.callsFor("rpc.record_attendance_warning")[0]?.args[0]).toEqual({
      p_rule: RULE,
      p_student: CHILD,
      p_band: "close",
      p_request: REQUEST,
      p_told_another_way: null,
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("checks the letter before asking the database: an empty letter is refused on its field", async () => {
    const supabase = asStaff();
    const sent = await sendAttendanceLetter("sunrise", { ...letter, body: "   " });
    expect(sent.ok).toBe(false);
    expect(sent.ok === false && sent.field).toBe("body");
    expect(supabase.callsFor("rpc.send_request")).toHaveLength(0);
  });

  it("refuses a press with a broken key, rule, child or band without asking anyone", async () => {
    for (const bad of [{ requestKey: "x" }, { ruleId: "x" }, { studentId: "x" }, { band: "met" }, { drafted: "yes" }]) {
      expect(await sendAttendanceLetter("sunrise", { ...letter, ...bad } as never)).toMatchObject({ ok: false });
    }
    expect(mockStaffForAction).not.toHaveBeenCalled();
  });

  it("says the letter went but was not kept when the warning fails for an unknown reason, so a second press keeps it without sending twice", async () => {
    asStaff({ "rpc.send_request": SENT, "rpc.record_attendance_warning": { error: { code: "XX000", message: "boom" } } });
    expect(await sendAttendanceLetter("sunrise", letter)).toEqual({
      ok: false,
      error: "The letter went to the family, but Rahat couldn't keep it as the warning. Press Send again: it won't send twice.",
      requestId: REQUEST,
    });
  });

  it("gives the database's refusals of the warning in words, saying the letter went all the same", async () => {
    const went = "The letter went to the family, but Rahat couldn't keep it as the warning. ";
    asStaff({ "rpc.send_request": SENT, "rpc.record_attendance_warning": { error: { code: "42501", hint: "attendance_warning_not_allowed" } } });
    expect(await sendAttendanceLetter("sunrise", letter)).toEqual({
      ok: false,
      error: `${went}Only the child's Class teacher, the principal or the admin keeps a warning.`,
      requestId: REQUEST,
    });
    asStaff({ "rpc.send_request": SENT, "rpc.record_attendance_warning": { error: { code: "22023", hint: "attendance_warning_band" } } });
    expect(await sendAttendanceLetter("sunrise", letter)).toEqual({
      ok: false,
      error: `${went}There is nothing to warn about: the child meets the rule.`,
      requestId: REQUEST,
    });
    // The rule was replaced while the page was open.
    asStaff({ "rpc.send_request": SENT, "rpc.record_attendance_warning": { error: { code: "P0002", hint: "attendance_rule_unknown" } } });
    expect(await sendAttendanceLetter("sunrise", letter)).toMatchObject({ ok: false, error: expect.stringMatching(/^The letter went to the family.*Reload the page/), requestId: REQUEST });
  });

  it("says a family with nobody on Rahat is told another way, under the form, and keeps nothing", async () => {
    const supabase = asStaff({ "rpc.send_request": { error: { code: "22023", hint: "request_nobody" } } });
    const sent = await sendAttendanceLetter("sunrise", letter);
    expect(sent).toEqual({
      ok: false,
      error:
        "Nobody in the child's family signs in to Rahat yet, so the letter can't reach them here. Tell the family another way (by phone, in person or with the letter on paper) and keep it below as the warning.",
    });
    expect(supabase.callsFor("rpc.record_attendance_warning")).toHaveLength(0);
    // Another refusal about who it goes to has no "To" on the letter to point at.
    asStaff({ "rpc.send_request": { error: { code: "42501", hint: "request_out_of_reach" } } });
    const out = await sendAttendanceLetter("sunrise", letter);
    expect(out.ok === false && out.field).toBeUndefined();
  });

  it("keeps nothing when the letter could not be sent", async () => {
    const supabase = asStaff({ "rpc.send_request": { error: { code: "XX000", message: "boom" } } });
    expect(await sendAttendanceLetter("sunrise", letter)).toMatchObject({ ok: false });
    expect(supabase.callsFor("rpc.record_attendance_warning")).toHaveLength(0);
  });

  it("sends someone not signed in to sign in", async () => {
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "sign_in" });
    expect(await sendAttendanceLetter("sunrise", letter)).toMatchObject({ ok: false, error: expect.stringMatching(/sign in/i) });
  });
});

describe("keeping a warning given another way", () => {
  const told = { ruleId: RULE, studentId: CHILD, band: "below" as const, words: "  Phoned Aarav's mother on 23 November.  " };

  it("keeps it in the person's words, trimmed, with no message", async () => {
    const supabase = asStaff({ "rpc.record_attendance_warning": { data: "w-2" } });
    expect(await recordToldAnotherWay("sunrise", told)).toEqual({ ok: true, requestId: null });
    expect(supabase.callsFor("rpc.record_attendance_warning")[0]?.args[0]).toEqual({
      p_rule: RULE,
      p_student: CHILD,
      p_band: "below",
      p_request: null,
      p_told_another_way: "Phoned Aarav's mother on 23 November.",
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
    // It first looked for the same warning kept by the same person, in the same words.
    const looked = supabase.callsFor("attendance_warnings").filter((c) => c.method === "eq").map((c) => c.args);
    expect(looked).toEqual(
      expect.arrayContaining([
        ["rule_id", RULE],
        ["student_id", CHILD],
        ["band", "below"],
        ["sent_by_user_id", "u"],
        ["told_another_way", "Phoned Aarav's mother on 23 November."],
      ]),
    );
    // Only a warning kept in the last few minutes is the same press.
    const since = supabase.callsFor("attendance_warnings").find((c) => c.method === "gte")?.args;
    expect(since?.[0]).toBe("sent_at");
    const ago = Date.now() - Date.parse(since?.[1] as string);
    expect(ago).toBeGreaterThanOrEqual(10 * 60_000);
    expect(ago).toBeLessThan(11 * 60_000);
  });

  it("keeps a warning in the same words given again weeks later as a new one", async () => {
    // The same person kept "Phoned Aarav's mother on 23 November." three weeks ago: the read asks only
    // for the last few minutes, so it finds nothing and the new warning is kept.
    const weeksAgo = new Date(Date.now() - 21 * 24 * 3_600_000).toISOString();
    const supabase = asStaff({
      "attendance_warnings.select": (chain) => {
        const since = chain.find((c) => c.method === "gte" && c.args[0] === "sent_at")?.args[1] as string | undefined;
        return { data: since === undefined || weeksAgo >= since ? [{ id: "w-old" }] : [] };
      },
      "rpc.record_attendance_warning": { data: "w-3" },
    });
    expect(await recordToldAnotherWay("sunrise", told)).toEqual({ ok: true, requestId: null });
    expect(supabase.callsFor("rpc.record_attendance_warning")).toHaveLength(1);
  });

  it("keeps it only once: a second press after a lost answer finds the warning already kept", async () => {
    const supabase = asStaff({ "attendance_warnings.select": { data: [{ id: "w-2" }] } });
    expect(await recordToldAnotherWay("sunrise", told)).toEqual({ ok: true, requestId: null });
    expect(supabase.callsFor("rpc.record_attendance_warning")).toHaveLength(0);
  });

  it("keeps nothing when it cannot read the warnings already kept", async () => {
    const supabase = asStaff({ "attendance_warnings.select": { error: { code: "XX000", message: "boom" } } });
    expect(await recordToldAnotherWay("sunrise", told)).toEqual({ ok: false, error: "Couldn't do that right now. Try again in a moment." });
    expect(supabase.callsFor("rpc.record_attendance_warning")).toHaveLength(0);
  });

  it("asks for a few words, and no more than 300 letters", async () => {
    asStaff();
    expect(await recordToldAnotherWay("sunrise", { ...told, words: "  " })).toEqual({ ok: false, error: "Write how the family was told, in a few words.", field: "words" });
    expect(await recordToldAnotherWay("sunrise", { ...told, words: "a".repeat(301) })).toEqual({
      ok: false,
      error: "Keep it to 300 letters or fewer.",
      field: "words",
    });
    expect(mockStaffForAction).not.toHaveBeenCalled();
  });

  it("gives the database's refusal in words and redraws nothing", async () => {
    asStaff({ "rpc.record_attendance_warning": { error: { code: "42501", hint: "attendance_warning_not_allowed" } } });
    expect(await recordToldAnotherWay("sunrise", told)).toEqual({ ok: false, error: "Only the child's Class teacher, the principal or the admin keeps a warning." });
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });
});
