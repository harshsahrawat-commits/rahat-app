// The family's read of their child's tests from today on, for the leave form (docs/attendance-rules.md).
import { NextResponse } from "next/server";
import { todayInIndia } from "@/lib/attendance/register";
import { createRateLimiter } from "@/lib/rate-limit";
import { resolveApiSession } from "@/lib/supabase/api-session";

export const runtime = "nodejs";

const limiter = createRateLimiter({ windowMs: 60_000, max: 60 });

/** A test of the child's from today on: the day, its name and its subject, never a mark. */
type ChildTest = { day: string; name: string; subject: string };

/**
 * GET /api/parent/children/[studentId]/tests — one child's tests from today
 * on, so the leave form can name a test that falls inside a leave (the owner,
 * 22 November 2026: "Whenever there is a test or assignment coming up it is
 * expected that the students dont take a leave without any credible reason";
 * docs/attendance-rules.md). What the school does about a missed test is its
 * own, in its rulebook, and on no screen (the owner's answer 5a).
 *
 * The boundary is parent_child_tests(), gated by is_guardian_of(): the tests
 * of the groups the child is in, never a mark. 404, never 403, for anyone
 * else's child, as every parent endpoint answers.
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

  const today = todayInIndia();
  const [child, tests] = await Promise.all([
    session.supabase.from("students").select("id").eq("id", studentId).is("archived_at", null).maybeSingle(),
    session.supabase.rpc("parent_child_tests", { stu: studentId, p_from: today }),
  ]);
  const failure = child.error ?? tests.error;
  if (failure) {
    limiter.forget(session.user.id);
    console.error("[parent/children/:id/tests] read failed:", failure);
    return json({ ok: false, error: "Couldn't load right now. Try again in a moment." }, 502);
  }
  if (!child.data) return json({ ok: false, error: "That child isn't on your list." }, 404);

  const shown: ChildTest[] = (tests.data ?? []).map((t) => ({ day: t.conducted_on, name: t.test_name, subject: t.subject_name }));
  return json({ ok: true, tests: { today, tests: shown } });
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Every parent response is private and uncacheable. */
function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store", ...headers } });
}
