// The school's year planner and the settings a plan names in words, applied
// with the plan and put back (./apply-calendar-db.ts, ./apply-settings.ts;
// docs/adapting-plan.md, section 5.5), on a real database through the
// tables' own rules: a school made by school:create, a case with a student
// list and a year planner checked against their files, and a plan carrying
// the heads' go-ahead.
//
// Self-skips when RLS_TEST_DATABASE_URL is unset; `npm run test:rls` and the
// CI job set it.

import { createHash, randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { planBody, planNow } from "@/app/team/[school]/plan/plan-view";
import type { RawReading } from "@/lib/calendar/planner";
import { testLimit } from "@/lib/test-time";
import { createSchool, parseCreateArgs } from "@/scripts/school-import/school-create.mjs";
import { freshDatabase } from "@/scripts/school-import/test-database";
import { APPLY_DB_WORDS, applyPlan, putBackPlan, readSchoolCase, type ApplyResult } from "./apply-db";
import { CALENDAR_WORDS } from "./apply-calendar";
import { LIST_WORDS } from "./apply-lists";
import { SETTINGS_WORDS } from "./apply-settings";
import { calendarProposal, type ProposalClass, type ProposalSession } from "./proposals";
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
const SLUG = "sunrise-calendar";
const TODAY = "2026-11-28";
const SESSION: ProposalSession = { name: "2026-27", startsOn: "2026-04-01", endsOn: "2027-03-31" };
const PASS_LINE = "The pass mark is 40 percent.";
const PASS = [{ line: PASS_LINE, setting: "pass_mark_percent", value: 40 }];

const said = (over: Partial<RawReading["days"][number]> & { name: string; starts_on: string }): RawReading["days"][number] => ({ kind: "closed", ends_on: over.starts_on, whole_school: true, classes: [], unsure: false, note: null, ...over });
/** The planner as Rahat read it from the school's paper. */
const PLANNER: RawReading = {
  saturdays: "second_fourth_off",
  days: [
    said({ kind: "exam", name: "Half-yearly exams", starts_on: "2026-09-14", ends_on: "2026-09-25", whole_school: false, classes: ["Class VIII"] }),
    said({ name: "Diwali break", starts_on: "2026-11-06", ends_on: "2026-11-10" }),
    said({ kind: "event", name: "Sports Day", starts_on: "2026-12-12" }),
    said({ kind: "event", name: "Class XII farewell", starts_on: "2027-02-06", whole_school: false, classes: ["Class XII"] }),
  ],
};

dbDescribe("applying a plan whose case holds the school's year planner and a line about a setting", () => {
  let db: pg.Client;
  let schoolId: string;
  let caseId: string;
  let classes: ProposalClass[];
  const stored = new Map<string, Buffer>();
  const fetchFile = async (path: string) => stored.get(path)!;

  const one = async (sql: string, values: unknown[] = []) => (await db.query(sql, values)).rows[0]!;
  const lines = async (sql: string) => (await db.query(sql, [schoolId])).rows.map((r) => r.line as string);
  /** The days on the school's calendar, each with the Classes it is for. */
  const onCalendar = () =>
    lines(
      `select d.kind || ' ' || d.name || ' ' || d.starts_on || ' ' || d.ends_on ||
              coalesce(' ' || (select string_agg(c.name, ', ') from public.calendar_day_classes dc join public.class_levels c on c.id = dc.class_level_id where dc.day_id = d.id), '') as line
         from public.calendar_days d where d.school_id = $1 and d.removed_at is null order by d.starts_on, d.name`,
    );
  const saturdays = () => lines("select saturdays as line from public.calendar_weeks where school_id = $1 and class_level_id is null and removed_at is null");
  const passMark = async () => (await db.query("select value from public.school_settings where school_id = $1 and key = 'pass_mark_percent'", [schoolId])).rows.map((r) => r.value);

  /** A document of the case with one reading of it, checked by the Rahat team. */
  const reading = async (kind: string, body: unknown, file?: Buffer, addedAt: string | null = null): Promise<string> => {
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
    const id = (await one("insert into public.case_proposals (case_id, school_id, source_id, kind, body, added_at) values ($1, $2, $3, $4, $5, coalesce($6::timestamptz, now())) returning id", [caseId, schoolId, source, kind, JSON.stringify(body), addedAt])).id as string;
    await db.query("update public.case_proposals set checked_at = now() where id = $1", [id]);
    return id;
  };
  const setAside = (id: string) => db.query("update public.case_proposals set removed_at = now() where id = $1", [id]);

  /** Applies a new version of the plan made from the case as it stands, checked and carrying the heads' go-ahead. */
  const goAheadAndApply = async (options: { settings?: unknown } = { settings: PASS }): Promise<ApplyResult> => {
    await db.query("update public.case_plans set go_ahead_at = null, go_ahead_from = null where case_id = $1 and go_ahead_at is not null", [caseId]);
    const read = await readSchoolCase(db, SLUG);
    if ("why" in read) throw new Error(read.why);
    const body = planBody(planNow(read.c, TODAY, { finance: ["Kiran Das"], access: ["Kiran Das in Finance will be able to see every payslip"] }));
    expect(body.missing).toEqual([]);
    const n = (await one("select coalesce(max(version_no), 0) + 1 as n from public.case_plans where case_id = $1", [caseId])).n as number;
    const plan = (await one("insert into public.case_plans (case_id, school_id, version_no, body) values ($1, $2, $3, $4) returning id", [caseId, schoolId, n, JSON.stringify(body)])).id as string;
    await db.query("update public.case_plans set checked_at = now() where id = $1", [plan]);
    await db.query("update public.case_plans set go_ahead_at = now(), go_ahead_from = 'Mrs Kapoor, the principal' where id = $1", [plan]);
    return applyPlan(db, SLUG, TODAY, { fetchFile, ...options });
  };
  const applied = (out: ApplyResult) => {
    if (!out.ok) throw new Error(out.why);
    return out;
  };
  const putBack = async () => {
    const out = await putBackPlan(db, SLUG);
    if (!out.ok) throw new Error(out.why);
    return out;
  };

  let planner: string;
  let students: string;
  let otherSchool: string;

  beforeAll(async () => {
    db = new pg.Client({ connectionString: await freshDatabase(BASE as string, "rahat_plan_calendar_test") });
    await db.connect();
    schoolId = (await createSchool(db, parseCreateArgs(["--slug", SLUG, "--name", "Sunrise School", "--admin-email", "admin@sunrise.test", "--admin-name", "Harish Menon"]))).schoolId;
    caseId = (await one("insert into public.onboarding_cases (school_id) values ($1) returning id", [schoolId])).id as string;
    // Another school on the same Rahat, whose session has the same name and dates and was there first.
    otherSchool = (await createSchool(db, parseCreateArgs(["--slug", "hillside", "--name", "Hillside School", "--admin-email", "admin@hillside.test", "--admin-name", "Leela Nair"]))).schoolId;
    await db.query("insert into public.academic_sessions (school_id, name, starts_on, ends_on) values ($1, $2, $3, $4)", [otherSchool, SESSION.name, SESSION.startsOn, SESSION.endsOn]);
    const handbook = (await one("insert into public.case_sources (case_id, school_id, kind, via, title) values ($1, $2, 'document', 'document', 'Exam rules') returning id", [caseId, schoolId])).id as string;
    await db.query(
      `insert into public.case_findings (case_id, school_id, source_id, page, kind, read_kind, sentence, read_sentence, words, outcome, place)
       values ($1, $2, $3, 1, 'written_policy', 'written_policy', $4, $4, 'as written', 'fits', 'setting.pass_mark_percent')`,
      [caseId, schoolId, handbook, PASS_LINE],
    );
    // The admin had set the pass mark to 33 before the plan.
    await db.query("insert into public.school_settings (school_id, key, value) values ($1, 'pass_mark_percent', '33')", [schoolId]);

    const staff = Buffer.from("Name,Designation,Email\nKiran Das,Accountant,kiran@sunrise.test\n");
    const staffRead = await readList({ reader: "staff_list", file: { name: "staff.csv", type: "text/csv", bytes: staff }, answers: { headingsRow: null, columns: null, kinds: [] } });
    const children = Buffer.from("Admission No,Name,Class,Section,DOB,Father Name,Father Mobile,Date of Admission\n101,Aarav Sharma,VIII,A,2013-05-01,Rajesh Sharma,9810000101,2021-04-01\n102,Kabir Verma,IV,A,2017-03-04,Sunil Verma,9810000102,2023-04-01\n");
    const childrenRead = await readList({
      reader: "student_list",
      session: SESSION,
      file: { name: "students.csv", type: "text/csv", bytes: children },
      answers: { headingsRow: null, columns: null, admittedOn: null, classes: [], under: null, classWord: null },
    });
    if (!staffRead.ok || !childrenRead.ok || childrenRead.proposal.kind !== "student_list") throw new Error("the lists should read");
    await reading("staff_list", staffRead.proposal, staff);
    students = await reading("student_list", childrenRead.proposal, children);
    classes = childrenRead.proposal.classes.map((c) => ({ id: c.id, name: c.name }));
    planner = await reading("calendar", calendarProposal(PLANNER, SESSION, classes));
  }, testLimit(180_000));

  afterAll(async () => {
    await db?.end();
  });

  it("applies nothing while nobody has written the exact change for a line about a setting, and names the line", async () => {
    const out = await goAheadAndApply({});
    expect(out).toEqual({ ok: false, why: expect.stringContaining(`pass_mark_percent (the pass mark, as a percentage): ${PASS_LINE}`) });
    expect(await onCalendar()).toEqual([]);
    expect(await passMark()).toEqual([33]);
    expect((await one("select count(*)::int as n from public.staff where school_id = $1 and role <> 'admin'", [schoolId])).n).toBe(0);
  });

  it("puts the year planner into the school's calendar, an exam week only for its Class, and sets the pass mark to 40", async () => {
    const out = applied(await goAheadAndApply());
    expect(out.changes.slice(2, 8)).toEqual([
      "Started the calendar of 2026-27, with second and fourth Saturdays off",
      "Added to the calendar: Half-yearly exams, 14 September to 25 September 2026, for Class VIII",
      "Added to the calendar: Diwali break, 6 November to 10 November 2026",
      "Added to the calendar: Sports Day, 12 December 2026",
      `Added to the rulebook: ${PASS_LINE}`,
      `Set pass_mark_percent to 40 (it was 33): ${PASS_LINE}`,
    ]);
    expect(await saturdays()).toEqual(["second_fourth_off"]);
    expect(await onCalendar()).toEqual(["exam Half-yearly exams 2026-09-14 2026-09-25 Class VIII", "closed Diwali break 2026-11-06 2026-11-10", "event Sports Day 2026-12-12 2026-12-12"]);
    expect(await passMark()).toEqual([40]);
    // The farewell is for a Class the school does not have in Rahat: named, not dropped in silence.
    expect(out.notes).toEqual([CALENDAR_WORDS.noClasses(["Class XII farewell (6 February 2027)"])]);
  });

  it("puts nothing in the calendar of another school whose session has the same name and dates", async () => {
    const whose = `select distinct s.school_id as line from public.academic_sessions s where s.id in (select session_id from public.calendar_days where school_id = $1 union select session_id from public.calendar_weeks where school_id = $1)`;
    expect(await lines(whose)).toEqual([schoolId]);
    expect((await one("select (select count(*) from public.calendar_days where school_id = $1) + (select count(*) from public.calendar_weeks where school_id = $1) as n", [otherSchool])).n).toBe("0");
  });

  it("takes the days and the pass mark back when the plan is put back, and leaves a day the school moved", async () => {
    // The admin moved Sports Day by a week, as the Calendar page does: the old day marked removed, a new one naming it.
    const sports = (await one("select id, session_id from public.calendar_days where school_id = $1 and name = 'Sports Day'", [schoolId])) as { id: string; session_id: string };
    await db.query("update public.calendar_days set removed_at = now() where id = $1", [sports.id]);
    await db.query(
      "insert into public.calendar_days (school_id, session_id, kind, name, starts_on, ends_on, whole_school, replaces_id) values ($1, $2, 'event', 'Sports Day', '2026-12-19', '2026-12-19', true, $3)",
      [schoolId, sports.session_id, sports.id],
    );
    const out = await putBack();
    expect(await onCalendar()).toEqual(["event Sports Day 2026-12-19 2026-12-19"]);
    expect(await saturdays()).toEqual(["second_fourth_off"]);
    expect(await passMark()).toEqual([33]);
    expect(out.putBack).toEqual(expect.arrayContaining(["Added to the calendar: Diwali break, 6 November to 10 November 2026", `Set pass_mark_percent to 40 (it was 33): ${PASS_LINE}`]));
    expect(out.leftAsItIs).toEqual([
      { summary: "Added to the calendar: Sports Day, 12 December 2026", why: APPLY_DB_WORDS.changedSince },
      { summary: "Started the calendar of 2026-27, with second and fourth Saturdays off", why: CALENDAR_WORDS.otherDays },
      { summary: expect.stringContaining("student list"), why: LIST_WORDS.stay },
      { summary: expect.stringContaining("staff list"), why: LIST_WORDS.stay },
    ]);
  });

  it("adds the planner's days again when the plan is applied again, but never Sports Day on the day the school moved it from", async () => {
    const out = applied(await goAheadAndApply());
    expect(await onCalendar()).toEqual(["exam Half-yearly exams 2026-09-14 2026-09-25 Class VIII", "closed Diwali break 2026-11-06 2026-11-10", "event Sports Day 2026-12-19 2026-12-19"]);
    expect(out.notes).toContain(CALENDAR_WORDS.changed(["Sports Day (12 December 2026)"]));
    expect(out.changes.filter((c) => c.startsWith("Started the calendar"))).toEqual([]);
  });

  it("takes the whole calendar off once nothing in it is the school's own, and a pass mark the school never had", async () => {
    await db.query("update public.calendar_days set removed_at = now() where school_id = $1 and name = 'Sports Day' and removed_at is null", [schoolId]);
    await putBack();
    // The week was the first applying's, left standing for Sports Day: it is the school's by now, and only the days go.
    expect(await onCalendar()).toEqual([]);
    expect(await saturdays()).toEqual(["second_fourth_off"]);
    await db.query("update public.calendar_weeks set removed_at = now() where school_id = $1 and removed_at is null", [schoolId]);
    await db.query("delete from public.school_settings where school_id = $1", [schoolId]);
    applied(await goAheadAndApply());
    expect(await passMark()).toEqual([40]);
    expect(await saturdays()).toEqual(["second_fourth_off"]);
    await putBack();
    expect(await onCalendar()).toEqual([]);
    expect(await saturdays()).toEqual([]);
    expect(await passMark()).toEqual([]);
  });

  it("keeps the day and the pass mark the admin set, and says what the planner has differently", async () => {
    const session = (await one("select id from public.academic_sessions where school_id = $1", [schoolId])).id as string;
    await db.query("insert into public.calendar_weeks (school_id, session_id, saturdays) values ($1, $2, 'none')", [schoolId, session]);
    await db.query("insert into public.calendar_days (school_id, session_id, kind, name, starts_on, ends_on, whole_school) values ($1, $2, 'closed', 'Deepavali', '2026-11-06', '2026-11-10', true)", [schoolId, session]);
    await db.query("insert into public.school_settings (school_id, key, value) values ($1, 'pass_mark_percent', '40')", [schoolId]);
    const out = applied(await goAheadAndApply());
    expect(await saturdays()).toEqual(["none"]);
    expect((await onCalendar()).filter((l) => l.startsWith("closed"))).toEqual(["closed Deepavali 2026-11-06 2026-11-10"]);
    expect(out.notes).toEqual(
      expect.arrayContaining([
        CALENDAR_WORDS.saturdays("2026-27", "none", "second_fourth_off"),
        CALENDAR_WORDS.otherName("Deepavali", "Diwali break", "6 November to 10 November 2026"),
        SETTINGS_WORDS.already("pass_mark_percent", 40),
      ]),
    );
    expect(out.changes.some((c) => c.startsWith("Set "))).toBe(false);
    await putBack();
    expect(await onCalendar()).toEqual(["closed Deepavali 2026-11-06 2026-11-10"]);
    expect(await passMark()).toEqual([40]);
  });

  it("lets the calendar wait and the rest go in where the school lacks the planner's session, and stops where its days differ", async () => {
    await setAside(planner);
    const next = await reading("calendar", calendarProposal({ saturdays: "all", days: [said({ name: "Holi", starts_on: "2028-03-11" })] }, { name: "2027-28", startsOn: "2027-04-01", endsOn: "2028-03-31" }, classes));
    const out = applied(await goAheadAndApply());
    expect(out.notes).toContain(CALENDAR_WORDS.noSession("2027-28"));
    expect(out.changes).toContain(`Added to the rulebook: ${PASS_LINE}`);
    await putBack();
    await setAside(next);
    const otherDays = await reading("calendar", calendarProposal(PLANNER, { ...SESSION, startsOn: "2026-04-05" }, classes));
    expect(await goAheadAndApply()).toEqual({ ok: false, why: LIST_WORDS.sessionDays("year planner", "2026-27", "5 April 2026 to 31 March 2027", "1 April 2026 to 31 March 2027") });
    await setAside(otherDays);
  });

  it("puts in an exam date sheet and a holiday list together, with the Saturdays the holiday list gives", async () => {
    // The calendar is empty again, as before the plan.
    await db.query("update public.calendar_days set removed_at = now() where school_id = $1 and removed_at is null", [schoolId]);
    await db.query("update public.calendar_weeks set removed_at = now() where school_id = $1 and removed_at is null", [schoolId]);
    const sheet = await reading("calendar", calendarProposal({ saturdays: "unclear", days: [said({ kind: "exam", name: "Annual exams", starts_on: "2027-02-15", ends_on: "2027-03-02", whole_school: false, classes: ["Class IV"] })] }, SESSION, classes));
    const holidays = await reading("calendar", calendarProposal({ saturdays: "first_third_off", days: [said({ name: "Republic Day", starts_on: "2027-01-26" })] }, SESSION, classes));
    const out = applied(await goAheadAndApply());
    expect(await saturdays()).toEqual(["first_third_off"]);
    expect(await onCalendar()).toEqual(["closed Republic Day 2027-01-26 2027-01-26", "exam Annual exams 2027-02-15 2027-03-02 Class IV"]);
    expect(out.notes.filter((n) => n.includes("planner"))).toEqual([]);
    await putBack();
    expect(await onCalendar()).toEqual([]);
    expect(await saturdays()).toEqual([]);
    await setAside(sheet);
    await setAside(holidays);
  });

  it("adds the planner's PTM for Class VIII alone where the admin has it for Class IV, and takes only that off again", async () => {
    const session = (await one("select id from public.academic_sessions where school_id = $1", [schoolId])).id as string;
    const [four] = (await db.query("select id from public.class_levels where school_id = $1 and name = 'Class IV'", [schoolId])).rows;
    await db.query("insert into public.calendar_weeks (school_id, session_id, saturdays) values ($1, $2, 'none')", [schoolId, session]);
    const own = (await one("insert into public.calendar_days (school_id, session_id, kind, name, starts_on, ends_on, whole_school) values ($1, $2, 'ptm', 'PTM', '2026-10-10', '2026-10-10', false) returning id", [schoolId, session])).id;
    await db.query("insert into public.calendar_day_classes (day_id, school_id, class_level_id) values ($1, $2, $3)", [own, schoolId, four!.id]);
    const ptm = await reading("calendar", calendarProposal({ saturdays: "unclear", days: [said({ kind: "ptm", name: "PTM", starts_on: "2026-10-10" })] }, SESSION, classes));
    const out = applied(await goAheadAndApply());
    expect(await onCalendar()).toEqual(expect.arrayContaining(["ptm PTM 2026-10-10 2026-10-10 Class IV", "ptm PTM 2026-10-10 2026-10-10 Class VIII"]));
    expect(await onCalendar()).toHaveLength(2);
    expect(out.changes).toContain("Added to the calendar: PTM, 10 October 2026, for Class VIII");
    expect(out.notes).toContain(CALENDAR_WORDS.onlyFor(["PTM (10 October 2026) for Class VIII"]));
    await putBack();
    expect(await onCalendar()).toEqual(["ptm PTM 2026-10-10 2026-10-10 Class IV"]);
    await setAside(ptm);
    await db.query("update public.calendar_days set removed_at = now() where school_id = $1 and removed_at is null", [schoolId]);
    await db.query("update public.calendar_weeks set removed_at = now() where school_id = $1 and removed_at is null", [schoolId]);
  });

  it("counts the school as closed over the planner's Diwali break where the admin has it for Class IV, and as open in a vacation with other dates for Class IV", async () => {
    const session = (await one("select id from public.academic_sessions where school_id = $1", [schoolId])).id as string;
    await db.query("insert into public.calendar_weeks (school_id, session_id, saturdays) values ($1, $2, 'all')", [schoolId, session]);
    for (const [name, from, to] of [["Diwali break", "2026-11-06", "2026-11-10"], ["Winter break", "2026-12-28", "2027-01-02"]]) {
      const own = (await one("insert into public.calendar_days (school_id, session_id, kind, name, starts_on, ends_on, whole_school) values ($1, $2, 'closed', $3, $4, $5, false) returning id", [schoolId, session, name, from, to])).id;
      await db.query("insert into public.calendar_day_classes (day_id, school_id, class_level_id) select $1, $2, id from public.class_levels where school_id = $2 and name = 'Class IV'", [own, schoolId]);
    }
    const open = async (date: string) => (await one("select public.school_open_on($1, $2::date) as open", [schoolId, date])).open;
    expect(await open("2026-11-06")).toBe(true);
    const breaks = await reading("calendar", calendarProposal({ saturdays: "unclear", days: [said({ name: "Diwali break", starts_on: "2026-11-06", ends_on: "2026-11-10" }), said({ name: "Winter break", starts_on: "2026-12-21", ends_on: "2027-01-02" })] }, SESSION, classes));
    const out = applied(await goAheadAndApply());
    expect((await onCalendar()).sort()).toEqual([
      "closed Diwali break 2026-11-06 2026-11-10",
      "closed Diwali break 2026-11-06 2026-11-10 Class IV",
      "closed Winter break 2026-12-21 2027-01-02 Class VIII",
      "closed Winter break 2026-12-28 2027-01-02 Class IV",
    ]);
    expect([await open("2026-11-06"), await open("2026-12-22")]).toEqual([false, true]);
    expect(out.notes).toContain(CALENDAR_WORDS.notWhole("Winter break (21 December 2026 to 2 January 2027)", "closed"));
    await putBack();
    expect(await onCalendar()).toEqual(["closed Diwali break 2026-11-06 2026-11-10 Class IV", "closed Winter break 2026-12-28 2027-01-02 Class IV"]);
    expect(await open("2026-11-06")).toBe(true);
    await setAside(breaks);
    await db.query("update public.calendar_days set removed_at = now() where school_id = $1 and removed_at is null", [schoolId]);
    await db.query("update public.calendar_weeks set removed_at = now() where school_id = $1 and removed_at is null", [schoolId]);
  });

  it("tells the team to look over the days of a planner read before the student list was, though the list goes in with the same plan", async () => {
    const early = await reading("calendar", calendarProposal({ saturdays: "none", days: [said({ name: "Class VIII study leave", starts_on: "2027-02-01", ends_on: "2027-02-15" })] }, SESSION, []), undefined, "2026-01-05T09:00:00Z");
    const out = applied(await goAheadAndApply());
    expect(await onCalendar()).toEqual(["closed Class VIII study leave 2027-02-01 2027-02-15"]);
    expect(out.notes).toContain(CALENDAR_WORDS.untold(null));
    await putBack();
    expect(await onCalendar()).toEqual([]);
    await setAside(early);
  });

  it("keeps the calendar's Saturdays when the plan is put back once the admin has given Class IV Saturdays of its own", async () => {
    const holidays = await reading("calendar", calendarProposal({ saturdays: "all", days: [said({ name: "Republic Day", starts_on: "2027-01-26" })] }, SESSION, classes));
    applied(await goAheadAndApply());
    await db.query(
      `insert into public.calendar_weeks (school_id, session_id, class_level_id, saturdays)
       select c.school_id, w.session_id, c.id, 'none' from public.class_levels c join public.calendar_weeks w on w.school_id = c.school_id and w.removed_at is null where c.school_id = $1 and c.name = 'Class IV'`,
      [schoolId],
    );
    const out = await putBack();
    expect(await onCalendar()).toEqual([]);
    expect(await saturdays()).toEqual(["all"]);
    expect(out.leftAsItIs).toContainEqual({ summary: "Started the calendar of 2026-27, with every Saturday", why: CALENDAR_WORDS.otherDays });
    await setAside(holidays);
    await db.query("update public.calendar_weeks set removed_at = now() where school_id = $1 and class_level_id is not null", [schoolId]);
    await db.query("update public.calendar_weeks set removed_at = now() where school_id = $1 and removed_at is null", [schoolId]);
  });

  it("keeps the exam week for its Class when the school has renamed the Class and the student list is set aside", async () => {
    const exams = await reading("calendar", calendarProposal({ ...PLANNER, days: PLANNER.days.slice(0, 1) }, SESSION, classes));
    await setAside(students);
    await db.query("update public.class_levels set name = 'Senior 8' where school_id = $1 and name = 'Class VIII'", [schoolId]);
    const out = applied(await goAheadAndApply());
    expect(await onCalendar()).toEqual(["exam Half-yearly exams 2026-09-14 2026-09-25 Senior 8"]);
    expect(out.changes).toContain("Added to the calendar: Half-yearly exams, 14 September to 25 September 2026, for Senior 8");
    await putBack();
    await setAside(exams);
  });

  it("leaves the pass mark the school chose after the plan set another, when the plan is put back and when it is applied again", async () => {
    await db.query("update public.school_settings set value = '33' where school_id = $1", [schoolId]);
    applied(await goAheadAndApply());
    expect(await passMark()).toEqual([40]);
    await db.query("update public.school_settings set value = '35' where school_id = $1", [schoolId]);
    expect((await putBack()).leftAsItIs).toContainEqual({ summary: `Set pass_mark_percent to 40 (it was 33): ${PASS_LINE}`, why: APPLY_DB_WORDS.changedSince });
    expect(await passMark()).toEqual([35]);
    const again = applied(await goAheadAndApply());
    expect(await passMark()).toEqual([35]);
    expect(again.notes).toContain(SETTINGS_WORDS.changed("pass_mark_percent", 35));
    await putBack();
  });

  it("sets the plan's other setting again, and a pass mark the plan has changed, where the school moved away from 40 percent only", async () => {
    // From the test before: the school chose 35 percent in place of the plan's 40.
    const late = "Late work moves up after 3 school days.";
    await db.query(
      `insert into public.case_findings (case_id, school_id, source_id, page, kind, read_kind, sentence, read_sentence, words, outcome, place)
       select case_id, school_id, source_id, 2, 'written_policy', 'written_policy', $2, $2, 'as written', 'fits', 'setting.late_work_step_days' from public.case_findings where case_id = $1 limit 1`,
      [caseId, late],
    );
    const lateDays = async () => (await db.query("select value from public.school_settings where school_id = $1 and key = 'late_work_step_days'", [schoolId])).rows.map((r) => r.value);
    const settings = [...PASS, { line: late, setting: "late_work_step_days", value: 3 }];
    const out = applied(await goAheadAndApply({ settings }));
    expect(await passMark()).toEqual([35]);
    expect(await lateDays()).toEqual([3]);
    expect(out.notes).toContain(SETTINGS_WORDS.changed("pass_mark_percent", 35));
    await putBack();
    expect(await lateDays()).toEqual([]);
    applied(await goAheadAndApply({ settings: [{ ...PASS[0], value: 45 }, settings[1]] }));
    expect(await passMark()).toEqual([45]);
    expect(await lateDays()).toEqual([3]);
  });
});
