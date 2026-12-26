import { NextResponse } from "next/server";
import { resolveApiSession } from "@/lib/supabase/api-session";
import { createRateLimiter } from "@/lib/rate-limit";
import { toFamilyGroups } from "@/lib/parent/groups";

export const runtime = "nodejs";

// Its own limiter, not a shared one: a child's page asks several endpoints at
// once, and one section's burst must not spend another's allowance.
const limiter = createRateLimiter({ windowMs: 60_000, max: 60 });

/**
 * GET /api/parent/children/[studentId]/groups — the house, the clubs and the
 * teams the child is in today, with who is in charge of each, and their own
 * house's points this year (docs/school-architecture.md, "Houses, clubs and
 * teams").
 *
 * The boundary is `parent_child_groups()` (migration 20261223080000) and, for
 * the points, `parent_child_house_points()` (20261224020000), both gated by
 * is_guardian_of(): the caller's own child alone, no other child of the same
 * house or club, and no other house's points.
 *
 * 404, NEVER 403, and never an empty list for a child who is not the caller's.
 * The function answers "not yours" and "in none" identically — zero rows — so
 * the caller's own list of children (`parent_children_display()`) runs beside
 * it, as the remarks endpoint does (#202, gap 5).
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

  const [{ data: own, error: ownError }, { data: rows, error: rowsError }, { data: points, error: pointsError }] = await Promise.all([
    session.supabase.rpc("parent_children_display"),
    session.supabase.rpc("parent_child_groups", { stu: studentId }),
    session.supabase.rpc("parent_child_house_points", { stu: studentId }),
  ]);

  if (ownError || rowsError || pointsError) {
    // Never the parent's fault — give the rate slot back so a genuine retry
    // isn't locked out behind a transient database hiccup.
    limiter.forget(session.user.id);
    console.error("[parent/children/:id/groups] read failed:", ownError ?? rowsError ?? pointsError);
    return json({ ok: false, error: "Couldn't load right now. Try again in a moment." }, 502);
  }

  if (!(own ?? []).some((row) => row.student_id === studentId)) {
    return json({ ok: false, error: "That child isn't on your list." }, 404);
  }

  return json({ ok: true, groups: toFamilyGroups(rows ?? [], points ?? null) });
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(value: string): boolean {
  return UUID_RE.test(value);
}

/** Every parent response is private and uncacheable — one family's own. */
function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store", ...headers },
  });
}
