import { NextResponse } from "next/server";
import { isSubjectKind, isUuid } from "@/lib/habits/screens";
import { createRateLimiter } from "@/lib/rate-limit";
import { resolveApiSession } from "@/lib/supabase/api-session";

export const runtime = "nodejs";

// A person clears a few records at a time; this is roomy for that.
const limiter = createRateLimiter({ windowMs: 60_000, max: 30 });

/**
 * POST /api/habits/recent: "Remove" on an item in a Recent list (habits,
 * capability 4, docs/habits-plan.md, "Recent"). Called by the list itself
 * (components/app/RecentList.tsx), which hides the item at once, so the page
 * never reloads or moves.
 *
 * Body: `{ schoolId, kind, id }`. The write is remove_from_recent()
 * (migration 20261101090000_habits.sql), which refuses anyone who is not
 * current staff of the school and anything that is not a record of that
 * school. The item stays out of Recent until the person opens it again
 * (record_visit()).
 *
 * A route rather than a server action, like the recorder's, so that it never
 * queues behind the page's own actions and never re-renders the page.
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
  const kind = field(body, "kind");
  const id = field(body, "id");
  if (!isUuid(schoolId) || !isSubjectKind(kind) || !isUuid(id)) {
    return json({ ok: false, error: "Not something in Recent." }, 400);
  }

  const { error } = await session.supabase.rpc("remove_from_recent", {
    p_school_id: schoolId,
    p_subject_kind: kind,
    p_subject_id: id,
  });
  if (error) {
    // 42501: not current staff of that school. 23514: not a record of the
    // school. Neither is a fault worth logging.
    if (error.code === "42501") return json({ ok: false, error: "Not your school." }, 403);
    if (error.code === "23514") return json({ ok: false, error: "Not something in Recent." }, 400);
    limiter.forget(session.user.id);
    console.error("[habits/recent] remove_from_recent failed:", error);
    return json({ ok: false, error: "Couldn't remove that." }, 502);
  }
  return json({ ok: true });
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
