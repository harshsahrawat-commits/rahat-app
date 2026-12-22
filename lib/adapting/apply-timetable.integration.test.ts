// A school's timetable sheet, applied with the plan and put back
// (./apply-timetable-db.ts; docs/adapting-plan.md, section 5.5), on a real
// database through the tables' own rules: a made-up school from
// school:create, a case with a staff list, a student list and a timetable,
// and a plan carrying the heads' go-ahead. What goes in and what is left out
// is told in ./apply-timetable.test.ts.
//
// The database judges a lesson's days by its own clock, so the school's
// session is built around the real day in India.
//
// Self-skips when RLS_TEST_DATABASE_URL is unset; `npm run test:rls` and the
// CI job set it.

import { createHash, randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { planBody, planNow } from "@/app/team/[school]/plan/plan-view";
import { addDays } from "@/lib/calendar/days";
import { todayInIndia } from "@/lib/attendance/register";
import { testLimit } from "@/lib/test-time";
import { createSchool, parseCreateArgs } from "@/scripts/school-import/school-create.mjs";
import { freshDatabase } from "@/scripts/school-import/test-database";
import { APPLY_DB_WORDS, applyPlan, putBackPlan, readSchoolCase, type ApplyResult, type Sql } from "./apply-db";
import { LIST_WORDS } from "./apply-lists";
import { TIMETABLE_WORDS } from "./apply-timetable";
import { WEEK_WORDS } from "./apply-timetable-db";
import { readTimetableNames, type ProposalSession } from "./proposals";
import { readList } from "./propose";

// The lists are read by code; Anthropic's client is mocked so nothing paid can run.
vi.mock("@anthropic-ai/sdk", () => {
  class Anthropic {
    messages = { parse: vi.fn(), create: vi.fn() };
  }
  return { default: Anthropic, AnthropicError: Error };
});

const BASE = process.env.RLS_TEST_DATABASE_URL;
const dbDescribe = BASE ? describe : describe.skip;
const SLUG = "sunrise-timetable";
const TODAY = todayInIndia();
const SESSION: ProposalSession = { name: "This year", startsOn: addDays(TODAY, -200), endsOn: addDays(TODAY, 150) };
const HEAD = ["Day", "Period", "Section", "Subject", "Teacher", "Room"];
const RAO = ["Monday", "1", "VIII-A", "English", "Meena Rao", "Room 12"];
/** Meena Rao and Ravi Verma teach both Sections of Class VIII; Meena Rao takes PE of both together. */
const WEEK = [
  RAO,
  ["Monday", "2", "VIII-A", "Mathematics", "Ravi Verma", ""],
  ["Monday", "1", "VIII-B", "Mathematics", "Ravi Verma", ""],
  ["Monday", "2", "VIII-B", "English", "Meena Rao", "Room 12"],
  ["Tuesday", "1", "VIII-A", "PE", "Meena Rao", ""],
  ["Tuesday", "1", "VIII-B", "PE", "Meena Rao", ""],
];
const BELL = [
  { period: "Period 1", starts: "08:00", ends: "08:40" },
  { period: "Period 2", starts: "08:40", ends: "09:20" },
];
const IN_WEEK = [
  "1 Period 1 08:00 to 08:40 VIII-A English, Meena Rao, Room 12",
  "1 Period 1 08:00 to 08:40 VIII-B Mathematics, Ravi Verma",
  "1 Period 2 08:40 to 09:20 VIII-A Mathematics, Ravi Verma",
  "1 Period 2 08:40 to 09:20 VIII-B English, Meena Rao, Room 12",
];

dbDescribe("applying a plan whose case holds the school's timetable", () => {
  let db: pg.Client;
  let address: string;
  let schoolId: string;
  let caseId: string;
  const stored = new Map<string, Buffer>();
  const fetchFile = async (path: string) => stored.get(path)!;

  const one = async (sql: string, values: unknown[] = []) => (await db.query(sql, values)).rows[0]!;
  const lines = async (sql: string) => (await db.query(sql, [schoolId])).rows.map((r) => r.line as string);
  /** The lessons that stand from today, as a person reads the week: weekday, period, Section, subject, teacher and room. */
  const inWeek = () =>
    lines(
      `select l.weekday || ' ' || p.name || ' ' || to_char(p.starts_at, 'HH24:MI') || ' to ' || to_char(p.ends_at, 'HH24:MI') || ' ' ||
              (select string_agg(public.section_label(c.name, c.short_name, s.name), ' and ' order by s.name) from public.teaching_group_sections gs
                 join public.sections s on s.id = gs.section_id join public.class_levels c on c.id = s.class_level_id where gs.teaching_group_id = l.teaching_group_id)
              || ' ' || sub.name || ', ' || st.full_name || coalesce(', ' || r.name, '') as line
         from public.lessons l join public.timetable_periods p on p.id = l.period_id join public.teaching_groups g on g.id = l.teaching_group_id
         join public.subjects sub on sub.id = g.subject_id join public.staff st on st.id = l.staff_id left join public.rooms r on r.id = l.room_id
        where l.school_id = $1 and (l.valid_to is null or l.valid_to >= (now() at time zone 'Asia/Kolkata')::date) order by 1`,
    );
  /** Who teaches what from today, each with the day it starts. */
  const teaches = () =>
    lines(
      `select st.full_name || ' ' || sub.name || ' ' || s.name || ' from ' || a.valid_from as line
         from public.teaching_assignments a join public.staff st on st.id = a.staff_id join public.teaching_groups g on g.id = a.teaching_group_id
         join public.subjects sub on sub.id = g.subject_id join public.teaching_group_sections gs on gs.teaching_group_id = g.id join public.sections s on s.id = gs.section_id
        where a.school_id = $1 and (a.valid_to is null or a.valid_to >= (now() at time zone 'Asia/Kolkata')::date) order by 1`,
    );
  const TEACHES = ["Meena Rao English A", "Meena Rao English B", "Ravi Verma Mathematics A", "Ravi Verma Mathematics B"].map((l) => `${l} from ${TODAY}`);
  /** The names the week needs, however often the plan was applied. */
  const needs = () =>
    lines(
      `select 'period ' || name as line from public.timetable_periods where school_id = $1 union all select 'room ' || name from public.rooms where school_id = $1
       union all select 'subject ' || name from public.subjects where school_id = $1 order by 1`,
    );
  const NEEDS = ["period Period 1", "period Period 2", "room Room 12", "subject English", "subject Mathematics"];

  /** A document of the case with one reading of it, checked by the Rahat team. */
  const reading = async (kind: string, body: unknown, file?: Buffer): Promise<string> => {
    const source = (await one("insert into public.case_sources (case_id, school_id, kind, via, title) values ($1, $2, 'document', 'document', $3) returning id", [caseId, schoolId, `${kind} ${randomUUID()}`])).id as string;
    if (file) {
      const fileId = randomUUID();
      const path = `${schoolId}/case/${caseId}/${fileId}.csv`;
      stored.set(path, file);
      await db.query(
        `insert into public.case_files (file_id, case_id, school_id, source_id, part_no, storage_path, content_type, size_bytes, sha256, original_name)
         values ($1, $2, $3, $4, 1, $5, 'text/csv', $6, $7, 'list.csv')`,
        [fileId, caseId, schoolId, source, path, file.byteLength, createHash("sha256").update(file).digest("hex")],
      );
    }
    const id = (await one("insert into public.case_proposals (case_id, school_id, source_id, kind, body) values ($1, $2, $3, $4, $5) returning id", [caseId, schoolId, source, kind, JSON.stringify(body)])).id as string;
    await db.query("update public.case_proposals set checked_at = now() where id = $1", [id]);
    return id;
  };
  /** The case's timetable from now on, in place of the one before. */
  let current: string | null = null;
  const timetable = async (rows: string[][]) => {
    if (current) await db.query("update public.case_proposals set removed_at = now() where id = $1", [current]);
    const read = readTimetableNames([HEAD, ...rows]);
    if (!read.ok) throw new Error(read.problem);
    current = await reading("timetable", read.proposal);
  };

  /** Applies a new version of the plan made from the case as it stands, checked and carrying the heads' go-ahead. */
  const goAheadAndApply = async (options: { bell?: unknown } = { bell: BELL }, through: Sql = db): Promise<ApplyResult> => {
    await db.query("update public.case_plans set go_ahead_at = null, go_ahead_from = null where case_id = $1 and go_ahead_at is not null", [caseId]);
    const read = await readSchoolCase(db, SLUG);
    if ("why" in read) throw new Error(read.why);
    const body = planBody(planNow(read.c, TODAY, { finance: ["Kiran Das"], access: ["Kiran Das in Finance will be able to see every payslip"] }));
    expect(body.missing).toEqual([]);
    const n = (await one("select coalesce(max(version_no), 0) + 1 as n from public.case_plans where case_id = $1", [caseId])).n as number;
    const plan = (await one("insert into public.case_plans (case_id, school_id, version_no, body) values ($1, $2, $3, $4) returning id", [caseId, schoolId, n, JSON.stringify(body)])).id as string;
    await db.query("update public.case_plans set checked_at = now() where id = $1", [plan]);
    await db.query("update public.case_plans set go_ahead_at = now(), go_ahead_from = 'Mrs Kapoor, the principal' where id = $1", [plan]);
    return applyPlan(through, SLUG, TODAY, { fetchFile, ...options });
  };
  const applied = (out: ApplyResult) => {
    if (!out.ok) throw new Error(out.why);
    return out;
  };
  const refused = (out: ApplyResult) => {
    if (out.ok) throw new Error("the plan should be refused");
    return out.why;
  };
  const putBack = async () => {
    const out = await putBackPlan(db, SLUG);
    if (!out.ok) throw new Error(out.why);
    return out;
  };
  /** Writes what only time or another screen brings about, past the tables' own rules. */
  const asIfPassed = async (...writes: [sql: string, values: unknown[]][]) => {
    await db.query("set session_replication_role = replica");
    for (const [sql, values] of writes) await db.query(sql, values);
    await db.query("set session_replication_role = origin");
  };
  /** A week goes by: what stands from today has stood since a week ago. */
  const aWeekLater = () =>
    asIfPassed(
      ["update public.lessons set valid_from = valid_from - 7 where school_id = $1 and valid_from >= $2::date", [schoolId, TODAY]],
      ["update public.teaching_assignments set valid_from = valid_from - 7 where school_id = $1 and valid_from >= $2::date", [schoolId, TODAY]],
    );
  const WEEK_LINE = expect.stringContaining("Set the timetable of This year");
  const NEEDS_LINE = expect.stringContaining("Added for the timetable");

  beforeAll(async () => {
    address = await freshDatabase(BASE as string, "rahat_plan_timetable_test");
    db = new pg.Client({ connectionString: address });
    await db.connect();
    schoolId = (await createSchool(db, parseCreateArgs(["--slug", SLUG, "--name", "Sunrise School", "--admin-email", "admin@sunrise.test", "--admin-name", "Harish Menon"]))).schoolId;
    caseId = (await one("insert into public.onboarding_cases (school_id) values ($1) returning id", [schoolId])).id as string;
    const staff = Buffer.from("Name,Designation,Email\nKiran Das,Accountant,kiran@sunrise.test\nMeena Rao,TGT English,meena@sunrise.test\nRavi Verma,TGT Mathematics,ravi@sunrise.test\nSara Khan,TGT English,sara@sunrise.test\n");
    const staffRead = await readList({ reader: "staff_list", file: { name: "staff.csv", type: "text/csv", bytes: staff }, answers: { headingsRow: null, columns: null, kinds: [] } });
    const children = Buffer.from("Admission No,Name,Class,Section,DOB,Father Name,Father Mobile,Date of Admission\n101,Aarav Sharma,VIII,A,2013-05-01,Rajesh Sharma,9810000101,2021-04-01\n102,Kabir Verma,VIII,B,2013-03-04,Sunil Verma,9810000102,2023-04-01\n");
    const childrenRead = await readList({
      reader: "student_list",
      session: SESSION,
      file: { name: "students.csv", type: "text/csv", bytes: children },
      answers: { headingsRow: null, columns: null, admittedOn: null, classes: [], under: null, classWord: null },
    });
    if (!staffRead.ok || !childrenRead.ok) throw new Error("the lists should read");
    await reading("staff_list", staffRead.proposal, staff);
    await reading("student_list", childrenRead.proposal, children);
    await timetable(WEEK);
  }, testLimit(180_000));

  afterAll(async () => {
    await db?.end();
  });

  it("applies nothing, the staff list included, while nobody has written when Period 1 and Period 2 ring", async () => {
    expect(refused(await goAheadAndApply({}))).toBe(TIMETABLE_WORDS.bellNeeded(["1", "2"]));
    expect((await one("select count(*)::int as n from public.staff where school_id = $1 and role <> 'admin'", [schoolId])).n).toBe(0);
    expect(await needs()).toEqual([]);
  });

  it("applies the rest and names the timetable as still to set up by hand when the Rahat team leaves it", async () => {
    const out = applied(await goAheadAndApply({ bell: null }));
    expect(out.notes).toContain(LIST_WORDS.byHand(["the timetable"]));
    expect((await one("select count(*)::int as n from public.staff where school_id = $1 and role <> 'admin'", [schoolId])).n).toBe(4);
    expect(await needs()).toEqual([]);
    expect(await inWeek()).toEqual([]);
    await putBack();
  });

  it("puts Mrs Rao's English for VIII-A on Monday in Period 1, from 08:00 to 08:40, in Room 12, and makes her its teacher from today", async () => {
    const out = applied(await goAheadAndApply());
    expect(await inWeek()).toEqual(IN_WEEK);
    expect(await teaches()).toEqual(TEACHES);
    expect(await needs()).toEqual(NEEDS);
    expect(out.changes).toEqual(
      expect.arrayContaining([
        WEEK_WORDS.needs(["Period 1", "Period 2"], ["Room 12"], ["English for Class VIII", "Mathematics for Class VIII"]),
        WEEK_WORDS.week("This year", 4, TODAY, 4),
      ]),
    );
    expect(out.notes).toContain(TIMETABLE_WORDS.together(["PE in VIII-A and VIII-B (2 rows)"]));
    expect(out.notes).not.toContain(LIST_WORDS.byHand(["the timetable"]));
  });

  it("takes the week and who teaches what off when the plan is put back, and keeps the periods, rooms and subjects", async () => {
    const out = await putBack();
    expect(await inWeek()).toEqual([]);
    expect(await teaches()).toEqual([]);
    // Nothing was taught yet, so no lesson is kept as history either.
    expect((await one("select count(*)::int as n from public.lessons where school_id = $1", [schoolId])).n).toBe(0);
    expect(await needs()).toEqual(NEEDS);
    expect(out.putBack).toContainEqual(WEEK_LINE);
    expect(out.leftAsItIs).toEqual([{ summary: NEEDS_LINE, why: WEEK_WORDS.needsStay }]);
  });

  it("sets the same week again when the plan is applied again, with no period, room or subject twice", async () => {
    const out = applied(await goAheadAndApply());
    expect(await inWeek()).toEqual(IN_WEEK);
    expect(await teaches()).toEqual(TEACHES);
    expect(await needs()).toEqual(NEEDS);
    expect(out.changes).toContainEqual(WEEK_LINE);
    expect(out.changes).not.toContainEqual(NEEDS_LINE);
  });

  it("ends the week yesterday when it is put back after lessons were taught, and keeps them as the school's history", async () => {
    await aWeekLater();
    expect((await putBack()).putBack).toContainEqual(WEEK_LINE);
    expect(await inWeek()).toEqual([]);
    expect(await teaches()).toEqual([]);
    const kept = "select count(*)::int as n, min(valid_from)::text as from, max(valid_to)::text as to from public.";
    const history = { n: 4, from: addDays(TODAY, -7), to: addDays(TODAY, -1) };
    expect(await one(`${kept}lessons where school_id = $1`, [schoolId])).toEqual(history);
    expect(await one(`${kept}teaching_assignments where school_id = $1`, [schoolId])).toEqual(history);
  });

  /** The school's week and who teaches what gone, as before the plan. */
  const clearWeek = async () => {
    await db.query("delete from public.lessons where school_id = $1 and valid_from >= $2::date", [schoolId, TODAY]);
    await db.query("delete from public.teaching_assignments where school_id = $1 and valid_from >= $2::date", [schoolId, TODAY]);
  };

  it.each([
    ["ended Mr Verma's Mathematics in VIII-A", "update public.teaching_assignments set valid_to = $2::date where school_id = $1 and valid_from = $2::date and staff_id = (select id from public.staff where school_id = $1 and full_name = 'Ravi Verma') and teaching_group_id in (select gs.teaching_group_id from public.teaching_group_sections gs join public.sections s on s.id = gs.section_id where s.name = 'A')"],
    ["added a lesson of its own", "insert into public.lessons (school_id, session_id, period_id, weekday, teaching_group_id, staff_id, valid_from) select school_id, session_id, period_id, 5, teaching_group_id, staff_id, valid_from from public.lessons where school_id = $1 and valid_from = $2::date limit 1"],
    ["took one lesson out of Room 12", "update public.lessons set room_id = null where school_id = $1 and valid_from = $2::date and period_id in (select id from public.timetable_periods where name = 'Period 2')"],
  ])("leaves the whole week as it is when the plan is put back after the school %s", async (_what, change) => {
    await clearWeek();
    applied(await goAheadAndApply());
    await db.query(change, [schoolId, TODAY]);
    const [week, teaching] = [await inWeek(), await teaches()];
    expect((await putBack()).leftAsItIs).toContainEqual({ summary: WEEK_LINE, why: APPLY_DB_WORDS.changedSince });
    expect(await inWeek()).toEqual(week);
    expect(await teaches()).toEqual(teaching);
  });

  it("does not take a lesson the admin saved while the plan was being applied for one of its own", async () => {
    await clearWeek();
    const admin = new pg.Client({ connectionString: address });
    await admin.connect();
    // Mrs Rao's Friday lesson, saved after the plan found no week in Rahat and before it set its own.
    const meanwhile: Sql = {
      query: async (sql, values) => {
        if (sql.includes("insert into public.teaching_assignments")) {
          await admin.query(
            `insert into public.lessons (school_id, session_id, period_id, weekday, teaching_group_id, staff_id, valid_from)
             select g.school_id, g.session_id, p.id, 5, g.id, st.id, $2::date from public.teaching_groups g join public.subjects sub on sub.id = g.subject_id and sub.name = 'English'
               join public.timetable_periods p on p.session_id = g.session_id and p.name = 'Period 1' join public.staff st on st.school_id = g.school_id and st.full_name = 'Meena Rao'
              where g.school_id = $1 order by g.id limit 1`,
            [schoolId, TODAY],
          );
        }
        return db.query(sql, values);
      },
    };
    const out = applied(await goAheadAndApply({ bell: BELL }, meanwhile));
    await admin.end();
    expect(out.changes).toContain(WEEK_WORDS.week("This year", 4, TODAY, 4));
    expect((await inWeek()).filter((l) => l.startsWith("5 "))).toHaveLength(1);
    // Put back, the week stays with the lesson the admin set in it.
    expect((await putBack()).leftAsItIs).toContainEqual({ summary: WEEK_LINE, why: APPLY_DB_WORDS.changedSince });
    expect(await inWeek()).toHaveLength(5);
  });

  it("adds no lesson where the school has its own timetable, and says so", async () => {
    const week = await inWeek();
    const out = applied(await goAheadAndApply());
    expect(out.notes).toContain(WEEK_WORDS.hasWeek("This year"));
    expect(out.changes).not.toContainEqual(WEEK_LINE);
    expect(await inWeek()).toEqual(week);
    await putBack();
    expect(await inWeek()).toEqual(week);
  });

  it("leaves the week when a lesson of it has a substitute, and says why", async () => {
    await clearWeek();
    applied(await goAheadAndApply());
    await asIfPassed([
      `insert into public.substitutions (school_id, lesson_id, on_date, kind, staff_id, confirmed_by)
       select $1, l.id, $2::date, 'substitute', st.id, (select id from public.staff where school_id = $1 and role = 'admin')
         from public.lessons l, public.staff st where l.school_id = $1 and l.valid_to is null and st.school_id = $1 and st.full_name = 'Sara Khan' limit 1`,
      [schoolId, TODAY],
    ]);
    const out = await putBack();
    expect(out.leftAsItIs).toContainEqual({ summary: WEEK_LINE, why: WEEK_WORDS.taken });
    expect(await inWeek()).toEqual(IN_WEEK);
    // The record has no word yet for a line left on purpose, so it is not marked as put back (#1116).
    expect(await one("select put_back from public.case_applied_changes where application_id = $1 and table_name = 'lessons'", [out.applicationId])).toEqual({ put_back: null });
    await db.query("delete from public.substitutions where school_id = $1", [schoolId]);
  });

  it("keeps a teacher the school has already given a subject, sets the lessons as the timetable has them, and names the difference", async () => {
    await clearWeek();
    await db.query(
      `insert into public.teaching_assignments (school_id, staff_id, teaching_group_id, valid_from)
       select $1, st.id, g.id, $2::date from public.staff st, public.teaching_groups g join public.subjects sub on sub.id = g.subject_id
         join public.teaching_group_sections gs on gs.teaching_group_id = g.id join public.sections s on s.id = gs.section_id
        where st.school_id = $1 and st.full_name = 'Sara Khan' and g.school_id = $1 and sub.name = 'English' and s.name = 'A'`,
      [schoolId, TODAY],
    );
    const out = applied(await goAheadAndApply());
    expect(out.notes).toContain(TIMETABLE_WORDS.otherTeacher("English in VIII-A", "Sara Khan", "Meena Rao"));
    expect(await teaches()).toEqual([TEACHES[1], TEACHES[2], TEACHES[3], `Sara Khan English A from ${TODAY}`]);
    expect(await inWeek()).toEqual(IN_WEEK);
    await putBack();
    expect(await teaches()).toEqual([`Sara Khan English A from ${TODAY}`]);
    await clearWeek();
  });

  it("gives a teacher who leaves in ten days the lessons until that day, and none after", async () => {
    const last = addDays(TODAY, 10);
    await asIfPassed(["update public.staff set left_on = $2 where school_id = $1 and full_name = 'Ravi Verma'", [schoolId, last]]);
    applied(await goAheadAndApply());
    const ends = (table: string) => db.query(`select distinct st.full_name as name, x.valid_to::text as last from public.${table} x join public.staff st on st.id = x.staff_id where x.school_id = $1 and x.valid_from = $2::date order by 1`, [schoolId, TODAY]);
    const expected = [{ name: "Meena Rao", last: null }, { name: "Ravi Verma", last }];
    expect((await ends("lessons")).rows).toEqual(expected);
    expect((await ends("teaching_assignments")).rows).toEqual(expected);
    await putBack();
    await asIfPassed(["update public.staff set left_on = null where school_id = $1", [schoolId]]);
  });

  it("applies nothing when a row names nobody at the school, and says which row in School set-up's words", async () => {
    await timetable([RAO, ["Monday", "1", "VIII-B", "Mathematics", "Anil Gupta", ""]]);
    const why = refused(await goAheadAndApply({ bell: BELL.slice(0, 1) }));
    expect(why).toContain(TIMETABLE_WORDS.rowsRefused);
    expect(why).toContain("Row 3: ");
    expect(why).toContain("Anil Gupta");
    expect(await inWeek()).toEqual([]);
  });

  it("applies nothing when rows name the school's driver, who does not sign in, its admin and a teacher who has left", async () => {
    await db.query(
      "insert into public.staff (school_id, kind_id, role, full_name) select $1, k.id, k.base_role, 'Suresh Kumar' from public.staff_kinds k where k.school_id = $1 and k.built_in_key = 'support'",
      [schoolId],
    );
    await asIfPassed(["update public.staff set left_on = $2 where school_id = $1 and full_name = 'Sara Khan'", [schoolId, addDays(TODAY, -1)]]);
    await timetable([RAO, ["Monday", "2", "VIII-A", "English", "Suresh Kumar", ""], ["Monday", "1", "VIII-B", "English", "Harish Menon", ""], ["Monday", "2", "VIII-B", "English", "Sara Khan", ""]]);
    const nobody = (name: string) => `Nobody on the staff who can teach is called "${name}".`;
    expect(refused(await goAheadAndApply())).toBe([TIMETABLE_WORDS.rowsRefused, `Row 3: ${nobody("Suresh Kumar")}`, `Row 4: ${nobody("Harish Menon")}`, `Row 5: ${nobody("Sara Khan")}`].join("\n"));
    expect(await inWeek()).toEqual([]);
    await db.query("delete from public.staff where school_id = $1 and full_name = 'Suresh Kumar'", [schoolId]);
    await asIfPassed(["update public.staff set left_on = null where school_id = $1", [schoolId]]);
  });

  it("applies nothing when two teachers are in Room 12 at one time, and names the row", async () => {
    await timetable([RAO, ["Monday", "1", "VIII-B", "Mathematics", "Ravi Verma", "Room 12"]]);
    const why = refused(await goAheadAndApply({ bell: BELL.slice(0, 1) }));
    expect(why).toMatch(/Rows? .*3/);
    expect(why.toLowerCase()).toContain("room");
    expect(await inWeek()).toEqual([]);
    expect(await teaches()).toEqual([]);
  });

  it("leaves the week of a session that has ended to the school's record of the year, and lets a timetable wait until the new session is current", async () => {
    await timetable(WEEK);
    applied(await goAheadAndApply());
    await aWeekLater();
    await asIfPassed(["update public.academic_sessions set ends_on = $2 where school_id = $1", [schoolId, addDays(TODAY, -1)]]);
    expect((await putBack()).leftAsItIs).toContainEqual({ summary: WEEK_LINE, why: WEEK_WORDS.over });
    // The student list names the session with its days, so it is set aside; then only the timetable waits.
    await db.query("update public.case_proposals set removed_at = now() where case_id = $1 and kind = 'student_list'", [caseId]);
    expect(applied(await goAheadAndApply()).notes).toContain(WEEK_WORDS.ended("This year"));
    await putBack();
    await db.query("update public.schools set current_session_id = null where id = $1", [schoolId]);
    expect(applied(await goAheadAndApply()).notes).toContain(WEEK_WORDS.noSession);
  });
});
