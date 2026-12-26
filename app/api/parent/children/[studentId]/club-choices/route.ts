import { toFamilyClubRound } from "@/lib/parent/club-choices";
import { createRateLimiter } from "@/lib/rate-limit";
import { isId } from "@/lib/requests/compose";
import { parentJson as json, readBody } from "@/lib/requests/family";
import { resolveApiSession } from "@/lib/supabase/api-session";

export const runtime = "nodejs";

// Their own limiters, as every section of a child's page has: reading the
// clubs, and choosing, which a family does once or twice a year.
const reads = createRateLimiter({ windowMs: 60_000, max: 60 });
const choices = createRateLimiter({ windowMs: 60_000, max: 20 });

const WORDS = {
  notYours: "That child isn't on your list.",
  unread: "Couldn't load right now. Try again in a moment.",
  unsaved: "Couldn't save right now. Try again in a moment.",
  closed: "The school is no longer asking about clubs. Ask the school if something should change.",
  changed: "The clubs on offer have changed. Reload the page and choose again.",
} as const;

type Params = { params: Promise<{ studentId: string }> };

/**
 * GET /api/parent/children/[studentId]/club-choices — while the school asks
 * its families to choose clubs: the ones on offer to this child, what each is
 * and what the child will learn there, until when the family may choose, and
 * what it chose so far (docs/school-architecture.md, "Families choose the
 * clubs"). Answers `{ ok, round }`; round is null when the school asks nothing
 * of this child.
 *
 * The boundary is `parent_club_choices()` (migration 20261223230000), gated
 * by is_guardian_of(): the caller's own child alone, and never what another
 * family chose or how many asked for a club.
 *
 * 404, never 403, and never "nothing is asked" for a stranger's child: the
 * function answers both with the same zero rows, so the RLS read of
 * `students` runs beside it to tell them apart, as the leaves endpoint does.
 */
export async function GET(req: Request, { params }: Params) {
  const session = await resolveApiSession(req);
  if (!session) return json({ ok: false, error: "Sign in again." }, 401);
  const limit = reads.check(session.user.id);
  if (!limit.ok) return tooMany(limit.retryAfterMs);

  const { studentId } = await params;
  if (!isId(studentId)) return json({ ok: false, error: WORDS.notYours }, 404);
  const [child, rows] = await Promise.all([
    session.supabase.from("students").select("id").eq("id", studentId).is("archived_at", null).maybeSingle(),
    session.supabase.rpc("parent_club_choices", { stu: studentId }),
  ]);
  if (child.error || rows.error) {
    // Never the parent's fault: the rate slot goes back.
    reads.forget(session.user.id);
    console.error("[parent/children/:id/club-choices] read failed:", child.error ?? rows.error);
    return json({ ok: false, error: WORDS.unread }, 502);
  }
  if (!child.data) return json({ ok: false, error: WORDS.notYours }, 404);
  return json({ ok: true, round: toFamilyClubRound(rows.data ?? []) });
}

/**
 * POST /api/parent/children/[studentId]/club-choices — a parent gives their
 * child's clubs in order. Body: `{ round, clubs: [id, …] }`, the first choice
 * first; an empty list is "no club this time". choose_clubs() decides the
 * rest: that the child is the caller's, that the school still asks, and that
 * the clubs are three different ones on offer, or as many as there are. The
 * latest answer counts, so a changed mind is the same call again.
 */
export async function POST(req: Request, { params }: Params) {
  const session = await resolveApiSession(req);
  if (!session) return json({ ok: false, error: "Sign in again." }, 401);
  const limit = choices.check(session.user.id);
  if (!limit.ok) return tooMany(limit.retryAfterMs);

  const { studentId } = await params;
  if (!isId(studentId)) return json({ ok: false, error: WORDS.notYours }, 404);
  const body = await readBody(req);
  const { round, clubs } = body;
  if (!isId(round) || !Array.isArray(clubs) || clubs.length > 3 || !clubs.every(isId)) return json({ ok: false, error: WORDS.changed }, 400);

  const { error } = await session.supabase.rpc("choose_clubs", { p_round: round, p_student: studentId, p_clubs: clubs });
  if (!error) return json({ ok: true });
  if (error.hint === "club_choices_not_yours") return json({ ok: false, error: WORDS.notYours }, 404);
  if (error.hint === "club_choices_closed") return json({ ok: false, error: WORDS.closed }, 409);
  if (error.hint === "club_choices_pick") return json({ ok: false, error: WORDS.changed }, 409);
  choices.forget(session.user.id);
  console.error("[parent/children/:id/club-choices] choosing failed:", error);
  return json({ ok: false, error: WORDS.unsaved }, 502);
}

function tooMany(retryAfterMs: number) {
  const retryAfterSec = Math.max(1, Math.ceil(retryAfterMs / 1000));
  return json({ ok: false, error: "Too many at once. Wait a moment." }, 429, { "Retry-After": String(retryAfterSec) });
}
