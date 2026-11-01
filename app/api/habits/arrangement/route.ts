import { NextResponse } from "next/server";
import { isUuid } from "@/lib/habits/screens";
import { createRateLimiter } from "@/lib/rate-limit";
import { resolveApiSession } from "@/lib/supabase/api-session";

export const runtime = "nodejs";

// A person forgets a habit or turns Rahat's arranging off a few times a minute at most.
const limiter = createRateLimiter({ windowMs: 60_000, max: 30 });

/** A habit's key, as the nightly summary writes it and habits_key_check() takes it. */
const isHabitKey = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 300 && !/\s/.test(v);

/**
 * POST /api/habits/arrangement: the person's controls on "How Rahat arranges
 * your screens" (habits, capability 4; lib/habits/arrangement.ts), sent by
 * app/[school]/me/habits/HabitsControls.tsx. "Put it back" on one change is
 * ./put-back's.
 *
 * Body, one of:
 * - `{ action: "forget", schoolId, key }`: "Forget this", by the habit's
 *   key: forget_habit() takes it out of every summary and ends what rests on
 *   it.
 * - `{ action: "stop", schoolId }`: "Stop changing my screens":
 *   stop_changing_my_screens() puts everything back and keeps what was
 *   noticed.
 * - `{ action: "forget_everything", schoolId }`: forget_everything() removes
 *   the record and keeps the switch and the person's own pins.
 * - `{ action: "start_again", schoolId }`: start_arranging_again() ends
 *   either exit.
 *
 * Every write is a function of migration 20261101090000_habits.sql, which
 * refuses anyone who is not current staff of the school; nothing here is
 * trusted beyond what the database checks. A route rather than a server
 * action, like the recorder's, so that it never queues behind the page's own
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
  const o = typeof body === "object" && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
  if (!isUuid(o.schoolId)) {
    return json({ ok: false, error: "Not a change Rahat knows." }, 400);
  }
  const schoolId = o.schoolId;

  let call: PromiseLike<{ error: { code?: string; hint?: string } | null }>;
  if (o.action === "forget" && isHabitKey(o.key)) {
    call = session.supabase.rpc("forget_habit", { p_school_id: schoolId, p_habit_key: o.key });
  } else if (o.action === "stop") {
    call = session.supabase.rpc("stop_changing_my_screens", { p_school_id: schoolId });
  } else if (o.action === "forget_everything") {
    call = session.supabase.rpc("forget_everything", { p_school_id: schoolId });
  } else if (o.action === "start_again") {
    call = session.supabase.rpc("start_arranging_again", { p_school_id: schoolId });
  } else {
    return json({ ok: false, error: "Not a change Rahat knows." }, 400);
  }

  const { error } = await call;
  if (error) {
    // Not current staff of the school.
    if (error.code === "42501") return json({ ok: false, error: "Not yours to change." }, 403);
    // A key the database refuses (habits_key).
    if (error.code === "23514") return json({ ok: false, error: "Not a change Rahat knows." }, 400);
    limiter.forget(session.user.id);
    console.error("[habits/arrangement] change failed:", error);
    return json({ ok: false, error: "Couldn't change that." }, 502);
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
