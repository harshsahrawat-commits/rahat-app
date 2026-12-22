import { todayInIndia } from "@/lib/attendance/register";
import { FEES_ROUTE_WORDS as words } from "@/lib/parent/fees";
import { readChildFees } from "@/lib/parent/fees-read";
import { createRateLimiter } from "@/lib/rate-limit";
import { isId } from "@/lib/requests/compose";
import { parentJson as json } from "@/lib/requests/family";
import { resolveApiSession } from "@/lib/supabase/api-session";

export const runtime = "nodejs";

// Its own limiter, as every section of a child's pages has.
const limiter = createRateLimiter({ windowMs: 60_000, max: 60 });

/**
 * GET /api/parent/children/[studentId]/fees — one child's fees for the
 * school's current session (docs/fees.md, part 6): month by month and head
 * by head, what is due, paid, waiting for the school to confirm and still
 * owed; the school's ways to pay from Rahat, only those switched on; and
 * what the family said it paid. The Fees page reads it; Android and iOS
 * will read the same answer.
 *
 * `fees: null` when the school keeps fees off: the family then pays at the
 * office and the page says so (check 10). 404 for a child who is not the
 * caller's own (parent_children_display()), as every child endpoint answers,
 * staff who can see the child included.
 */
export async function GET(req: Request, { params }: { params: Promise<{ studentId: string }> }) {
  const session = await resolveApiSession(req);
  if (!session) return json({ ok: false, error: "Sign in again." }, 401);
  const limit = limiter.check(session.user.id);
  if (!limit.ok) {
    return json({ ok: false, error: "Too many at once. Wait a moment." }, 429, {
      "Retry-After": String(Math.max(1, Math.ceil(limit.retryAfterMs / 1000))),
    });
  }

  const { studentId } = await params;
  if (!isId(studentId)) return json({ ok: false, error: words.notYours }, 404);

  const read = await readChildFees(session.supabase, studentId);
  if (read.kind === "not_yours") return json({ ok: false, error: words.notYours }, 404);
  if (read.kind === "off") return json({ ok: true, today: todayInIndia(), fees: null });
  if (read.kind === "failed") {
    limiter.forget(session.user.id);
    console.error("[parent/children/:id/fees] read failed:", read.error);
    return json({ ok: false, error: words.failed }, 502);
  }
  return json({ ok: true, today: todayInIndia(), fees: read.fees });
}
