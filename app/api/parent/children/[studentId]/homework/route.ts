import { NextResponse } from "next/server";
import { resolveApiSession } from "@/lib/supabase/api-session";
import { createRateLimiter } from "@/lib/rate-limit";
import { todayInIndia } from "@/lib/attendance/register";
import { toChildHomework } from "@/lib/parent/homework";

export const runtime = "nodejs";

// Its own limiter, not a shared one: a child's page asks several endpoints at
// once, and one section's burst must not spend another's allowance.
const limiter = createRateLimiter({ windowMs: 60_000, max: 60 });

/**
 * GET /api/parent/children/[studentId]/homework — what the child's teachers
 * set for the classes he is in, with the day each piece is due, from 30 days
 * back onwards (the owner, 22 December 2026).
 *
 * The boundary is `parent_child_homework()` (migration 20261223110000), gated
 * by is_guardian_of(): only the child's own classes, never a piece the
 * teacher deleted, each with its subject and the setter's name and nothing
 * else about them. Beside each stands what the family handed in through
 * Rahat, and whether they can now (`parent_child_handed_in()`, migration
 * 20261224180000, behind the same gate).
 *
 * 404, NEVER 403, and never an empty list for a child who is not the caller's.
 * The function answers "not yours" and "nothing set" identically — zero rows —
 * so the caller's own list of children (`parent_children_display()`) runs
 * beside it, as the results endpoint does, and a member of staff gets the same
 * 404 a stranger does (#202, gap 5).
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

  const [{ data: own, error: ownError }, { data: rows, error: rowsError }, { data: handedIn, error: handedInError }] = await Promise.all([
    session.supabase.rpc("parent_children_display"),
    session.supabase.rpc("parent_child_homework", { stu: studentId }),
    session.supabase.rpc("parent_child_handed_in", { stu: studentId }),
  ]);

  if (ownError || rowsError || handedInError) {
    // Never the parent's fault — give the rate slot back so a genuine retry
    // isn't locked out behind a transient database hiccup.
    limiter.forget(session.user.id);
    console.error("[parent/children/:id/homework] read failed:", ownError ?? rowsError ?? handedInError);
    return json({ ok: false, error: "Couldn't load right now. Try again in a moment." }, 502);
  }

  if (!(own ?? []).some((row) => row.student_id === studentId)) {
    return json({ ok: false, error: "That child isn't on your list." }, 404);
  }

  return json({ ok: true, homework: toChildHomework(rows ?? [], handedIn ?? [], todayInIndia()) });
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(value: string): boolean {
  return UUID_RE.test(value);
}

/** Every parent response is private and uncacheable — one family's homework. */
function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store", ...headers },
  });
}
