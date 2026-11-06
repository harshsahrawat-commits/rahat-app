import { barJson } from "@/lib/agent/bar-route";
import { BAR_WORDS } from "@/lib/agent/bar-words";
import { readReminders } from "@/lib/reminders/read";
import { shownReminder } from "@/lib/reminders/view";
import { staffForAction } from "@/lib/school/staff-actor";

export const runtime = "nodejs";

/**
 * GET /api/rahat/reminders?school=… — a member of staff's reminders at the
 * school in the address, for the Reminders list on Your chats (the owner, 6
 * November 2026, answering #622): the set ones by when they show next, then
 * the latest finished or stopped ones.
 *
 * Who is asking is the signed-in person's staff row in that school
 * (staffForAction); the reminders are read under their own sign-in, so only
 * their own come back (lib/reminders/read.ts). Answers
 * `{ ok: true, reminders: [{ id, words, when, next, due, doneOn, stoppedOn }] }`;
 * refused with words: no school (400), a signed-out person (401), someone
 * not on this school's staff (403) and the school not answering (502).
 */
export async function GET(req: Request) {
  const school = new URL(req.url).searchParams.get("school") ?? "";
  if (school.length === 0 || school.length > 100) return barJson({ ok: false, error: BAR_WORDS.unreachable }, 400);

  const found = await staffForAction(school);
  if (!found.ok) {
    if (found.refusal === "sign_in") return barJson({ ok: false, error: BAR_WORDS.signIn }, 401);
    if (found.refusal === "not_staff") return barJson({ ok: false, error: BAR_WORDS.notYours }, 403);
    return barJson({ ok: false, error: BAR_WORDS.unreachable }, 502);
  }
  const { actor } = found;
  try {
    const now = new Date();
    const reminders = await readReminders(actor.supabase, actor.schoolId);
    return barJson({ ok: true, reminders: reminders.map((r) => shownReminder(r, now)) }, 200);
  } catch (error) {
    console.error("[rahat] reminders could not be read:", error instanceof Error ? error.message : "error");
    return barJson({ ok: false, error: BAR_WORDS.unreachable }, 502);
  }
}
