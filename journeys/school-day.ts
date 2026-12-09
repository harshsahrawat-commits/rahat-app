// Runs once before the journeys (journeys/playwright.config.ts, globalSetup):
// makes today a school day for the made-up Dev School, so a run on a Sunday
// or a holiday does not fail for the wrong reason. The rules are in
// school-day-rule.ts. It writes only to the local test stack's database and
// refuses any other address, so production is never touched.
import pg from "pg";
import { todayInIndia } from "../lib/attendance/register";
import { WORKING_DAY_NAME, isLocalDatabase, workingDayNeeded } from "./school-day-rule";

const DATABASE_URL = process.env.JOURNEY_DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";

export default async function makeTodayASchoolDay(): Promise<void> {
  if (!isLocalDatabase(DATABASE_URL)) {
    // Prints no part of the address: it may carry a password.
    throw new Error("JOURNEY_DATABASE_URL must point at the local test stack (127.0.0.1 or localhost); the journeys never write anywhere else.");
  }
  const today = todayInIndia();
  const client = new pg.Client({ connectionString: DATABASE_URL });
  await client.connect();
  try {
    const session = await client.query<{ school_id: string; session_id: string }>(
      `select s.id as school_id, a.id as session_id
         from public.schools s
         join public.academic_sessions a on a.school_id = s.id
        where s.slug = 'dev-school' and $1::date between a.starts_on and a.ends_on`,
      [today],
    );
    if (session.rowCount !== 1) throw new Error(`Dev School has no session holding ${today}; is the test school seeded?`);
    const { school_id, session_id } = session.rows[0];

    const week = await client.query(
      `select 1 from public.calendar_weeks
        where session_id = $1 and class_level_id is null and removed_at is null`,
      [session_id],
    );
    const holiday = await client.query(
      `select 1 from public.calendar_days
        where session_id = $1 and kind = 'closed' and whole_school and removed_at is null
          and $2::date between starts_on and ends_on`,
      [session_id, today],
    );
    const need = workingDayNeeded(today, (holiday.rowCount ?? 0) > 0, (week.rowCount ?? 0) > 0);
    if (!need.addWorkingDay) return;

    await client.query("begin");
    if (need.addWeek) {
      await client.query(
        `insert into public.calendar_weeks (school_id, session_id, saturdays) values ($1, $2, 'all')`,
        [school_id, session_id],
      );
    }
    await client.query(
      `insert into public.calendar_days (school_id, session_id, kind, name, starts_on, ends_on, whole_school)
       select $1, $2, 'open', $3, $4::date, $4::date, true
        where not exists (
          select 1 from public.calendar_days
           where session_id = $2 and kind = 'open' and name = $3 and starts_on = $4::date and removed_at is null)`,
      [school_id, session_id, WORKING_DAY_NAME, today],
    );
    await client.query("commit");
    console.log(`Today (${today}) is now a working day for Dev School on the test stack.`);
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  } finally {
    await client.end();
  }
}
