// The family's read of their child's attendance rules and where the child stands (docs/attendance-rules.md).
import { NextResponse } from "next/server";
import { todayInIndia } from "@/lib/attendance/register";
import { childRules, type ParentRuleRow } from "@/lib/attendance-rules/parent";
import { childPlaces, type ParentCalendarRow } from "@/lib/calendar/parent";
import { collapseToDays } from "@/lib/parent/attendance";
import { createRateLimiter } from "@/lib/rate-limit";
import { resolveApiSession } from "@/lib/supabase/api-session";

export const runtime = "nodejs";

// Its own limiter: the child's page asks this from two sections at once.
const limiter = createRateLimiter({ windowMs: 60_000, max: 60 });

/**
 * GET /api/parent/children/[studentId]/attendance-rules — the attendance rules
 * of one child's Class this school year, with where the child stands against
 * each today, and the school days still to come for the child, which the
 * leave form counts a leave against (the owner's answer 1a of 22 November
 * 2026; docs/attendance-rules.md).
 *
 * The boundaries are parent_child_attendance_rules(), parent_child_attendance(),
 * parent_child_calendar() and parent_child_leaves(), each gated by
 * is_guardian_of(), and the count is lib/attendance-rules/count.ts, the one
 * every screen uses; a leave already told comes off the days the child can
 * still miss. Never who set a rule.
 *
 * 404, never 403, for anyone else's child, an archived one or a made-up id, in
 * the identity endpoint's words; a child with no rule this year is a 200 with
 * none.
 */
export async function GET(req: Request, { params }: { params: Promise<{ studentId: string }> }) {
  const session = await resolveApiSession(req);
  if (!session) return json({ ok: false, error: "Sign in again." }, 401);

  const limit = limiter.check(session.user.id);
  if (!limit.ok) {
    const retryAfterSec = Math.max(1, Math.ceil(limit.retryAfterMs / 1000));
    return json({ ok: false, error: "Too many at once. Wait a moment." }, 429, { "Retry-After": String(retryAfterSec) });
  }

  const { studentId } = await params;
  if (!UUID_RE.test(studentId)) return json({ ok: false, error: "That child isn't on your list." }, 404);

  const [child, rules, attendance, calendar, leaves] = await Promise.all([
    session.supabase.from("students").select("id").eq("id", studentId).is("archived_at", null).maybeSingle(),
    session.supabase.rpc("parent_child_attendance_rules", { stu: studentId }),
    session.supabase.rpc("parent_child_attendance", { stu: studentId }),
    session.supabase.rpc("parent_child_calendar", { stu: studentId }),
    session.supabase.rpc("parent_child_leaves", { stu: studentId }),
  ]);
  const failure = child.error ?? rules.error ?? attendance.error ?? calendar.error ?? leaves.error;
  if (failure) {
    // Never the parent's fault: give the rate slot back for a genuine retry.
    limiter.forget(session.user.id);
    console.error("[parent/children/:id/attendance-rules] read failed:", failure);
    return json({ ok: false, error: "Couldn't load right now. Try again in a moment." }, 502);
  }
  if (!child.data) return json({ ok: false, error: "That child isn't on your list." }, 404);

  return json({
    ok: true,
    rules: childRules(
      (rules.data ?? []) as ParentRuleRow[],
      collapseToDays(attendance.data ?? []),
      childPlaces((calendar.data ?? []) as ParentCalendarRow[]),
      todayInIndia(),
      (leaves.data ?? []).map((l) => ({ startsOn: l.starts_on, endsOn: l.ends_on, withdrawnAt: l.withdrawn_at })),
    ),
  });
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Every parent response is private and uncacheable: one family's register. */
function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store", ...headers } });
}
