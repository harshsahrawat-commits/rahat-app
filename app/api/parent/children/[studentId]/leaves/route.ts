import { todayInIndia } from "@/lib/attendance/register";
import { CHILD_LEAVE_WORDS, checkTelling, fieldOf, isLeaveHint, leaveRefusal } from "@/lib/children-leave/leave";
import { parentLeave } from "@/lib/children-leave/rows";
import { createRateLimiter } from "@/lib/rate-limit";
import { firstNameOf } from "@/lib/requests/absence";
import { isId } from "@/lib/requests/compose";
import { parentJson as json, readBody } from "@/lib/requests/family";
import { resolveApiSession } from "@/lib/supabase/api-session";

export const runtime = "nodejs";

// Their own limiters, as every section of a child's page has: reading the
// list, and telling the school, which a family does a few times a term.
const reads = createRateLimiter({ windowMs: 60_000, max: 60 });
const tellings = createRateLimiter({ windowMs: 60_000, max: 10 });

const words = CHILD_LEAVE_WORDS.parent;

type Params = { params: Promise<{ studentId: string }> };

/**
 * GET /api/parent/children/[studentId]/leaves — the leaves the school holds
 * for one of the parent's children (docs/children-leave.md): the days, the
 * reason, the family's own words, who told the school and whether it was
 * taken back. Answers `{ ok, today, leaves }`.
 *
 * The boundary is `parent_child_leaves()` (migration 20261122060000), gated
 * by is_guardian_of(): the caller's own child's rows or nothing, and never
 * the words a member of staff wrote when recording a leave.
 *
 * 404, never 403, and never an empty list for a stranger's child: the
 * function answers "not yours" and "no leave yet" with the same zero rows,
 * so the RLS read of `students` runs beside it to tell them apart, as the
 * attendance endpoint does.
 */
export async function GET(req: Request, { params }: Params) {
  const session = await resolveApiSession(req);
  if (!session) return json({ ok: false, error: "Sign in again." }, 401);
  const limit = reads.check(session.user.id);
  if (!limit.ok) return tooMany(limit.retryAfterMs);

  const { studentId } = await params;
  if (!isId(studentId)) return json({ ok: false, error: words.notYours }, 404);

  const [child, rows] = await Promise.all([
    session.supabase.from("students").select("id").eq("id", studentId).is("archived_at", null).maybeSingle(),
    session.supabase.rpc("parent_child_leaves", { stu: studentId }),
  ]);
  if (child.error || rows.error) {
    reads.forget(session.user.id);
    console.error("[parent/children/:id/leaves] read failed:", child.error ?? rows.error);
    return json({ ok: false, error: words.failed }, 502);
  }
  if (!child.data) return json({ ok: false, error: words.notYours }, 404);
  return json({ ok: true, today: todayInIndia(), leaves: (rows.data ?? []).map(parentLeave) });
}

/**
 * POST /api/parent/children/[studentId]/leaves — a parent tells the school
 * their child will be away. Body: `{ requestKey, startsOn, endsOn, reason:
 * "unwell" | "family" | "travelling" | "other" | null, words? }`. Nobody
 * approves it (the owner's decision 6 of 17 November 2026), and the reason
 * may be left for later only when the leave starts today (the owner, 22
 * November 2026).
 *
 * Checked first, in order: the request key, that the child is one of the
 * parent's (a stranger's child is a 404 before anything else), then the days
 * (from today on), the reason and the words ("Other" needs a few).
 * tell_child_leave() checks all of it again, that the days fall inside the
 * school year, that the child is on the school's roll for every day and that
 * no other leave of the child touches the days; the same key tells once.
 */
export async function POST(req: Request, { params }: Params) {
  const session = await resolveApiSession(req);
  if (!session) return json({ ok: false, error: "Sign in again." }, 401);
  const limit = tellings.check(session.user.id);
  if (!limit.ok) return tooMany(limit.retryAfterMs);

  const { studentId } = await params;
  if (!isId(studentId)) return json({ ok: false, error: words.notYours }, 404);
  const body = await readBody(req);
  if (!isId(body.requestKey)) return json({ ok: false, error: leaveRefusal("child_leave_key", "") }, 400);

  // The child, read as the parent may read them: a stranger's child and a made-up id are the same 404.
  const child = await session.supabase.from("students").select("id, school_id, full_name").eq("id", studentId).is("archived_at", null).maybeSingle();
  if (child.error) return failed(session.user.id, child.error, "read");
  if (!child.data) return json({ ok: false, error: words.notYours }, 404);
  const first = firstNameOf(child.data.full_name);

  const checked = checkTelling({ startsOn: body.startsOn, endsOn: body.endsOn, reason: body.reason, words: body.words }, todayInIndia());
  if (!checked.ok) return json({ ok: false, error: leaveRefusal(checked.hint, first), field: checked.field }, 400);
  const { telling } = checked;

  const { data, error } = await session.supabase.rpc("tell_child_leave", {
    p_school: child.data.school_id,
    p_student: child.data.id,
    p_starts: telling.startsOn,
    p_ends: telling.endsOn,
    p_reason: telling.reason,
    p_note: telling.words,
    p_key: body.requestKey,
  });
  if (error) {
    if (error.hint === "child_leave_not_yours") return json({ ok: false, error: words.notYours }, 404);
    if (isLeaveHint(error.hint)) return json({ ok: false, error: leaveRefusal(error.hint, first), field: fieldOf(error.hint) }, 409);
    return failed(session.user.id, error, "tell");
  }
  if (!data) return failed(session.user.id, new Error("tell_child_leave answered no leave"), "tell");
  return json({ ok: true, id: data });
}

function tooMany(retryAfterMs: number) {
  const retryAfterSec = Math.max(1, Math.ceil(retryAfterMs / 1000));
  return json({ ok: false, error: "Too many at once. Wait a moment." }, 429, { "Retry-After": String(retryAfterSec) });
}

/** A read or the write failed: never the parent's fault, so the rate slot goes back. */
function failed(userId: string, error: unknown, what: string) {
  tellings.forget(userId);
  console.error(`[parent/children/:id/leaves] ${what} failed:`, error);
  return json({ ok: false, error: words.failed }, 502);
}
