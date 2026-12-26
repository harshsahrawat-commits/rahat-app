import { NextResponse } from "next/server";
import { resolveApiSession } from "@/lib/supabase/api-session";
import { createRateLimiter } from "@/lib/rate-limit";
import { todayInIndia } from "@/lib/attendance/register";
import { childPlaces } from "@/lib/calendar/parent";
import { readOn, readView, shownRange } from "@/lib/my-calendar/build";
import { familyCalendarDays, familyMeetings, type ParentMeetingRow } from "@/lib/my-calendar/family";
import { familyNotices } from "@/lib/notices/parent-items";

export const runtime = "nodejs";

// Each turn of the week or month asks once: a few dozen a minute at most.
const limiter = createRateLimiter({ windowMs: 60_000, max: 60 });

/**
 * GET /api/parent/my-calendar?view=week|month&on=YYYY-MM-DD — the parent's
 * own calendar (the My calendar plan, pull request 4): the family's week or
 * month, with each child's school days, the notices with a deadline still
 * waiting for them, and the meetings and classes a member of staff invited
 * a child of theirs to (lib/my-calendar/family.ts). The web app's Calendar
 * page reads it (app/parent/FamilyMyCalendar.tsx); Android and iOS will.
 *
 * WHOSE CHILDREN: the ones `parent_children_display()` names, as GET
 * /api/parent/calendar reads them, through the caller's own client, so
 * row-level security still applies underneath. Each child's school days come
 * from `parent_child_calendar()`, with each place's roll number and the
 * school's parent-teacher meeting times from `parent_child_ptm_times()`
 * (migration 20261224175000), the notices from `parent_notices()` and the
 * meetings from `parent_meetings()` (migration 20261107150000), each of which
 * carries the confirmation gate: a child the parent has not confirmed, or has
 * denied, reaches nothing.
 *
 * A failed read is a 502, never an empty calendar: a parent must not read
 * that nothing is coming when Rahat does not know.
 */
export async function GET(req: Request) {
  const session = await resolveApiSession(req);
  if (!session) return json({ ok: false, error: "Sign in again." }, 401);

  const limit = limiter.check(session.user.id);
  if (!limit.ok) {
    const retryAfterSec = Math.max(1, Math.ceil(limit.retryAfterMs / 1000));
    return json({ ok: false, error: "Too many at once. Wait a moment." }, 429, { "Retry-After": String(retryAfterSec) });
  }

  const { supabase } = session;
  const now = new Date();
  const today = todayInIndia(now);
  const url = new URL(req.url);
  const range = shownRange(readView(url.searchParams.get("view") ?? undefined), readOn(url.searchParams.get("on") ?? undefined, today));

  const display = await supabase.rpc("parent_children_display");
  if (display.error) return failed(session.user.id, display.error);
  const ids = [...new Set((display.data ?? []).map((row) => row.student_id))];

  const students =
    ids.length === 0
      ? { data: [] as { id: string; full_name: string }[], error: null }
      : await supabase.from("students").select("id, full_name").in("id", ids).is("archived_at", null).order("full_name", { ascending: true });
  if (students.error) return failed(session.user.id, students.error);
  const kids = students.data ?? [];

  const [calendars, times, sent, invited] = await Promise.all([
    Promise.all(kids.map((c) => supabase.rpc("parent_child_calendar", { stu: c.id }))),
    // Each place's roll number and the school's meeting times, where it gives them (audit F-286).
    Promise.all(kids.map((c) => supabase.rpc("parent_child_ptm_times", { stu: c.id }))),
    kids.length > 0 ? supabase.rpc("parent_notices") : Promise.resolve({ data: [], error: null }),
    kids.length > 0 ? supabase.rpc("parent_meetings") : Promise.resolve({ data: [], error: null }),
  ]);
  const broken = [...calendars, ...times, sent, invited].find((r) => r.error);
  if (broken) return failed(session.user.id, broken.error);

  const names = new Map(kids.map((c) => [c.id, c.full_name]));
  const days = familyCalendarDays(range, {
    today,
    now,
    children: kids.map((c, i) => ({ id: c.id, fullName: c.full_name, places: childPlaces(calendars[i]!.data ?? [], times[i]!.data ?? []) })),
    notices: familyNotices(sent.data ?? [], names),
    meetings: familyMeetings((invited.data ?? []) as ParentMeetingRow[], names),
  });
  return json({ ok: true, today, range, days });
}

/** A read failed: never the parent's fault, so the rate slot goes back and the
 *  answer is "couldn't load", never an empty calendar. */
function failed(userId: string, error: unknown) {
  limiter.forget(userId);
  console.error("[parent/my-calendar] read failed:", error);
  return json({ ok: false, error: "Couldn't load right now. Try again in a moment." }, 502);
}

/** Every parent response is private and uncacheable: one family's days. */
function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store", ...headers } });
}
