import { NextResponse } from "next/server";
import { resolveApiSession } from "@/lib/supabase/api-session";
import { createRateLimiter } from "@/lib/rate-limit";
import { noticesCopy } from "@/lib/notices/compose";
import { DEFAULT_TERMS } from "@/lib/terms";

export const runtime = "nodejs";

// The form searches as the person types, a little after each pause.
const limiter = createRateLimiter({ windowMs: 60_000, max: 120 });

const words = noticesCopy(DEFAULT_TERMS).errors;

/** At most this many children come back; notice_children() holds the same limit. */
const CHILDREN_LIMIT = 20;

/**
 * GET /api/notices/children?school=<id>&q=<name or admission number> — the
 * children whose parents the signed-in member of staff may write a notice
 * to, for "One child's parents" on "Write a notice": at most twenty, by name,
 * each with their Section today.
 *
 * A read for the staff side's form, so a route and not a server action (as
 * GET /api/notices/reach). notice_children() (migration 20261029180000) finds
 * only children within the caller's reach for "Send notices to parents", the
 * same check send_notice() makes, and answers nothing for fewer than two
 * letters.
 */
export async function GET(req: Request) {
  const session = await resolveApiSession(req);
  if (!session) return json({ ok: false, error: words.signIn }, 401);

  const limit = limiter.check(session.user.id);
  if (!limit.ok) {
    const retryAfterSec = Math.max(1, Math.ceil(limit.retryAfterMs / 1000));
    return json({ ok: false, error: "Too many at once. Wait a moment." }, 429, { "Retry-After": String(retryAfterSec) });
  }

  const url = new URL(req.url);
  const school = url.searchParams.get("school") ?? "";
  const q = (url.searchParams.get("q") ?? "").trim();
  if (!isUuid(school) || q.length > 100) return json({ ok: false, error: words.tryAgain }, 400);
  if (q.length < 2) return json({ ok: true, children: [] });

  const { data, error } = await session.supabase.rpc("notice_children", { p_school_id: school, p_search: q });
  if (error) {
    limiter.forget(session.user.id);
    console.error("[notices/children] notice_children failed:", error);
    return json({ ok: false, error: words.tryAgain }, 502);
  }
  const children = (data ?? []).map((c) => ({
    id: c.student_id,
    name: c.full_name,
    admissionNo: c.admission_no,
    place: c.place,
  }));
  return json({ ok: true, children, more: children.length >= CHILDREN_LIMIT });
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(value: string): boolean {
  return UUID_RE.test(value);
}

/** Every answer is about one person's reach, so private and never cached. */
function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store", ...headers } });
}
