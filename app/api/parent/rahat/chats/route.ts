import { barJson, chatsAnswer } from "@/lib/agent/bar-route";
import { BAR_WORDS } from "@/lib/agent/bar-words";
import { resolveApiSession } from "@/lib/supabase/api-session";

export const runtime = "nodejs";

/**
 * GET /api/parent/rahat/chats?q=… — a parent's chats with Rahat, newest
 * first, for the Your chats page (the Rahat bar, pull request 7), as on the
 * staff side (app/api/rahat/chats/route.ts). A family's children can be at
 * two schools, so the list holds the parent's chats at each of them, each
 * naming its school.
 *
 * Who is asking is the session every parent endpoint shares, cookie or
 * bearer (lib/supabase/api-session.ts). The list is read under the parent's
 * own sign-in, so the database's own rule returns only their parent-side
 * chats at schools where they have a confirmed child
 * (lib/agent/chat-read.ts). Refused with words: a search too long (400), a
 * signed-out person (401) and the school not answering (502).
 */
export async function GET(req: Request) {
  const session = await resolveApiSession(req);
  if (!session) return barJson({ ok: false, error: BAR_WORDS.signIn }, 401);
  const url = new URL(req.url);
  return chatsAnswer(session.supabase, { schoolId: null, side: "parent" }, url.searchParams.get("q"));
}
