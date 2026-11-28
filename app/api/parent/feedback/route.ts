import { checkFeedbackWords, feedbackRefusal } from "@/lib/feedback/rules";
import { FEEDBACK_WORDS } from "@/lib/feedback/words";
import { isUuid, json, readBody, text } from "@/lib/memory/parent-api";
import { createRateLimiter } from "@/lib/rate-limit";
import { resolveApiSession } from "@/lib/supabase/api-session";

export const runtime = "nodejs";

/**
 * A parent's Feedback and ideas at a school of their children
 * (docs/adapting-plan.md, section 5.8, pull request F1; the owner, 28
 * November 2026): what they tell the Rahat team, in their own words. The
 * staff side's twin is app/actions/feedback.ts. The database holds every rule
 * (migration 20261130090000): a parent sends to a school where they have said
 * yes to a child, reads back only their own, and nobody at the school reads
 * any of it.
 *
 * GET /api/parent/feedback?schoolId=… — what the parent sent there from the
 * parent side, newest first: `{ ok, sent: [{ id, words, sent_at }] }`.
 *
 * POST /api/parent/feedback — one piece. Body `{ schoolId, key, words }`: key
 * is the screen's own id for this Send, so a repeated Send writes one piece.
 * Answers `{ ok }`.
 */

// A parent sends a piece or two in a sitting and reads their list a few
// times; roomy for that and a retry or two.
const limiter = createRateLimiter({ windowMs: 60_000, max: 30 });

async function session(req: Request) {
  const found = await resolveApiSession(req);
  if (!found) return { ok: false as const, response: json({ ok: false, error: "Sign in again." }, 401) };
  const limit = limiter.check(found.user.id);
  if (!limit.ok) {
    const retryAfterSec = Math.max(1, Math.ceil(limit.retryAfterMs / 1000));
    return { ok: false as const, response: json({ ok: false, error: "Too many at once. Wait a moment." }, 429, { "Retry-After": String(retryAfterSec) }) };
  }
  return { ok: true as const, session: found };
}

export async function GET(req: Request) {
  const gate = await session(req);
  if (!gate.ok) return gate.response;
  const schoolId = new URL(req.url).searchParams.get("schoolId") ?? "";
  if (!isUuid(schoolId)) return json({ ok: false, error: FEEDBACK_WORDS.errors.failed }, 400);

  const read = await gate.session.supabase
    .from("feedback_to_rahat")
    .select("id, words, sent_at")
    .eq("school_id", schoolId)
    .eq("written_by", gate.session.user.id)
    .eq("side", "parent")
    .order("sent_at", { ascending: false })
    .limit(200);
  if (read.error) {
    console.error("[parent/feedback] read failed:", read.error.code, read.error.message);
    return json({ ok: false, error: FEEDBACK_WORDS.errors.failed }, 502);
  }
  return json({ ok: true, sent: read.data ?? [] });
}

export async function POST(req: Request) {
  const gate = await session(req);
  if (!gate.ok) return gate.response;
  const body = await readBody(req);
  const schoolId = text(body, "schoolId");
  const key = text(body, "key");
  if (!isUuid(schoolId) || !isUuid(key)) return json({ ok: false, error: FEEDBACK_WORDS.errors.failed }, 400);
  const checked = checkFeedbackWords(body.words);
  if (!checked.ok) return json({ ok: false, error: checked.error }, 400);

  const sent = await gate.session.supabase.rpc("send_feedback", { p_school: schoolId, p_side: "parent", p_words: checked.words, p_key: key });
  if (sent.error) {
    const hint = sent.error.hint ?? null;
    if (!hint?.startsWith("feedback_")) {
      console.error("[parent/feedback] sending failed:", sent.error.code, sent.error.message);
      limiter.forget(gate.session.user.id);
      return json({ ok: false, error: FEEDBACK_WORDS.errors.failed }, 502);
    }
    return json({ ok: false, error: feedbackRefusal(hint) }, hint === "feedback_not_member" ? 403 : 400);
  }
  return json({ ok: true });
}
