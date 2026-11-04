import { parentAsker } from "@/lib/agent/ask";
import { barJson, overLimit, questionFrom, streamed } from "@/lib/agent/bar-route";
import { BAR_WORDS } from "@/lib/agent/bar-words";
import { ask } from "@/lib/agent/socket";
import { isUuid } from "@/lib/school/sessions";
import { resolveApiSession } from "@/lib/supabase/api-session";

export const runtime = "nodejs";

// As the staff side's route: the step stop ends a fault long before this.
export const maxDuration = 300;

/**
 * POST /api/parent/rahat — a question to Rahat from the bar on a parent's
 * page (the Rahat bar, pull request 5: "Parents get it too"). Body
 * `{ schoolId, words, chatId?, place?, requestKey }`: the school is one of
 * the parent's children's (the bar takes it from the child whose page it is
 * on, or the first child); the rest is as on the staff side
 * (app/api/rahat/route.ts).
 *
 * Who is asking is the session every parent endpoint shares, cookie or
 * bearer (lib/supabase/api-session.ts), and the school must be one where
 * they have a confirmed child (parentAsker, lib/agent/ask.ts). A parent's
 * chats are their own, on the parent side, apart from any they keep as
 * staff. Rahat reads only what the parent may: what their own pages show
 * about their own children at that school (lib/agent/tools/parents.ts).
 *
 * Refused before any model runs: a body that is not a question (400), a
 * signed-out person (401), a school where they have no confirmed child
 * (403), too many questions in a minute (429), and the school not answering
 * (502).
 */
export async function POST(req: Request) {
  const session = await resolveApiSession(req);
  if (!session) return barJson({ ok: false, error: BAR_WORDS.signIn }, 401);
  const read = await questionFrom(req);
  if (!read.ok) return read.response;
  const { question } = read;
  const schoolId = question.body.schoolId;
  if (!isUuid(schoolId)) return barJson({ ok: false, error: BAR_WORDS.unreachable }, 400);

  const found = await parentAsker(session, schoolId);
  if (!found.ok) {
    if (found.refusal === "not_parent") return barJson({ ok: false, error: BAR_WORDS.notYourSchool }, 403);
    return barJson({ ok: false, error: BAR_WORDS.unreachable }, 502);
  }
  const { asker, deps, tools } = found;
  const limited = overLimit(asker.userId);
  if (limited) return limited;

  const { words, chatId, place, requestKey } = question;
  return streamed(ask({ asker, words, chatId, place, requestKey, tools, signal: req.signal }, deps));
}
