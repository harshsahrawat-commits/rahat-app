import { NextResponse } from "next/server";
import { resolveApiSession } from "@/lib/supabase/api-session";
import { createRateLimiter } from "@/lib/rate-limit";
import { isNoticeAudience, noticesCopy } from "@/lib/notices/compose";
import { DEFAULT_TERMS } from "@/lib/terms";

export const runtime = "nodejs";

// The form asks once each time the person changes who a notice is for: a few
// dozen a minute at most, even ticking Classes one by one.
const limiter = createRateLimiter({ windowMs: 60_000, max: 120 });

const words = noticesCopy(DEFAULT_TERMS).errors;

/**
 * GET /api/notices/reach?school=<id>&audience=<audience>&targets=<id,id> —
 * how many a notice to this audience would reach today, and how many of
 * those children have no parent on Rahat yet, so "Write a notice" can say it
 * before Send ("Reaches 34 families today."). Nothing is sent.
 *
 * A read for the staff side's form, so a route and not a server action:
 * server actions run one at a time and are for changes (Next.js, "Backend for
 * frontend"). notice_reach() (migration 20261029180000) makes the same checks
 * as sending, through the caller's own client: staff of the school today, and
 * an audience within their reach.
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
  const audience = url.searchParams.get("audience") ?? "";
  const targets = (url.searchParams.get("targets") ?? "").split(",").filter(Boolean);
  if (!isUuid(school) || !isNoticeAudience(audience) || targets.length > 100 || !targets.every(isUuid)) {
    return json({ ok: false, error: words.gone }, 400);
  }

  const { data, error } = await session.supabase.rpc("notice_reach", {
    p_school_id: school,
    p_audience: audience,
    p_targets: targets,
  });
  if (error) {
    if (error.hint === "notice_out_of_reach" || error.hint === "notice_audience_unknown") {
      return json({ ok: false, error: words.gone }, 403);
    }
    if (error.hint === "notice_not_staff" || error.code === "42501") return json({ ok: false, error: words.notStaff }, 403);
    limiter.forget(session.user.id);
    console.error("[notices/reach] notice_reach failed:", error);
    return json({ ok: false, error: words.tryAgain }, 502);
  }
  const row = data?.[0];
  return json({ ok: true, count: row?.recipient_count ?? 0, noSignIn: row?.no_sign_in_count ?? 0 });
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(value: string): boolean {
  return UUID_RE.test(value);
}

/** Every answer is about one person's reach, so private and never cached. */
function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store", ...headers } });
}
