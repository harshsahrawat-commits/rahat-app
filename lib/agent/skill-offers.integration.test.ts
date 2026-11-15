// Skills from habits, run through the database's own nightly summary
// (migration 20261105120000_skills_from_habits.sql): the pattern count that
// finds a job a member of staff does with Rahat the same way, its four weeks
// of steadiness, the offer it writes, and the person's answer recorded from
// the card (the Rahat bar plan, step 21; the owner's answer 4, 4 November
// 2026).
//
// Mrs Sharma does her Friday job (the week's absences, then a note to the
// families) every Friday; Ms Bose does hers every other Friday, which is not
// a routine. The school's Diwali break freezes the count. The job is read
// from Rahat's own record (rahat_runs and rahat_steps) and written down each
// night, so the count outlives the 30 days the steps are kept.
//
// Runs on a database of its own on the RLS suite's disposable server, with
// the real migrations replayed (scripts/school-import/test-database.ts).
// Self-skips when RLS_TEST_DATABASE_URL is unset; `npm run test:rls` and the
// CI job set it.

import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testLimit } from "@/lib/test-time";
import { freshDatabase } from "@/scripts/school-import/test-database";

const BASE = process.env.RLS_TEST_DATABASE_URL;
const dbDescribe = BASE ? describe : describe.skip;

const SCHOOL = "a0000000-0000-4000-8000-000000000001";
const SHARMA = "b0000000-0000-4000-8000-000000000001";
const BOSE = "b0000000-0000-4000-8000-000000000002";
const RAO = "b0000000-0000-4000-8000-000000000003";
const KHAN = "b0000000-0000-4000-8000-000000000004";

/** The first school day of the made-up term, and the Diwali break. */
const FIRST = "2026-09-01";
const BREAK = { from: "2026-10-19", to: "2026-10-23" };
const FRIDAY_JOB = "draft_notice+section_attendance|5";

const addDays = (day: string, n: number) => {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const weekday = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay();
const inBreak = (day: string) => day >= BREAK.from && day <= BREAK.to;
/** Every school day (Monday to Friday, not in the break) from FIRST to `until`. */
const schoolDays = (until: string) => {
  const out: string[] = [];
  for (let d = FIRST; d <= until; d = addDays(d, 1)) if (weekday(d) >= 1 && weekday(d) <= 5 && !inBreak(d)) out.push(d);
  return out;
};

dbDescribe("skills from habits: the pattern count and the offer", () => {
  let db: pg.Client;

  /** India 2 a.m. on the morning after a day: when the clock summarises it. */
  const morningAfter = (day: string) => `${addDays(day, 1)}T02:00:00+05:30`;
  const nightly = async (until: string) =>
    (await db.query<{ r: Record<string, number> }>("select habits_nightly($1::date, 100000, $2::timestamptz) as r", [until, morningAfter(until)])).rows[0]!.r;

  const one = async <T extends pg.QueryResultRow>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]!;
  const insId = async (sql: string, params: unknown[]) => (await one<{ id: string }>(sql, params)).id;

  /** A call as a signed-in member of staff, in a transaction of its own. */
  const asStaff = async <T extends pg.QueryResultRow>(user: string, sql: string, params: unknown[] = []) => {
    await db.query("begin");
    try {
      await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: user, role: "authenticated" })]);
      await db.query("set local role authenticated");
      const r = await db.query<T>(sql, params);
      await db.query("commit");
      return r;
    } catch (e) {
      await db.query("rollback");
      throw e;
    }
  };

  type Step = { tool: string; does: "read" | "draft" | "change"; undone?: boolean };
  /**
   * One chat of questions to Rahat on a day, as Rahat's server records it:
   * each question a run at 15:00 India time and its steps; a change is the
   * card's approved change, numbered after the step stop.
   */
  const chatOn = async (user: string, day: string, questions: Step[][], o: { skillVersion?: string; startedBy?: string } = {}) => {
    const at = `${day}T15:00:00+05:30`;
    const chat = await insId(
      `insert into rahat_chats (school_id, user_id, side, title, model, started_at, last_message_at)
       values ($1, $2, 'staff', 'Friday absences', 'claude-sonnet-5-5', $3, $3) returning id`,
      [SCHOOL, user, at],
    );
    for (const steps of questions) {
      const run = await insId(
        `insert into rahat_runs (school_id, user_id, side, chat_id, skill_version_id, started_by, routed_by, request_key, started_at)
         values ($1, $2, 'staff', $3, $4, $5, 'fixed', gen_random_uuid(), $6) returning id`,
        [SCHOOL, user, chat, o.skillVersion ?? null, o.startedBy ?? "asked", at],
      );
      let n = 0;
      for (const s of steps) {
        n += 1;
        if (s.does === "change") {
          await db.query(
            `insert into rahat_steps (school_id, run_id, n, tool, does, summary, done_at, undo_at, undo_outcome)
             values ($1, $2, $3, $4, 'change', 'Sent a note', $5, $6, $7)`,
            [SCHOOL, run, 25 + n, s.tool, at, s.undone ? at : null, s.undone ? "undone" : null],
          );
        } else {
          await db.query("insert into rahat_steps (school_id, run_id, n, tool, does, done_at) values ($1, $2, $3, $4, $5, $6)", [SCHOOL, run, n, s.tool, s.does, at]);
        }
      }
    }
    return chat;
  };
  /** The Friday job: the week's absences, then a note for each family, approved. */
  const fridayJob: Step[] = [
    { tool: "section_attendance", does: "read" },
    { tool: "draft_notice", does: "draft" },
    { tool: "draft_notice", does: "change" },
  ];

  const routinesOn = async (user: string, night: string) =>
    (await one<{ r: { shown: Record<string, { since: string; days: number; of: number }>; held: Record<string, number>; days: Record<string, string[]> } }>(
      "select steady -> 'routines' as r from habit_summaries where user_id = $1 and school_id = $2 and summarised_on = $3",
      [user, SCHOOL, night],
    )).r;
  type Offer = { key: string; tools: string[]; weekday: number | null; days: number; out_of: number; steady_since: string; card_id: string | null; declined_until: string | null; kept_at: string | null };
  const offersOf = async (user: string) =>
    (
      await db.query<Offer>(
        `select key, tools, weekday, days, out_of, steady_since::text, card_id, declined_until::text, kept_at
           from rahat_skill_offers where user_id = $1 and school_id = $2 order by key`,
        [user, SCHOOL],
      )
    ).rows;
  const today = async () => (await one<{ d: string }>("select ((now() at time zone 'Asia/Kolkata')::date)::text as d")).d;

  beforeAll(async () => {
    const url = await freshDatabase(BASE as string, "rahat_skill_offers_test");
    db = new pg.Client({ connectionString: url });
    await db.connect();
    await db.query("insert into schools (id, slug, name) values ($1, 'offers', 'Offers School')", [SCHOOL]);
    const session = await insId(
      "insert into academic_sessions (school_id, name, starts_on, ends_on) values ($1, '2026-27', '2026-04-01', '2027-03-31') returning id",
      [SCHOOL],
    );
    await db.query(
      `insert into calendar_days (school_id, session_id, kind, name, starts_on, ends_on, whole_school)
       values ($1, $2, 'closed', 'Diwali break', $3, $4, true)`,
      [SCHOOL, session, BREAK.from, BREAK.to],
    );
    for (const [user, name] of [
      [SHARMA, "Mrs Sunita Sharma"],
      [BOSE, "Ms Anita Bose"],
      [RAO, "Mr Vikram Rao"],
      [KHAN, "Ms Zoya Khan"],
    ] as const) {
      await db.query("insert into auth.users (id, email) values ($1, $2)", [user, `${user}@offers.test`]);
      await db.query("insert into staff (id, school_id, user_id, role, full_name, email) values (gen_random_uuid(), $1, $2, 'teacher', $3, $4)", [
        SCHOOL,
        user,
        name,
        `${user}@offers.test`,
      ]);
    }
    // Each opens Rahat every school day of the term, so every school day is
    // in their window; each does the Friday job with Rahat, Ms Bose only on
    // every other Friday.
    const days = schoolDays("2026-11-27");
    for (const user of [SHARMA, BOSE, RAO, KHAN]) {
      await db.query(
        `insert into habit_visits (school_id, user_id, screen, visited_at)
         select $1, $2, '/', (d || 'T09:00:00+05:30')::timestamptz from unnest($3::text[]) d`,
        [SCHOOL, user, days],
      );
    }
    const fridays = days.filter((d) => weekday(d) === 5);
    for (const [i, day] of fridays.entries()) {
      // Her job as two questions in one chat: first who was absent, then the notes.
      await chatOn(SHARMA, day, [[{ tool: "section_attendance", does: "read" }], [{ tool: "draft_notice", does: "draft" }, { tool: "draft_notice", does: "change" }]]);
      if (i % 2 === 0) await chatOn(BOSE, day, [fridayJob]);
      await chatOn(RAO, day, [fridayJob]);
      await chatOn(KHAN, day, [fridayJob]);
    }
  }, testLimit(300_000));

  afterAll(async () => {
    await db?.end();
  });

  it("writes down each day's jobs: per chat, the tools of its reads and approved changes, never a skill's, a skill tool's, an undone one's or a job done while away", async () => {
    const day = "2026-09-02";
    // A read alone is no job; a change undone is no job; a question that
    // followed a skill, or ran while the person was away, is not counted.
    await chatOn(SHARMA, day, [[{ tool: "section_attendance", does: "read" }]]);
    await chatOn(SHARMA, day, [[{ tool: "mark_register", does: "change", undone: true }]]);
    await chatOn(SHARMA, day, [[{ tool: "add_to_diary", does: "change" }]], { startedBy: "while_away" });
    await chatOn(SHARMA, day, [[{ tool: "my_skills", does: "read" }, { tool: "keep_as_skill", does: "change" }]]);
    await chatOn(SHARMA, day, [[{ tool: "save_marks", does: "change" }, { tool: "class_test", does: "read" }]]);
    const sigs = await one<{ s: string[] }>("select habits_routine_signatures($1, $2, $3::date) as s", [SHARMA, SCHOOL, day]);
    expect(sigs.s).toEqual(["class_test+save_marks"]);
    // The Friday job in two questions of one chat is one job.
    const friday = await one<{ s: string[] }>("select habits_routine_signatures($1, $2, '2026-09-04'::date) as s", [SHARMA, SCHOOL]);
    expect(friday.s).toEqual(["draft_notice+section_attendance"]);
  });

  it("finds a job on 60% of a weekday's days in a window of 20, or of all its days, as habits are found", async () => {
    const found = async (window: string[], days: Record<string, string[]>) =>
      (await one<{ f: { key: string; days: number; of: number }[] }>("select habits_routines_found($1::date[], $2::jsonb) as f", [window, JSON.stringify(days)])).f;
    const window = schoolDays("2026-09-28");
    expect(window).toHaveLength(20);
    const fridays = window.filter((d) => weekday(d) === 5);
    // 3 of the 4 Fridays: found; 2 of 4: not.
    expect(await found(window, Object.fromEntries(fridays.slice(1).map((d) => [d, ["draft_notice"]])))).toEqual([
      { key: "draft_notice|5", tools: ["draft_notice"], weekday: 5, days: 3, of: 4 },
    ]);
    expect(await found(window, Object.fromEntries(fridays.slice(2).map((d) => [d, ["draft_notice"]])))).toEqual([]);
    // 12 of the 20 days: every day.
    expect(await found(window, Object.fromEntries(window.slice(8).map((d) => [d, ["mark_register"]])))).toEqual([
      { key: "mark_register|*", tools: ["mark_register"], days: 12, of: 20 },
    ]);
    // Days outside the window do not count, and a window of 19 finds nothing (the silent month).
    expect(await found(window, { "2026-08-28": ["draft_notice"], [fridays[0]!]: ["draft_notice"] })).toEqual([]);
    expect(await found(window.slice(1), Object.fromEntries(fridays.map((d) => [d, ["draft_notice"]])))).toEqual([]);
  });

  it("offers Mrs Sharma her Friday job once it has been found 28 school nights in a row, the Diwali break not counted", async () => {
    // The silent month and the first weeks of the count: nothing offered.
    await nightly("2026-10-18");
    expect(await offersOf(SHARMA)).toEqual([]);
    const before = await routinesOn(SHARMA, "2026-10-18");
    const held = before.held[FRIDAY_JOB]!;
    expect(held).toBeGreaterThan(0);
    expect(held).toBeLessThan(28);
    // The break: nothing counted, nothing changes.
    await nightly(BREAK.to);
    expect((await routinesOn(SHARMA, BREAK.to)).held[FRIDAY_JOB]).toBe(held);

    await nightly("2026-11-20");
    const offers = await offersOf(SHARMA);
    expect(offers).toEqual([
      expect.objectContaining({ key: FRIDAY_JOB, tools: ["draft_notice", "section_attendance"], weekday: 5, days: 4, out_of: 4, card_id: null, declined_until: null, kept_at: null }),
    ]);
    // Steady on the 28th night it was found, the five nights of the break not among them.
    const since = offers[0]!.steady_since;
    const first = addDays(BREAK.to, 28 - held);
    expect(since).toBe(first);
    expect((await routinesOn(SHARMA, since)).shown[FRIDAY_JOB]).toMatchObject({ since, days: 4, of: 4 });
    expect((await routinesOn(SHARMA, addDays(since, -1))).shown[FRIDAY_JOB]).toBeUndefined();
  });

  it("never offers Ms Bose's every-other-Friday job", async () => {
    expect(await offersOf(BOSE)).toEqual([]);
    expect(Object.keys((await routinesOn(BOSE, "2026-11-20")).shown)).toEqual([]);
  });

  it("keeps counting once Rahat's steps of those days are gone, from what each night wrote down", async () => {
    await db.query("delete from rahat_steps where done_at < '2026-11-21'");
    await nightly("2026-11-22");
    expect((await offersOf(SHARMA)).map((o) => o.key)).toEqual([FRIDAY_JOB]);
    const days = (await routinesOn(SHARMA, "2026-11-22")).days;
    // Only the window's days are kept: the four Fridays of the last 20 school days.
    expect(Object.keys(days).sort()).toEqual(["2026-10-30", "2026-11-06", "2026-11-13", "2026-11-20"]);
  });

  it("lets each person read only their own offers", async () => {
    const mine = await asStaff<{ key: string }>(SHARMA, "select key from rahat_skill_offers");
    expect(mine.rows.map((r) => r.key)).toEqual([FRIDAY_JOB]);
    expect((await asStaff(BOSE, "select key from rahat_skill_offers where user_id = $1", [SHARMA])).rows).toEqual([]);
    await expect(asStaff(SHARMA, "update rahat_skill_offers set kept_at = now()")).rejects.toThrow(/permission denied/);
  });

  /** As Rahat's server: a keep_as_skill card for the person, offering a job or not. */
  const keepCard = async (user: string, offer: string | null, o: { expired?: boolean } = {}) => {
    const proposal = { name: "Friday absences", steps: "List who in 3-A was absent this week\nDraft a note to each of their families", scope: "personal", ...(offer ? { offer: { key: offer, weekday: 5, days: 4, outOf: 4 } } : {}) };
    return insId(
      `insert into rahat_cards (school_id, user_id, side, tool, title, proposal, created_at, expires_at)
       values ($1, $2, 'staff', 'keep_as_skill', 'Keep as a skill', $3, $4, $5) returning id`,
      // An expired one was proposed 8 days ago and waited its 7.
      [SCHOOL, user, JSON.stringify(proposal), new Date(Date.now() - (o.expired ? 8 : 0) * 864e5).toISOString(), new Date(Date.now() + (o.expired ? -1 : 7) * 864e5).toISOString()],
    );
  };
  const decide = (user: string, card: string, decision: "approve" | "decline") => asStaff(user, "select rahat_decide_card($1, $2, null)", [card, decision]);

  it("records her answer from the card: waiting while it waits, and Decline means not for four weeks", async () => {
    // A card that offers nothing leaves the offer alone.
    await keepCard(SHARMA, null);
    expect((await offersOf(SHARMA))[0]!.card_id).toBeNull();
    const card = await keepCard(SHARMA, FRIDAY_JOB);
    expect((await offersOf(SHARMA))[0]!.card_id).toBe(card);
    await decide(SHARMA, card, "decline");
    expect((await offersOf(SHARMA))[0]).toMatchObject({ card_id: null, declined_until: addDays(await today(), 28), kept_at: null });
    // The routine stays steady, so the offer stays declined, not removed.
    await nightly("2026-11-23");
    expect((await offersOf(SHARMA)).map((o) => o.declined_until)).toEqual([addDays(await today(), 28)]);
  });

  it("keeps it for good once the skill is kept, and opens it again when keeping failed", async () => {
    const failed = await keepCard(RAO, FRIDAY_JOB);
    await decide(RAO, failed, "approve");
    expect((await offersOf(RAO))[0]!.card_id).toBe(failed);
    await db.query("update rahat_cards set outcome = 'failed', outcome_reason = 'name_taken', done_at = now() where id = $1", [failed]);
    expect((await offersOf(RAO))[0]).toMatchObject({ card_id: null, declined_until: null, kept_at: null });

    const kept = await keepCard(RAO, FRIDAY_JOB);
    await decide(RAO, kept, "approve");
    await db.query("update rahat_cards set outcome = 'done', done_at = now() where id = $1", [kept]);
    const offer = (await offersOf(RAO))[0]!;
    expect(offer).toMatchObject({ card_id: null, declined_until: null });
    expect(offer.kept_at).not.toBeNull();
  });

  it("takes a card nobody answered in 7 days as Not now", async () => {
    const card = await keepCard(KHAN, FRIDAY_JOB, { expired: true });
    await one("select rahat_records_upkeep() as r");
    await expect(one<{ status: string }>("select status from rahat_cards where id = $1", [card])).resolves.toEqual({ status: "expired" });
    expect((await offersOf(KHAN))[0]).toMatchObject({ card_id: null, declined_until: addDays(await today(), 28) });
  });

  it("offers nothing while Stop changing my screens is on, and forgets the offers with everything else", async () => {
    // Mr Rao kept his: it stays kept through the exit.
    await asStaff(RAO, "select stop_changing_my_screens($1)", [SCHOOL]);
    // Ms Khan's declined offer is cleared once its four weeks pass while the exit is on.
    await db.query("update rahat_skill_offers set declined_until = '2026-11-20' where user_id = $1", [KHAN]);
    await asStaff(KHAN, "select stop_changing_my_screens($1)", [SCHOOL]);
    await nightly("2026-11-24");
    expect(await offersOf(KHAN)).toEqual([]);
    expect((await offersOf(RAO)).map((o) => o.key)).toEqual([FRIDAY_JOB]);
    // "Forget everything" removes the summaries, and the offers go with them.
    await asStaff(RAO, "select forget_everything($1)", [SCHOOL]);
    expect(await offersOf(RAO)).toEqual([]);
    expect((await offersOf(SHARMA)).map((o) => o.key)).toEqual([FRIDAY_JOB]);
  });

  it("removes a leaver's offers with their habits record on the seventh day", async () => {
    await db.query("update staff set left_on = '2026-11-24' where user_id = $1", [SHARMA]);
    await db.query("select habits_nightly('2026-11-24'::date, 100000, '2026-12-01T02:00:00+05:30'::timestamptz)");
    expect(await offersOf(SHARMA)).toEqual([]);
    expect((await one<{ n: number }>("select count(*)::int as n from habit_summaries where user_id = $1", [SHARMA])).n).toBe(0);
  });
});
