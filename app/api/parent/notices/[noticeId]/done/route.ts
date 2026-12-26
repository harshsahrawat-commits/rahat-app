import { NextResponse } from "next/server";
import { resolveApiSession } from "@/lib/supabase/api-session";
import { createRateLimiter } from "@/lib/rate-limit";
import { CLOSE_WORDS } from "@/lib/notices/closing";

export const runtime = "nodejs";

// A parent presses Done on a handful of notices in a sitting; this is roomy
// for that and a retry or two, as POST /api/parent/cleared is.
const limiter = createRateLimiter({ windowMs: 60_000, max: 30 });

/**
 * POST /api/parent/notices/[noticeId]/done — a parent pressed Done on the
 * page of a notice with a deadline, so it leaves "Waiting for you" and the
 * bell, for the whole family: the first press counts for every child it reached and for each of their parents
 * (mark_notice_done(), migration 20261029180000). The staff side's twin is
 * markNoticeDone (app/actions/notices.ts).
 *
 * No body. The function marks only what the caller may: the rows of the
 * children they have confirmed, on a notice that still stands. Pressing it
 * twice, or on a notice that was withdrawn meanwhile or was never theirs,
 * changes nothing and is no error: the page reads the notice again and shows
 * where it stands. One its sender closed after its deadline (should-have a46)
 * takes no more presses: the database refuses, and the parent is told why.
 */
export async function POST(req: Request, { params }: { params: Promise<{ noticeId: string }> }) {
  const session = await resolveApiSession(req);
  if (!session) {
    return json({ ok: false, error: "Sign in again." }, 401);
  }

  const limit = limiter.check(session.user.id);
  if (!limit.ok) {
    const retryAfterSec = Math.max(1, Math.ceil(limit.retryAfterMs / 1000));
    return json({ ok: false, error: "Too many at once. Wait a moment." }, 429, {
      "Retry-After": String(retryAfterSec),
    });
  }

  const { noticeId } = await params;
  if (!isUuid(noticeId)) {
    return json({ ok: false, error: "That notice wasn't sent to your family." }, 404);
  }

  const { error } = await session.supabase.rpc("mark_notice_done", { p_notice_id: noticeId });
  if (error) {
    if (error.hint === "notice_closed") return json({ ok: false, error: CLOSE_WORDS.errors.familyClosed }, 409);
    limiter.forget(session.user.id);
    console.error("[parent/notices/:id/done] write failed:", error);
    return json({ ok: false, error: "Couldn't save that right now. Try again in a moment." }, 502);
  }
  return json({ ok: true });
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(value: string): boolean {
  return UUID_RE.test(value);
}

/** Every parent response is private and uncacheable. */
function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store", ...headers },
  });
}
