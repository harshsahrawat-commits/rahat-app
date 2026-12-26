// The local seed (supabase/seed.sql), replayed onto a fresh database after
// the real migrations, as `supabase db reset` replays it on the local stack.
// Nothing else runs the seed in CI, so a migration that breaks it, or a seed
// line a constraint refuses, shows here first.
//
// And the Rahat bar's demo month (the seed's section 9; the Rahat bar plan,
// step 22): the skills the race's tasks need (lib/agent/task-bank.ts), and
// the register job Sunita Teacher Test does with Rahat, which the habits
// engine's nightly count finds and Rahat offers to keep as a skill
// (migration 20261105120000_skills_from_habits.sql).
//
// Runs on a database of its own on the RLS suite's disposable server
// (scripts/school-import/test-database.ts). Self-skips when
// RLS_TEST_DATABASE_URL is unset; `npm run test:rls` and the CI job set it.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testLimit } from "@/lib/test-time";
import { registerSummary } from "@/lib/agent/changes/register";
import { TASK_BANK } from "@/lib/agent/task-bank";
import type { AttendanceStatus } from "@/lib/attendance/register";
import { freshDatabase } from "@/scripts/school-import/test-database";

const BASE = process.env.RLS_TEST_DATABASE_URL;
const dbDescribe = BASE ? describe : describe.skip;

const SCHOOL = "de000000-0000-4000-8000-0000000000a1";
const PRINCIPAL = "de000000-0000-4000-8000-000000000001";
const TEACHER = "de000000-0000-4000-8000-000000000002";
const SUNITA = "de000000-0000-4000-8000-000000000005";
const SECTION_8A = "de000000-0000-4000-8000-000000000a81";
const REGISTER_JOB = "mark_register+section_attendance|*";

const SEED = readFileSync(join(process.cwd(), "supabase", "seed.sql"), "utf8");

dbDescribe("the local seed, and the Rahat bar's demo month", () => {
  let db: pg.Client;

  /** The made-up school's days with marks: every day but Sunday of the twelve weeks before India's today, inside its April-to-March year. */
  async function schoolDaysBefore(): Promise<number> {
    const { n } = (
      await db.query<{ n: number }>(
        `select count(*)::int as n
           from (select (now() at time zone 'Asia/Kolkata')::date as d) t,
                generate_series(greatest(t.d - 84, make_date(extract(year from t.d)::int - case when extract(month from t.d) < 4 then 1 else 0 end, 4, 1)), t.d - 1, interval '1 day') g
          where extract(isodow from g) < 7`,
      )
    ).rows[0]!;
    return n;
  }

  /** A read as a signed-in member of staff, in a transaction of its own. At
   * aal2, the level the Rahat team's sign-in reaches once its authenticator
   * code is typed (#1003); only is_rahat_team() reads it. */
  const asUser = async <T extends pg.QueryResultRow>(user: string, sql: string, params: unknown[] = []) => {
    await db.query("begin");
    try {
      await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: user, role: "authenticated", aal: "aal2" })]);
      await db.query("set local role authenticated");
      return (await db.query<T>(sql, params)).rows;
    } finally {
      await db.query("rollback");
    }
  };

  beforeAll(async () => {
    const url = await freshDatabase(BASE as string, "rahat_seed_test");
    db = new pg.Client({ connectionString: url });
    await db.connect();
    // Seeded from a connection whose date is not India's: the database's own day is on yesterday until
    // 5:30 AM India time (#1737), and one of these two zones differs from India's date at any hour.
    await db.query(
      "select set_config('TimeZone', case when (now() at time zone 'Asia/Kolkata')::time < '16:30' then 'Pacific/Midway' else 'Pacific/Kiritimati' end, false)",
    );
    await db.query(SEED);
    await db.query("reset timezone");
  }, testLimit(300_000));

  afterAll(async () => {
    await db?.end();
  });

  it("replays once onto a fresh database, and refuses a database that already has a school", async () => {
    const schools = await db.query<{ slug: string }>("select slug from schools order by slug");
    expect(schools.rows.map((s) => s.slug)).toEqual(["dev-school", "other-school"]);
    await expect(db.query(SEED)).rejects.toThrow(/seed\.sql refuses to run/);
  });

  it("dates the made-up school from India's today, not the database's: its year, Ishaan's admission and Sample test 1, 14 days before", async () => {
    const got = await db.query(
      `with t as (select (now() at time zone 'Asia/Kolkata')::date as today),
            y as (select today, make_date(extract(year from today)::int - case when extract(month from today) < 4 then 1 else 0 end, 4, 1) as starts from t)
       select (select s.starts_on = y.starts from academic_sessions s join schools sc on sc.current_session_id = s.id where sc.slug = 'dev-school') as year,
              (select a.admitted_on = y.today from student_admissions a join students st on st.id = a.student_id where st.full_name = 'Ishaan Test') as admitted,
              (select m.conducted_on = greatest(y.today - 14, y.starts) from assessments m where m.name like 'Sample test 1%') as test
         from y`,
    );
    expect(got.rows).toEqual([{ year: true, admitted: true, test: true }]);
  });

  it("puts one account on the Rahat team, of no school and no family, with Dev School's case file open and Other School's not", async () => {
    const TEAM = "de000000-0000-4000-8000-00000000000a";
    const member = await db.query(
      `select u.email, m.full_name, m.ended_at is null as on_team,
              (select count(*)::int from staff st where st.user_id = u.id) as staff_rows,
              (select count(*)::int from guardians g where g.user_id = u.id) as guardian_rows
         from rahat_team_members m join auth.users u on u.id = m.user_id`,
    );
    expect(member.rows).toEqual([{ email: "team@rahat.test", full_name: "Tara Team Test", on_team: true, staff_rows: 0, guardian_rows: 0 }]);

    const seen = await asUser<{ slug: string; open: boolean }>(TEAM, "select slug, case_id is not null as open from team_schools()");
    expect(seen).toEqual([
      { slug: "dev-school", open: true },
      { slug: "other-school", open: false },
    ]);
    // The school's own people learn nothing of it.
    expect(await asUser(PRINCIPAL, "select * from team_schools()")).toEqual([]);
    await expect(asUser(PRINCIPAL, "select id from onboarding_cases")).rejects.toThrow(/permission denied for table onboarding_cases/);
    await expect(asUser(TEAM, "select id from onboarding_cases")).rejects.toThrow(/permission denied for table onboarding_cases/);
  });

  it("gives the team's account the README's password, as Supabase Auth stores one, and nobody else a password", async () => {
    const withPassword = await db.query(
      `select email, encrypted_password like '$2a$10$%' as bcrypt,
              encrypted_password = extensions.crypt('rahat-team-local', encrypted_password) as matches
         from auth.users where encrypted_password is not null`,
    );
    expect(withPassword.rows).toEqual([{ email: "team@rahat.test", bcrypt: true, matches: true }]);
    // The README gives the same password.
    expect(readFileSync(join(process.cwd(), "README.md"), "utf8")).toMatch(/team@rahat\.test[\s\S]{0,400}rahat-team-local/);
  });

  it("sets up the team's authenticator app with the README's key, and nobody else's (#1003)", async () => {
    const apps = await db.query(
      `select u.email, f.factor_type, f.status, f.secret
         from auth.mfa_factors f join auth.users u on u.id = f.user_id`,
    );
    expect(apps.rows).toEqual([
      { email: "team@rahat.test", factor_type: "totp", status: "verified", secret: "RAHATTEAMLOCALAPPSECRETONLYTEST2" },
    ]);
    expect(readFileSync(join(process.cwd(), "README.md"), "utf8")).toContain("RAHATTEAMLOCALAPPSECRETONLYTEST2");
  });

  it("keeps the teacher's Friday absences at version 2, used on the Fridays since, and the principal's PTM slips waiting for the admin", async () => {
    const skills = await db.query<{ name: string; scope: string; owner_user_id: string | null; proposed_by: string; status: string; current_version: number; versions: number[]; uses: number }>(
      `select k.name, k.scope, k.owner_user_id, k.proposed_by, k.status, k.current_version,
              array_agg(v.n order by v.n) as versions,
              (select count(*)::int from rahat_runs r where r.followed_skill and r.skill_version_id in (select id from rahat_skill_versions where skill_id = k.id)) as uses
         from rahat_skills k join rahat_skill_versions v on v.skill_id = k.id
        where k.school_id = $1
        group by k.id order by k.name`,
      [SCHOOL],
    );
    expect(skills.rows).toEqual([
      { name: "Friday absences", scope: "personal", owner_user_id: TEACHER, proposed_by: TEACHER, status: "active", current_version: 2, versions: [1, 2], uses: 4 },
      { name: "PTM slips", scope: "school", owner_user_id: null, proposed_by: PRINCIPAL, status: "waiting", current_version: 1, versions: [1], uses: 0 },
    ]);
    // Each Friday's run used the version in use that day: the first one until it changed two weeks ago.
    const used = await db.query<{ n: number; older: boolean }>(
      `select v.n, r.started_at < v2.written_at as older
         from rahat_runs r join rahat_skill_versions v on v.id = r.skill_version_id
         join rahat_skill_versions v2 on v2.skill_id = v.skill_id and v2.n = 2
        order by r.started_at`,
    );
    for (const u of used.rows) expect(u.n).toBe(u.older ? 1 : 2);
  });

  it("holds the skills the race changes, goes back on, stops, answers and schedules, and none of the names it asks Rahat to keep", async () => {
    const names = new Set((await db.query<{ name: string }>("select lower(name) as name from rahat_skills where status in ('active', 'waiting')")).rows.map((r) => r.name));
    const named = (holds: Record<string, unknown>) => String(holds.name).toLowerCase();
    const keep = TASK_BANK.filter((t) => t.card?.tool === "keep_as_skill");
    const onKept = TASK_BANK.filter((t) => t.card && ["change_skill", "use_skill_version", "stop_skill", "answer_school_skill"].includes(t.card.tool));
    expect(keep.length).toBeGreaterThan(0);
    expect(onKept.length).toBeGreaterThan(0);
    // Keeping a name already kept is refused before any card, so the seed holds none of those.
    for (const t of keep) expect(names.has(named(t.card!.holds)), t.id).toBe(false);
    for (const t of onKept) expect(names.has(named(t.card!.holds)), t.id).toBe(true);
    // A skill asked for on a schedule is one the seed holds in use.
    const scheduled = TASK_BANK.filter((t) => t.card?.tool === "schedule_task" && t.card.holds.skill);
    expect(scheduled.length).toBeGreaterThan(0);
    for (const t of scheduled) expect(names.has(named(t.card!.holds.skill as Record<string, unknown>)), t.id).toBe(true);
  });

  it("gives 8-A a register every school day, and writes each day Sunita marked it with Rahat as What Rahat did for you says it", async () => {
    const days = await db.query<{ day: string; meera: AttendanceStatus; rohan: AttendanceStatus; summary: string | null }>(
      `select a.day::text as day,
              max(a.status) filter (where s.full_name = 'Meera Test') as meera,
              max(a.status) filter (where s.full_name = 'Rohan Test') as rohan,
              (select st.summary from rahat_steps st join rahat_runs r on r.id = st.run_id
                where r.user_id = $2 and st.does = 'change'
                  and (r.started_at at time zone 'Asia/Kolkata')::date = a.day) as summary
         from attendance a join students s on s.id = a.student_id
        where a.section_id = $1
        group by a.day order by a.day`,
      [SECTION_8A, SUNITA],
    );
    // Every day but Sunday of the twelve weeks before today, inside the year: none on 1 April.
    expect(days.rows.length).toBe(await schoolDaysBefore());
    const withRahat = days.rows.filter((d) => d.summary !== null);
    // Most days with Rahat, every sixth on the register's page.
    expect(withRahat.length).toBe(days.rows.length - Math.floor(days.rows.length / 6));
    for (const d of withRahat) {
      const marks = [
        { name: "Meera Test", status: d.meera },
        { name: "Rohan Test", status: d.rohan },
      ];
      expect(d.summary, d.day).toBe(registerSummary("8-A", d.day, marks));
    }
    // Rohan's two absences and Meera's medical leave are among them, when the session is that long.
    if (days.rows.length >= 38) expect(withRahat.some((d) => d.rohan === "absent")).toBe(true);
  });

  it("offers Sunita her register job as a skill, read by her alone; nobody else is offered anything, and her screens are as they were", async () => {
    const offers = await db.query<{ user_id: string; key: string; tools: string[]; weekday: number | null; days: number; out_of: number; card_id: string | null; declined_until: string | null; kept_at: string | null }>(
      "select user_id, key, tools, weekday, days, out_of, card_id, declined_until, kept_at from rahat_skill_offers",
    );
    // The job is found once her window holds 20 days, and offered four weeks
    // later: about nine weeks into a session. Earlier, nothing is offered yet.
    const { weeks } = (await db.query<{ weeks: number }>(
      `select ((d - greatest(d - 84, make_date(extract(year from d)::int - case when extract(month from d) < 4 then 1 else 0 end, 4, 1))) / 7)::int as weeks
         from (select (now() at time zone 'Asia/Kolkata')::date as d) t`,
    )).rows[0]!;
    if (weeks >= 9) {
      expect(offers.rows).toEqual([
        { user_id: SUNITA, key: REGISTER_JOB, tools: ["mark_register", "section_attendance"], weekday: null, days: expect.any(Number), out_of: 20, card_id: null, declined_until: null, kept_at: null },
      ]);
      expect(offers.rows[0]!.days).toBeGreaterThanOrEqual(16);
      // Her own read finds it; the teacher's, the race's, finds nothing.
      expect(await asUser(SUNITA, "select key from rahat_skill_offers")).toEqual([{ key: REGISTER_JOB }]);
      expect(await asUser(TEACHER, "select key from rahat_skill_offers")).toEqual([]);
    } else {
      expect(offers.rows).toEqual([]);
    }
    // Her habit is the home page in the morning, which the side menu holds,
    // so Rahat changed nothing on her screens; nobody else has a habit.
    const changes = await db.query("select 1 from habit_arrangement where kind = 'change'");
    expect(changes.rows).toEqual([]);
    const people = await db.query<{ user_id: string }>("select distinct user_id from habit_summaries");
    // On 1 April the year has no earlier day, so nobody has a habit yet.
    expect(people.rows).toEqual((await schoolDaysBefore()) > 0 ? [{ user_id: SUNITA }] : []);
  });

  it("holds the week (docs/timetable.md): six periods, ten lessons a day Monday to Saturday, each teacher free when the other teaches, and every member of staff reads it", async () => {
    const periods = await db.query("select 1 from timetable_periods where school_id = $1", [SCHOOL]);
    expect(periods.rowCount).toBe(6);
    const perDay = await db.query<{ weekday: number; n: number }>(
      "select weekday, count(*)::int as n from lessons where school_id = $1 group by weekday order by weekday",
      [SCHOOL],
    );
    expect(perDay.rows).toEqual([1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, n: 10 })));
    // Tarun is free only in period 5, when Sunita teaches 4-A; Sunita only in period 4, when Tarun teaches 8-A.
    const free = await db.query<{ full_name: string; period: string }>(
      `select st.full_name, tp.name as period
         from staff st cross join timetable_periods tp
        where st.school_id = $1 and tp.school_id = $1 and st.role = 'teacher'
          and not exists (select 1 from lessons l where l.staff_id = st.id and l.period_id = tp.id and l.weekday = 1)
        order by st.full_name`,
      [SCHOOL],
    );
    expect(free.rows).toEqual([
      { full_name: "Sunita Teacher Test", period: "Period 4" },
      { full_name: "Tarun Teacher Test", period: "Period 5" },
    ]);
    expect(await asUser(TEACHER, "select count(*)::int as n from lessons")).toEqual([{ n: 60 }]);
    expect(await asUser(PRINCIPAL, "select count(*)::int as n from sections_i_arrange()")).toEqual([{ n: 2 }]);
  });
});
