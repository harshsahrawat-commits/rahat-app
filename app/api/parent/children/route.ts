import { NextResponse } from "next/server";
import { resolveApiSession } from "@/lib/supabase/api-session";
import { createRateLimiter } from "@/lib/rate-limit";

export const runtime = "nodejs";

// A parent opening the app hits this once per session and again on each switch
// back. One cheap indexed read, no model call — sized so a flaky connection
// retrying a handful of times is never punished.
const limiter = createRateLimiter({ windowMs: 60_000, max: 30 });

/**
 * GET /api/parent/children — every child the signed-in parent is a guardian of,
 * across every school. The child switcher's data source, and the first endpoint
 * all three surfaces (web, Android, iOS) share.
 *
 * The security boundary is `students_select_parent` (migration 20260805120000),
 * not this handler: the query below carries NO school filter and NO guardian
 * filter, because RLS already answers "which students are this caller's
 * children?" through is_guardian_of(). That absence is deliberate and is the
 * opposite of the staff read pattern, where an explicit `.eq("school_id", …)`
 * sits on top of RLS — a parent has no single active school, and hard-coding one
 * would hide the second school from a family with children at two.
 *
 * THE DISPLAY FIELDS come from a second, purpose-built source. `schools`,
 * `sections` and `enrollments` admit only staff, which a parent never is, so
 * the school name and the Section's label are not reachable through the
 * parent's row-level reads at all. The ruling (2026-08-05) was a scoped read
 * function rather than three more policies: `parent_children_display()`
 * (migration 20260805130000) is SECURITY DEFINER, takes no arguments, and
 * returns exactly four columns for the CALLER'S OWN children. Two narrow reads,
 * not one wide grant.
 *
 * Both display fields are nullable: a child with no place in a Section in the
 * school's current session has no label (since step 5a, migration
 * 20261001120000), and a projection row can be missing entirely if the two
 * reads race a write. The identity fields never depend on it.
 */
export async function GET(req: Request) {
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

  const [
    { data, error },
    { data: display, error: displayError },
  ] = await Promise.all([
    session.supabase
      .from("students")
      .select("id, full_name, school_id, verified_at")
      .is("archived_at", null)
      .order("full_name", { ascending: true }),
    session.supabase.rpc("parent_children_display"),
  ]);

  // A failed projection fails the whole request rather than degrading to
  // nulls: for a family with children at two schools an unlabelled switcher is
  // two identical-looking rows, and "couldn't load" is the honest answer.
  if (error || displayError) {
    // Never the parent's fault — give the rate slot back so a genuine retry
    // isn't locked out behind a transient database hiccup.
    limiter.forget(session.user.id);
    console.error("[parent/children] read failed:", error ?? displayError);
    return json({ ok: false, error: "Couldn't load right now. Try again in a moment." }, 502);
  }

  const labels = new Map(
    (display ?? []).map((row) => [
      row.student_id,
      { schoolName: row.school_name, classLabel: row.class_label },
    ]),
  );

  return json({
    ok: true,
    children: (data ?? []).map((row) => ({
      id: row.id,
      fullName: row.full_name,
      schoolId: row.school_id,
      schoolName: labels.get(row.id)?.schoolName ?? null,
      classLabel: labels.get(row.id)?.classLabel ?? null,
      // "Confirmation state" in the sense the record uses it: a human verifier
      // signed this identity off. Nothing displays as confirmed without one.
      identityConfirmed: row.verified_at !== null,
      identityConfirmedAt: row.verified_at,
    })),
  });
}

/** Every parent response is private and uncacheable — one family's register. */
function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store", ...headers },
  });
}
