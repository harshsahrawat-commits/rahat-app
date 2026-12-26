import { staffAsker } from "@/lib/agent/ask";
import { barJson, overLimit, questionFrom, streamed } from "@/lib/agent/bar-route";
import { BAR_WORDS } from "@/lib/agent/bar-words";
import { ask } from "@/lib/agent/socket";

export const runtime = "nodejs";

// A question takes 2 to 8 steps, and a long one under a minute; the step
// stop ends a fault long before this (the Rahat bar plan, answer S). A
// Vercel Function may run 300 seconds without the Pro plan.
export const maxDuration = 300;

/**
 * POST /api/rahat — a question to Rahat from the bar on a member of staff's
 * page (the Rahat bar, pull request 5; docs/rahat-bar.md,
 * section 2). Body `{ school, words, chatId?, place?, requestKey, spoken?, after? }`:
 * the school is the one in the address, chatId the chat the bar is in (a new
 * chat when left out), place the page it was asked on, requestKey the
 * browser's own id for this question, so a retried request starts one run,
 * spoken "no" when no word of it was spoken, so a child's name in it
 * counts as typed (#1550), and after the request Rahat last answered with
 * "Which Section?", so a reply naming a Section opens it (#1583).
 *
 * Who is asking is the signed-in person's staff row in that school, re-read
 * here (staffAsker, lib/agent/ask.ts); everything Rahat reads, it reads
 * under the person's own sign-in. The answer streams back as lines of JSON,
 * one socket event a line (lib/agent/wire.ts): a page to open, the chat and
 * run, Rahat's words as they come, and the end with the line to show in
 * place of an answer, if any. When the person closes the bar or leaves, the
 * stream is cancelled and the run is recorded as cancelled.
 *
 * Refused before any model runs: a body that is not a question (400), a
 * signed-out person (401), someone who is not on this school's staff (403),
 * too many questions in a minute (429), and the school not answering (502).
 * The parent side's twin is app/api/parent/rahat/route.ts.
 */
export async function POST(req: Request) {
  const read = await questionFrom(req);
  if (!read.ok) return read.response;
  const { question } = read;
  const school = typeof question.body.school === "string" ? question.body.school : "";
  if (school.length === 0 || school.length > 100) return barJson({ ok: false, error: BAR_WORDS.unreachable }, 400);

  // The page it was asked on, so "this document" is the one open there (lib/agent/tools/documents.ts).
  const found = await staffAsker(school, question.place);
  if (!found.ok) {
    if (found.refusal === "sign_in") return barJson({ ok: false, error: BAR_WORDS.signIn }, 401);
    if (found.refusal === "not_staff") return barJson({ ok: false, error: BAR_WORDS.notYours }, 403);
    return barJson({ ok: false, error: BAR_WORDS.unreachable }, 502);
  }
  const { asker, deps, tools } = found;
  const limited = overLimit(asker.userId);
  if (limited) return limited;

  const { words, chatId, place, requestKey, typed, after } = question;
  return streamed(ask({ asker, words, chatId, place, requestKey, typed, after, tools, signal: req.signal }, deps));
}
