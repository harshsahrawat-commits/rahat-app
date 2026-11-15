// The demo's months (./demo-month.ts) through the database's own nightly
// summary (migration 20261101120000_habits_nightly.sql), on a throwaway
// database with NextGen's people under made-up ids: what the walkthrough
// films must be there the morning after, as the pages read it. The class
// chooser by the day for the cover teacher, the usual order for the Class
// teachers, suggested Quick links, each a change row in force with its
// line, and Rahat's offer to keep the 4-B Class teacher's register job as a
// skill (./demo-rahat-month.ts, #600).
//
// ./demo-month.test.ts holds the months to the plain rule; this holds the
// rows. Self-skips when RLS_TEST_DATABASE_URL is unset; `npm run test:rls`
// and the CI job set it.

import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testLimit } from "@/lib/test-time";
import { freshDatabase } from "@/scripts/school-import/test-database";
import { COVER_TEACHER, demoScenario, type DemoPerson } from "./demo-month";
import { RAHAT_ROUTINE, RAHAT_TEACHER, rahatDays, rahatRegisterJob, writeRahatJobs } from "./demo-rahat-month";
import { MENU_PLACES } from "./quick-links";
import { addDays, madeUpId, simulateYear } from "./simulated-year";

const BASE = process.env.RLS_TEST_DATABASE_URL;
const dbDescribe = BASE ? describe : describe.skip;

const SCHOOL = madeUpId("school:nextgen-demo");
const TODAY = "2026-11-02";
const sec = (name: string) => madeUpId(`section:${name}`);
const userOf = (email: string) => madeUpId(`user:${email}`);

const PEOPLE: DemoPerson[] = [
  { email: "principal@nextgen.test", kind: "principal", classSection: null, group: null, cover: [] },
  { email: "admissions@nextgen.test", kind: "office", classSection: null, group: null, cover: [] },
  { email: "class-teacher.4b@nextgen.test", kind: "teacher", classSection: sec("4-B"), group: null, cover: [] },
  {
    email: COVER_TEACHER,
    kind: "teacher",
    classSection: sec("7-B"),
    group: null,
    cover: [sec("7-A"), sec("7-C"), sec("6-B"), sec("7-D"), sec("8-A")],
  },
  { email: "teacher.music@nextgen.test", kind: "teacher", classSection: null, group: madeUpId("group:music-6"), cover: [] },
  { email: "admin@nextgen.test", kind: "admin", classSection: null, group: null, cover: [] },
];
const BREAK = { from: "2026-10-19", to: "2026-10-23" };
const scenario = demoScenario(PEOPLE, TODAY, { closed: [BREAK], exams: [] });
const months = simulateYear(scenario);

dbDescribe("the demo's months, through the nightly summary", () => {
  let db: pg.Client;
  let result: Record<string, number>;

  beforeAll(async () => {
    const url = await freshDatabase(BASE as string, "rahat_habits_demo_test");
    db = new pg.Client({ connectionString: url });
    await db.connect();

    await db.query("insert into schools (id, slug, name) values ($1, 'nextgen-demo', 'NextGen Demo School')", [SCHOOL]);
    const session = (
      await db.query<{ id: string }>(
        `insert into academic_sessions (school_id, name, starts_on, ends_on)
         values ($1, '2026-27', '2026-04-01', '2027-03-31') returning id`,
        [SCHOOL],
      )
    ).rows[0]!.id;
    await db.query(
      `insert into calendar_days (school_id, session_id, kind, name, starts_on, ends_on, whole_school)
       values ($1, $2, 'closed', 'Autumn break', $3, $4, true)`,
      [SCHOOL, session, BREAK.from, BREAK.to],
    );
    for (const p of PEOPLE) {
      await db.query("insert into auth.users (id, email) values ($1, $2)", [userOf(p.email), p.email]);
      await db.query(
        `insert into staff (id, school_id, user_id, role, full_name, email)
         values (gen_random_uuid(), $1, $2, $3, $4, $5)`,
        [SCHOOL, userOf(p.email), p.kind, p.email, p.email],
      );
    }
    for (let i = 0; i < months.visits.length; i += 5000) {
      const batch = months.visits.slice(i, i + 5000);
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
    // The 4-B Class teacher's month of marking the register with Rahat.
    const children = Array.from({ length: 32 }, (_, i) => ({ studentId: madeUpId(`child:4-B:${i}`), name: `Child ${i + 1} Test`, status: i === 3 ? ("absent" as const) : ("present" as const) }));
    const jobs = rahatDays(months.days).map((day) => rahatRegisterJob(day, "4-B", children));
    await writeRahatJobs((sql, params) => db.query(sql, params), SCHOOL, userOf(RAHAT_TEACHER), jobs);
    // The morning of filming, as the clock runs it at 2 a.m. in India.
    result = (
      await db.query<{ r: Record<string, number> }>("select habits_nightly($1::date, 100000, $2::timestamptz) as r", [
        addDays(TODAY, -1),
        `${TODAY}T02:00:00+05:30`,
      ])
    ).rows[0]!.r;
  }, testLimit(600_000));

  afterAll(async () => {
    await db?.end();
  });

  /** A person's changes in force, as the pages read them. */
  const changesOf = async (email: string) =>
    (
      await db.query<{ key: string; slot: string; screen: string | null; because: string }>(
        `select key, value ->> 'slot' as slot, value ->> 'screen' as screen, because from habit_arrangement
          where user_id = $1 and school_id = $2 and kind = 'change' and ended_at is null order by started_at, id`,
        [userOf(email), SCHOOL],
      )
    ).rows;

  it("summarises every night up to the morning of filming, leaving nobody behind", async () => {
    expect(result.behind).toBe(0);
    expect(result.people).toBe(PEOPLE.length);
    const last = await db.query<{ n: number }>(
      "select count(*)::int as n from habit_summaries where school_id = $1 and summarised_on = $2",
      [SCHOOL, addDays(TODAY, -1)],
    );
    expect(last.rows[0]!.n).toBe(PEOPLE.length);
  });

  it("opens the cover teacher's class chooser on the day's Section, and puts the Class teachers' work in their usual order", async () => {
    const cover = await changesOf(COVER_TEACHER);
    expect(cover.map((c) => c.key)).toEqual(expect.arrayContaining(["prefill", "order"]));
    expect((await changesOf("class-teacher.4b@nextgen.test")).map((c) => c.key)).toContain("order");
    // Each with the line it says why.
    for (const c of cover) expect(c.because.length).toBeGreaterThan(0);
  });

  it("suggests a Quick link to everyone with a page beyond the side menu they open most days, and never a page the menu holds", async () => {
    // The principal's Notices and School calendar, the office's
    // Applications and Your Class are in the side menu (Harsh's choice (a),
    // 1 November 2026): the principal and the office are suggested nothing.
    // The cover teacher's and the 4-B Class teacher's daily pages are their
    // register and Your Class: nothing either.
    const beyond = ["teacher.music@nextgen.test", "admin@nextgen.test"];
    for (const p of PEOPLE) {
      const links = (await changesOf(p.email)).filter((c) => c.slot === "link");
      for (const l of links) expect(MENU_PLACES, `${p.email}: ${l.screen}`).not.toContain(l.screen);
      if (beyond.includes(p.email)) expect(links.length, p.email).toBeGreaterThanOrEqual(1);
      else expect(links, p.email).toEqual([]);
    }
  });

  it("offers the 4-B Class teacher the register job as a skill, and nobody else anything", async () => {
    const offers = await db.query<{ user_id: string; key: string; tools: string[]; days: number; out_of: number; card_id: string | null; declined_until: string | null; kept_at: string | null }>(
      "select user_id, key, tools, days, out_of, card_id, declined_until, kept_at from rahat_skill_offers where school_id = $1",
      [SCHOOL],
    );
    expect(offers.rows).toEqual([
      expect.objectContaining({ user_id: userOf(RAHAT_TEACHER), key: RAHAT_ROUTINE, tools: ["mark_register", "section_attendance"], card_id: null, declined_until: null, kept_at: null }),
    ]);
    // Done on most of the teacher's last 20 days, well over the 60% bar.
    const [offer] = offers.rows;
    expect(offer!.days / offer!.out_of).toBeGreaterThanOrEqual(0.6);
  });
});
