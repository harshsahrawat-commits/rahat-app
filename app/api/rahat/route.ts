import { NextResponse } from "next/server";
import { staffAsker } from "@/lib/agent/ask";
import { BAR_WORDS } from "@/lib/agent/bar-words";
import { ask, MAX_WORDS } from "@/lib/agent/socket";
import { eventStream, WIRE_TYPE } from "@/lib/agent/wire";
import { createRateLimiter } from "@/lib/rate-limit";
import { isUuid } from "@/lib/school/sessions";

export const runtime = "nodejs";

// A question takes 2 to 8 steps, and a long one under a minute; the step
// stop ends a fault long before this (the Rahat bar plan, answer S). A
// Vercel Function may run 300 seconds without the Pro plan.
export const maxDuration = 300;

// A person asks a question every few seconds at most; roomy for that and a
// retry or two, and a stop on a page or a script asking in a loop.
const limiter = createRateLimiter({ windowMs: 60_000, max: 20 });

/** The page the question was asked from, as the browser names it: a path, kept short. */
function placeFrom(value: unknown): string | null {
  return typeof value === "string" && value.startsWith("/") && value.length <= 300 ? value : null;
}

/**
 * POST /api/rahat — a question to Rahat from the bar on a member of staff's
 * page (the Rahat bar, pull request 5; the agent plan, "Where the person
 * meets it"). Body `{ school, words, chatId?, place?, requestKey }`: the
 * school is the one in the address, chatId the chat the bar is in (a new
 * chat when left out), place the page it was asked on, and requestKey the
 * browser's own id for this question, so a retried request starts one run.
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
 */
export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await req.json();
    body = typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : {};
  } catch {
    body = {};
  }
  const school = typeof body.school === "string" ? body.school : "";
  const words = typeof body.words === "string" ? body.words : "";
  const chatId = body.chatId === undefined || body.chatId === null || body.chatId === "" ? null : body.chatId;
  const requestKey = body.requestKey;
  if (school.length === 0 || school.length > 100 || !isUuid(requestKey) || (chatId !== null && !isUuid(chatId))) {
    return json({ ok: false, error: BAR_WORDS.unreachable }, 400);
  }
  if (words.trim().length === 0) return json({ ok: false, error: BAR_WORDS.refused.empty }, 400);
  if (words.trim().length > MAX_WORDS) return json({ ok: false, error: BAR_WORDS.refused.too_long }, 400);

  const found = await staffAsker(school);
  if (!found.ok) {
    if (found.refusal === "sign_in") return json({ ok: false, error: BAR_WORDS.signIn }, 401);
    if (found.refusal === "not_staff") return json({ ok: false, error: BAR_WORDS.notYours }, 403);
    return json({ ok: false, error: BAR_WORDS.unreachable }, 502);
  }
  const { asker, deps, tools } = found;
  const limit = limiter.check(asker.userId);
  if (!limit.ok) {
    return json({ ok: false, error: BAR_WORDS.tooMany }, 429, { "Retry-After": String(Math.max(1, Math.ceil(limit.retryAfterMs / 1000))) });
  }

  const events = ask({ asker, words, chatId: chatId as string | null, place: placeFrom(body.place), requestKey: requestKey as string, tools, signal: req.signal }, deps);
  return new Response(
    eventStream(events, (error) => console.error("[rahat] the answer broke off:", error)),
    { headers: { "Content-Type": WIRE_TYPE, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } },
  );
}

function json(body: unknown, status: number, headers: Record<string, string> = {}) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store", ...headers } });
}
