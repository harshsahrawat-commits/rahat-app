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
 * across every school, and whether the person is also on a school's staff. The
 * child switcher's data source, and the first endpoint all three surfaces
 * (web, Android, iOS) share.
 *
 * WHOSE CHILDREN. The list is the children `parent_children_display()`
 * returns: the CALLER'S OWN confirmed children, by their guardian rows,
 * across every school (a parent has no single active school, so no school is
 * hard-coded). Until 2 October 2026 the list was every student the caller's
 * row-level rules let them read, on the reasoning that for a parent the two
 * are the same. For a member of staff they are not: staff read their whole
 * school, so a teacher who opened the parent pages saw every child of the
 * school as "Your children" (#202, gap 5). The owner decided the parent side
 * shows only a person's own children, so the students read is now limited to
 * the ids the display function names, and row-level security still applies
 * underneath it.
 *
 * THE DISPLAY FIELDS come from the same function. `schools`, `sections` and
 * `enrollments` admit only staff, which a parent never is, so the school name
 * and the Section's label are not reachable through the parent's own reads.
 * `parent_children_display()` (migration 20260805130000) is SECURITY DEFINER,
 * takes no arguments, and returns exactly four columns for the caller's own
 * children. Both display fields are nullable: a child with no place in a
 * Section in the school's current session has no label.
 *
 * STAFF. `staff` says whether the caller holds a staff row (row-level rules let
 * a member of staff read their own). The parent pages send a member of staff
 * with no family here back to their own home (the owner's decision, #202).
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

  const [{ data: display, error: displayError }, { data: staffRows, error: staffError }] = await Promise.all([
    session.supabase.rpc("parent_children_display"),
    session.supabase.from("staff").select("id").eq("user_id", session.user.id).limit(1),
  ]);
  if (displayError || staffError) return failed(session.user.id, displayError ?? staffError);

  const labels = new Map(
    (display ?? []).map((row) => [
      row.student_id,
      { schoolName: row.school_name, classLabel: row.class_label },
    ]),
  );
  const staff = (staffRows ?? []).length > 0;
  if (labels.size === 0) return json({ ok: true, staff, children: [] });

  const { data, error } = await session.supabase
    .from("students")
    .select("id, full_name, school_id, verified_at")
    .in("id", [...labels.keys()])
    .is("archived_at", null)
    .order("full_name", { ascending: true });
  if (error) return failed(session.user.id, error);

  return json({
    ok: true,
    staff,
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

/** A read failed: never the parent's fault, so the rate slot goes back and the
 *  answer is "couldn't load", never an empty family. */
function failed(userId: string, error: unknown) {
  limiter.forget(userId);
  console.error("[parent/children] read failed:", error);
  return json({ ok: false, error: "Couldn't load right now. Try again in a moment." }, 502);
}

/** Every parent response is private and uncacheable — one family's register. */
function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store", ...headers },
  });
}
