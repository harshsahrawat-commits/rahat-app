import { isUuid, json } from "@/lib/memory/parent-api";
import { createRateLimiter } from "@/lib/rate-limit";
import { resolveApiSession } from "@/lib/supabase/api-session";

export const runtime = "nodejs";

/**
 * A family's New updates in Rahat at one school of their children (Harsh's
 * answer F-285, 5 December 2026; docs/adapting-plan.md, section 5.8, row F3):
 * what the Rahat team released there for everyone or for the families,
 * newest first. The staff side's twin is app/[school]/updates/page.tsx.
 *
 * Which updates a parent reads is the database's: my_rahat_updates()
 * (migration 20261224130000) gives the parent side only to a parent who has
 * said yes to a child still at the school, and never an update the team
 * released for the staff only; anyone else reads nothing.
 *
 * GET /api/parent/updates?schoolId=… — `{ ok, updates: [{ id, title, words,
 * release, released_at }] }`.
 */

// A parent opens the page a few times in a sitting, once per school.
const limiter = createRateLimiter({ windowMs: 60_000, max: 30 });

const FAILED = "Couldn't load the updates right now. Try again in a moment.";

export async function GET(req: Request) {
  const session = await resolveApiSession(req);
  if (!session) return json({ ok: false, error: "Sign in again." }, 401);
  const limit = limiter.check(session.user.id);
  if (!limit.ok) {
    const retryAfterSec = Math.max(1, Math.ceil(limit.retryAfterMs / 1000));
    return json({ ok: false, error: "Too many at once. Wait a moment." }, 429, { "Retry-After": String(retryAfterSec) });
  }
  const schoolId = new URL(req.url).searchParams.get("schoolId") ?? "";
  if (!isUuid(schoolId)) return json({ ok: false, error: FAILED }, 400);

  const read = await session.supabase.rpc("my_rahat_updates", { p_school: schoolId, p_side: "parent" });
  if (read.error) {
    console.error("[parent/updates] read failed:", read.error.code, read.error.message);
    limiter.forget(session.user.id);
    return json({ ok: false, error: FAILED }, 502);
  }
  return json({ ok: true, updates: read.data ?? [] });
}
