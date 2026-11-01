import { NextResponse } from "next/server";
import { isControl } from "@/lib/habits/choices";
import { isUuid } from "@/lib/habits/screens";
import { createRateLimiter } from "@/lib/rate-limit";
import type { Json } from "@/lib/supabase/database.types";
import { resolveApiSession } from "@/lib/supabase/api-session";

export const runtime = "nodejs";

// A person changes a filter a few times a minute at most.
const limiter = createRateLimiter({ windowMs: 60_000, max: 30 });

/** A remembered choice is a small value: an id, or a few ids and a word. */
const MAX_VALUE_LENGTH = 2000;

/**
 * POST /api/habits/choice: the person's last choice on a control (habits'
 * remembered choices, lib/habits/choices.ts), sent by the control itself, or
 * by components/app/RememberChoice.tsx once a page whose choice lives in the
 * address is on screen.
 *
 * Body: `{ schoolId, control, value }`, where control is one of CONTROLS and
 * value is the choice, or null to reset it. The write is remember_choice()
 * (migration 20261101090000_habits.sql), which refuses anyone who is not
 * current staff of the school and keeps the value in place as the person's
 * own row. The page checks the value against what it offers before using
 * it, so what is kept here is never trusted beyond that.
 *
 * A route rather than a server action, like the recorder's, so that it never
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
  const o = typeof body === "object" && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
  const schoolId = o.schoolId;
  const control = o.control;
  const value = o.value === undefined ? undefined : (o.value as Json);
  if (!isUuid(schoolId) || !isControl(control) || value === undefined || JSON.stringify(value).length > MAX_VALUE_LENGTH) {
    return json({ ok: false, error: "Not a choice Rahat keeps." }, 400);
  }

  const { error } = await session.supabase.rpc("remember_choice", {
    p_school_id: schoolId,
    p_control: control,
    p_value: value,
  });
  if (error) {
    // 42501: not current staff of that school. Not a fault worth logging.
    if (error.code === "42501") return json({ ok: false, error: "Not your school." }, 403);
    if (error.code === "23514") return json({ ok: false, error: "Not a choice Rahat keeps." }, 400);
    limiter.forget(session.user.id);
    console.error("[habits/choice] remember_choice failed:", error);
    return json({ ok: false, error: "Couldn't keep that." }, 502);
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
