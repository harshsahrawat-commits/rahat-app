import { NextResponse } from "next/server";
import { resolveApiSession } from "@/lib/supabase/api-session";
import { createRateLimiter } from "@/lib/rate-limit";

export const runtime = "nodejs";

// A parent lands here right after their first sign-in, and again on any
// screen that has to ask "is there anything waiting?". One cheap indexed read,
// no model call — sized so a flaky connection retrying a handful of times is
// never punished.
const limiter = createRateLimiter({ windowMs: 60_000, max: 30 });

/**
 * GET /api/parent/pending — the children waiting for this parent's answer.
 *
 * THE WHOLE PRE-CONFIRMATION READ SURFACE. Until a parent confirms, every
 * ordinary parent read returns zero rows: the three parent SELECT policies and
 * `parent_children_display()` all require a live confirmation (migration
 * 20260806120000). That is deliberate and it is enforced in the database,
 * because the school gives the sign-in to the email the family typed on the
 * form (docs/admissions.md, step 9), and whoever holds that inbox can sign in
 * with the emailed code — so the session itself has to be worth nothing until
 * the parent says yes.
 *
 * Which leaves one question the parent must be able to answer before
 * confirming: is this my child? `parent_pending_confirmations()` is the narrow
 * path that answers it and nothing else — school, the child's full name, the
 * class label. The child's DATE OF BIRTH is held back and appears at no stage
 * before confirmation (founder ruling, 2026-08-05): it is identity-fraud
 * sensitive and adds nothing to a parent recognising their own child. Showing
 * a name and a class to a misdirected sign-in is an accepted risk, ruled the
 * same day.
 *
 * The response therefore carries exactly the five columns the function
 * returns. Anything wider belongs on the post-confirmation endpoints.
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

  // No arguments, and none to add: the function is self-scoped to the caller,
  // so there is no identifier here to probe with.
  const { data, error } = await session.supabase.rpc("parent_pending_confirmations");

  if (error) {
    // Never the parent's fault — give the rate slot back so a genuine retry
    // isn't locked out behind a transient database hiccup.
    limiter.forget(session.user.id);
    console.error("[parent/pending] read failed:", error);
    return json({ ok: false, error: "Couldn't load right now. Try again in a moment." }, 502);
  }

  return json({
    ok: true,
    pending: (data ?? []).map((row) => ({
      schoolId: row.school_id,
      schoolName: row.school_name,
      studentId: row.student_id,
      studentFullName: row.student_full_name,
      // Null for a child between enrolments, who must still be confirmable.
      classLabel: row.class_label,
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
