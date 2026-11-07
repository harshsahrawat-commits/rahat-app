import { NextResponse } from "next/server";
import { resolveApiSession } from "@/lib/supabase/api-session";
import { createRateLimiter } from "@/lib/rate-limit";
import { isValidISODate } from "@/lib/dates";
import { FAMILY_CALENDAR_WORDS as F } from "@/lib/my-calendar/words";

export const runtime = "nodejs";

// A parent answers for a child or two now and then; roomy for a retry, as
// POST /api/parent/notices/[noticeId]/done is.
const limiter = createRateLimiter({ windowMs: 60_000, max: 30 });

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The database's refusals, in the parent's words. */
const REFUSED: Record<string, string> = {
  meeting_not_invited: "That meeting doesn't invite your child.",
  meeting_no_such_day: "It isn't held that day.",
  meeting_cancelled: "That day is cancelled.",
  meeting_over: "That day's meeting is over.",
};

/**
 * POST /api/parent/meetings/[meetingId]/answer — "I can't come" for one child
 * on one day of a meeting or class, or taking it back (the owner's answer 4
 * of 7 November 2026: nobody has to answer; one button tells the organiser).
 * Body: { studentId, on: "YYYY-MM-DD", cantCome: boolean }.
 *
 * answer_meeting() (migration 20261107150000) checks it all again under the
 * parent's own sign-in: the child is theirs and confirmed, the meeting
 * invites the child, it falls on that day, and that day is neither cancelled
 * nor over. The family counts as one: either parent's answer is the
 * family's. Pressing it twice changes nothing.
 */
export async function POST(req: Request, { params }: { params: Promise<{ meetingId: string }> }) {
  const session = await resolveApiSession(req);
  if (!session) return json({ ok: false, error: "Sign in again." }, 401);

  const limit = limiter.check(session.user.id);
  if (!limit.ok) {
    const retryAfterSec = Math.max(1, Math.ceil(limit.retryAfterMs / 1000));
    return json({ ok: false, error: "Too many at once. Wait a moment." }, 429, { "Retry-After": String(retryAfterSec) });
  }

  const { meetingId } = await params;
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    body = null;
  }
  const b = (body ?? {}) as { studentId?: unknown; on?: unknown; cantCome?: unknown };
  if (
    !UUID_RE.test(meetingId) ||
    typeof b.studentId !== "string" ||
    !UUID_RE.test(b.studentId) ||
    typeof b.on !== "string" ||
    !isValidISODate(b.on) ||
    typeof b.cantCome !== "boolean"
  ) {
    return json({ ok: false, error: REFUSED.meeting_not_invited }, 400);
  }

  const { error } = await session.supabase.rpc("answer_meeting", { p_meeting_id: meetingId, p_on: b.on, p_cant_come: b.cantCome, p_student: b.studentId });
  if (error) {
    const said = error.hint ? REFUSED[error.hint] : undefined;
    if (said) return json({ ok: false, error: said }, error.hint === "meeting_not_invited" ? 403 : 409);
    limiter.forget(session.user.id);
    console.error("[parent/meetings/:id/answer] write failed:", error);
    return json({ ok: false, error: F.card.meeting.failed }, 502);
  }
  return json({ ok: true });
}

/** Every parent response is private and uncacheable. */
function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store", ...headers } });
}
