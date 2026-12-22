// Runs once before the journeys (journeys/playwright.config.ts, globalSetup).
// Near midnight in India it first waits for the new day (waitForNewDay), so
// that "today" stays one day for the whole walk. Then it makes today a school day for every Class of the made-up Dev School, so a
// run on a Sunday, a Saturday off or a holiday does not fail for the wrong
// reason. It adds what an admin would add in the school calendar: the
// school's week ("every Saturday open", the old rule's own week) when the
// session has none, then a working day for today for the whole school, then
// one for any Class that a holiday of its own still closes. It writes only to
// the local test stack's database and refuses any other address, so
// production is never touched. It also works out, by the same rule, the next
// school day after today and hands it to the journeys in
// JOURNEY_NEXT_SCHOOL_DAY (the kit's nextSchoolDay()). The rules are in
// school-day-rule.ts.
import type { FullConfig } from "@playwright/test";
import pg from "pg";
import { todayInIndia } from "../lib/attendance/register";
import { isDayKind, isSaturdays, type CalendarDay, type SessionCalendar, type Saturdays } from "../lib/calendar/days";
import { WORKING_DAY_NAME, closedClasses, isLocalDatabase, needsWeek, nextOpenDay, waitForNewDay } from "./school-day-rule";

const DATABASE_URL = process.env.JOURNEY_DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";

// Longer than either half of the check has taken to walk (9 minutes at most).
const MINUTES_A_HALF_NEEDS = 12;

type Ids = { school: string; session: string };

/** The session's calendar as Rahat reads it; null while it has no whole-school week. */
async function calendarOf(client: pg.Client, ids: Ids): Promise<SessionCalendar | null> {
  const weeks = await client.query<{ class_level_id: string | null; saturdays: string }>(
    `select class_level_id, saturdays from public.calendar_weeks where session_id = $1 and removed_at is null`,
    [ids.session],
  );
  const days = await client.query<{ id: string; kind: string; name: string; starts_on: string; ends_on: string; whole_school: boolean; created_at: string; classes: string[] }>(
    `select d.id, d.kind, d.name, d.starts_on::text, d.ends_on::text, d.whole_school,
            to_char(d.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as created_at,
            array(select c.class_level_id::text from public.calendar_day_classes c where c.day_id = d.id) as classes
       from public.calendar_days d
      where d.session_id = $1 and d.removed_at is null`,
    [ids.session],
  );
  const whole = weeks.rows.find((w) => w.class_level_id === null);
  if (!whole || !isSaturdays(whole.saturdays)) return null;
  const classSaturdays = new Map<string, Saturdays>();
  for (const w of weeks.rows) if (w.class_level_id !== null && isSaturdays(w.saturdays)) classSaturdays.set(w.class_level_id, w.saturdays);
  const calendarDays: CalendarDay[] = days.rows.flatMap((d) =>
    isDayKind(d.kind)
      ? [{ id: d.id, kind: d.kind, name: d.name, startsOn: d.starts_on, endsOn: d.ends_on, wholeSchool: d.whole_school, classLevelIds: d.classes, marksDueOn: null, createdAt: d.created_at }]
      : [],
  );
  return { saturdays: whole.saturdays, classSaturdays, days: calendarDays };
}

/** Adds a working day for today, for the whole school or for chosen Classes. */
async function addWorkingDay(client: pg.Client, ids: Ids, today: string, classes: readonly string[] | null): Promise<void> {
  const day = await client.query<{ id: string }>(
    `insert into public.calendar_days (school_id, session_id, kind, name, starts_on, ends_on, whole_school)
     values ($1, $2, 'open', $3, $4::date, $4::date, $5) returning id`,
    [ids.school, ids.session, WORKING_DAY_NAME, today, classes === null],
  );
  for (const classLevel of classes ?? []) {
    await client.query(`insert into public.calendar_day_classes (day_id, school_id, class_level_id) values ($1, $2, $3)`, [day.rows[0].id, ids.school, classLevel]);
  }
}

export default async function makeTodayASchoolDay(config: FullConfig): Promise<void> {
  if (!isLocalDatabase(DATABASE_URL)) {
    // Prints no part of the address: it may carry a password.
    throw new Error("JOURNEY_DATABASE_URL must point at the local test stack (127.0.0.1 or localhost); the journeys never write anywhere else.");
  }
  // Only the check's halves (--shard) wait: a run by hand may be one short journey.
  const wait = config.shard ? waitForNewDay(new Date(), MINUTES_A_HALF_NEEDS) : 0;
  if (wait > 0) {
    console.log(`Midnight in India is near: waiting ${Math.ceil(wait / 60_000)} minutes for the new day, so the walk does not cross it (#1677).`);
    await new Promise((resolve) => setTimeout(resolve, wait));
  }
  const today = todayInIndia();
  const client = new pg.Client({ connectionString: DATABASE_URL });
  await client.connect();
  try {
    const found = await client.query<{ school: string; session: string; ends_on: string }>(
      `select s.id as school, a.id as session, a.ends_on::text as ends_on
         from public.schools s
         join public.academic_sessions a on a.school_id = s.id
        where s.slug = 'dev-school' and $1::date between a.starts_on and a.ends_on`,
      [today],
    );
    if (found.rowCount !== 1) throw new Error(`Dev School has no session holding ${today}; is the test school seeded?`);
    const ids = found.rows[0];
    const levels = (await client.query<{ id: string }>(`select id from public.class_levels where school_id = $1`, [ids.school])).rows.map((r) => r.id);

    let calendar = await calendarOf(client, ids);
    if (closedClasses(calendar, today, levels).length > 0) {
      await client.query("begin");
      if (needsWeek(calendar)) {
        await client.query(`insert into public.calendar_weeks (school_id, session_id, saturdays) values ($1, $2, 'all')`, [ids.school, ids.session]);
        calendar = await calendarOf(client, ids);
      }
      if (closedClasses(calendar, today, levels).length > 0) {
        await addWorkingDay(client, ids, today, null);
        calendar = await calendarOf(client, ids);
      }
      // A holiday for chosen Classes is narrower than a whole-school working day, so it still wins for them.
      const stillClosed = closedClasses(calendar, today, levels);
      if (stillClosed.length > 0) {
        await addWorkingDay(client, ids, today, stillClosed);
        calendar = await calendarOf(client, ids);
      }
      if (closedClasses(calendar, today, levels).length > 0) throw new Error(`Today (${today}) is still closed for some Classes of Dev School after adding a working day.`);
      await client.query("commit");
      console.log(`Today (${today}) is now a working day for Dev School on the test stack.`);
    }
    // Environment variables set here reach every journey (Playwright's global setup).
    const next = nextOpenDay(calendar, today, found.rows[0].ends_on, levels);
    if (next) process.env.JOURNEY_NEXT_SCHOOL_DAY = next;
    else delete process.env.JOURNEY_NEXT_SCHOOL_DAY;
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  } finally {
    await client.end();
  }
}
