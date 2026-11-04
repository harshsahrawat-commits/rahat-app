import { barJson, chatAnswer } from "@/lib/agent/bar-route";
import { BAR_WORDS } from "@/lib/agent/bar-words";
import { isUuid } from "@/lib/school/sessions";
import { resolveApiSession } from "@/lib/supabase/api-session";

export const runtime = "nodejs";

/**
 * GET /api/parent/rahat/chat?schoolId=…&chatId=… — one of a parent's chats
 * with Rahat, read back for the panel beside the page (the Rahat bar, pull
 * request 6), as on the staff side (app/api/rahat/chat/route.ts). The Your
 * chats page (pull request 7) leaves the school out: its list holds every
 * school of the family's, and the chat answers with its own.
 *
 * Who is asking is the session every parent endpoint shares, cookie or
 * bearer (lib/supabase/api-session.ts). The chat is read under the parent's
 * own sign-in, so the database's own rule returns it only while they have a
 * confirmed child at that school, and only their parent-side chats there
 * (lib/agent/chat-read.ts). Refused with words: an address that is not a
 * chat (400), a signed-out person (401), a chat that has gone or is not
 * theirs here (404) and the school not answering (502).
 */
export async function GET(req: Request) {
  const session = await resolveApiSession(req);
  if (!session) return barJson({ ok: false, error: BAR_WORDS.signIn }, 401);
  const url = new URL(req.url);
  const schoolId = url.searchParams.get("schoolId");
  const chatId = url.searchParams.get("chatId");
  if ((schoolId !== null && !isUuid(schoolId)) || !isUuid(chatId)) return barJson({ ok: false, error: BAR_WORDS.unreachable }, 400);
  return chatAnswer(session.supabase, { schoolId, side: "parent" }, chatId);
}
