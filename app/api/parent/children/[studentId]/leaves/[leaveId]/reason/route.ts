import { CHILD_LEAVE_WORDS, checkReason, fieldOf, isLeaveHint, leaveRefusal } from "@/lib/children-leave/leave";
import { createRateLimiter } from "@/lib/rate-limit";
import { firstNameOf } from "@/lib/requests/absence";
import { isId } from "@/lib/requests/compose";
import { parentJson as json, readBody } from "@/lib/requests/family";
import { resolveApiSession } from "@/lib/supabase/api-session";

export const runtime = "nodejs";

// A tap on one leave; a family gives few reasons in a day.
const limiter = createRateLimiter({ windowMs: 60_000, max: 10 });

const words = CHILD_LEAVE_WORDS.parent;

/**
 * POST /api/parent/children/[studentId]/leaves/[leaveId]/reason — a parent
 * gives the reason of a leave told on its first day without one
 * (docs/children-leave.md; the owner, 22 November 2026: "they can even take
 * the leave the same day and give the reason later"). Body: `{ reason:
 * "unwell" | "family" | "travelling" | "other", words? }`.
 *
 * The leave must be one of this child's as the parent reads them
 * (parent_child_leaves()), so a stranger's leave, another child's and a
 * made-up id are the same 404. give_child_leave_reason() checks the parent
 * again and holds the rules: once only, the same reason again changes
 * nothing, and a leave taken back takes none.
 */
export async function POST(req: Request, { params }: { params: Promise<{ studentId: string; leaveId: string }> }) {
  const session = await resolveApiSession(req);
  if (!session) return json({ ok: false, error: "Sign in again." }, 401);
  const limit = limiter.check(session.user.id);
  if (!limit.ok) {
    const retryAfterSec = Math.max(1, Math.ceil(limit.retryAfterMs / 1000));
    return json({ ok: false, error: "Too many at once. Wait a moment." }, 429, { "Retry-After": String(retryAfterSec) });
  }

  const { studentId, leaveId } = await params;
  const unknown = () => json({ ok: false, error: leaveRefusal("child_leave_unknown", "") }, 404);
  if (!isId(studentId) || !isId(leaveId)) return unknown();
  const body = await readBody(req);
  const checked = checkReason({ reason: body.reason, words: body.words });
  if (!checked.ok) return json({ ok: false, error: leaveRefusal(checked.hint, ""), field: checked.field }, 400);

  const [child, mine] = await Promise.all([
    session.supabase.from("students").select("full_name").eq("id", studentId).is("archived_at", null).maybeSingle(),
    session.supabase.rpc("parent_child_leaves", { stu: studentId }),
  ]);
  if (child.error || mine.error) return failed(session.user.id, child.error ?? mine.error, "read");
  if (!child.data || !(mine.data ?? []).some((row) => row.id.toLowerCase() === leaveId.toLowerCase())) return unknown();
  const first = firstNameOf(child.data.full_name);

  const { error } = await session.supabase.rpc("give_child_leave_reason", { p_leave: leaveId, p_reason: checked.reason, p_note: checked.words });
  if (error) {
    if (error.hint === "child_leave_unknown" || error.hint === "child_leave_not_yours") return unknown();
    if (isLeaveHint(error.hint)) return json({ ok: false, error: leaveRefusal(error.hint, first), field: fieldOf(error.hint) }, 409);
    return failed(session.user.id, error, "give the reason");
  }
  return json({ ok: true, id: leaveId });
}

/** A read or the write failed: never the parent's fault, so the rate slot goes back. */
function failed(userId: string, error: unknown, what: string) {
  limiter.forget(userId);
  console.error(`[parent/children/:id/leaves/:id/reason] ${what} failed:`, error);
  return json({ ok: false, error: words.failed }, 502);
}
