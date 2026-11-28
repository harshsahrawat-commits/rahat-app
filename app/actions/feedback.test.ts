import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";

/**
 * Feedback and ideas from the staff side, with the sign-in mocked. The
 * database's part (only the school's staff today, the key, the limits, and
 * nobody but the writer and the Rahat team reading it) is proven in the RLS
 * suite; here: who may ask, what is sent, and each refusal in words.
 */

const { mockStaffForAction } = vi.hoisted(() => ({ mockStaffForAction: vi.fn() }));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { revalidatePath } from "next/cache";
import { FEEDBACK_WORDS } from "@/lib/feedback/words";
import { sendStaffFeedback } from "./feedback";

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const KEY = "bbbbbbbb-0000-4000-8000-000000000002";

function staff(answer: { data?: unknown; error?: unknown }) {
  const supabase = createMockSupabase({ user: { id: "user-sharma" }, responses: { "rpc.send_feedback": answer } });
  mockStaffForAction.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, slug: "dev-school", staffId: "staff-sharma" } });
  return supabase;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("sendStaffFeedback", () => {
  it("sends the trimmed words through the person's own session, as staff, with the screen's key", async () => {
    const supabase = staff({ data: "feedback-1", error: null });
    expect(await sendStaffFeedback({ school: "dev-school", words: "  Attendance every period, please.  ", key: KEY })).toEqual({ ok: true });
    expect(mockStaffForAction).toHaveBeenCalledWith("dev-school");
    expect(supabase.callsFor("rpc.send_feedback")[0]!.args).toEqual([
      { p_school: SCHOOL, p_side: "staff", p_words: "Attendance every period, please.", p_key: KEY },
    ]);
    expect(revalidatePath).toHaveBeenCalledWith("/dev-school/feedback");
  });

  it("asks nobody for nothing to send, too many words, or a request with no school or key", async () => {
    expect(await sendStaffFeedback({ school: "dev-school", words: "   ", key: KEY })).toEqual({ ok: false, error: FEEDBACK_WORDS.errors.empty });
    expect(await sendStaffFeedback({ school: "dev-school", words: "x".repeat(4001), key: KEY })).toEqual({ ok: false, error: FEEDBACK_WORDS.errors.tooLong });
    expect(await sendStaffFeedback({ school: "", words: "An idea", key: KEY })).toEqual({ ok: false, error: FEEDBACK_WORDS.errors.failed });
    expect(await sendStaffFeedback({ school: "dev-school", words: "An idea", key: "not-a-key" })).toEqual({ ok: false, error: FEEDBACK_WORDS.errors.failed });
    expect(mockStaffForAction).not.toHaveBeenCalled();
  });

  it("says why it was refused: not on the staff, too many today, or something failed", async () => {
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "not_staff" });
    expect(await sendStaffFeedback({ school: "dev-school", words: "An idea", key: KEY })).toEqual({ ok: false, error: FEEDBACK_WORDS.errors.notMember });
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "sign_in" });
    expect(await sendStaffFeedback({ school: "dev-school", words: "An idea", key: KEY })).toEqual({ ok: false, error: FEEDBACK_WORDS.errors.failed });

    staff({ data: null, error: { code: "23514", hint: "feedback_too_many", message: "twenty" } });
    expect(await sendStaffFeedback({ school: "dev-school", words: "An idea", key: KEY })).toEqual({ ok: false, error: FEEDBACK_WORDS.errors.tooMany });
    expect(console.error).not.toHaveBeenCalled();
    staff({ data: null, error: { code: "42501", hint: "feedback_not_member", message: "staff" } });
    expect(await sendStaffFeedback({ school: "dev-school", words: "An idea", key: KEY })).toEqual({ ok: false, error: FEEDBACK_WORDS.errors.notMember });
    staff({ data: null, error: { code: "08006", message: "down" } });
    expect(await sendStaffFeedback({ school: "dev-school", words: "An idea", key: KEY })).toEqual({ ok: false, error: FEEDBACK_WORDS.errors.failed });
    expect(console.error).toHaveBeenCalledTimes(1);
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});
