import { NextResponse } from "next/server";
import { resolveApiSession } from "@/lib/supabase/api-session";
import { createRateLimiter } from "@/lib/rate-limit";
import { toFamilyVisits } from "@/lib/parent/medical-visits";

export const runtime = "nodejs";

// Its own limiter, not a shared one: a child's page asks several endpoints at
// once, and one section's burst must not spend another's allowance.
const limiter = createRateLimiter({ windowMs: 60_000, max: 60 });

/**
 * GET /api/parent/children/[studentId]/medical-visits — the child's visits to
 * the medical room, the newest first (Harsh, 22 December 2026): when he came,
 * why, what was given and how it ended.
 *
 * The boundary is `family_medical_visits()` (migration 20261223200000), gated
 * by is_guardian_of(): a visit the nurse kept from the family is there only
 * when the child was sent home, without its reason, and a wrong entry only as
 * a mistake.
 *
 * 404, NEVER 403, and never an empty list for a child who is not the caller's,
 * as the remarks endpoint answers it: the function gives "not yours" and "no
 * visits" the same zero rows, so the caller's own list of children
 * (`parent_children_display()`) runs beside it.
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

  const [{ data: own, error: ownError }, { data: rows, error: rowsError }] = await Promise.all([
    session.supabase.rpc("parent_children_display"),
    session.supabase.rpc("family_medical_visits", { p_student: studentId }),
  ]);

  if (ownError || rowsError) {
    // Never the parent's fault — give the rate slot back so a genuine retry
    // isn't locked out behind a transient database hiccup.
    limiter.forget(session.user.id);
    console.error("[parent/children/:id/medical-visits] read failed:", ownError ?? rowsError);
    return json({ ok: false, error: "Couldn't load right now. Try again in a moment." }, 502);
  }

  if (!(own ?? []).some((row) => row.student_id === studentId)) {
    return json({ ok: false, error: "That child isn't on your list." }, 404);
  }

  return json({ ok: true, visits: toFamilyVisits(rows ?? []) });
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(value: string): boolean {
  return UUID_RE.test(value);
}

/** Every parent response is private and uncacheable — one family's child. */
function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store", ...headers },
  });
}
