// Check 5 of the memory page plan on a real database (Harsh approved it on 14
// December 2026): "Every employee who opens Mrs Sharma's page sees her Classes,
// responsibilities and Part B lines, and never her pay, leave reasons or
// address." Who may read which row is the database's rule, so this runs the
// reads of lib/staff-page/read.ts as colleagues of the seeded teacher (Tarun
// Teacher Test, Class teacher of 4-A): another teacher and the office, who
// must reach all of his Part A, and none of his payslips or his leave; and a
// member of staff of another school, who reaches nothing. Part B's half runs
// the nightly checks as Rahat's clock does (staff_patterns_to_check(), then
// findStaffLines(), then staff_patterns_record()) and reads his lines as his
// colleagues.
//
// The local seed (supabase/seed.sql) replayed onto a fresh database after the
// real migrations, on the RLS suite's disposable server
// (scripts/school-import/test-database.ts). Self-skips when
// RLS_TEST_DATABASE_URL is unset; `npm run test:rls` and the CI job set it.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testLimit } from "@/lib/test-time";
import { staffListRows, type StaffListSource } from "./list";
import { findStaffLines, showsPartB, type LearnedRegister, type LearnedReply, type LearnedSubstitution } from "./learned";
import { freshDatabase } from "@/scripts/school-import/test-database";

const BASE = process.env.RLS_TEST_DATABASE_URL;
const dbDescribe = BASE ? describe : describe.skip;
const SEED = readFileSync(join(process.cwd(), "supabase", "seed.sql"), "utf8");

const TARUN = "de000000-0000-4000-8000-0000000000b2";
const SUNITA_USER = "de000000-0000-4000-8000-000000000005";
const OFFICE_USER = "de000000-0000-4000-8000-000000000006";
const OTHER_SCHOOL_USER = "de000000-0000-4000-8000-000000000009";

/** What his page reads, row counts only: each of Part A's sources, and what must stay closed to colleagues. */
const READS = {
  staff: "select count(*)::int as n from staff where id = $1",
  teaching: "select count(*)::int as n from teaching_assignments where staff_id = $1",
  responsibilities: "select count(*)::int as n from responsibility_assignments where staff_id = $1",
  substitutions: "select count(*)::int as n from substitutions where staff_id = $1",
  departments: "select count(*)::int as n from department_members where staff_id = $1",
  payslips: "select count(*)::int as n from payslips where staff_id = $1",
  leave: "select count(*)::int as n from staff_leaves where staff_id = $1",
  absences: "select count(*)::int as n from staff_absences where staff_id = $1",
} as const;

dbDescribe("check 5 on a real database: Tarun's page, opened by his colleagues", () => {
  let db: pg.Client;

  const count = async (sql: string, user: string | null) => {
    await db.query("begin");
    try {
      if (user) {
        await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: user, role: "authenticated" })]);
        await db.query("set local role authenticated");
      }
      return (await db.query<{ n: number }>(sql, [TARUN])).rows[0]!.n;
    } finally {
      await db.query("rollback");
    }
  };

  beforeAll(async () => {
    const url = await freshDatabase(BASE as string, "rahat_staff_page");
    db = new pg.Client({ connectionString: url });
    await db.connect();
    await db.query(SEED);
    // A day he is away, with its reason (unwell): what a colleague must never read.
    await db.query(
      `insert into staff_absences (school_id, staff_id, starts_on, ends_on, reason, reported_by, request_key, source)
       select school_id, id, current_date + 3, current_date + 3, 'unwell', id, gen_random_uuid(), 'self'
         from staff where id = $1`,
      [TARUN],
    );
    // Last week's Monday Sunita was away, and Tarun took her Monday lesson: a substitution of his for colleagues to read.
    await db.query(
      `with day as (select current_date - (extract(isodow from current_date)::int - 1) - 7 as d),
            away as (
              insert into staff_absences (school_id, staff_id, starts_on, ends_on, reason, reported_by, request_key, source)
              select school_id, id, (select d from day), (select d from day), 'unwell', id, gen_random_uuid(), 'self'
                from staff where user_id = $2
              returning id, school_id)
       insert into substitutions (school_id, lesson_id, on_date, absence_id, kind, staff_id, confirmed_by)
       select away.school_id, l.id, (select d from day), away.id, 'substitute', $1, $1
         from away join lessons l on l.school_id = away.school_id
         join staff s on s.id = l.staff_id and s.user_id = $2
        where l.weekday = 1
        limit 1`,
      [TARUN, SUNITA_USER],
    );
    // And a place in one of the school's departments.
    await db.query(
      `insert into department_members (school_id, department_id, staff_id, valid_from)
       select d.school_id, d.id, $1, current_date - 30 from departments d join staff s on s.school_id = d.school_id
        where s.id = $1 and d.name = 'Sports'`,
      [TARUN],
    );
    // His approved leave this month, of a kind counted in school days: two days last fortnight with a
    // note only his approvers read; a morning off and an afternoon off on one day; and a week he came
    // back from early.
    await db.query(
      `insert into staff_leaves (school_id, staff_id, leave_type_id, starts_on, ends_on, half, back_on, ended_by, ended_at, note, source, state, applied_by, decided_by, decided_at, request_key)
       select s.school_id, s.id, t.id, v.starts_on, v.ends_on, v.half, v.back_on, case when v.back_on is not null then s.id end, case when v.back_on is not null then now() end, v.note, 'recorded', 'approved', s.id, s.id, now(), gen_random_uuid()
         from staff s
         join lateral (select id from leave_types where school_id = s.school_id and counts = 'school_days' order by name limit 1) t on true
         cross join (values
           (current_date - 10, current_date - 9, null, null::date, 'Sister''s wedding in Jaipur'),
           (current_date - 20, current_date - 20, 'first', null::date, null),
           (current_date - 20, current_date - 20, 'second', null::date, null),
           (current_date - 30, current_date - 24, null, current_date - 27, null)
         ) as v(starts_on, ends_on, half, back_on, note)
        where s.id = $1`,
      [TARUN],
    );
  }, testLimit(300_000));

  afterAll(async () => {
    await db?.end();
  });

  it("Every colleague who opens Tarun's page reads his Classes and responsibilities, and never his pay or why he is away", async () => {
    // What is there, read with no rule in the way.
    expect(await count(READS.teaching, null)).toBeGreaterThan(0);
    expect(await count(READS.responsibilities, null)).toBeGreaterThan(0);
    expect(await count(READS.substitutions, null)).toBe(1);
    expect(await count(READS.departments, null)).toBe(1);
    expect(await count(READS.payslips, null)).toBeGreaterThan(0);
    expect(await count(READS.absences, null)).toBe(1); // his own day away; Sunita's is hers
    expect(await count(READS.leave, null)).toBe(4);

    for (const colleague of [SUNITA_USER, OFFICE_USER]) {
      for (const part of ["staff", "teaching", "responsibilities", "substitutions", "departments"] as const) {
        expect(await count(READS[part], colleague), part).toBe(await count(READS[part], null));
      }
      for (const closed of ["payslips", "leave", "absences"] as const) {
        expect(await count(READS[closed], colleague), closed).toBe(0);
      }
    }
  });

  it("Every colleague reads the days Tarun was on leave, and never why", async () => {
    // What the page asks: staff_on_leave() over a window of this session, as each colleague.
    const school = (await db.query<{ school_id: string }>("select school_id from staff where id = $1", [TARUN])).rows[0]!.school_id;
    // The days the leave rules count for him this month, read with no rule in the way.
    const counted = Number(
      (await db.query("select coalesce(sum(amount), 0) as n from public.leave_counted_days($1, $2, current_date - 30, current_date)", [school, TARUN])).rows[0]
        .n,
    );
    expect(counted).toBeGreaterThan(0);
    // What the page does, as a colleague: his rows from staff_on_leave(), each counted by leave_days().
    const leaveAs = async (user: string) => {
      await db.query("begin");
      try {
        await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: user, role: "authenticated" })]);
        await db.query("set local role authenticated");
        const rows = (
          await db.query("select to_jsonb(l) as row from public.staff_on_leave($1, current_date - 30, current_date) l where l.staff_id = $2", [school, TARUN])
        ).rows.map((r) => r.row as { starts_on: string; ends_on: string; half: boolean });
        let days = 0;
        for (const r of rows) {
          days += Number(
            (await db.query("select public.leave_days($1, 'school_days', $2, $3, $4) as n", [school, r.starts_on, r.ends_on, r.half ? "first" : null])).rows[0].n,
          );
        }
        return { rows, days };
      } finally {
        await db.query("rollback");
      }
    };
    for (const colleague of [SUNITA_USER, OFFICE_USER]) {
      const { rows, days } = await leaveAs(colleague);
      // Two leaves on one day come back as two rows, and the early return is already cut off.
      expect(rows).toHaveLength(4);
      expect(days).toBe(counted);
      // Days and dates only: no note, no kind of leave.
      for (const row of rows) expect(Object.keys(row).sort()).toEqual(["ends_on", "full_name", "half", "staff_id", "starts_on"]);
      expect(JSON.stringify(rows)).not.toMatch(/wedding|Jaipur/i);
    }
  });

  it("Every colleague who opens Tarun's page reads the Part B line the nightly checks found in his substitutions, and staff of another school do not", async () => {
    await db.query("begin");
    try {
      // Three more Mondays he was the substitute for the same lesson of Sunita's, before last week's.
      await db.query(
        `insert into substitutions (school_id, lesson_id, on_date, kind, staff_id, confirmed_by)
         select s.school_id, s.lesson_id, s.on_date - 7 * n, 'substitute', $1, $1
           from substitutions s cross join generate_series(1, 2) as n
          where s.staff_id = $1`,
        [TARUN],
      );
      // The clock's own chain, as Rahat's server runs it.
      type Listed = { school_id: string; staff_id: string; substitutions: LearnedSubstitution[]; registers: LearnedRegister[]; replies: LearnedReply[] };
      const his = (await db.query<Listed>("select * from public.staff_patterns_to_check(500)")).rows.find((r) => r.staff_id === TARUN)!;
      expect(his.substitutions).toHaveLength(3);
      const found = findStaffLines(his);
      expect(found.map((f) => f.kind)).toEqual(["usual_substitution"]);
      await db.query("select public.staff_patterns_record($1, $2, $3::jsonb)", [his.school_id, TARUN, JSON.stringify(found)]);

      const readAs = async (user: string) => {
        await db.query("savepoint as_user");
        await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: user, role: "authenticated" })]);
        await db.query("set local role authenticated");
        // What the page reads: his open lines, and the teaching group each names.
        const lines = (await db.query<{ kind: string; facts: { groupId: string } }>("select kind, facts from staff_patterns where staff_id = $1", [TARUN])).rows;
        const groups = lines.length > 0 ? (await db.query("select id from teaching_groups where id = $1", [lines[0]!.facts.groupId])).rows.length : 0;
        await db.query("rollback to savepoint as_user");
        return { lines: lines.map((l) => l.kind), groups };
      };
      for (const colleague of [SUNITA_USER, OFFICE_USER]) {
        expect(await readAs(colleague), colleague).toEqual({ lines: ["usual_substitution"], groups: 1 });
      }
      expect(await readAs(OTHER_SCHOOL_USER)).toEqual({ lines: [], groups: 0 });
    } finally {
      await db.query("rollback");
    }
  });

  it("Tarun's page shows Part B up to his last day and not after, exactly when the nightly checks still look at him", async () => {
    for (const [lastDay, looked] of [["today", true], ["yesterday", false]] as const) {
      await db.query("begin");
      try {
        const { today, leftOn } = (
          await db.query<{ today: string; leftOn: string }>(
            `update staff set left_on = (now() at time zone 'Asia/Kolkata')::date - $2::int where id = $1
             returning to_char((now() at time zone 'Asia/Kolkata')::date, 'YYYY-MM-DD') as "today", to_char(left_on, 'YYYY-MM-DD') as "leftOn"`,
            [TARUN, lastDay === "today" ? 0 : 1],
          )
        ).rows[0]!;
        const listed = (await db.query<{ staff_id: string }>("select staff_id from public.staff_patterns_to_check(500)")).rows.some((r) => r.staff_id === TARUN);
        expect(listed, `last day ${lastDay}: the nightly checks`).toBe(looked);
        expect(showsPartB(leftOn, today), `last day ${lastDay}: his page`).toBe(looked);
      } finally {
        await db.query("rollback");
      }
    }
  });

  // What readStaffList() selects (lib/staff-page/read.ts), read as one person, and the list it makes.
  const staffListAs = async (user: string, today: string) => {
    await db.query("savepoint list_as");
    await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: user, role: "authenticated" })]);
    await db.query("set local role authenticated");
    const rows = (
      await db.query<StaffListSource>(
        `select s.id, s.full_name, to_char(s.left_on, 'YYYY-MM-DD') as left_on,
                case when d.id is null then null else json_build_object('name', d.name) end as staff_designations
           from staff s left join staff_designations d on d.id = s.designation_id
          where s.school_id = (select school_id from staff where id = $1)`,
        [TARUN],
      )
    ).rows;
    await db.query("rollback to savepoint list_as");
    return staffListRows(rows, today);
  };

  it("Sunita and the office read every name on People, the staff list, with each post title, and staff of another school read none", async () => {
    await db.query("begin");
    try {
      const today = (await db.query<{ d: string }>("select to_char((now() at time zone 'Asia/Kolkata')::date, 'YYYY-MM-DD') as d")).rows[0]!.d;
      const current = (
        await db.query<{ n: number }>(
          `select count(*)::int as n from staff where school_id = (select school_id from staff where id = $1)
             and (left_on is null or left_on >= (now() at time zone 'Asia/Kolkata')::date) and coalesce(trim(full_name), '') <> ''`,
          [TARUN],
        )
      ).rows[0]!.n;
      expect(current).toBeGreaterThan(3);
      for (const colleague of [SUNITA_USER, OFFICE_USER]) {
        const list = await staffListAs(colleague, today);
        expect(list, colleague).toHaveLength(current);
        expect(list.some((p) => p.post !== null), colleague).toBe(true);
      }
      expect(await staffListAs(OTHER_SCHOOL_USER, today)).toEqual([]);
    } finally {
      await db.query("rollback");
    }
  });

  it("Sunita is on People, the staff list, exactly while the database counts her as the school's staff: on her last day, and not the day after", async () => {
    for (const [lastDay, daysAgo] of [["today", 0], ["yesterday", 1]] as const) {
      await db.query("begin");
      try {
        const { today, school } = (
          await db.query<{ today: string; school: string }>(
            `update staff set left_on = (now() at time zone 'Asia/Kolkata')::date - $2::int where user_id = $1
             returning to_char((now() at time zone 'Asia/Kolkata')::date, 'YYYY-MM-DD') as "today", school_id as "school"`,
            [SUNITA_USER, daysAgo],
          )
        ).rows[0]!;
        await db.query("savepoint as_sunita");
        await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: SUNITA_USER, role: "authenticated" })]);
        await db.query("set local role authenticated");
        const staffToday = (await db.query<{ yes: boolean }>("select public.is_school_staff($1) as yes", [school])).rows[0]!.yes;
        await db.query("rollback to savepoint as_sunita");
        const listed = (await staffListAs(OFFICE_USER, today)).some((p) => p.name.startsWith("Sunita"));
        expect(listed, `last day ${lastDay}: People`).toBe(staffToday);
        expect(staffToday, `last day ${lastDay}: is_school_staff()`).toBe(lastDay === "today");
      } finally {
        await db.query("rollback");
      }
    }
  });

  it("Staff of another school reach nothing of his page", async () => {
    for (const part of Object.keys(READS) as (keyof typeof READS)[]) {
      expect(await count(READS[part], OTHER_SCHOOL_USER), part).toBe(0);
    }
  });
});
