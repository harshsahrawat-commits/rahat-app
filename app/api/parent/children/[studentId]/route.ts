import { NextResponse } from "next/server";
import { resolveApiSession } from "@/lib/supabase/api-session";
import { createRateLimiter } from "@/lib/rate-limit";

export const runtime = "nodejs";

// Opened once per child per visit, plus a refresh after any correction lands.
const limiter = createRateLimiter({ windowMs: 60_000, max: 60 });

/**
 * GET /api/parent/children/[studentId] — one child's identity record: the fields
 * a family holds the pen on. The read the parent screens and the (later)
 * confirmation flow both start from.
 *
 * 404, never 403, when the caller is not that child's guardian. A 403 would
 * confirm the id exists, which is a membership oracle over the whole register —
 * anyone could probe ids and learn which ones are real students. RLS returns
 * zero rows for a foreign child and for a made-up id alike, and this handler
 * keeps those two indistinguishable on the wire.
 *
 * Read through the RLS client only, and only for the caller's OWN child: the
 * id must be one `parent_children_display()` names. Row-level security alone
 * was the boundary until 2 October 2026, but a member of staff reads every
 * child of their school through it, so a teacher could open any child's parent
 * page (#202, gap 5). A child not on the caller's list answers exactly like a
 * made-up id.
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

  // The date of birth and the parents' names come through child_record, which
  // gives them to the child's confirmed parent; the child's own row no longer
  // hands them to anyone signed in (#64). His APAAR ID and PEN come through
  // child_ids, which the office types and his confirmed family only reads (the
  // families-own-details plan, P6). Both answer a parent only for her own child.
  const [{ data: own, error: ownError }, { data, error }, { data: record, error: recordError }, { data: ids, error: idsError }] = await Promise.all([
    session.supabase.rpc("parent_children_display"),
    session.supabase
    .from("students")
    .select("id, full_name, admission_no, school_id, verified_at")
    .eq("id", studentId)
    // The same filter the list endpoint applies. Without it the two disagree
    // about what exists: an archived child would be absent from the list and
    // still readable by direct id, so a cached id would keep working after the
    // child left the register. No cross-family leak either way — RLS still says
    // it is the caller's own child — but a surface built on a contract that
    // contradicts itself is the bug that arrives later. A deliberate "past
    // children" view can arrive with its own reasoning; silent divergence is
    // what gets removed here.
    .is("archived_at", null)
    .maybeSingle(),
    session.supabase.rpc("child_record", { p_student: studentId }),
    session.supabase.rpc("child_ids", { p_student: studentId }),
  ]);

  if (error || ownError || recordError || idsError) {
    limiter.forget(session.user.id);
    console.error("[parent/children/:id] read failed:", error ?? ownError ?? recordError ?? idsError);
    return json({ ok: false, error: "Couldn't load right now. Try again in a moment." }, 502);
  }

  if (!data || !(own ?? []).some((row) => row.student_id === studentId)) {
    return json({ ok: false, error: "That child isn't on your list." }, 404);
  }

  return json({
    ok: true,
    child: {
      id: data.id,
      schoolId: data.school_id,
      fullName: data.full_name,
      dateOfBirth: record?.[0]?.date_of_birth ?? null,
      fatherName: record?.[0]?.father_name ?? null,
      motherName: record?.[0]?.mother_name ?? null,
      admissionNo: data.admission_no,
      apaarId: ids?.[0]?.apaar_id ?? null,
      pen: ids?.[0]?.pen ?? null,
      identityConfirmed: data.verified_at !== null,
      identityConfirmedAt: data.verified_at,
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
