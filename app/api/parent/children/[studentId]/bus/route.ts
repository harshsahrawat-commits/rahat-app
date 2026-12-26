import { todayInIndia } from "@/lib/attendance/register";
import { createRateLimiter } from "@/lib/rate-limit";
import { parentJson as json } from "@/lib/requests/family";
import { isUuid } from "@/lib/school/sessions";
import { resolveApiSession } from "@/lib/supabase/api-session";
import { readChildBus } from "@/lib/transport/child-bus";

export const runtime = "nodejs";

// Its own limiter, as every section of a child's page has.
const limiter = createRateLimiter({ windowMs: 60_000, max: 60 });

const NOT_YOURS = "That child isn't on your list.";

/**
 * GET /api/parent/children/[studentId]/bus — which bus takes one child to
 * school and home (docs/transport.md, part 3, check 7): the bus, the stop and
 * the time of each journey, today and as planned. The child's page draws it
 * (app/parent/BusSection.tsx); Android and iOS will read the same answer.
 *
 * `bus: null` when there is nothing to show: the school does not use transport
 * in Rahat, or the child rides no bus today or on a day to come. Never the
 * driver, the marshal, another child or a phone number: child_bus() answers
 * none of them.
 *
 * 404, NEVER 403, for a child who is not the caller's own
 * (parent_children_display()), as every child endpoint answers, a member of
 * staff who may read the child's bus on the school's pages included.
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
  if (!isUuid(studentId)) return json({ ok: false, error: NOT_YOURS }, 404);

  const failed = (error: unknown) => {
    // Never the parent's fault, so the rate slot goes back.
    limiter.forget(session.user.id);
    console.error("[parent/children/:id/bus] read failed:", error);
    return json({ ok: false, error: "Couldn't load right now. Try again in a moment." }, 502);
  };
  const own = await session.supabase.rpc("parent_children_display");
  if (own.error) return failed(own.error);
  const child = (own.data ?? []).find((row) => row.student_id === studentId);
  if (!child) return json({ ok: false, error: NOT_YOURS }, 404);

  const bus = await readChildBus(session.supabase, { schoolId: child.school_id, studentId, today: todayInIndia() });
  if (bus.error) return failed(bus.error);
  return json({ ok: true, bus: bus.data });
}
