import { NextResponse } from "next/server";
import { canPin } from "@/lib/habits/quick-links";
import { isScreen, isSubjectKind, isUuid } from "@/lib/habits/screens";
import { createRateLimiter } from "@/lib/rate-limit";
import { resolveApiSession } from "@/lib/supabase/api-session";

export const runtime = "nodejs";

// A person pins, unpins, keeps or removes a Quick link a few times a minute at most.
const limiter = createRateLimiter({ windowMs: 60_000, max: 30 });

/**
 * POST /api/habits/links: the side menu's Quick links (habits, slot 2;
 * lib/habits/quick-links.ts), sent by components/app/QuickLinks.tsx.
 *
 * Body, one of:
 * - `{ action: "pin", schoolId, screen, subjectKind, subjectId }`: "Pin this
 *   page", and "Keep" on a suggestion (pinning its page; the night then ends
 *   the suggestion as kept). pin_page() refuses a fifth pin (409).
 * - `{ action: "unpin", id }`: "Unpin this page", by the pin's id.
 * - `{ action: "remove", id }`: "Remove" on a suggestion, by its id:
 *   put_it_back(), which keeps the page from being suggested again for four
 *   weeks.
 *
 * Every write is a function of migration 20261101090000_habits.sql, which
 * refuses anyone who is not current staff of the school and any row not the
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
  const o = typeof body === "object" && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>) : {};

  let call: PromiseLike<{ error: { code?: string; hint?: string } | null }>;
  if (o.action === "pin") {
    const subjectKind = o.subjectKind ?? null;
    const subjectId = o.subjectId ?? null;
    const subjectOk =
      (subjectKind === null && subjectId === null) || (isSubjectKind(subjectKind) && isUuid(subjectId));
    if (!isUuid(o.schoolId) || !isScreen(o.screen) || !subjectOk || !canPin(o.screen, subjectId as string | null)) {
      return json({ ok: false, error: "Not a page Quick links can hold." }, 400);
    }
    call = session.supabase.rpc("pin_page", {
      p_school_id: o.schoolId,
      p_screen: o.screen,
      p_subject_kind: (subjectKind as string | null) ?? undefined,
      p_subject_id: (subjectId as string | null) ?? undefined,
    });
  } else if (o.action === "unpin" && isUuid(o.id)) {
    call = session.supabase.rpc("unpin_page", { p_pin: o.id });
  } else if (o.action === "remove" && isUuid(o.id)) {
    call = session.supabase.rpc("put_it_back", { p_change: o.id });
  } else {
    return json({ ok: false, error: "Not a change Quick links know." }, 400);
  }

  const { error } = await call;
  if (error) {
    // Four pins already: the person unpins one first. Not a fault.
    if (error.hint === "habits_four_pins") return json({ ok: false, error: "full" }, 409);
    // Not current staff of the school, or not the person's own link.
    if (error.code === "42501") return json({ ok: false, error: "Not yours to change." }, 403);
    if (error.code === "23514") return json({ ok: false, error: "Not a page Quick links can hold." }, 400);
    limiter.forget(session.user.id);
    console.error("[habits/links] change failed:", error);
    return json({ ok: false, error: "Couldn't change Quick links." }, 502);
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
