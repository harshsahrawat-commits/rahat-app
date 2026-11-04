import { barJson, chatsAnswer } from "@/lib/agent/bar-route";
import { BAR_WORDS } from "@/lib/agent/bar-words";
import { staffForAction } from "@/lib/school/staff-actor";

export const runtime = "nodejs";

/**
 * GET /api/rahat/chats?school=…&q=… — a member of staff's chats with Rahat
 * at the school in the address, newest first, for the Your chats page (the
 * Rahat bar, pull request 7). With `q`, only the chats whose name or any
 * message holds those words.
 *
 * Who is asking is the signed-in person's staff row in that school
 * (staffForAction); the list is read under their own sign-in, so only their
 * own chats come back, never a colleague's (lib/agent/chat-read.ts). Answers
 * `{ ok: true, chats: [{ id, title, schoolId, lastMessageAt }] }`; refused
 * with words: no school or a search too long (400), a signed-out person
 * (401), someone not on this school's staff (403) and the school not
 * answering (502). The parent side's twin is
 * app/api/parent/rahat/chats/route.ts.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const school = url.searchParams.get("school") ?? "";
  if (school.length === 0 || school.length > 100) return barJson({ ok: false, error: BAR_WORDS.unreachable }, 400);

  const found = await staffForAction(school);
  if (!found.ok) {
    if (found.refusal === "sign_in") return barJson({ ok: false, error: BAR_WORDS.signIn }, 401);
    if (found.refusal === "not_staff") return barJson({ ok: false, error: BAR_WORDS.notYours }, 403);
    return barJson({ ok: false, error: BAR_WORDS.unreachable }, 502);
  }
  return chatsAnswer(found.actor.supabase, { schoolId: found.actor.schoolId, side: "staff" }, url.searchParams.get("q"));
}
