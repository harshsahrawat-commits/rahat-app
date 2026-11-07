import { NextResponse } from "next/server";
import { resolveApiSession } from "@/lib/supabase/api-session";
import { createRateLimiter } from "@/lib/rate-limit";
import { MEETING_FORM_WORDS, readInvites } from "@/lib/my-calendar/meeting-form";

export const runtime = "nodejs";

// The form asks a moment after each change to who is invited: a few dozen a
// minute at most, even ticking Sections one by one.
const limiter = createRateLimiter({ windowMs: 60_000, max: 120 });

const words = MEETING_FORM_WORDS;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * GET /api/meetings/reach?school=<id>&invites=<[{audience, targets}] as JSON>
 * — how many families and colleagues a meeting's invitations reach today,
 * and how many of those families have no parent on Rahat yet, so the New
 * meeting or class form can say it before Add ("Reaches 12 families and 1
 * colleague."). Nothing is added.
 *
 * A read for the staff side's form, so a route and not a server action, as
 * GET /api/notices/reach is. meeting_reach() (migration 20261107150000)
 * makes the same checks as adding, through the caller's own client: staff
 * of the school today, and every invitation within their reach.
 */
export async function GET(req: Request) {
  const session = await resolveApiSession(req);
  if (!session) return json({ ok: false, error: words.errors.signIn }, 401);

  const limit = limiter.check(session.user.id);
  if (!limit.ok) {
    const retryAfterSec = Math.max(1, Math.ceil(limit.retryAfterMs / 1000));
    return json({ ok: false, error: "Too many at once. Wait a moment." }, 429, { "Retry-After": String(retryAfterSec) });
  }

  const url = new URL(req.url);
  const school = url.searchParams.get("school") ?? "";
  const invites = readInvites(url.searchParams.get("invites"));
  if (!UUID_RE.test(school) || !invites) return json({ ok: false, error: words.errors.invites }, 400);

  const { data, error } = await session.supabase.rpc("meeting_reach", { p_school_id: school, p_invites: invites });
  if (error) {
    if (error.hint === "meeting_out_of_reach" || error.hint === "meeting_audience_unknown" || error.hint === "meeting_invites") {
      return json({ ok: false, error: words.errors.outOfReach }, 403);
    }
    if (error.hint === "meeting_not_staff" || error.code === "42501") return json({ ok: false, error: words.errors.notStaff }, 403);
    limiter.forget(session.user.id);
    console.error("[meetings/reach] meeting_reach failed:", error);
    return json({ ok: false, error: words.reachFailed }, 502);
  }
  const row = data?.[0];
  return json({ ok: true, families: row?.family_count ?? 0, noSignIn: row?.no_sign_in_count ?? 0, colleagues: row?.staff_count ?? 0 });
}

/** Every answer is about one person's reach, so private and never cached. */
function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store", ...headers } });
}
