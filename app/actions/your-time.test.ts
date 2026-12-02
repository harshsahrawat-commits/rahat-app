// What Mr Khan can do on Your time at the school in the days after his last
// day (the leaving plan, Part 9, check 8). The database holds every rule
// (migration 20261202230000, proved on a real database in
// supabase/rls.integration.test.ts); these check what the actions ask it, and
// what they tell him.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockSupabase } from "@/lib/test-utils/supabase-mock";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/school/leaver-actor", () => ({ leaverForAction: vi.fn() }));
const signed = vi.fn();
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({ storage: { from: () => ({ createSignedUrl: signed }) } }),
}));

import { leaverForAction } from "@/lib/school/leaver-actor";
import { askOfficeAfterLeaving, leaverFileLink, replyAfterLeaving } from "./your-time";

const SCHOOL = "00000000-0000-4000-8000-0000000000a1";
const KHAN = "00000000-0000-4000-8000-0000000000b1";
const KEY = "00000000-0000-4000-8000-0000000000c1";
const REQUEST = "00000000-0000-4000-8000-0000000000d1";
const FILE = "00000000-0000-4000-8000-0000000000e1";

function asKhan(responses: Record<string, unknown> = {}): MockSupabase {
  const supabase = createMockSupabase({ user: { id: "khan-user" }, responses: responses as never });
  vi.mocked(leaverForAction).mockResolvedValue({
    supabase: supabase as never,
    schoolId: SCHOOL,
    slug: "greenfield",
    schoolName: "Greenfield School",
    staffId: KHAN,
    userId: "khan-user",
    lastDay: "2026-11-16",
    until: "2026-11-18",
  });
  return supabase;
}

beforeEach(() => {
  vi.mocked(leaverForAction).mockReset();
  signed.mockReset();
});

describe("Mr Khan writes to the office on Tuesday 17 November, the day after his last day", () => {
  it("sends his question to the office of his school, and tells him whom it reached", async () => {
    const supabase = asKhan({ "rpc.send_question_after_leaving": { data: [{ request_id: REQUEST, recipient_name: "The office", recipient_label: null }] } });
    const result = await askOfficeAfterLeaving("greenfield", { requestKey: KEY, title: " My October payslip ", body: " The PF line is missing. " });
    expect(result).toEqual({ ok: true, value: { requestId: REQUEST, recipientName: "The office" } });
    expect(supabase.callsFor("rpc.send_question_after_leaving")[0]?.args[0]).toEqual({
      p_school_id: SCHOOL,
      p_request_key: KEY,
      p_title: "My October payslip",
      p_body: "The PF line is missing.",
    });
  });

  it("refuses an empty subject or message in the page's words before asking anyone", async () => {
    expect(await askOfficeAfterLeaving("greenfield", { requestKey: KEY, title: " ", body: "x" })).toMatchObject({ ok: false, field: "title" });
    expect(await askOfficeAfterLeaving("greenfield", { requestKey: KEY, title: "Pay", body: "" })).toMatchObject({ ok: false, field: "body" });
    expect(await askOfficeAfterLeaving("greenfield", { requestKey: KEY, title: "x".repeat(121), body: "y" })).toMatchObject({ ok: false, field: "title" });
    expect(leaverForAction).not.toHaveBeenCalled();
  });

  it("tells him plainly when nobody is in the office today", async () => {
    asKhan({ "rpc.send_question_after_leaving": { data: null, error: { code: "23514", message: "x", hint: "request_nobody" } } });
    const result = await askOfficeAfterLeaving("greenfield", { requestKey: KEY, title: "Pay", body: "Hello" });
    expect(result).toEqual({ ok: false, error: "Nobody is in the office today to receive it. Try again on the next school day." });
  });

  it("tells him the office has closed his question when it closed it while he was writing, rather than to try again", async () => {
    asKhan({ "rpc.reply_to_request": { data: null, error: { code: "23514", message: "x", hint: "request_closed" } } });
    const result = await replyAfterLeaving("greenfield", { requestId: REQUEST, messageKey: KEY, body: "Any news?" });
    expect(result).toEqual({ ok: false, error: "The office has closed this question, so this can't be sent." });
  });

  it("writes again on his own question with reply_to_request", async () => {
    const supabase = asKhan({ "rpc.reply_to_request": { data: "m1" } });
    expect(await replyAfterLeaving("greenfield", { requestId: REQUEST, messageKey: KEY, body: "Thank you." })).toEqual({ ok: true, value: undefined });
    expect(supabase.callsFor("rpc.reply_to_request")[0]?.args[0]).toEqual({ p_request_id: REQUEST, p_message_key: KEY, p_body: "Thank you.", p_drafted: false });
  });
});

describe("On Thursday 19 November, after his two days, nothing he sends goes", () => {
  it("tells him his time at the school has ended and asks the database nothing", async () => {
    vi.mocked(leaverForAction).mockResolvedValue(null);
    const over = "Your time at the school has ended, so this can't be sent.";
    expect(await askOfficeAfterLeaving("greenfield", { requestKey: KEY, title: "Pay", body: "Hello" })).toEqual({ ok: false, error: over });
    expect(await replyAfterLeaving("greenfield", { requestId: REQUEST, messageKey: KEY, body: "Hello" })).toEqual({ ok: false, error: over });
    expect(await leaverFileLink("greenfield", FILE)).toEqual({ ok: false, error: over });
    expect(signed).not.toHaveBeenCalled();
  });
});

describe("Mr Khan downloads one of his own files on 17 November", () => {
  it("signs a link only after his own client finds the file, for his school", async () => {
    const supabase = asKhan({ "files.select": { data: { storage_path: `${SCHOOL}/u/plan.pdf`, original_name: "Plan.pdf" } } });
    signed.mockResolvedValue({ data: { signedUrl: "https://storage.example/plan" }, error: null });
    expect(await leaverFileLink("greenfield", FILE)).toEqual({ ok: true, value: "https://storage.example/plan" });
    expect(supabase.callsFor("files").map((c) => [c.method, ...c.args])).toEqual(
      expect.arrayContaining([
        ["eq", "id", FILE],
        ["eq", "school_id", SCHOOL],
      ]),
    );
    expect(signed).toHaveBeenCalledWith(`${SCHOOL}/u/plan.pdf`, expect.any(Number), { download: "Plan.pdf" });
  });

  it("gives no link for a file his own client cannot read, such as a colleague's", async () => {
    asKhan({ "files.select": { data: null } });
    expect(await leaverFileLink("greenfield", FILE)).toEqual({ ok: false, error: "That file couldn't be opened. Try again." });
    expect(signed).not.toHaveBeenCalled();
  });
});
