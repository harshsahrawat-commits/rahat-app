import { NextResponse } from "next/server";
import { resolveApiSession } from "@/lib/supabase/api-session";
import { createRateLimiter } from "@/lib/rate-limit";
import { collapseToDays, pickYear, yearsIn } from "@/lib/parent/attendance";

export const runtime = "nodejs";

// Its own limiter, not a shared one: a child's page asks several endpoints at
// once, and one section's burst must not spend another's allowance.
const limiter = createRateLimiter({ windowMs: 60_000, max: 60 });

/**
 * GET /api/parent/children/[studentId]/attendance?year=2026-27 — one child's
 * attendance for one academic year, one answer per day.
 *
 * The boundary is `parent_child_attendance()` (migration 20260921120000), which
 * is gated by is_guardian_of() and returns the caller's own child's rows or
 * nothing. It never returns `attendance.notes`: that is the teacher's note,
 * written for staff.
 *
 * 404, NEVER 403, and never an empty list for a stranger's child. The function
 * answers "not yours" and "no attendance yet" identically — zero rows — so the
 * existing RLS read of `students` runs beside it to tell them apart. A child
 * the caller guards with nothing marked is a 200 with no days; anyone else's
 * child, an archived one and a made-up id are the same 404 the identity
 * endpoint gives, in the same words.
 *
 * The year defaults to the newest the child has. An unknown year falls back to
 * it rather than erroring: a link saved last year should still open.
 */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ studentId: string }> },
) {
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

  const { studentId } = await params;

  // A malformed id would make PostgREST raise on the uuid cast — the same
  // outcome a stranger's id deserves, so answer it identically and early.
  if (!isUuid(studentId)) {
    return json({ ok: false, error: "That child isn't on your list." }, 404);
  }

  const [
    { data: child, error: childError },
    { data: rows, error: rowsError },
  ] = await Promise.all([
    session.supabase
      .from("students")
      .select("id")
      .eq("id", studentId)
      .is("archived_at", null)
      .maybeSingle(),
    session.supabase.rpc("parent_child_attendance", { stu: studentId }),
  ]);

  if (childError || rowsError) {
    // Never the parent's fault — give the rate slot back so a genuine retry
    // isn't locked out behind a transient database hiccup.
    limiter.forget(session.user.id);
    console.error("[parent/children/:id/attendance] read failed:", childError ?? rowsError);
    return json({ ok: false, error: "Couldn't load right now. Try again in a moment." }, 502);
  }

  if (!child) {
    return json({ ok: false, error: "That child isn't on your list." }, 404);
  }

  const all = rows ?? [];
  const years = yearsIn(all);
  const year = pickYear(years, new URL(req.url).searchParams.get("year"));

  return json({
    ok: true,
    attendance: {
      year,
      years,
      days: collapseToDays(all.filter((row) => row.academic_year === year)),
    },
  });
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(value: string): boolean {
  return UUID_RE.test(value);
}

/** Every parent response is private and uncacheable — one family's register. */
function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store", ...headers },
  });
}
