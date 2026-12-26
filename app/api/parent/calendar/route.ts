import { NextResponse } from "next/server";
import { resolveApiSession } from "@/lib/supabase/api-session";
import { createRateLimiter } from "@/lib/rate-limit";
import { todayInIndia } from "@/lib/attendance/register";
import { familyCalendar, type ParentCalendarRow, type ParentPtmRow } from "@/lib/calendar/parent";

export const runtime = "nodejs";

// Opened from the side menu now and then, like the welcome guide.
const limiter = createRateLimiter({ windowMs: 60_000, max: 30 });

/**
 * GET /api/parent/calendar — the parent's School calendar (the school
 * calendar flow, step 5; the owner's answer 2 of 30 October 2026: parents see
 * the holidays, exams, PTMs and events of their children's Classes only).
 * For every child they have confirmed, across every school: the days of each
 * of the child's places in a session that has not ended, each day once
 * however many children share it, and the Saturdays of each child's Class
 * (lib/calendar/parent.ts). The web app reads it, and Android and iOS will.
 *
 * WHOSE CHILDREN: the ones `parent_children_display()` names, as GET
 * /api/parent/children lists them, read through the caller's own client, so
 * row-level security still applies underneath. Each child's calendar comes
 * from `parent_child_calendar()`, which carries the confirmation gate and
 * never says who added a day nor an exam week's date for marks (migrations
 * 20261030140000 and 20261030160000). Where the school gives
 * parent-teacher meeting times by roll number, `parent_child_ptm_times()`
 * (migration 20261224175000) adds each place's roll number and the times, so
 * a meeting day names each child's own slot.
 *
 * A failed read is a 502, never an empty calendar: a parent must not read
 * that nothing is coming when Rahat does not know.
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

  const { supabase } = session;
  const today = todayInIndia();

  const display = await supabase.rpc("parent_children_display");
  if (display.error) return failed(session.user.id, display.error);
  const ids = [...new Set((display.data ?? []).map((row) => row.student_id))];
  if (ids.length === 0) return json({ ok: true, today, children: [], days: [] });

  const students = await supabase
    .from("students")
    .select("id, full_name")
    .in("id", ids)
    .is("archived_at", null)
    .order("full_name", { ascending: true });
  if (students.error) return failed(session.user.id, students.error);
  const children = (students.data ?? []).map((s) => ({ id: s.id, fullName: s.full_name }));

  const [calendars, times] = await Promise.all([
    Promise.all(children.map((c) => supabase.rpc("parent_child_calendar", { stu: c.id }))),
    Promise.all(children.map((c) => supabase.rpc("parent_child_ptm_times", { stu: c.id }))),
  ]);
  const broken = [...calendars, ...times].find((r) => r.error);
  if (broken) return failed(session.user.id, broken.error);

  const rows = new Map<string, ParentCalendarRow[]>(children.map((c, i) => [c.id, calendars[i]!.data ?? []]));
  const ptm = new Map<string, ParentPtmRow[]>(children.map((c, i) => [c.id, times[i]!.data ?? []]));
  return json({ ok: true, ...familyCalendar(children, rows, today, ptm) });
}

/** A read failed: never the parent's fault, so the rate slot goes back and the
 *  answer is "couldn't load", never an empty calendar. */
function failed(userId: string, error: unknown) {
  limiter.forget(userId);
  console.error("[parent/calendar] read failed:", error);
  return json({ ok: false, error: "Couldn't load right now. Try again in a moment." }, 502);
}

/** Every parent response is private and uncacheable — one family's children. */
function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store", ...headers },
  });
}
