// The simulated school year, run through the database's own nightly summary
// (migration 20261101120000_habits_nightly.sql): the check habits must pass
// before a suggestion is switched on (Harsh's Q4 of the habits brief, 31
// October 2026; docs/habits-plan.md, section 3, "The gate").
//
// Twenty made-up members of staff, a year of their visits
// (./simulated-year.ts), the school's autumn break and exam week in its
// calendar. habits_nightly() summarises every night of the year, and every
// person's habits on every night must be exactly what the plain rule in
// TypeScript (./plain-rule.ts) says. The plain rule itself is held to the
// gate's pass marks in ./simulated-year.test.ts; so the database is too.
//
// Then what the nightly summary does besides: "Forget this" ignores the
// earlier visits, the no-names counts match the visits, the 90-day deletion
// keeps the summaries and the counts, a leaver's rows go on the seventh day,
// and a Quick link's silent score is kept.
//
// Runs on a database of its own on the RLS suite's disposable server, with
// the real migrations replayed (scripts/school-import/test-database.ts).
// Self-skips when RLS_TEST_DATABASE_URL is unset; `npm run test:rls` and the
// CI job set it.

import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { freshDatabase } from "@/scripts/school-import/test-database";
import { emptyState, rawHabits, stepNight, type NightState } from "./plain-rule";
import { addDays, checkScenario, madeUpId, simulateYear, type SimVisit } from "./simulated-year";

const BASE = process.env.RLS_TEST_DATABASE_URL;
const dbDescribe = BASE ? describe : describe.skip;

const SCHOOL = madeUpId("school:habits-year");
const scenario = checkScenario();
const year = simulateYear(scenario);
const lastDay = year.days[year.days.length - 1]!.date;
const userOf = (person: string) => madeUpId(`user:${person}`);

/** Every person's shown habits on every calendar day, by the plain rule. */
function plainNights(): Map<string, Map<string, string[]>> {
  const byPerson = new Map<string, SimVisit[]>();
  for (const v of year.visits) byPerson.set(v.person, [...(byPerson.get(v.person) ?? []), v]);
  const out = new Map<string, Map<string, string[]>>();
  for (const person of scenario.people) {
    const visits = byPerson.get(person.key) ?? [];
    let state: NightState = emptyState();
    const nights = new Map<string, string[]>();
    for (const day of year.days) {
      state = stepNight(state, rawHabits(visits, day.date), day.kind === "holiday" || day.kind === "exam");
      nights.set(day.date, [...state.shown.keys()].sort());
    }
    out.set(person.key, nights);
  }
  return out;
}

dbDescribe("habits' nightly summary over the simulated school year", () => {
  let db: pg.Client;
  let first: Record<string, unknown>;

  /** India 2 a.m. on the morning after a day: when the clock summarises it. */
  const morningAfter = (date: string) => `${addDays(date, 1)}T02:00:00+05:30`;
  const nightly = async (until: string, now: string) =>
    (await db.query<{ r: Record<string, number> }>("select habits_nightly($1::date, 100000, $2::timestamptz) as r", [until, now])).rows[0]!.r;

  beforeAll(async () => {
    const url = await freshDatabase(BASE as string, "rahat_habits_year_test");
    db = new pg.Client({ connectionString: url });
    await db.connect();

    await db.query("insert into schools (id, slug, name) values ($1, 'habits-year', 'Habits Year School')", [SCHOOL]);
    const session = (
      await db.query<{ id: string }>(
        `insert into academic_sessions (school_id, name, starts_on, ends_on)
         values ($1, '2026-27', '2026-04-01', '2027-03-31') returning id`,
        [SCHOOL],
      )
    ).rows[0]!.id;
    // The school's calendar: the autumn break and the exam week, for the
    // whole school, as the admin's calendar would hold them.
    for (const [kind, name, range] of [
      ["closed", "Autumn break", scenario.holidays[0]!],
      ["exam", "Half-yearly exams", scenario.examWeeks[0]!],
    ] as const) {
      await db.query(
        `insert into calendar_days (school_id, session_id, kind, name, starts_on, ends_on, whole_school)
         values ($1, $2, $3, $4, $5, $6, true)`,
        [SCHOOL, session, kind, name, range.from, range.to],
      );
    }
    for (const person of scenario.people) {
      await db.query("insert into auth.users (id, email) values ($1, $2)", [userOf(person.key), `${person.key}@habits.test`]);
      await db.query(
        `insert into staff (id, school_id, user_id, role, full_name, email)
         values (gen_random_uuid(), $1, $2, $3, $4, $5)`,
        [SCHOOL, userOf(person.key), person.kind, person.key, `${person.key}@habits.test`],
      );
    }
    // The year's visits, on the owner connection, as record_visit() would
    // have written them.
    for (let i = 0; i < year.visits.length; i += 5000) {
      const batch = year.visits.slice(i, i + 5000);
      await db.query(
        `insert into habit_visits (school_id, user_id, screen, subject_kind, subject_id, from_screen, visited_at)
         select $1, u, s, k, id, f, at
           from unnest($2::uuid[], $3::text[], $4::text[], $5::uuid[], $6::text[], $7::timestamptz[]) as t(u, s, k, id, f, at)`,
        [
          SCHOOL,
          batch.map((v) => userOf(v.person)),
          batch.map((v) => v.screen),
          batch.map((v) => v.subjectKind),
          batch.map((v) => v.subjectId),
          batch.map((v) => v.fromScreen),
          batch.map((v) => v.at),
        ],
      );
    }

    first = await nightly(lastDay, morningAfter(lastDay));
  }, 600_000);

  afterAll(async () => {
    await db?.end();
  });

  it("summarises every night of every person, and leaves nobody behind", async () => {
    expect(first.behind).toBe(0);
    expect(first.people).toBe(20);
    const nights = await db.query<{ n: number }>("select count(*)::int as n from habit_summaries where school_id = $1", [SCHOOL]);
    expect(nights.rows[0]!.n).toBe(first.nights);
    // A second call finds nothing left to do.
    const again = await nightly(lastDay, morningAfter(lastDay));
    expect(again.nights).toBe(0);
  });

  it("finds, every night, exactly the habits the plain rule finds", async () => {
    const plain = plainNights();
    const rows = await db.query<{ user_id: string; night: string; keys: string[] }>(
      `select user_id, summarised_on::text as night,
              coalesce((select array_agg(e ->> 'key' order by e ->> 'key') from jsonb_array_elements(habits) e), '{}') as keys
         from habit_summaries where school_id = $1`,
      [SCHOOL],
    );
    const sql = new Map(rows.rows.map((r) => [`${r.user_id}|${r.night}`, [...r.keys].sort()]));
    let compared = 0;
    for (const person of scenario.people) {
      for (const [night, want] of plain.get(person.key)!) {
        // Before a person's first visit there is no summary, and the plain
        // rule finds nothing either.
        const got = sql.get(`${userOf(person.key)}|${night}`) ?? [];
        expect(got, `${person.key} on ${night}`).toEqual(want);
        compared += 1;
      }
    }
    expect(compared).toBe(20 * year.days.length);
    // And the year has habits to find: the comparison is not of empty lists.
    const shownAtEnd = rows.rows.filter((r) => r.night === lastDay).reduce((n, r) => n + r.keys.length, 0);
    expect(shownAtEnd).toBeGreaterThanOrEqual(25);
  });

  it("keeps the silent month: twenty days with a visit before anything is found", async () => {
    const early = await db.query<{ n: number }>(
      `select count(*)::int as n from habit_summaries
        where school_id = $1 and (school_days < 20 and (habits <> '[]'::jsonb or steady -> 'held' <> '{}'::jsonb))`,
      [SCHOOL],
    );
    expect(early.rows[0]!.n).toBe(0);
  });

  it("keeps a Quick link's silent score: the register, opened most days for three weeks", async () => {
    const teacher = userOf("class-teacher-8-B");
    const links = await db.query<{ links: Array<{ screen: string; subject_id?: string; days: number; of: number }> }>(
      "select scores -> 'links' as links from habit_summaries where user_id = $1 and summarised_on = $2",
      [teacher, lastDay],
    );
    const register = links.rows[0]!.links.find((l) => l.screen === "/sections/[sectionId]/attendance");
    expect(register?.subject_id).toBe(madeUpId("section:8-B"));
    expect(register!.days * 2).toBeGreaterThanOrEqual(register!.of);
    // The people with no routine have none.
    const drifter = await db.query<{ links: unknown[] }>(
      "select scores -> 'links' as links from habit_summaries where user_id = $1 and summarised_on = $2",
      [userOf("drifter-1"), lastDay],
    );
    expect(drifter.rows[0]!.links).toEqual([]);
  });

  it("counts every visit without names, and keeps the counts and summaries through the 90-day deletion", async () => {
    const counts = await db.query<{ n: number }>("select coalesce(sum(visits), 0)::int as n from habit_counts where school_id = $1", [
      SCHOOL,
    ]);
    expect(counts.rows[0]!.n).toBe(year.visits.length);
    const columns = await db.query<{ column_name: string }>(
      "select column_name from information_schema.columns where table_schema = 'public' and table_name = 'habit_counts'",
    );
    expect(columns.rows.map((c) => c.column_name)).not.toContain("user_id");

    // The first call already deleted what was older than 90 days, 5,000 at a
    // time; call until it is all gone.
    let deleted = Number(first.visitsDeleted);
    for (let round = 0; round < 10; round += 1) {
      const r = await nightly(lastDay, morningAfter(lastDay));
      deleted += Number(r.visitsDeleted);
      if (Number(r.visitsDeleted) === 0) break;
    }
    const old = await db.query<{ n: number }>(
      "select count(*)::int as n from habit_visits where visited_at < $1::timestamptz - interval '90 days'",
      [morningAfter(lastDay)],
    );
    expect(old.rows[0]!.n).toBe(0);
    expect(deleted).toBeGreaterThan(0);
    const kept = await db.query<{ n: number }>("select count(*)::int as n from habit_visits where school_id = $1", [SCHOOL]);
    expect(kept.rows[0]!.n).toBe(year.visits.length - deleted);
    // The counts and the summaries are untouched by it.
    const after = await db.query<{ n: number }>("select coalesce(sum(visits), 0)::int as n from habit_counts where school_id = $1", [SCHOOL]);
    expect(after.rows[0]!.n).toBe(year.visits.length);
    const firstNight = await db.query<{ n: number }>(
      "select count(*)::int as n from habit_summaries where school_id = $1 and summarised_on = $2",
      [SCHOOL, year.days[0]!.date],
    );
    expect(firstNight.rows[0]!.n).toBeGreaterThan(0);
  });

  it("leaves a forgotten habit out from the next night, and keeps the person's other habits", async () => {
    const teacher = userOf("class-teacher-8-B");
    const before = await db.query<{ keys: string[] }>(
      "select array(select e ->> 'key' from jsonb_array_elements(habits) e order by 1) as keys from habit_summaries where user_id = $1 and summarised_on = $2",
      [teacher, lastDay],
    );
    const register = before.rows[0]!.keys.find((k) => k.startsWith("/sections/[sectionId]/attendance|"))!;
    expect(register).toBeTruthy();
    expect(before.rows[0]!.keys.length).toBeGreaterThan(1);

    // "Forget this", as the teacher, by the function the page will call; the
    // moment it records is moved to the simulated year's end, since the
    // year's visits run past today's real date.
    await db.query("begin");
    await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: teacher, role: "authenticated" })]);
    await db.query("set local role authenticated");
    await db.query("select forget_habit($1, $2)", [SCHOOL, register]);
    await db.query("commit");
    await db.query(
      "update habit_arrangement set started_at = $3 where user_id = $1 and kind = 'forgotten' and key = $2 and ended_at is null",
      [teacher, register, morningAfter(lastDay)],
    );

    const nextDay = addDays(lastDay, 1);
    await nightly(nextDay, morningAfter(nextDay));
    const after = await db.query<{ keys: string[]; held: Record<string, number> }>(
      `select array(select e ->> 'key' from jsonb_array_elements(habits) e order by 1) as keys, steady -> 'held' as held
         from habit_summaries where user_id = $1 and summarised_on = $2`,
      [teacher, nextDay],
    );
    expect(after.rows[0]!.keys).not.toContain(register);
    expect(Object.keys(after.rows[0]!.held)).not.toContain(register);
    expect(after.rows[0]!.keys).toEqual(before.rows[0]!.keys.filter((k) => k !== register));
  });

  it("removes a leaver's visits, summaries and arrangement on the seventh day after their last day, and only then", async () => {
    const leaver = userOf("counselor");
    const today = addDays(lastDay, 2);
    const rowsOf = async () =>
      (
        await db.query<{ v: number; s: number }>(
          `select (select count(*)::int from habit_visits where user_id = $1) as v,
                  (select count(*)::int from habit_summaries where user_id = $1) as s`,
          [leaver],
        )
      ).rows[0]!;
    expect((await rowsOf()).s).toBeGreaterThan(0);

    // Their last day was six days ago: kept, hidden from them already.
    await db.query("update staff set left_on = $2 where user_id = $1", [leaver, addDays(today, -6)]);
    await nightly(addDays(today, -1), `${today}T02:00:00+05:30`);
    expect((await rowsOf()).s).toBeGreaterThan(0);

    // Seven days ago: gone, and the no-names counts stay.
    await db.query("update staff set left_on = $2 where user_id = $1", [leaver, addDays(today, -7)]);
    const r = await nightly(addDays(today, -1), `${today}T02:00:00+05:30`);
    expect(r.leaversRemoved).toBe(1);
    expect(await rowsOf()).toEqual({ v: 0, s: 0 });
    const counts = await db.query<{ n: number }>("select coalesce(sum(visits), 0)::int as n from habit_counts where school_id = $1", [SCHOOL]);
    expect(counts.rows[0]!.n).toBe(year.visits.length);
  });

  it("is the clock's alone: nobody signed in can run it, nor any of its parts", async () => {
    const grants = await db.query<{ fn: string; anon: boolean; authenticated: boolean; service: boolean }>(
      `select p.proname as fn,
              has_function_privilege('anon', p.oid, 'execute') as anon,
              has_function_privilege('authenticated', p.oid, 'execute') as authenticated,
              has_function_privilege('service_role', p.oid, 'execute') as service
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.proname in
              ('habits_nightly', 'habits_summarise', 'habits_found', 'habits_window', 'habits_link_scores', 'habits_away_day')
        order by 1`,
    );
    expect(grants.rows).toEqual([
      { fn: "habits_away_day", anon: false, authenticated: false, service: false },
      { fn: "habits_found", anon: false, authenticated: false, service: false },
      { fn: "habits_link_scores", anon: false, authenticated: false, service: false },
      { fn: "habits_nightly", anon: false, authenticated: false, service: true },
      { fn: "habits_summarise", anon: false, authenticated: false, service: false },
      { fn: "habits_window", anon: false, authenticated: false, service: false },
    ]);
  });
});
