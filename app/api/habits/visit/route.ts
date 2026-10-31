import { NextResponse } from "next/server";
import { isScreen, isSubjectKind, isUuid } from "@/lib/habits/screens";
import { createRateLimiter } from "@/lib/rate-limit";
import { resolveApiSession } from "@/lib/supabase/api-session";

export const runtime = "nodejs";

// A person opens a page every few seconds at the most; this is roomy for a
// quick run through a list and small enough that a stuck page cannot flood
// the record.
const limiter = createRateLimiter({ windowMs: 60_000, max: 60 });

/**
 * POST /api/habits/visit — a member of staff has opened a screen (habits,
 * capability 4, docs/habits-plan.md). Called by the recorder
 * (components/app/VisitRecorder.tsx) once the page is on screen, so a page
 * Next.js only prefetched records nothing.
 *
 * Body: `{ schoolId, screen, subjectKind?, subjectId?, fromScreen? }`, the
 * screen as its address pattern (lib/habits/screens.ts), never the address.
 * The write is record_visit() (migration 20261101090000_habits.sql), which
 * refuses anyone who is not current staff of the school, checks that the
 * subject is a record of that school, keeps one visit for a repeat within a
 * minute, and records nothing after "Forget everything". It answers whether
 * a visit was written.
 *
 * Best effort, like the ledger: the recorder never waits on this or shows its
 * answer, so a failure only loses one visit. It is a route rather than a
 * server action so that it never queues behind, or ahead of, the page's own
 * actions.
 */
export async function POST(req: Request) {
  const session = await resolveApiSession(req);
  if (!session) {
    return json({ ok: false, error: "Sign in again." }, 401);
  }

  const limit = limiter.check(session.user.id);
  if (!limit.ok) {
    const retryAfterSec = Math.max(1, Math.ceil(limit.retryAfterMs / 1000));
    return json({ ok: false, error: "Too many at once." }, 429, { "Retry-After": String(retryAfterSec) });
  }

  const body = await readJson(req);
  const schoolId = field(body, "schoolId");
  const screen = field(body, "screen");
  const subjectKind = field(body, "subjectKind");
  const subjectId = field(body, "subjectId");
  const fromScreen = field(body, "fromScreen");
  const aboutSomething = subjectKind !== null || subjectId !== null;
  if (
    !isUuid(schoolId) ||
    !isScreen(screen) ||
    (aboutSomething && !(isSubjectKind(subjectKind) && isUuid(subjectId))) ||
    (fromScreen !== null && !isScreen(fromScreen))
  ) {
    return json({ ok: false, error: "Not a screen Rahat keeps." }, 400);
  }

  const { data, error } = await session.supabase.rpc("record_visit", {
    p_school_id: schoolId,
    p_screen: screen,
    ...(aboutSomething ? { p_subject_kind: subjectKind!, p_subject_id: subjectId! } : {}),
    ...(fromScreen !== null ? { p_from_screen: fromScreen } : {}),
  });
  if (error) {
    // 42501: not current staff of that school (habits_not_staff). 23514: the
    // subject is not a record of the school (habits_subject), such as a page
    // for a record that was removed. Neither is a fault worth logging.
    if (error.code === "42501") return json({ ok: false, error: "Not your school." }, 403);
    if (error.code === "23514") return json({ ok: false, error: "Not a screen Rahat keeps." }, 400);
    limiter.forget(session.user.id);
    console.error("[habits/visit] record_visit failed:", error);
    return json({ ok: false, error: "Couldn't record that." }, 502);
  }
  return json({ ok: true, recorded: data === true });
}

/** A body that isn't JSON is a client that sent nothing usable. */
async function readJson(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    return null;
  }
}

/** A string field, or null when it is missing, empty or not a string. */
function field(body: unknown, key: string): string | null {
  if (typeof body !== "object" || body === null) return null;
  const value = (body as Record<string, unknown>)[key];
  return typeof value === "string" && value !== "" ? value : null;
}

function json(payload: unknown, status = 200, headers: Record<string, string> = {}) {
  return NextResponse.json(payload, { status, headers: { "Cache-Control": "no-store", ...headers } });
}
