import { todayInIndia } from "@/lib/attendance/register";
import { checkFamilyTelling, FAMILY_NOTICE_WORDS, type FamilyProblem } from "@/lib/leaving/family-notice";
import { createRateLimiter } from "@/lib/rate-limit";
import { firstNameOf } from "@/lib/requests/absence";
import { isId } from "@/lib/requests/compose";
import { parentJson as json, readBody } from "@/lib/requests/family";
import { resolveApiSession } from "@/lib/supabase/api-session";

export const runtime = "nodejs";

// Their own limiters: reading the part, and telling the school, which a family does once or twice.
const reads = createRateLimiter({ windowMs: 60_000, max: 60 });
const tellings = createRateLimiter({ windowMs: 60_000, max: 10 });

const words = FAMILY_NOTICE_WORDS.errors;

type Params = { params: Promise<{ studentId: string }> };

/** The field each problem is about, for the form to mark. */
const FIELD: Record<FamilyProblem, string> = { day: "lastDay", reason: "reason", newSchool: "newSchool" };

function problemWords(problem: FamilyProblem, first: string): string {
  return problem === "day" ? words.day(first) : problem === "reason" ? words.reason : words.newSchool;
}

/**
 * GET /api/parent/children/[studentId]/leaving — what the parents told the
 * school about their child leaving (docs/leaving-plan.md, Part 1), newest
 * first: the last day, the reason, the new school, who told it, and whether
 * it was taken back or the office recorded it. Answers `{ ok, today, notices }`.
 *
 * The boundary is parent_child_leaving_notices() (migration 20261130120000):
 * the caller's own child's rows or nothing. A stranger's child and "none
 * told yet" both answer zero rows, so the read of `students` beside it tells
 * them apart, as the leaves endpoint does.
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
    session.supabase.rpc("parent_child_leaving_notices", { stu: studentId }),
  ]);
  if (child.error || rows.error) {
    reads.forget(session.user.id);
    console.error("[parent/children/:id/leaving] read failed:", child.error ?? rows.error);
    return json({ ok: false, error: words.failed }, 502);
  }
  if (!child.data) return json({ ok: false, error: words.notYours }, 404);
  return json({
    ok: true,
    today: todayInIndia(),
    notices: (rows.data ?? []).map((r) => ({
      id: r.id,
      lastDay: r.last_day,
      reason: r.reason,
      newSchool: r.new_school,
      toldByName: r.told_by_name,
      toldAt: r.told_at,
      takenBackAt: r.taken_back_at,
      settledAt: r.settled_at,
      settledLastDay: r.settled_last_day,
    })),
  });
}

/**
 * POST /api/parent/children/[studentId]/leaving — "Inform school" that Aarav is
 * leaving. Body: `{ requestKey, lastDay, reason, newSchool? }`. Any last day
 * from today on is kept, however far ahead: a notice is never turned away
 * (the plan's reading 4), and the office records it once the day is within
 * 60 days. tell_school_child_leaving() checks everything again; the same key
 * tells once.
 */
export async function POST(req: Request, { params }: Params) {
  const session = await resolveApiSession(req);
  if (!session) return json({ ok: false, error: "Sign in again." }, 401);
  const limit = tellings.check(session.user.id);
  if (!limit.ok) return tooMany(limit.retryAfterMs);

  const { studentId } = await params;
  if (!isId(studentId)) return json({ ok: false, error: words.notYours }, 404);
  const body = await readBody(req);
  if (!isId(body.requestKey)) return json({ ok: false, error: words.failed }, 400);

  // The child, read as the parent may read them: a stranger's child and a made-up id are the same 404.
  const child = await session.supabase.from("students").select("id, school_id, full_name").eq("id", studentId).is("archived_at", null).maybeSingle();
  if (child.error) return failed(session.user.id, child.error, "read");
  if (!child.data) return json({ ok: false, error: words.notYours }, 404);
  const first = firstNameOf(child.data.full_name);

  const checked = checkFamilyTelling({ lastDay: body.lastDay, reason: body.reason, newSchool: body.newSchool }, todayInIndia());
  if (!checked.ok) return json({ ok: false, error: problemWords(checked.problem, first), field: FIELD[checked.problem] }, 400);
  const { telling } = checked;

  const { data, error } = await session.supabase.rpc("tell_school_child_leaving", {
    p_school: child.data.school_id,
    p_student: child.data.id,
    p_last_day: telling.lastDay,
    p_reason: telling.reason,
    p_new_school: telling.newSchool,
    p_key: String(body.requestKey).toLowerCase(),
  });
  if (error) {
    switch (error.hint) {
      case "child_leaving_not_yours":
        return json({ ok: false, error: words.notYours }, 404);
      // The day passed the check above, so the child is not on the roll that day: the office has recorded an earlier last day.
      case "child_leaving_day":
        return json({ ok: false, error: words.notOnRoll(first), field: "lastDay" }, 409);
      case "child_leaving_reason":
        return json({ ok: false, error: words.reason, field: "reason" }, 409);
      case "child_leaving_new_school":
        return json({ ok: false, error: words.newSchool, field: "newSchool" }, 409);
      // The other parent told the school, or the office recorded the leaving, since the page opened: stale tells the page to read the section again.
      case "child_leaving_open":
        return json({ ok: false, error: words.open(first), field: null, stale: true }, 409);
      case "child_leaving_settled":
        return json({ ok: false, error: words.settled(first), field: null, stale: true }, 409);
    }
    return failed(session.user.id, error, "tell");
  }
  if (!data) return failed(session.user.id, new Error("tell_school_child_leaving answered no notice"), "tell");
  return json({ ok: true, id: data });
}

function tooMany(retryAfterMs: number) {
  const retryAfterSec = Math.max(1, Math.ceil(retryAfterMs / 1000));
  return json({ ok: false, error: "Too many at once. Wait a moment." }, 429, { "Retry-After": String(retryAfterSec) });
}

/** A read or the write failed: never the parent's fault, so the rate slot goes back. */
function failed(userId: string, error: unknown, what: string) {
  tellings.forget(userId);
  console.error(`[parent/children/:id/leaving] ${what} failed:`, error);
  return json({ ok: false, error: words.failed }, 502);
}
