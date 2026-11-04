import { barJson, chatAnswer } from "@/lib/agent/bar-route";
import { BAR_WORDS } from "@/lib/agent/bar-words";
import { staffForAction } from "@/lib/school/staff-actor";
import { isUuid } from "@/lib/school/sessions";

export const runtime = "nodejs";

/**
 * GET /api/rahat/chat?school=…&chatId=… — one of a member of staff's chats
 * with Rahat, read back for the panel beside the page (the Rahat bar, pull
 * request 6). The panel keeps the current chat while the person moves from
 * page to page, and each page reads it here to draw it again.
 *
 * Who is asking is the signed-in person's staff row in the school in the
 * address (staffForAction); the chat is read under their own sign-in, so
 * only their own chats in this school come back (lib/agent/chat-read.ts).
 * Answers a chat as `{ ok: true, chat: { id, title, messages } }`; refused
 * with words: an address that is not a chat (400), a signed-out person
 * (401), someone not on this school's staff (403), a chat that has gone
 * (404) and the school not answering (502). The parent side's twin is
 * app/api/parent/rahat/chat/route.ts.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const school = url.searchParams.get("school") ?? "";
  const chatId = url.searchParams.get("chatId");
  if (school.length === 0 || school.length > 100 || !isUuid(chatId)) return barJson({ ok: false, error: BAR_WORDS.unreachable }, 400);

  const found = await staffForAction(school);
  if (!found.ok) {
    if (found.refusal === "sign_in") return barJson({ ok: false, error: BAR_WORDS.signIn }, 401);
    if (found.refusal === "not_staff") return barJson({ ok: false, error: BAR_WORDS.notYours }, 403);
    return barJson({ ok: false, error: BAR_WORDS.unreachable }, 502);
  }
  return chatAnswer(found.actor.supabase, { schoolId: found.actor.schoolId, side: "staff" }, chatId);
}
