import { NextResponse } from "next/server";
import { resolveApiSession } from "@/lib/supabase/api-session";
import { createRateLimiter } from "@/lib/rate-limit";
import { readClearedNotices } from "@/lib/notices/cleared";
import { familyNotices } from "@/lib/notices/parent-items";

export const runtime = "nodejs";

// Opened from the side menu now and then, like the calendar.
const limiter = createRateLimiter({ windowMs: 60_000, max: 30 });

/**
 * GET /api/parent/notices — every notice the school sent the family in the
 * last year, newest first, one each however many of the children it reached,
 * for the parent's Notices page (#448; the owner's choice (a), 31 October
 * 2026). Each carries what its own page shows: its words, from whom, to whom
 * and when, its deadline, how urgent it is, which children it is for, and
 * whether a parent has pressed Done or replied (lib/notices/parent-items.ts),
 * or whether this parent cleared one with no deadline from their own list
 * (lib/notices/cleared.ts), so it no longer reads as waiting for them here.
 * A withdrawn notice keeps its title and loses its text. The web app reads
 * it, and Android and iOS will.
 *
 * Read through `parent_notices()`, which gives the caller only the notices
 * that reached a child they have confirmed, from the last 365 days (migration
 * 20261029180000); the children's names through the caller's own client, so
 * row-level security still applies underneath.
 *
 * A failed read is a 502, never an empty list: a parent must not read that
 * the school sent nothing when Rahat does not know.
 */
export async function GET(req: Request) {
  const session = await resolveApiSession(req);
  if (!session) {
    return json({ ok: false, error: "Sign in again." }, 401);
  }

  const limit = limiter.check(session.user.id);
  if (!limit.ok) {
    const retryAfterSec = Math.max(1, Math.ceil(limit.retryAfterMs / 1000));
    return json({ ok: false, error: "Too many at once. Wait a moment." }, 429, {
      "Retry-After": String(retryAfterSec),
    });
  }

  const sent = await session.supabase.rpc("parent_notices");
  if (sent.error) return failed(session.user.id, sent.error);
  const rows = sent.data ?? [];
  if (rows.length === 0) return json({ ok: true, notices: [] });

  // The children's names, for "For Aarav and Riya"; the same order as the family list.
  const students = await session.supabase
    .from("students")
    .select("id, full_name")
    .in("id", [...new Set(rows.map((r) => r.student_id))])
    .is("archived_at", null)
    .order("full_name", { ascending: true });
  if (students.error) return failed(session.user.id, students.error);

  let cleared: Set<string>;
  try {
    cleared = await readClearedNotices(session.supabase, rows);
  } catch (error) {
    return failed(session.user.id, error);
  }

  return json({
    ok: true,
    notices: familyNotices(rows, new Map((students.data ?? []).map((s) => [s.id, s.full_name])), cleared),
  });
}

/** A read failed: never the parent's fault, so the rate slot goes back. */
function failed(userId: string, error: unknown) {
  limiter.forget(userId);
  console.error("[parent/notices] read failed:", error);
  return json({ ok: false, error: "Couldn't load right now. Try again in a moment." }, 502);
}

/** Every parent response is private and uncacheable — one family's notices. */
function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store", ...headers },
  });
}
