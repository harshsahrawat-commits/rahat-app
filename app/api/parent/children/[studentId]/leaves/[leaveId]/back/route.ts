import { todayInIndia } from "@/lib/attendance/register";
import { CHILD_LEAVE_WORDS, isLeaveHint, leaveRefusal } from "@/lib/children-leave/leave";
import { isValidISODate } from "@/lib/dates";
import { createRateLimiter } from "@/lib/rate-limit";
import { isId } from "@/lib/requests/compose";
import { parentJson as json, readBody } from "@/lib/requests/family";
import { resolveApiSession } from "@/lib/supabase/api-session";

export const runtime = "nodejs";

// A tap on one leave; a family takes back few in a day.
const limiter = createRateLimiter({ windowMs: 60_000, max: 10 });

const words = CHILD_LEAVE_WORDS.parent;

/**
 * POST /api/parent/children/[studentId]/leaves/[leaveId]/back — a parent
 * takes back a leave of their child, or says the child is back
 * (docs/children-leave.md). Body: `{ backOn? }`, the day the child is back
 * from; with none, as much as can still be taken back: the whole leave while
 * it has not begun, otherwise today and the days after.
 *
 * The leave must be one of this child's as the parent reads them
 * (parent_child_leaves()), so a stranger's leave, another child's and a
 * made-up id are the same 404. withdraw_child_leave() checks the parent
 * again and holds the rules; a second press changes nothing.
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
  const backOn = body.backOn === undefined || body.backOn === null ? null : body.backOn;
  if (backOn !== null && (typeof backOn !== "string" || !isValidISODate(backOn) || backOn < todayInIndia())) {
    return json({ ok: false, error: leaveRefusal("child_leave_back_on", "") }, 400);
  }

  const mine = await session.supabase.rpc("parent_child_leaves", { stu: studentId });
  if (mine.error) return failed(session.user.id, mine.error, "read");
  if (!(mine.data ?? []).some((row) => row.id.toLowerCase() === leaveId.toLowerCase())) return unknown();

  const { error } = await session.supabase.rpc("withdraw_child_leave", { p_leave: leaveId, ...(backOn ? { p_back_on: backOn } : {}) });
  if (error) {
    if (error.hint === "child_leave_unknown") return unknown();
    if (isLeaveHint(error.hint)) return json({ ok: false, error: leaveRefusal(error.hint, "") }, 409);
    return failed(session.user.id, error, "take back");
  }
  return json({ ok: true });
}

/** A read or the write failed: never the parent's fault, so the rate slot goes back. */
function failed(userId: string, error: unknown, what: string) {
  limiter.forget(userId);
  console.error(`[parent/children/:id/leaves/:id/back] ${what} failed:`, error);
  return json({ ok: false, error: words.failed }, 502);
}
