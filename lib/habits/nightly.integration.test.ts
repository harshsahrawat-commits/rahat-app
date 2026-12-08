// The simulated school year, run through the database's own nightly summary
// (migrations 20261101120000_habits_nightly.sql,
// 20261101230000_habits_links_outside_menu.sql and
// 20261102040000_workspace_in_the_menu.sql): the check habits must pass
// before a suggestion is switched on (Harsh's Q4 of the habits brief, 31
// October 2026; docs/habits.md, section 6, "How habits are checked").
//
// Twenty made-up members of staff, a year of their visits
// (./simulated-year.ts), the school's autumn break and exam week in its
// calendar. habits_nightly() summarises every night of the year, and every
// person's habits on every night must be exactly what the plain rule in
// TypeScript (./plain-rule.ts) says. The plain rule itself is held to the
// gate's pass marks in ./simulated-year.test.ts; so the database is too.
//
// Then what the nightly summary does besides: the silent scores of the
// pre-fill and the tie-break match the plain rule's night by night, a Quick
// link's silent score is kept, the suggested Quick links follow their rules
// ("Put it back", a pin, keeping one, the exit, never a page the side menu
// already holds), "Forget this" ignores the
// earlier visits, the no-names counts match the visits, the 90-day deletion
// keeps the summaries and the counts, and a leaver's rows go on the seventh
// day.
//
// Runs on a database of its own on the RLS suite's disposable server, with
// the real migrations replayed (scripts/school-import/test-database.ts).
// Self-skips when RLS_TEST_DATABASE_URL is unset; `npm run test:rls` and the
// CI job set it.

import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testLimit } from "@/lib/test-time";
import { freshDatabase } from "@/scripts/school-import/test-database";
import { guessPasses, tally, type GuessScore } from "./pass-marks";
import { emptyState, orderNight, prefillNight, rawHabits, stepNight, type FoundHabit, type NightState } from "./plain-rule";
import { MENU_PLACES } from "./quick-links";
import { addDays, checkScenario, madeUpId, simulateYear, type SimVisit } from "./simulated-year";

const BASE = process.env.RLS_TEST_DATABASE_URL;
const dbDescribe = BASE ? describe : describe.skip;

const SCHOOL = madeUpId("school:habits-year");
const scenario = checkScenario();
const year = simulateYear(scenario);
const lastDay = year.days[year.days.length - 1]!.date;
const userOf = (person: string) => madeUpId(`user:${person}`);
/** A Class teacher's Section's results: the page Rahat suggests them, outside the side menu. */
const RESULTS = "/marks/sections/[sectionId]";
const resultsLink = (person: string) => `link:${RESULTS}|section:${madeUpId(`section:${person.replace("class-teacher-", "")}`)}`;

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
  }, testLimit(600_000));

  afterAll(async () => {
    await db?.end();
  });

  /** A call as a signed-in member of staff, by the function the page will call. */
  const asStaff = async (user: string, sql: string, params: unknown[]) => {
    await db.query("begin");
    try {
      await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: user, role: "authenticated" })]);
      await db.query("set local role authenticated");
      const r = await db.query(sql, params);
      await db.query("commit");
      return r;
    } catch (e) {
      await db.query("rollback");
      throw e;
    }
  };

  type Suggestion = { id: string; key: string; value: Record<string, unknown>; because: string; ended_at: string | null };
  /** A person's suggested Quick links, in force or ended, oldest first. */
  const suggestionsOf = async (user: string) =>
    (
      await db.query<Suggestion>(
        `select id, key, value, because, ended_at from habit_arrangement
          where user_id = $1 and kind = 'change' and value ->> 'slot' = 'link'
          order by value ->> 'night', id`,
        [user],
      )
    ).rows;
  const inForce = (rows: Suggestion[]) => rows.filter((r) => r.ended_at === null);

  /** Who has the pre-fill by habit or the tie-break switched on now. */
  const switchedOn = async (slot: "prefill" | "order") =>
    (
      await db.query<{ user_id: string }>(
        "select user_id from habit_arrangement where school_id = $1 and kind = 'change' and key = $2 and ended_at is null order by 1",
        [SCHOOL, slot],
      )
    ).rows.map((r) => r.user_id);

  it("summarises every night of every person, and leaves nobody behind", async () => {
    expect(first.behind).toBe(0);
    expect(first.people).toBe(20);
    const nights = await db.query<{ n: number }>("select count(*)::int as n from habit_summaries where school_id = $1", [SCHOOL]);
    expect(nights.rows[0]!.n).toBe(first.nights);
    // A second call finds nothing left to do.
    const again = await nightly(lastDay, morningAfter(lastDay));
    expect(again.nights).toBe(0);
  });

  // Heavy: up to 3.4 seconds on GitHub's machines, against a default limit of 5, so it takes a limit of its own (#1266).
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
  }, testLimit(20000));

  // Heavy: up to 3.8 seconds on GitHub's machines, against a default limit of 5, so it takes a limit of its own (#1266).
  it("scores the pre-fill and the tie-break every night exactly as the plain rule does", async () => {
    const rows = await db.query<{ user_id: string; night: string; prefill: GuessScore; ord: GuessScore }>(
      "select user_id, summarised_on::text as night, scores -> 'prefill' as prefill, scores -> 'order' as ord from habit_summaries where school_id = $1",
      [SCHOOL],
    );
    const sql = new Map(rows.rows.map((r) => [`${r.user_id}|${r.night}`, r]));
    const zero: GuessScore = { occasions: 0, right: 0, recency: 0 };
    let compared = 0;
    for (const person of scenario.people) {
      const visits = year.visits.filter((v) => v.person === person.key);
      let found: FoundHabit[] = [];
      let prefill: GuessScore = zero;
      let order: GuessScore = zero;
      for (const day of year.days) {
        if (day.kind !== "holiday" && day.kind !== "exam") {
          const p = prefillNight(found, visits, day.date);
          prefill = tally(prefill, day.date, p ? 1 : 0, p?.right ?? 0, p?.recency ?? 0);
          const o = orderNight(found, visits, day.date);
          order = tally(order, day.date, o.occasions, o.right, o.recency);
          found = rawHabits(visits, day.date);
        }
        const row = sql.get(`${userOf(person.key)}|${day.date}`);
        if (!row) {
          // Before the person's first visit: no summary, and nothing scored.
          expect(prefill.occasions + order.occasions, `${person.key} on ${day.date}`).toBe(0);
          continue;
        }
        expect(row.prefill, `${person.key}'s pre-fill on ${day.date}`).toEqual(prefill);
        expect(row.ord, `${person.key}'s order on ${day.date}`).toEqual(order);
        compared += 1;
      }
    }
    expect(compared).toBeGreaterThan(2000);
    // And the scores are the gate's: the pre-fill passes for the teacher
    // whose cover depends on the day, the order for a Class teacher.
    expect(guessPasses(sql.get(`${userOf("cover-teacher")}|${lastDay}`)!.prefill)).toBe(true);
    expect(guessPasses(sql.get(`${userOf("class-teacher-8-B")}|${lastDay}`)!.ord)).toBe(true);
  }, testLimit(20000));

  it("switches the pre-fill and the tie-break on for exactly those whose silent score passes, each with its line", async () => {
    const REGISTER = "/sections/[sectionId]/attendance";
    type Shown = { screen: string; subject_id?: string; weekday?: number; hour: number };
    // Something for the guess to do: a Section taken on a weekday that is not
    // taken every day; two habits at different hours.
    const hasWork = (slot: "prefill" | "order", habits: Shown[]) =>
      slot === "prefill"
        ? habits.some(
            (h) =>
              h.screen === REGISTER &&
              h.subject_id &&
              h.weekday !== undefined &&
              !habits.some((o) => o.screen === REGISTER && o.weekday === undefined && o.subject_id === h.subject_id),
          )
        : new Set(habits.map((h) => h.hour)).size >= 2;
    const nights = await db.query<{ user_id: string; habits: Shown[]; scores: Record<string, unknown> }>(
      "select user_id, habits, scores from habit_summaries where school_id = $1 and summarised_on = $2",
      [SCHOOL, lastDay],
    );
    for (const slot of ["prefill", "order"] as const) {
      const expected = nights.rows.filter((r) => guessPasses(r.scores[slot]) && hasWork(slot, r.habits)).map((r) => r.user_id);
      expect(await switchedOn(slot), slot).toEqual([...expected].sort());
    }
    expect(await switchedOn("prefill")).toEqual([userOf("cover-teacher")]);
    const order = await switchedOn("order");
    for (const person of scenario.people) {
      if (person.key.startsWith("class-teacher-")) expect(order, person.key).toContain(userOf(person.key));
      if (person.key.startsWith("drifter-")) expect(order, person.key).not.toContain(userOf(person.key));
    }
    const lines = await db.query<{ because: string }>(
      "select distinct because from habit_arrangement where school_id = $1 and kind = 'change' and key in ('prefill', 'order')",
      [SCHOOL],
    );
    expect(lines.rows.map((r) => r.because).sort()).toEqual([
      "Chosen by the day, because on some weekdays you take the same other class's register most weeks",
      "Work due the same day is in the order you usually open it",
    ]);
  });

  it("marks a score passed exactly as the plain rule does, and higher after two put back", async () => {
    const at = (occasions: number, right: number, recency: number, first = "2026-07-01", last = "2026-07-20") => ({
      occasions,
      right,
      recency,
      first,
      last,
    });
    const scores = [
      at(20, 16, 3),
      at(20, 15, 3),
      at(20, 18, 3),
      at(19, 19, 0),
      at(20, 16, 16),
      at(30, 20, 3, "2026-07-01", "2026-07-14"),
      at(30, 24, 3, "2026-07-01", "2026-07-15"),
      at(35, 28, 2),
      at(35, 31, 2),
      at(35, 32, 2),
      { occasions: 20, right: 20, recency: 0 },
      null,
    ];
    for (const score of scores) {
      for (const strict of [false, true]) {
        const r = await db.query<{ ok: boolean }>("select habits_passes($1::jsonb, $2) as ok", [JSON.stringify(score), strict]);
        expect(r.rows[0]!.ok, `${JSON.stringify(score)} ${strict}`).toBe(guessPasses(score, strict));
      }
    }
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

  it("suggests a Quick link only from a shown habit, never the register nor a page in the menu, at most one new one a week", async () => {
    for (const key of ["class-teacher-6-A", "class-teacher-7-A", "class-teacher-8-B", "class-teacher-9-A"]) {
      const rows = await suggestionsOf(userOf(key));
      // A Class teacher's own register waits for them every morning: the
      // page suggested is their Section's results, which they open after
      // lunch.
      expect(inForce(rows).map((r) => r.key), key).toEqual([resultsLink(key)]);
      expect(rows.every((r) => r.value.screen !== "/sections/[sectionId]/attendance"), key).toBe(true);
      const suggestion = inForce(rows)[0]!;
      expect(suggestion.because).toMatch(/^Suggested because you opened it on \d+ of the \d+ days you used Rahat in the last three weeks$/);
      expect(suggestion.value).toMatchObject({ slot: "link", screen: RESULTS, subject_kind: "section", hour: expect.any(Number) });
      // Not before the habit itself shows: the person's month and four
      // steady weeks (the plain rule shows nothing before 19 August).
      expect(String(suggestion.value.night) >= "2026-08-19", key).toBe(true);
    }
    // Never a page the side menu already holds (Harsh's choice (a), 1
    // November 2026). Every habit of the principal, the counsellor and the
    // cover teacher leads to one (Notices, School calendar, Students, Marks)
    // or to a register: nothing is suggested to them, ever. The office's
    // Applications is in its menu too; "Admit a child", deeper in, may be.
    for (const key of ["principal", "counselor", "cover-teacher"]) {
      expect((await suggestionsOf(userOf(key))).map((r) => r.key), key).toEqual([]);
    }
    const office = (await Promise.all(["office-1", "office-2", "office-3"].map((key) => suggestionsOf(userOf(key))))).flat();
    expect(office.length).toBeGreaterThan(0);
    for (const r of office) expect(r.key).toBe("link:/students/admit");
    const inMenu = await db.query<{ n: number }>(
      `select count(*)::int as n from habit_arrangement
        where school_id = $1 and kind = 'change' and value ->> 'slot' = 'link' and value ->> 'screen' = any ($2)`,
      [SCHOOL, MENU_PLACES],
    );
    expect(inMenu.rows[0]!.n).toBe(0);
    // The people with no routine are offered nothing, ever.
    for (const key of ["drifter-1", "drifter-2", "drifter-3", "drifter-4"]) {
      expect(await suggestionsOf(userOf(key)), key).toEqual([]);
    }
    // For everyone, new suggestions at least a week apart.
    const all = await db.query<{ user_id: string; nights: string[] }>(
      `select user_id, array_agg(value ->> 'night' order by value ->> 'night') as nights from habit_arrangement
        where school_id = $1 and kind = 'change' and value ->> 'slot' = 'link' group by user_id`,
      [SCHOOL],
    );
    expect(all.rows.length).toBeGreaterThanOrEqual(10);
    for (const r of all.rows) {
      for (let i = 1; i < r.nights.length; i += 1) {
        const gap = (Date.parse(r.nights[i]!) - Date.parse(r.nights[i - 1]!)) / 86_400_000;
        expect(gap, `${r.user_id}: ${r.nights.join(", ")}`).toBeGreaterThanOrEqual(7);
      }
    }
    // The admin's habit that stopped took its suggestion with it.
    const admin = await suggestionsOf(userOf("admin"));
    const subjects = admin.find((r) => r.key === "link:/admin/subjects");
    if (subjects) {
      expect(subjects.ended_at).not.toBeNull();
      expect(subjects.value.ended).toBe("gone");
    }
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

  it("ends, the next night, a suggestion of a page the menu holds made before the menu's pages were left out", async () => {
    // As 20261101120000 could have suggested it: Applications, a habit of
    // the office's.
    const office = userOf("office-1");
    const made = (
      await db.query<{ id: string }>(
        `insert into habit_arrangement (school_id, user_id, kind, key, value, because)
         values ($1, $2, 'change', 'link:/admissions', $3, 'Suggested because you opened it on 14 of the 18 days you used Rahat in the last three weeks')
         returning id`,
        [SCHOOL, office, JSON.stringify({ slot: "link", screen: "/admissions", hour: 10, night: lastDay })],
      )
    ).rows[0]!.id;
    const night1 = addDays(lastDay, 1);
    await nightly(night1, morningAfter(night1));
    const rows = await suggestionsOf(office);
    expect(inForce(rows)).toEqual([]);
    const ended = rows.find((r) => r.id === made)!;
    expect(ended.ended_at).not.toBeNull();
    expect(ended.value.ended).toBe("in the menu");
  });

  it("never suggests the Workspace, which the menu holds, nor a document's page, which names no document", async () => {
    // A routine of opening documents, as the night's summary would hand it
    // over: a visit to a document is kept as /workspace/[documentId] about
    // nothing (lib/habits/screens.ts).
    const person = userOf("drifter-4");
    const night = addDays(lastDay, 3);
    const suggest = (screen: string) =>
      db.query("select habits_suggest_links($1, $2, $3, $4, $5)", [
        person,
        SCHOOL,
        night,
        JSON.stringify([{ key: `${screen}@9`, screen, hour: 9, weekday: null, days: 15 }]),
        JSON.stringify([{ screen, subject_kind: null, subject_id: null, days: 15, of: 18 }]),
      ]);
    await suggest("/workspace");
    await suggest("/workspace/[documentId]");
    expect(await suggestionsOf(person)).toEqual([]);
    // The same routine on a page deeper in is suggested, so the two above were left out for what they are.
    await suggest("/notices/new");
    expect((await suggestionsOf(person)).map((r) => r.key)).toEqual(["link:/notices/new"]);
    await db.query("delete from habit_arrangement where user_id = $1 and kind = 'change'", [person]);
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

  it("forgets a weekday's habit alone, and keeps the same page at the same hour on another weekday", async () => {
    // A school and a teacher of their own, so the year's counts are untouched:
    // 7-C's register at ten on every Monday and Tuesday for four weeks, and
    // Students at three on the other three days. Two weekday habits for the
    // register (8 of 20 days is too few for an every-day one).
    const school = madeUpId("school:two-weekdays");
    const teacher = madeUpId("user:two-weekdays");
    const section = madeUpId("section:two-weekdays");
    await db.query("insert into schools (id, slug, name) values ($1, 'two-weekdays', 'Two Weekdays School')", [school]);
    await db.query("insert into auth.users (id, email) values ($1, 'two-weekdays@habits.test')", [teacher]);
    await db.query(
      `insert into staff (id, school_id, user_id, role, full_name, email)
       values (gen_random_uuid(), $1, $2, 'teacher', 'Two Weekdays', 'two-weekdays@habits.test')`,
      [school, teacher],
    );
    const register = "/sections/[sectionId]/attendance";
    for (let week = 0; week < 4; week++) {
      for (let day = 0; day < 5; day++) {
        const date = addDays("2026-06-01", week * 7 + day);
        const onRegister = day < 2;
        await db.query(
          `insert into habit_visits (school_id, user_id, screen, subject_kind, subject_id, visited_at)
           values ($1, $2, $3, $4, $5, $6)`,
          [school, teacher, onRegister ? register : "/students", onRegister ? "section" : null, onRegister ? section : null, `${date}T${onRegister ? "10:15" : "15:10"}:00+05:30`],
        );
      }
    }
    const keys = async () =>
      (
        await db.query<{ keys: string[] }>(
          "select array(select e ->> 'key' from jsonb_array_elements(habits_found($1, $2, habits_window($1, $2, '2026-06-26'))) e order by 1) as keys",
          [teacher, school],
        )
      ).rows[0]!.keys;
    const monday = `${register}|${section}|1|10`;
    const tuesday = `${register}|${section}|2|10`;
    expect(await keys()).toEqual([monday, tuesday, "/students|-|*|15"].sort());

    // "Forget this" on Monday's, recorded after the four weeks.
    await db.query(
      "insert into habit_arrangement (school_id, user_id, kind, key, started_at) values ($1, $2, 'forgotten', $3, '2026-06-27T09:00:00+05:30')",
      [school, teacher, monday],
    );
    expect(await keys()).toEqual([tuesday, "/students|-|*|15"].sort());

    // An every-day habit forgotten ignores its hour's visits on every day.
    await db.query(
      "insert into habit_arrangement (school_id, user_id, kind, key, started_at) values ($1, $2, 'forgotten', '/students|-|*|15', '2026-06-27T09:00:00+05:30')",
      [school, teacher],
    );
    expect(await keys()).toEqual([tuesday]);

    await db.query("delete from habit_arrangement where school_id = $1", [school]);
    await db.query("delete from habit_visits where school_id = $1", [school]);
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

  it("keeps a suggestion put back away for four weeks, and offers it again after", async () => {
    const teacher = userOf("class-teacher-9-A");
    const [suggestion] = inForce(await suggestionsOf(teacher));
    expect(suggestion?.key).toBe(resultsLink("class-teacher-9-A"));
    // "Remove", as the teacher, by the function the side menu will call; the
    // moment it records is moved to the simulated year's end.
    await asStaff(teacher, "select put_it_back($1)", [suggestion!.id]);
    await db.query("update habit_arrangement set started_at = $2 where user_id = $1 and kind = 'dismissed'", [
      teacher,
      morningAfter(lastDay),
    ]);
    const night2 = addDays(lastDay, 2);
    await nightly(night2, morningAfter(night2));
    expect(inForce(await suggestionsOf(teacher))).toEqual([]);

    // Four weeks on, it is offered again.
    await db.query("update habit_arrangement set started_at = $2 where user_id = $1 and kind = 'dismissed'", [
      teacher,
      morningAfter(addDays(lastDay, -27)),
    ]);
    const night3 = addDays(lastDay, 3);
    await nightly(night3, morningAfter(night3));
    expect(inForce(await suggestionsOf(teacher)).map((r) => r.key)).toEqual([resultsLink("class-teacher-9-A")]);
  });

  it("never replaces a pin, ends a suggestion once its page is pinned, and suggests nothing after the exit", async () => {
    // Four pins: the suggestion has no place left, and gives way.
    const full = userOf("class-teacher-7-A");
    const [fullBefore] = inForce(await suggestionsOf(full));
    expect(fullBefore?.key).toBe(resultsLink("class-teacher-7-A"));
    for (const screen of ["/students", "/marks", "/calendar", "/notices"]) {
      await asStaff(full, "select pin_page($1, $2)", [SCHOOL, screen]);
    }
    // Keeping one: the teacher pins the suggested page itself.
    const keeper = userOf("class-teacher-7-B");
    const [keeperBefore] = inForce(await suggestionsOf(keeper));
    expect(keeperBefore?.key).toBe(resultsLink("class-teacher-7-B"));
    // pin_page() takes only a record of the school: 7-B, as the admin's
    // set-up would have made it.
    const session = (await db.query<{ id: string }>("select id from academic_sessions where school_id = $1", [SCHOOL])).rows[0]!.id;
    const seven = (
      await db.query<{ id: string }>(
        "insert into class_levels (school_id, name, short_name, sort_order) values ($1, 'Class 7', '7', 7) returning id",
        [SCHOOL],
      )
    ).rows[0]!.id;
    await db.query("insert into sections (id, school_id, session_id, class_level_id, name) values ($1, $2, $3, $4, 'B')", [
      madeUpId("section:7-B"),
      SCHOOL,
      session,
      seven,
    ]);
    await asStaff(keeper, "select pin_page($1, $2, 'section', $3)", [SCHOOL, RESULTS, madeUpId("section:7-B")]);
    // "Stop changing my screens": everything put back, nothing new.
    const stopped = userOf("class-teacher-6-A");
    await asStaff(stopped, "select stop_changing_my_screens($1)", [SCHOOL]);

    const night4 = addDays(lastDay, 4);
    await nightly(night4, morningAfter(night4));
    const fullRows = await suggestionsOf(full);
    expect(inForce(fullRows)).toEqual([]);
    expect(fullRows.find((r) => r.id === fullBefore!.id)!.value.ended).toBe("no place");
    const pins = await db.query<{ n: number }>(
      "select count(*)::int as n from habit_arrangement where user_id = $1 and kind = 'pin' and ended_at is null",
      [full],
    );
    expect(pins.rows[0]!.n).toBe(4);

    const keeperRows = await suggestionsOf(keeper);
    expect(inForce(keeperRows)).toEqual([]);
    expect(keeperRows.find((r) => r.id === keeperBefore!.id)!.value.ended).toBe("kept");

    // A week on, still nothing for the one who stopped it, nor for the full
    // menu; and the one who kept 7-B's results is offered nothing that is
    // already pinned.
    const night12 = addDays(lastDay, 12);
    await nightly(night12, morningAfter(night12));
    expect(inForce(await suggestionsOf(stopped))).toEqual([]);
    expect(inForce(await suggestionsOf(full))).toEqual([]);
    expect(inForce(await suggestionsOf(keeper)).map((r) => r.key)).not.toContain(resultsLink("class-teacher-7-B"));
  });

  it("keeps a pre-fill put back away for four weeks, and ends a guess after the exit", async () => {
    const cover = userOf("cover-teacher");
    const [prefill] = (
      await db.query<{ id: string }>(
        "select id from habit_arrangement where user_id = $1 and kind = 'change' and key = 'prefill' and ended_at is null",
        [cover],
      )
    ).rows;
    expect(prefill).toBeTruthy();
    // "Put it back", as the teacher, by the function the chooser will call.
    await asStaff(cover, "select put_it_back($1)", [prefill!.id]);
    await db.query("update habit_arrangement set started_at = $2 where user_id = $1 and kind = 'dismissed' and key = 'prefill'", [
      cover,
      morningAfter(addDays(lastDay, 12)),
    ]);
    const night13 = addDays(lastDay, 13);
    await nightly(night13, morningAfter(night13));
    expect(await switchedOn("prefill")).toEqual([]);

    // Four weeks on, it is switched on again; the one who stopped Rahat
    // changing their screens has no tie-break, and never gets one back.
    await db.query("update habit_arrangement set started_at = $2 where user_id = $1 and kind = 'dismissed' and key = 'prefill'", [
      cover,
      morningAfter(addDays(lastDay, -27)),
    ]);
    const night14 = addDays(lastDay, 14);
    await nightly(night14, morningAfter(night14));
    expect(await switchedOn("prefill")).toEqual([cover]);
    expect(await switchedOn("order")).not.toContain(userOf("class-teacher-6-A"));
    expect(await switchedOn("order")).toContain(userOf("class-teacher-7-A"));
  });

  it("changes nobody's screens on a holiday, even when four weeks after \"Put it back\" end that day", async () => {
    // A one-day holiday for the whole school, three weeks after the year.
    const holiday = addDays(lastDay, 20);
    const session = (await db.query<{ id: string }>("select id from academic_sessions where school_id = $1", [SCHOOL])).rows[0]!.id;
    await db.query(
      `insert into calendar_days (school_id, session_id, kind, name, starts_on, ends_on, whole_school)
       values ($1, $2, 'closed', 'A local holiday', $3, $3, true)`,
      [SCHOOL, session, holiday],
    );
    const teacher = userOf("class-teacher-8-A");
    const [suggestion] = inForce(await suggestionsOf(teacher));
    expect(suggestion?.key).toBe(resultsLink("class-teacher-8-A"));
    // The teacher keeps opening 8-A's results after the year, so the page
    // still earns its place when the holiday comes.
    for (const n of [1, 8, 15, 16, 17]) {
      await db.query(
        "insert into habit_visits (school_id, user_id, screen, subject_kind, subject_id, visited_at) values ($1, $2, $3, 'section', $4, $5)",
        [SCHOOL, teacher, RESULTS, madeUpId("section:8-A"), `${addDays(lastDay, n)}T13:10:00+05:30`],
      );
    }
    await asStaff(teacher, "select put_it_back($1)", [suggestion!.id]);
    // Put back so that its four weeks run out on the holiday itself.
    await db.query("update habit_arrangement set started_at = $2 where user_id = $1 and kind = 'dismissed'", [
      teacher,
      morningAfter(addDays(holiday, -29)),
    ]);
    const before = addDays(holiday, -1);
    await nightly(before, morningAfter(before));
    expect(inForce(await suggestionsOf(teacher))).toEqual([]);

    const snapshot = async () =>
      (
        await db.query<{ id: string; ended: boolean }>(
          "select id, ended_at is not null as ended from habit_arrangement where school_id = $1 order by id",
          [SCHOOL],
        )
      ).rows;
    const kept = await snapshot();
    await nightly(holiday, morningAfter(holiday));
    expect(await snapshot()).toEqual(kept);

    // The next school day, it is offered again.
    const after = addDays(holiday, 1);
    await nightly(after, morningAfter(after));
    expect(inForce(await suggestionsOf(teacher)).map((r) => r.key)).toEqual([resultsLink("class-teacher-8-A")]);
  });

  it("summarises a leaver's last day before their rows go, so its visits are counted, and no night after it", async () => {
    const leaver = userOf("class-teacher-9-B");
    const done = (await db.query<{ d: string }>("select max(summarised_on)::text as d from habit_summaries where school_id = $1", [SCHOOL]))
      .rows[0]!.d;
    const lastDayThere = addDays(done, 2);
    await db.query("update staff set left_on = $2 where user_id = $1", [leaver, lastDayThere]);
    // One visit on their last day, at an hour nobody else keeps.
    await db.query(
      `insert into habit_visits (school_id, user_id, screen, visited_at) values ($1, $2, '/calendar', $3)`,
      [SCHOOL, leaver, `${lastDayThere}T21:30:00+05:30`],
    );
    const countedThatHour = async () =>
      (
        await db.query<{ n: number }>(
          `select coalesce(sum(visits), 0)::int as n from habit_counts
            where school_id = $1 and screen = '/calendar' and hour = 21 and month = date_trunc('month', $2::date)::date`,
          [SCHOOL, lastDayThere],
        )
      ).rows[0]!.n;
    const before = await countedThatHour();

    // The morning after their last day, and two days later.
    await nightly(lastDayThere, morningAfter(lastDayThere));
    const later = addDays(lastDayThere, 2);
    await nightly(later, morningAfter(later));
    expect(await countedThatHour()).toBe(before + 1);
    const last = await db.query<{ d: string }>("select max(summarised_on)::text as d from habit_summaries where user_id = $1", [leaver]);
    expect(last.rows[0]!.d).toBe(lastDayThere);
  });

  it("is the clock's alone: nobody signed in can run it, nor any of its parts", async () => {
    const grants = await db.query<{ fn: string; anon: boolean; authenticated: boolean; service: boolean }>(
      `select p.proname as fn,
              has_function_privilege('anon', p.oid, 'execute') as anon,
              has_function_privilege('authenticated', p.oid, 'execute') as authenticated,
              has_function_privilege('service_role', p.oid, 'execute') as service
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.proname in
              ('habits_nightly', 'habits_summarise', 'habits_found', 'habits_window', 'habits_link_scores', 'habits_away_day',
               'habits_tally', 'habits_guess_scores', 'habits_suggest_links', 'habits_passes', 'habits_switch_guesses')
        order by 1`,
    );
    expect(grants.rows).toEqual([
      { fn: "habits_away_day", anon: false, authenticated: false, service: false },
      { fn: "habits_found", anon: false, authenticated: false, service: false },
      { fn: "habits_guess_scores", anon: false, authenticated: false, service: false },
      { fn: "habits_link_scores", anon: false, authenticated: false, service: false },
      { fn: "habits_nightly", anon: false, authenticated: false, service: true },
      { fn: "habits_passes", anon: false, authenticated: false, service: false },
      { fn: "habits_suggest_links", anon: false, authenticated: false, service: false },
      { fn: "habits_summarise", anon: false, authenticated: false, service: false },
      { fn: "habits_switch_guesses", anon: false, authenticated: false, service: false },
      { fn: "habits_tally", anon: false, authenticated: false, service: false },
      { fn: "habits_window", anon: false, authenticated: false, service: false },
    ]);
  });
});
