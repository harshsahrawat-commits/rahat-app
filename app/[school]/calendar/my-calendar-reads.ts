/**
 * Everything My calendar is built from, for the signed-in member of staff
 * (lib/my-calendar/build.ts; the My calendar plan, pull request 1), read
 * under their own sign-in so row security answers only what is theirs:
 *   - "Waiting for you" (../waiting.ts), already read for the bell on the
 *     same page, for their promises with a date and their deadlines;
 *   - the school's calendars (../calendar-reads.ts) and its quiet hours,
 *     for the closed days and when a task runs (lib/agent/scheduled-read.ts);
 *   - their reminders (lib/reminders/read.ts, rahat_reminders_own) and their
 *     scheduled tasks (rahat_scheduled_tasks_own);
 *   - the school's Classes in order, to name a day of only some of them;
 *   - their meetings and classes (./meeting-reads.ts, staff_meetings();
 *     pull request 3);
 *   - a teacher's own lessons and covers on the days shown
 *     (../cover/read.ts, readMyLessons(); docs/timetable.md, "A teacher's
 *     own week"), not read for the admin, who teaches no lesson;
 *   - their own approved leave on the days shown (../leave/read.ts,
 *     readMyLeaveSpans(); docs/leave.md), not read for the admin, who takes
 *     no leave.
 * A failed read throws (readData), so the page reaches "Couldn't load
 * this" rather than drawing an empty week.
 */

import { closedBy, readScheduledTasks } from "@/lib/agent/scheduled-read";
import { readReminders } from "@/lib/reminders/read";
import type { StaffActor } from "@/lib/school/staff-actor";
import { readSchoolSettings } from "@/lib/settings/read";
import { readData } from "@/lib/supabase/read-guard";
import type { MyCalendarFacts, ShownRange } from "@/lib/my-calendar/build";
import { MY_CALENDAR_WORDS } from "@/lib/my-calendar/words";
import { classRuns, listInWords } from "../admin/calendar/helpers";
import { schoolCalendars } from "../calendar-reads";
import { readMyLessons } from "../cover/read";
import { readMyLeaveSpans } from "../leave/read";
import { staffWaiting } from "../waiting";
import { readStaffMeetings } from "./meeting-reads";

/** The facts My calendar draws on the days shown, for the person at the school in the address. */
export async function readMyCalendar(slug: string, actor: StaffActor, today: string, now: Date, range: Pick<ShownRange, "from" | "to">): Promise<MyCalendarFacts> {
  const { supabase: db, schoolId } = actor;
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user) throw new Error("My calendar: the person is no longer signed in");
  const [waiting, calendars, settings, reminders, tasks, classesRes, meetings, teaching, leave] = await Promise.all([
    staffWaiting(slug),
    schoolCalendars(schoolId),
    readSchoolSettings(db, schoolId),
    readReminders(db, schoolId),
    readScheduledTasks(db, schoolId, user.id),
    db.from("class_levels").select("id, name, sort_order").eq("school_id", schoolId).order("sort_order"),
    readStaffMeetings(actor),
    actor.role === "admin" ? [] : schoolCalendars(schoolId).then((calendars) => readMyLessons(actor, range.from, range.to, calendars)),
    actor.role === "admin" ? [] : readMyLeaveSpans(actor, range.from, range.to),
  ]);
  const classes = (readData(classesRes) ?? []).map((c) => ({ id: c.id, name: c.name }));
  return {
    today,
    now,
    calendars,
    classWords: (ids) => (ids.length === 0 ? MY_CALENDAR_WORDS.wholeSchool : listInWords(classRuns(new Set(ids), classes))),
    reminders,
    tasks,
    rules: { quiet: settings.quietHours, closed: closedBy(calendars) },
    waiting: waiting?.items ?? [],
    meetings,
    teaching,
    leave,
  };
}
