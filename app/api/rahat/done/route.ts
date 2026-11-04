import { barJson, doneAnswer } from "@/lib/agent/bar-route";
import { BAR_WORDS } from "@/lib/agent/bar-words";
import { staffForAction } from "@/lib/school/staff-actor";

export const runtime = "nodejs";

/**
 * GET /api/rahat/done?school=… — the changes Rahat carried out for a member
 * of staff at the school in the address, the newest first, for "What Rahat
 * did for you" on the Your chats page (the Rahat bar, pull request 8c),
 * where each can be undone for 30 minutes.
 *
 * Who is asking is the signed-in person's staff row in that school
 * (staffForAction); the changes are read under their own sign-in, so only
 * their own come back (lib/agent/chat-read.ts, readDoneChanges). Answers
 * `{ ok: true, changes: [{ stepId, summary, doneAt, undo, cannotUndo, chat }] }`;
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
  return doneAnswer(found.actor.supabase, { schoolId: found.actor.schoolId, side: "staff" });
}
