import { NextResponse } from "next/server";
import { isUuid } from "@/lib/habits/screens";
import { createRateLimiter } from "@/lib/rate-limit";
import { resolveApiSession } from "@/lib/supabase/api-session";

export const runtime = "nodejs";

// A person puts a change back a few times a minute at most.
const limiter = createRateLimiter({ windowMs: 60_000, max: 30 });

/**
 * POST /api/habits/put-back: "Put it back" on a change Rahat made inside a
 * page (habits, capability 4; lib/habits/guesses.ts): the class the chooser
 * chose by the day, and the order of work due the same day. Sent by
 * components/app/PutItBack.tsx. A suggested Quick link has its own "Remove"
 * in ./links, which ends it the same way.
 *
 * Body: `{ id }`, the change's id. put_it_back() (migration
 * 20261101090000_habits.sql) ends it, keeps it, and keeps the guess away for
 * four weeks; after two, its bar rises (habits_switch_guesses()). It refuses
 * anyone who is not current staff of the school and any change not the
 * person's own; nothing here is trusted beyond what the database checks. A
 * route rather than a server action, like the recorder's, so that it never
 * queues behind the page's own actions.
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
  const id = typeof body === "object" && body !== null && !Array.isArray(body) ? (body as { id?: unknown }).id : undefined;
  if (!isUuid(id)) {
    return json({ ok: false, error: "Not a change Rahat made." }, 400);
  }

  const { error } = await session.supabase.rpc("put_it_back", { p_change: id });
  if (error) {
    // Not current staff of the school, or not the person's own change in force.
    if (error.code === "42501") return json({ ok: false, error: "Not yours to change." }, 403);
    limiter.forget(session.user.id);
    console.error("[habits/put-back] failed:", error);
    return json({ ok: false, error: "Couldn't put it back." }, 502);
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

function json(payload: unknown, status = 200, headers: Record<string, string> = {}) {
  return NextResponse.json(payload, { status, headers: { "Cache-Control": "no-store", ...headers } });
}
