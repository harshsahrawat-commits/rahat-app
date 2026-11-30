"use server";

/**
 * Sending feedback or an idea to the Rahat team from the staff side
 * (docs/adapting-plan.md, section 5.8, pull request F1; the owner, 28
 * November 2026). Who is asking is re-read from their sign-in
 * (staffForAction, which calls getUser), and the row is written through
 * their own session by send_feedback() (migration 20261130190000), which
 * checks again that they are on the school's staff today. Only the Rahat
 * team and the person read it back: nothing goes to the school.
 *
 * The key is the screen's own id for this Send, so a second press finds the
 * row the first one made.
 */

import { revalidatePath } from "next/cache";
import { checkFeedbackWords, feedbackRefusal } from "@/lib/feedback/rules";
import { FEEDBACK_WORDS } from "@/lib/feedback/words";
import { staffForAction } from "@/lib/school/staff-actor";

export type FeedbackResult = { ok: true } | { ok: false; error: string };

const KEY = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function sendStaffFeedback(input: { school: string; words: string; key: string }): Promise<FeedbackResult> {
  if (typeof input?.school !== "string" || input.school.length === 0 || input.school.length > 100 || typeof input.key !== "string" || !KEY.test(input.key)) {
    return { ok: false, error: FEEDBACK_WORDS.errors.failed };
  }
  const checked = checkFeedbackWords(input.words);
  if (!checked.ok) return checked;

  const found = await staffForAction(input.school);
  if (!found.ok) return { ok: false, error: found.refusal === "not_staff" ? FEEDBACK_WORDS.errors.notMember : FEEDBACK_WORDS.errors.failed };
  const { actor } = found;

  const sent = await actor.supabase.rpc("send_feedback", { p_school: actor.schoolId, p_side: "staff", p_words: checked.words, p_key: input.key });
  if (sent.error) {
    if (!sent.error.hint?.startsWith("feedback_")) console.error("[feedback] sending failed:", sent.error.code, sent.error.message);
    return { ok: false, error: feedbackRefusal(sent.error.hint) };
  }
  revalidatePath(`/${actor.slug}/feedback`);
  return { ok: true };
}
