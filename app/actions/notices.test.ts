import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * Sending and withdrawing a notice, Done on one, and the Hide switch of
 * "What's happening in school", with the staff check and the database mocked:
 * what is checked first, what the database is asked, and the refusals in
 * words. Who may write to whom, who a notice
 * reaches and who may withdraw it are proven in the tenant-isolation suite.
 */

const { mockStaffForAction, mockRevalidatePath, mockJevAsker, mockCreateAdminClient } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockJevAsker: vi.fn(),
  mockCreateAdminClient: vi.fn(),
}));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
vi.mock("@/lib/attendance/register", () => ({ todayInIndia: () => "2026-10-29" }));
vi.mock("@/lib/jev/system-one", () => ({ jevAsker: mockJevAsker }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: mockCreateAdminClient }));

import { closeNotice, markNoticeDone, remindNotice, sendNotice, showSchoolNews, withdrawNotice } from "./notices";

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
  // No JEV key unless a test gives one: the sender's choices decide.
  mockJevAsker.mockReturnValue(null);
});

/** JEV, standing in: the notice changes the school day tomorrow, and asks nothing. */
const JEV_SAYS_CLOSED = {
  ask: vi.fn(async () => ({
    model: "jev-1.14.0",
    requestId: null,
    answers: {
      asks_action: { type: "noul", noul: 0.1 },
      act_soon: { type: "noul", noul: 0.1 },
      day_changes: { type: "noul", noul: 0.95 },
      health_or_safety: { type: "noul", noul: 0.05 },
    },
  })),
};

const KEPT = {
  title: "School closed tomorrow",
  body: "Heavy rain: the school stays closed tomorrow.",
  sender_name: "Meera Iyer",
  audience_label: "Parents of the whole school",
  sent_on: "2026-10-29",
  due_on: null,
  sender_urgent: false,
  asks_reply: false,
  level_by: "sender",
};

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

describe("a notice carrying an issued form (the signing tail's S4c)", () => {
  const ISSUE = "00000000-0000-4000-8000-0000000000f1";

  it("sends through send_notice_carrying() with the form and how many times each family signs", async () => {
    const supabase = asStaff({ "rpc.send_notice_carrying": { data: [{ notice_id: NOTICE, recipient_count: 34, no_sign_in_count: 0 }] } });
    expect(await sendNotice("sunrise", KEY, input, { issueId: ISSUE.toUpperCase(), familiesSign: 2 })).toEqual({ ok: true, id: NOTICE, recipients: 34, noSignIn: 0 });
    expect(supabase.callsFor("rpc.send_notice")).toHaveLength(0);
    expect(supabase.callsFor("rpc.send_notice_carrying")[0]?.args[0]).toMatchObject({
      p_school_id: SCHOOL,
      p_request_key: KEY,
      p_audience: "section",
      p_due_on: "2026-11-14",
      p_issue_id: ISSUE,
      p_families_sign: 2,
    });
  });

  it("leaves out the signatures for a form families only read", async () => {
    const supabase = asStaff({ "rpc.send_notice_carrying": { data: [{ notice_id: NOTICE, recipient_count: 34, no_sign_in_count: 0 }] } });
    await sendNotice("sunrise", KEY, { ...input, dueOn: "", leadDays: "" }, { issueId: ISSUE, familiesSign: null });
    const args = supabase.callsFor("rpc.send_notice_carrying")[0]?.args[0] as Record<string, unknown>;
    expect(args.p_issue_id).toBe(ISSUE);
    expect(args).not.toHaveProperty("p_families_sign");
  });

  it("refuses a form families sign without a deadline, one sent to staff, and a malformed one, before asking who is asking", async () => {
    expect(await sendNotice("sunrise", KEY, { ...input, dueOn: "", leadDays: "" }, { issueId: ISSUE, familiesSign: 1 })).toEqual({
      ok: false,
      field: "dueOn",
      error: "A form families sign needs a deadline.",
    });
    expect(await sendNotice("sunrise", KEY, { ...input, audience: "staff", targets: [] }, { issueId: ISSUE, familiesSign: null })).toMatchObject({
      ok: false,
      field: "form",
    });
    expect(await sendNotice("sunrise", KEY, input, { issueId: "x", familiesSign: 1 })).toMatchObject({ ok: false, field: "form" });
    expect(await sendNotice("sunrise", KEY, input, { issueId: ISSUE, familiesSign: 3 as never })).toMatchObject({ ok: false, field: "form" });
    expect(mockStaffForAction).not.toHaveBeenCalled();
  });

  it("says the database's refusal of the form beside the form", async () => {
    asStaff({ "rpc.send_notice_carrying": { error: { code: "23514", hint: "notice_attachment", message: "refused" } } });
    expect(await sendNotice("sunrise", KEY, input, { issueId: ISSUE, familiesSign: 1 })).toEqual({
      ok: false,
      field: "form",
      error: "That document can't go with this notice: it may have been corrected or withdrawn since. Choose it again.",
    });
  });
});

describe("a notice asking each family for a file (the signing tail's S6)", () => {
  it("sends the file's words through send_notice_carrying(), with no form", async () => {
    const supabase = asStaff({ "rpc.send_notice_carrying": { data: [{ notice_id: NOTICE, recipient_count: 34, no_sign_in_count: 0 }] } });
    expect(await sendNotice("sunrise", KEY, input, { issueId: null, familiesSign: null, asksFile: " A photo of the Aadhaar card " })).toMatchObject({ ok: true });
    const args = supabase.callsFor("rpc.send_notice_carrying")[0]?.args[0] as Record<string, unknown>;
    expect(args.p_asks_file).toBe("A photo of the Aadhaar card");
    expect(args).not.toHaveProperty("p_issue_id");
    expect(args).not.toHaveProperty("p_families_sign");
  });

  it("refuses a file asked with no deadline beside the deadline, and says the database's refusal beside the file", async () => {
    expect(await sendNotice("sunrise", KEY, { ...input, dueOn: "", leadDays: "" }, { issueId: null, familiesSign: null, asksFile: "A photo" })).toEqual({
      ok: false,
      field: "dueOn",
      error: "A file families upload needs a deadline.",
    });
    asStaff({ "rpc.send_notice_carrying": { error: { code: "23514", hint: "notice_attachment", message: "refused" } } });
    expect(await sendNotice("sunrise", KEY, input, { issueId: null, familiesSign: null, asksFile: "A photo" })).toEqual({
      ok: false,
      field: "asksFile",
      error: "Name the file in up to 120 characters.",
    });
  });
});

describe("a notice to families with files the sender added (Harsh, 22 December 2026)", () => {
  const ZOO_FORM = "00000000-0000-4000-8000-0000000000a1";
  const ZOO_MAP = "00000000-0000-4000-8000-0000000000a2";
  const ISSUE = "00000000-0000-4000-8000-0000000000f1";
  const sent = { data: [{ notice_id: NOTICE, recipient_count: 34, no_sign_in_count: 2 }] };

  it("Mrs Rao's form and photo go with the notice, in the order she added them", async () => {
    const supabase = asStaff({ "rpc.send_notice_with_files": sent });
    expect(await sendNotice("sunrise", KEY, input, null, [ZOO_MAP, ZOO_FORM])).toEqual({ ok: true, id: NOTICE, recipients: 34, noSignIn: 2 });
    expect(supabase.callsFor("rpc.send_notice")).toHaveLength(0);
    expect(supabase.callsFor("rpc.send_notice_with_files")[0]?.args[0]).toEqual({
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
      p_files: [ZOO_MAP, ZOO_FORM],
    });
  });

  it("the same notice can also carry a document to sign and ask each family for a file, all sent as one", async () => {
    const supabase = asStaff({ "rpc.send_notice_with_files": sent });
    await sendNotice("sunrise", KEY, input, { issueId: ISSUE, familiesSign: 1, asksFile: "A photo of the Aadhaar card" }, [ZOO_FORM]);
    expect(supabase.callsFor("rpc.send_notice_with_files")[0]?.args[0]).toMatchObject({
      p_files: [ZOO_FORM],
      p_issue_id: ISSUE,
      p_families_sign: 1,
      p_asks_file: "A photo of the Aadhaar card",
    });
    expect(supabase.callsFor("rpc.send_notice_carrying")).toHaveLength(0);
  });

  it("refuses files on a notice to staff, a sixth file, and one that names nothing, before asking who is asking", async () => {
    expect(await sendNotice("sunrise", KEY, { ...input, audience: "staff", targets: [] }, null, [ZOO_FORM])).toEqual({
      ok: false,
      field: "files",
      error: "Only a notice to parents takes files.",
    });
    const six = Array.from({ length: 6 }, (_, i) => `00000000-0000-4000-8000-0000000001a${i}`);
    expect(await sendNotice("sunrise", KEY, input, null, six)).toEqual({ ok: false, field: "files", error: "A notice takes up to 5 files." });
    expect(await sendNotice("sunrise", KEY, input, null, ["x"])).toEqual({
      ok: false,
      field: "files",
      error: "One of the files can't go with this notice. Remove it, then add it again.",
    });
    expect(mockStaffForAction).not.toHaveBeenCalled();
  });

  it("Mrs Rao's notice went out though its answer was lost; sent again with the form added, she is told it has already gone and where to find it", async () => {
    asStaff({ "rpc.send_notice_with_files": { error: { code: "23514", hint: "notice_key_taken", message: "that key belongs to a notice sent without files" } } });
    const gone = {
      ok: false,
      error: "This notice has already gone out, without what you added since. Open it from Notices and press Withdraw & edit: its words are there, ready to add to and send again.",
    };
    expect(await sendNotice("sunrise", KEY, input, null, [ZOO_FORM])).toEqual(gone);
    // The same for a document to sign added after the notice went without one.
    asStaff({ "rpc.send_notice_carrying": { error: { code: "23514", hint: "notice_key_taken", message: "that key belongs to a notice sent carrying nothing" } } });
    expect(await sendNotice("sunrise", KEY, input, { issueId: ISSUE, familiesSign: 1, asksFile: null })).toEqual(gone);
  });

  it("says the database's refusal of a file beside the files", async () => {
    asStaff({ "rpc.send_notice_with_files": { error: { code: "23514", hint: "notice_added_files", message: "refused" } } });
    expect(await sendNotice("sunrise", KEY, input, null, [ZOO_FORM])).toEqual({
      ok: false,
      field: "files",
      error: "One of the files can't go with this notice. Remove it, then add it again.",
    });
  });
});

describe("a notice to staff carrying a template (the signing tail's S5)", () => {
  const TEMPLATE = "00000000-0000-4000-8000-0000000000e1";
  const toStaff = { ...input, audience: "staff", targets: [] };

  it("sends through send_notice_carrying() with the template, and nothing of a form", async () => {
    const supabase = asStaff({ "rpc.send_notice_carrying": { data: [{ notice_id: NOTICE, recipient_count: 12, no_sign_in_count: 0 }] } });
    expect(await sendNotice("sunrise", KEY, toStaff, { templateId: TEMPLATE.toUpperCase() })).toEqual({ ok: true, id: NOTICE, recipients: 12, noSignIn: 0 });
    const args = supabase.callsFor("rpc.send_notice_carrying")[0]?.args[0] as Record<string, unknown>;
    expect(args).toMatchObject({ p_audience: "staff", p_template_id: TEMPLATE, p_due_on: "2026-11-14" });
    expect(args).not.toHaveProperty("p_issue_id");
    expect(args).not.toHaveProperty("p_families_sign");
    expect(supabase.callsFor("rpc.send_notice")).toHaveLength(0);
  });

  it("refuses a template without a deadline, one sent to parents, and a malformed one, before asking who is asking", async () => {
    expect(await sendNotice("sunrise", KEY, { ...toStaff, dueOn: "", leadDays: "" }, { templateId: TEMPLATE })).toEqual({
      ok: false,
      field: "dueOn",
      error: "A notice with a template needs a deadline, so each person knows when to submit.",
    });
    expect(await sendNotice("sunrise", KEY, input, { templateId: TEMPLATE })).toMatchObject({ ok: false, field: "template" });
    expect(await sendNotice("sunrise", KEY, toStaff, { templateId: "x" })).toMatchObject({ ok: false, field: "template" });
    expect(mockStaffForAction).not.toHaveBeenCalled();
  });

  it("says the database's refusal of the template beside the template", async () => {
    asStaff({ "rpc.send_notice_carrying": { error: { code: "23514", hint: "notice_attachment", message: "refused" } } });
    expect(await sendNotice("sunrise", KEY, toStaff, { templateId: TEMPLATE })).toEqual({
      ok: false,
      field: "template",
      error: "That template can't go with this notice: it may have been deleted or unshared since. Choose it again.",
    });
  });
});

describe("JEV's level for a notice just sent (decision 6a)", () => {
  it("asks nothing and records nothing without a JEV key: the sender's choices stand", async () => {
    const supabase = asStaff({ "rpc.send_notice": { data: [{ notice_id: NOTICE, recipient_count: 34, no_sign_in_count: 0 }] } });
    expect(await sendNotice("sunrise", KEY, input)).toMatchObject({ ok: true });
    expect(supabase.callsFor("notices.select")).toHaveLength(0);
    expect(mockCreateAdminClient).not.toHaveBeenCalled();
  });

  it("reads the notice as it was kept, asks JEV about its words, and records the level through Rahat's server", async () => {
    mockJevAsker.mockReturnValue(JEV_SAYS_CLOSED);
    const admin = createMockSupabase({ responses: { "rpc.set_notice_level": { data: null } } });
    mockCreateAdminClient.mockReturnValue(admin);
    asStaff({
      "rpc.send_notice": { data: [{ notice_id: NOTICE, recipient_count: 900, no_sign_in_count: 0 }] },
      "notices.select": { data: KEPT },
    });
    expect(await sendNotice("sunrise", KEY, { ...input, audience: "school", targets: [], dueOn: "", leadDays: "" })).toMatchObject({ ok: true, id: NOTICE });
    expect(JEV_SAYS_CLOSED.ask).toHaveBeenCalledWith(
      { notice: { title: KEPT.title, text: KEPT.body }, sender: "Meera Iyer", audience: "Parents of the whole school" },
      expect.any(Object),
    );
    expect(admin.callsFor("rpc.set_notice_level")[0]?.args[0]).toEqual({
      p_notice_id: NOTICE,
      p_level: "urgent",
      p_confidence: 0.9,
      p_model: "jev-1.14.0",
      p_fell_back: false,
    });
  });

  it("still answers that the notice was sent when recording JEV's level fails", async () => {
    mockJevAsker.mockReturnValue(JEV_SAYS_CLOSED);
    mockCreateAdminClient.mockImplementation(() => {
      throw new Error("SUPABASE_SECRET_KEY is not set");
    });
    asStaff({
      "rpc.send_notice": { data: [{ notice_id: NOTICE, recipient_count: 900, no_sign_in_count: 0 }] },
      "notices.select": { data: KEPT },
    });
    expect(await sendNotice("sunrise", KEY, input)).toMatchObject({ ok: true, id: NOTICE });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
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

describe("reminding about a notice, once (R10)", () => {
  it("asks remind_notice(), redraws the pages and says how many, never who", async () => {
    const supabase = asStaff({ "rpc.remind_notice": { data: 5 } });
    expect(await remindNotice("sunrise", NOTICE)).toEqual({ ok: true, reminded: 5 });
    expect(supabase.callsFor("rpc.remind_notice")[0]?.args[0]).toEqual({ p_notice_id: NOTICE });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("says why it can't, in the page's words, and changes nothing", async () => {
    const refusals: [string, string][] = [
      ["notice_not_yours", "Only the person who sent this notice can remind about it."],
      ["notice_reminded", "You've already reminded them once."],
      ["notice_all_done", "Everyone has done it, so there's nobody to remind."],
      ["notice_withdrawn", "This notice was withdrawn, so there's nothing to remind about."],
      ["notice_no_deadline", "Only a notice with a deadline can be reminded."],
      ["notice_not_to_staff", "Only a notice to staff can be reminded."],
    ];
    for (const [hint, words] of refusals) {
      asStaff({ "rpc.remind_notice": { error: { code: "23514", hint, message: "x" } } });
      expect(await remindNotice("sunrise", NOTICE), hint).toEqual({ ok: false, error: words });
    }
    asStaff({ "rpc.remind_notice": { error: { code: "08006", message: "x" } } });
    expect(await remindNotice("sunrise", NOTICE)).toEqual({ ok: false, error: "Rahat couldn't send the reminder. Please try again." });
    expect(await remindNotice("sunrise", "nope")).toEqual({ ok: false, error: "Only the person who sent this notice can remind about it." });
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });
});

// Decision 11: "Overdue until done or closed by the sender" (should-have a46).
describe("closing an overdue family deadline item", () => {
  it("asks close_notice() and redraws the pages", async () => {
    const supabase = asStaff();
    expect(await closeNotice("sunrise", NOTICE)).toEqual({ ok: true });
    expect(mockStaffForAction).toHaveBeenCalledWith("sunrise");
    expect(supabase.callsFor("rpc.close_notice")[0]?.args[0]).toEqual({ p_notice_id: NOTICE });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("says why it can't, in the page's words, and changes nothing", async () => {
    const refusals: [string, string][] = [
      ["notice_not_yours", "Only the person who sent this notice can close it."],
      ["notice_withdrawn", "This notice was withdrawn, so there's nothing to close."],
      ["notice_closed", "This notice is already closed."],
      ["notice_no_deadline", "Only a notice asking families for something by a day can be closed."],
      ["notice_not_overdue", "A notice can be closed once its deadline has passed."],
    ];
    for (const [hint, words] of refusals) {
      asStaff({ "rpc.close_notice": { error: { code: "23514", hint, message: "x" } } });
      expect(await closeNotice("sunrise", NOTICE), hint).toEqual({ ok: false, error: words });
    }
    asStaff({ "rpc.close_notice": { error: { code: "42501", message: "x" } } });
    expect(await closeNotice("sunrise", NOTICE)).toEqual({ ok: false, error: "Only the person who sent this notice can close it." });
    asStaff({ "rpc.close_notice": { error: { code: "08006", message: "x" } } });
    expect(await closeNotice("sunrise", NOTICE)).toEqual({ ok: false, error: "Rahat couldn't close the notice. Please try again." });
    expect(await closeNotice("sunrise", "nope")).toEqual({ ok: false, error: "Only the person who sent this notice can close it." });
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });
});

describe("Done on a notice", () => {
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
