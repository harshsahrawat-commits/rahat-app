/**
 * Putting a school's year planner into its calendar when its week-two plan is
 * applied (docs/adapting-plan.md, section 5.5; called by applyPlan() in
 * ./apply-db.ts, inside its one transaction and after the school's lists, so
 * a day for Class VIII finds the Class the student list brought in).
 * ./apply-calendar.ts decides what goes in; this reads what the school holds
 * and writes the rows, the week first, because a session's calendar starts
 * with it (calendar_started(), migration 20261030140000).
 *
 * The rows are written straight to the calendar's own tables, one change of
 * the plan's record each, so a put back takes each of them off by itself and
 * a day the school has changed since stays.
 */

import { SATURDAYS, type Saturdays } from "@/lib/calendar/days";
import { CALENDAR_WORDS, calendarToAdd, classNames, type DayHeld, type PlannerRead } from "./apply-calendar";
import type { Sql } from "./apply-db";
import type { ReadingInPlan } from "./apply";
import { classesHeld, sessionHeld, type ClassHeld, type SessionHeld } from "./apply-lists";
import { loadedBy, sourceOf } from "./apply-lists-db";
import { keptProposal } from "./case-reading";
import type { CalendarProposal } from "./proposals";

export type CalendarChange = { table: "calendar_weeks" | "calendar_days"; row: Record<string, unknown>; summary: string };
export type CalendarsLoaded = { ok: true; changes: CalendarChange[]; notes: string[] } | { ok: false; why: string };

/** A day's Classes, for a query that reads calendar_days as `d`. */
const DAY = `d.kind, d.name, d.starts_on::text as "startsOn", d.ends_on::text as "endsOn", d.whole_school as "wholeSchool",
  array(select c.class_level_id::text from public.calendar_day_classes c where c.day_id = d.id order by 1) as "classLevelIds"`;

/**
 * The school's own Class for each Class a planner's reader was told of: those
 * of the student list in use when it was read (caseListsFrom(), ./case-reading.ts),
 * whatever has become of that list since. None where there was no list yet,
 * and a Class that may or may not be one of the school's is not in it.
 */
async function classesToldOf(db: Sql, schoolId: string, readingId: string, held: readonly ClassHeld[]): Promise<Map<string, string>> {
  const lists = await db.query(
    `select l.id, l.body from public.case_proposals p
       join public.case_proposals l on l.case_id = p.case_id and l.kind = 'student_list' and l.added_at <= p.added_at and (l.removed_at is null or l.removed_at > p.added_at)
       join public.case_sources s on s.id = l.source_id and (s.removed_at is null or s.removed_at > p.added_at)
      where p.id = $1 order by l.added_at desc, l.id desc`,
    [readingId],
  );
  for (const { id, body } of lists.rows) {
    const list = keptProposal("student_list", body);
    if (list?.kind !== "student_list") continue;
    return classesHeld(
      list.classes.map((c, i) => ({ id: c.id, name: c.name, short_name: c.shortName, level: c.level, order: i + 1 })),
      held,
      await loadedBy(db, schoolId, sourceOf(id as string), "classes"),
    ).ids;
  }
  return new Map();
}

/** Puts every year planner among the plan's readings into the school's calendar, a session at a time. */
export async function loadCalendars(db: Sql, schoolId: string, caseId: string, readings: readonly ReadingInPlan[]): Promise<CalendarsLoaded> {
  const planners: { id: string; planner: CalendarProposal }[] = [];
  for (const reading of readings.filter((r) => r.kind === "calendar")) {
    const kept = keptProposal(reading.kind, reading.body);
    if (kept?.kind !== "calendar") return { ok: false, why: CALENDAR_WORDS.notKept };
    planners.push({ id: reading.id, planner: kept });
  }
  if (planners.length === 0) return { ok: true, changes: [], notes: [] };

  const sessions = (await db.query(`select id, name, starts_on::text as "startsOn", ends_on::text as "endsOn" from public.academic_sessions where school_id = $1`, [schoolId])).rows as unknown as SessionHeld[];
  const classes = (await db.query(`select id, name, short_name as "shortName", standard_level as level from public.class_levels where school_id = $1 order by sort_order, name`, [schoolId])).rows as unknown as ClassHeld[];

  const changes: CalendarChange[] = [];
  const notes: string[] = [];
  const bySession = new Map<string, { session: SessionHeld; read: PlannerRead[] }>();
  for (const { id, planner } of planners) {
    const { name, startsOn, endsOn } = planner.session;
    const found = sessionHeld({ id: "", name, starts_on: startsOn, ends_on: endsOn }, sessions, "year planner");
    if (!found.ok) return found;
    const session = sessions.find((s) => s.id === found.id);
    if (!session) {
      notes.push(CALENDAR_WORDS.noSession(name));
      continue;
    }
    const of = bySession.get(session.id) ?? { session, read: [] };
    of.read.push({ planner, classOf: await classesToldOf(db, schoolId, id, classes) });
    bySession.set(session.id, of);
  }

  for (const { session, read } of bySession.values()) {
    const week = (await db.query("select saturdays from public.calendar_weeks where session_id = $1 and class_level_id is null and removed_at is null", [session.id])).rows[0]?.saturdays;
    const saturdays = (SATURDAYS as readonly unknown[]).includes(week) ? (week as Saturdays) : null;
    const days = (await db.query(`select ${DAY} from public.calendar_days d where d.session_id = $1 and d.removed_at is null`, [session.id])).rows as unknown as DayHeld[];
    const changed = (
      await db.query(
        `select ${DAY} from public.case_applied_changes ch join public.calendar_days d on d.id::text = ch.row_key ->> 'id'
          where ch.case_id = $1 and ch.table_name = 'calendar_days' and ch.put_back = 'changed_since' and d.session_id = $2 and d.removed_at is not null`,
        [caseId, session.id],
      )
    ).rows as unknown as DayHeld[];

    const add = calendarToAdd(read, { session: session.name, saturdays, days, changed, classes });
    notes.push(...add.notes);
    if (add.saturdays !== null) {
      const row = (
        await db.query("insert into public.calendar_weeks (school_id, session_id, saturdays) values ($1, $2, $3) returning to_jsonb(calendar_weeks.*) as row", [schoolId, session.id, add.saturdays])
      ).rows[0]!.row as Record<string, unknown>;
      changes.push({ table: "calendar_weeks", row, summary: CALENDAR_WORDS.started(session.name, add.saturdays) });
    }
    for (const d of add.days) {
      const row = (
        await db.query(
          `insert into public.calendar_days (school_id, session_id, kind, name, starts_on, ends_on, whole_school)
           values ($1, $2, $3, $4, $5, $6, $7) returning to_jsonb(calendar_days.*) as row`,
          [schoolId, session.id, d.kind, d.name, d.startsOn, d.endsOn, d.wholeSchool],
        )
      ).rows[0]!.row as Record<string, unknown>;
      if (d.classLevelIds.length > 0) {
        await db.query("insert into public.calendar_day_classes (day_id, school_id, class_level_id) select $1, $2, c from unnest($3::uuid[]) c", [row.id, schoolId, d.classLevelIds]);
      }
      changes.push({ table: "calendar_days", row, summary: CALENDAR_WORDS.added(d, classNames(d.classLevelIds, classes)) });
    }
  }
  return { ok: true, changes, notes };
}

/**
 * Takes a week or a day the plan put in the calendar off it again, marked
 * removed as the admin's page marks it; or says why the week stays: a
 * calendar the school has other days in is the school's own by now.
 */
export async function putBackCalendar(db: Sql, table: CalendarChange["table"], id: string): Promise<string | null> {
  if (table === "calendar_weeks") {
    const others = await db.query(
      `select 1 from public.calendar_weeks w where w.id = $1 and (
         exists (select 1 from public.calendar_days d where d.session_id = w.session_id and d.removed_at is null)
         or exists (select 1 from public.calendar_weeks c where c.session_id = w.session_id and c.class_level_id is not null and c.removed_at is null))`,
      [id],
    );
    if (others.rows.length > 0) return CALENDAR_WORDS.otherDays;
  }
  await db.query(`update public.${table} set removed_at = now() where id = $1`, [id]);
  return null;
}
