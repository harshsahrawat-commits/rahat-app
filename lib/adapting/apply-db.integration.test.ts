// Applying the week-two plan to a real school, and putting it back (A12,
// part 2; ./apply-db.ts): the mini school made by school:create and loaded
// by school:import, a case with a plan carrying the heads' go-ahead, then
// the batch, the count, the refusals and put back, through the tables' own
// rules. Runs on a database of its own on the RLS suite's disposable server,
// with the real migrations replayed.
//
// Self-skips when RLS_TEST_DATABASE_URL is unset, so `npm test` stays green
// with no database; `npm run test:rls` and the CI job set it.

import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { planBody, planNow } from "@/app/team/[school]/plan/plan-view";
import { dayInWords } from "@/lib/school/dates";
import { testLimit } from "@/lib/test-time";
import { createSchool, parseCreateArgs } from "@/scripts/school-import/school-create.mjs";
import { importPackage } from "@/scripts/school-import/school-import.mjs";
import { freshDatabase } from "@/scripts/school-import/test-database";
import { APPLY_WORDS } from "./apply";
import { whoForFromRows } from "@/lib/rulebook/view";
import { APPLY_DB_WORDS, applyPlan, putBackPlan, readSchoolCase, sameAsApplied } from "./apply-db";
import { whoForOf } from "./who-for";

const BASE = process.env.RLS_TEST_DATABASE_URL;
const dbDescribe = BASE ? describe : describe.skip;
const MINI = "scripts/school-import/mini-school";
const SLUG = "mini-school";
const TODAY = "2026-11-28";
const FINANCE = ["Kiran Das Mini"];

dbDescribe("applying the week-two plan to a school, and putting it back", () => {
  let db: pg.Client;
  let schoolId: string;
  let caseId: string;
  let officeKind: string;

  const one = async (sql: string, values: unknown[] = []) => (await db.query(sql, values)).rows[0]!;
  const financeMembers = async () =>
    (
      await db.query(
        "select st.full_name from public.department_members m join public.departments d on d.id = m.department_id join public.staff st on st.id = m.staff_id where d.school_id = $1 and d.built_in_key = 'finance' order by 1",
        [schoolId],
      )
    ).rows.map((r) => r.full_name as string);
  const financeOn = async () => (await one("select is_on from public.departments where school_id = $1 and built_in_key = 'finance'", [schoolId])).is_on as boolean;
  /** Between tests: Finance off, its work with the Office, nobody in it and no department sending it work, as the school started. */
  const financeOffAndEmpty = async () => {
    await db.query("update public.departments set work_goes_to = null where school_id = $1 and built_in_key = 'hr'", [schoolId]);
    await db.query(
      "update public.departments set is_on = false, work_goes_to = (select id from public.departments where school_id = $1 and built_in_key = 'office') where school_id = $1 and built_in_key = 'finance' and is_on",
      [schoolId],
    );
    await db.query("delete from public.department_members m using public.departments d where d.id = m.department_id and d.school_id = $1 and d.built_in_key = 'finance'", [schoolId]);
  };

  /** A new version of the plan made from the case as it stands, checked and carrying the heads' go-ahead. */
  const versionWithGoAhead = async (finance: string[]): Promise<string> => {
    await db.query("update public.case_plans set go_ahead_at = null, go_ahead_from = null where case_id = $1 and go_ahead_at is not null", [caseId]);
    const read = await readSchoolCase(db, SLUG);
    if ("why" in read) throw new Error(read.why);
    const body = planBody(planNow(read.c, TODAY, { finance, access: ["Kiran Das Mini in Finance will be able to see every payslip"] }));
    expect(body.ready).toBe(true);
    const n = (await one("select coalesce(max(version_no), 0) + 1 as n from public.case_plans where case_id = $1", [caseId])).n as number;
    const plan = (await one("insert into public.case_plans (case_id, school_id, version_no, body) values ($1, $2, $3, $4) returning id", [caseId, schoolId, n, JSON.stringify(body)]))
      .id as string;
    await db.query("update public.case_plans set checked_at = now() where id = $1", [plan]);
    await db.query("update public.case_plans set go_ahead_at = now(), go_ahead_from = 'Mrs Kapoor, the principal' where id = $1", [plan]);
    return plan;
  };

  beforeAll(async () => {
    const url = await freshDatabase(BASE as string, "rahat_plan_apply_test");
    db = new pg.Client({ connectionString: url });
    await db.connect();
    schoolId = (await createSchool(db, parseCreateArgs(["--package", MINI, "--admin-email", "admin@mini-school.test"]))).schoolId;
    await importPackage(db, MINI, { upTo: "2026-11-27" });
    // The mini school keeps Kiran in the Office, and nobody is in the Office and Finance at once (Harsh, 26 December
    // 2026; 20261226140000), so their place there ends before anything puts them in Finance. The first admin stays in it.
    await db.query(
      `update public.department_members m set valid_to = '2026-10-31' from public.departments d, public.staff st
        where d.id = m.department_id and d.school_id = $1 and d.built_in_key = 'office' and st.id = m.staff_id and st.full_name = 'Kiran Das Mini'`,
      [schoolId],
    );

    // The case: the staff handbook, one line that fits a place in Rahat and one procedure Rahat wrote down.
    caseId = (await one("insert into public.onboarding_cases (school_id) values ($1) returning id", [schoolId])).id as string;
    const own = [caseId, schoolId];
    const handbook = (await one("insert into public.case_sources (case_id, school_id, kind, via, title) values ($1, $2, 'document', 'document', 'Staff handbook') returning id", own))
      .id as string;
    const finding = (sentence: string, outcome: string, place: string | null, forKind: string | null = null) =>
      db.query(
        `insert into public.case_findings (case_id, school_id, source_id, page, kind, read_kind, sentence, read_sentence, words, outcome, place, for_kind)
         values ($1, $2, $3, 1, 'written_policy', 'written_policy', $4, $4, 'as written', $5, $6, $7)`,
        [...own, handbook, sentence, outcome, place, forKind],
      );
    await finding("Mrs Rao is the exam in-charge.", "fits", "responsibilities");
    // The team marked this one for the office (audit F-045).
    officeKind = (await one("select id from public.staff_kinds where school_id = $1 and built_in_key = 'office'", [schoolId])).id as string;
    await finding("Payslips are checked by the principal before they go out.", "written_down", null, officeKind);
  }, testLimit(180_000));

  afterAll(async () => {
    await db?.end();
  });

  it("writes the rulebook and Finance as one batch, records each change, and counts the school", async () => {
    const plan = await versionWithGoAhead(FINANCE);
    const finance = await one("select id from public.departments where school_id = $1 and built_in_key = 'finance'", [schoolId]);
    expect((await one("select is_on from public.departments where id = $1", [finance.id])).is_on).toBe(false);

    const out = await applyPlan(db, SLUG, TODAY);
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.changes).toEqual([
      "Added to the rulebook: Mrs Rao is the exam in-charge.",
      "Added to the rulebook: Payslips are checked by the principal before they go out.",
      "Put Kiran Das Mini in Finance",
      "Switched Finance on",
    ]);

    const rules = await db.query("select place, words, applied_words, removed_at from public.school_rulebook where school_id = $1 order by words", [schoolId]);
    expect(rules.rows).toEqual([
      { place: "responsibilities", words: "Mrs Rao is the exam in-charge.", applied_words: "Mrs Rao is the exam in-charge.", removed_at: null },
      { place: "procedure", words: "Payslips are checked by the principal before they go out.", applied_words: "Payslips are checked by the principal before they go out.", removed_at: null },
    ]);
    // Staff read each heading's lines in the order the heads agreed them in the plan (School rules sorts by added_at),
    // so each line applied gets its own moment, in the plan's order, though one transaction writes them all.
    const order = await db.query("select words, added_at from public.school_rulebook where school_id = $1 order by added_at, id", [schoolId]);
    expect(order.rows.map((r) => r.words)).toEqual(["Mrs Rao is the exam in-charge.", "Payslips are checked by the principal before they go out."]);
    expect((await one("select count(distinct added_at)::int as n from public.school_rulebook where school_id = $1", [schoolId])).n).toBe(2);
    // The payslips rule goes in for the office, as the plan the heads read said ("For: Office."); the exam rule for everyone.
    const forWhom = await db.query("select words, for_kind, for_code from public.school_rulebook where school_id = $1 order by words", [schoolId]);
    expect(forWhom.rows).toEqual([
      { words: "Mrs Rao is the exam in-charge.", for_kind: null, for_code: null },
      { words: "Payslips are checked by the principal before they go out.", for_kind: officeKind, for_code: null },
    ]);
    const saved = (await one("select body from public.case_plans where id = $1", [plan])).body as { plan: { procedures: { text: string; forWho?: string }[] } };
    expect(saved.plan.procedures).toEqual([{ text: "Payslips are checked by the principal before they go out.", whoSays: null, forWho: expect.any(String) }]);
    expect((await one("select is_on from public.departments where id = $1", [finance.id])).is_on).toBe(true);
    const members = await db.query(
      "select st.full_name, m.valid_from::text from public.department_members m join public.staff st on st.id = m.staff_id where m.department_id = $1",
      [finance.id],
    );
    expect(members.rows).toEqual([{ full_name: "Kiran Das Mini", valid_from: TODAY }]);

    // The record: the version applied, each change in order with the row before and after, and the count kept on it.
    const app = await one("select plan_id, counted, put_back_at from public.case_applications where id = $1", [out.applicationId]);
    expect(app).toMatchObject({ plan_id: plan, put_back_at: null });
    expect(app.counted).toEqual(JSON.parse(JSON.stringify(out.counted)));
    const changes = await db.query(
      "select position, table_name, summary, before is null as added, after ->> 'id' = row_key ->> 'id' as keyed, put_back from public.case_applied_changes where application_id = $1 order by position",
      [out.applicationId],
    );
    expect(changes.rows.map((r) => [r.position, r.table_name, r.added, r.keyed, r.put_back])).toEqual([
      [1, "school_rulebook", true, true, null],
      [2, "school_rulebook", true, true, null],
      [3, "department_members", true, true, null],
      [4, "departments", false, true, null],
    ]);

    // The school's lists were not read, so the count measures only Rahat's own checks: Finance has nobody who can sign in yet.
    expect(out.counted.finance).toEqual({ on: true, canSignIn: [] });
    expect(out.counted.lines).toContain("Nobody in Finance can sign in yet.");
    expect(out.counted.matches).toBe(false);
    expect(out.counted.sections.inList).toBeNull();
    expect(out.counted.sections.inRahat).toBe(2);
  });

  it("applies nothing while a plan stands applied, and keeps the go-ahead it stands on", async () => {
    expect(await applyPlan(db, SLUG, TODAY)).toEqual({ ok: false, why: APPLY_WORDS.applied(1) });
    await expect(db.query("update public.case_plans set go_ahead_at = null, go_ahead_from = null where case_id = $1", [caseId])).rejects.toMatchObject({
      hint: "case_plan_applied",
    });
  });

  it("puts the plan back as one step, leaving a line the admin corrected since as it is", async () => {
    await db.query("update public.school_rulebook set words = 'Mrs Rao is the exam in-charge for Classes 4 and 5.' where school_id = $1 and place = 'responsibilities'", [schoolId]);

    const out = await putBackPlan(db, SLUG);
    expect(out).toMatchObject({
      ok: true,
      putBack: ["Switched Finance on", "Put Kiran Das Mini in Finance", "Added to the rulebook: Payslips are checked by the principal before they go out."],
      leftAsItIs: [{ summary: "Added to the rulebook: Mrs Rao is the exam in-charge.", why: APPLY_DB_WORDS.changedSince }],
    });

    const finance = await one(
      "select d.is_on, d.work_goes_to = o.id as to_office from public.departments d join public.departments o on o.school_id = d.school_id and o.built_in_key = 'office' where d.school_id = $1 and d.built_in_key = 'finance'",
      [schoolId],
    );
    expect(finance).toEqual({ is_on: false, to_office: true });
    expect(await financeMembers()).toEqual([]);
    const rules = await db.query("select place, removed_at is not null as out from public.school_rulebook where school_id = $1 order by place", [schoolId]);
    expect(rules.rows).toEqual([
      { place: "procedure", out: true },
      { place: "responsibilities", out: false },
    ]);
    const marks = await db.query("select position, put_back from public.case_applied_changes c join public.case_applications a on a.id = c.application_id where a.case_id = $1 order by position", [caseId]);
    expect(marks.rows.map((r) => r.put_back)).toEqual(["changed_since", "put_back", "put_back", "put_back"]);
    expect((await one("select put_back_at is not null as back from public.case_applications where case_id = $1", [caseId])).back).toBe(true);

    expect(await putBackPlan(db, SLUG)).toEqual({ ok: false, why: APPLY_DB_WORDS.nothingApplied });
  });

  it("counts a rulebook line saved before lines said who they are for as untouched while nobody has marked it, and as changed once the admin marks it for the office", async () => {
    const row = (await one("select to_jsonb(r.*) as row from public.school_rulebook r where r.school_id = $1 and r.for_kind is null and r.for_code is null order by r.place limit 1", [schoolId])).row as Record<string, unknown>;
    expect(row).toMatchObject({ for_kind: null, for_code: null });
    // As applying saved it before 20261209180000: the same line, without the two columns.
    const savedBefore = Object.fromEntries(Object.entries(row).filter(([k]) => k !== "for_kind" && k !== "for_code"));
    expect(await sameAsApplied(db, row, savedBefore)).toBe(true);
    expect(await sameAsApplied(db, row, row)).toBe(true);
    // Marked for the office since: a change, so putting the plan back leaves it.
    const office = (await one("select id from public.staff_kinds where school_id = $1 and built_in_key = 'office'", [schoolId])).id as string;
    expect(await sameAsApplied(db, { ...row, for_kind: office }, savedBefore)).toBe(false);
    // Its words corrected: a change, as before.
    expect(await sameAsApplied(db, { ...row, words: "Something else." }, savedBefore)).toBe(false);
  });

  it("applies again once put back, with Finance's sign-in counted and the corrected line not added twice", async () => {
    const user = randomUUID();
    await db.query("insert into auth.users (id, email) values ($1, 'kiran@mini-school.test')", [user]);
    await db.query("update public.staff set user_id = $2 where school_id = $1 and full_name = 'Kiran Das Mini'", [schoolId, user]);

    const out = await applyPlan(db, SLUG, TODAY);
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.changes).toEqual(["Added to the rulebook: Payslips are checked by the principal before they go out.", "Put Kiran Das Mini in Finance", "Switched Finance on"]);
    expect(out.counted.finance).toEqual({ on: true, canSignIn: ["Kiran Das Mini"] });
    expect(out.counted.lines).not.toContain("Nobody in Finance can sign in yet.");
    // The corrected line stands from the first time, as the admin has it; the batch adds only the procedure again.
    const standing = await db.query("select words from public.school_rulebook where school_id = $1 and removed_at is null order by words", [schoolId]);
    expect(standing.rows.map((r) => r.words)).toEqual(["Mrs Rao is the exam in-charge for Classes 4 and 5.", "Payslips are checked by the principal before they go out."]);
  });

  it("keeps Finance on with its person when the admin changed Finance since, so it is never on with nobody", async () => {
    await db.query("update public.departments set purpose = 'Fees and salaries' where school_id = $1 and built_in_key = 'finance'", [schoolId]);
    const out = await putBackPlan(db, SLUG);
    expect(out).toMatchObject({
      ok: true,
      putBack: ["Added to the rulebook: Payslips are checked by the principal before they go out."],
      leftAsItIs: [
        { summary: "Switched Finance on", why: APPLY_DB_WORDS.changedSince },
        { summary: "Put Kiran Das Mini in Finance", why: APPLY_DB_WORDS.wouldBeEmpty },
      ],
    });
    expect(await financeOn()).toBe(true);
    expect(await financeMembers()).toEqual(["Kiran Das Mini"]);
  });

  it("keeps Finance on when a member it put in holds one of its jobs since, with no department sending work there", async () => {
    await financeOffAndEmpty();
    expect((await applyPlan(db, SLUG, TODAY)).ok).toBe(true);
    await db.query(
      `insert into public.department_member_jobs (school_id, member_id, job_id)
       select m.school_id, m.id, j.id from public.department_members m join public.department_jobs j on j.department_id = m.department_id and j.built_in_key = 'payslips'
        join public.departments d on d.id = m.department_id where d.school_id = $1 and d.built_in_key = 'finance'`,
      [schoolId],
    );
    const out = await putBackPlan(db, SLUG);
    expect(out).toMatchObject({
      ok: true,
      putBack: ["Added to the rulebook: Payslips are checked by the principal before they go out."],
      leftAsItIs: [
        { summary: "Switched Finance on", why: APPLY_DB_WORDS.holdsJob },
        { summary: "Put Kiran Das Mini in Finance", why: APPLY_DB_WORDS.holdsJob },
      ],
    });
    expect(await financeOn()).toBe(true);
    expect(await financeMembers()).toEqual(["Kiran Das Mini"]);
    // Neither row changed since, so neither is marked "changed since" (#1116 keeps their why).
    const marks = await db.query("select summary, put_back from public.case_applied_changes where application_id = $1 order by position", [out.ok ? out.applicationId : null]);
    expect(marks.rows.map((r) => r.put_back)).toEqual(["put_back", null, null]);
  });

  it("switches Finance off again when its only job was held from before the plan was applied", async () => {
    await financeOffAndEmpty();
    // Switching Finance off keeps its members and their jobs: Kiran is in it from earlier, with Payslips.
    const placed = await one(
      `insert into public.department_members (school_id, department_id, staff_id, valid_from)
         select $1, d.id, st.id, '2026-11-01' from public.departments d, public.staff st
          where d.school_id = $1 and d.built_in_key = 'finance' and st.school_id = $1 and st.full_name = 'Kiran Das Mini'
       returning id`,
      [schoolId],
    );
    await db.query(
      `insert into public.department_member_jobs (school_id, member_id, job_id)
       select m.school_id, m.id, j.id from public.department_members m join public.department_jobs j on j.department_id = m.department_id and j.built_in_key = 'payslips'
        where m.id = $1`,
      [placed.id],
    );
    const applied = await applyPlan(db, SLUG, TODAY);
    expect(applied).toMatchObject({ ok: true, changes: ["Added to the rulebook: Payslips are checked by the principal before they go out.", "Switched Finance on"] });
    const out = await putBackPlan(db, SLUG);
    expect(out).toMatchObject({ ok: true, putBack: ["Switched Finance on", "Added to the rulebook: Payslips are checked by the principal before they go out."], leftAsItIs: [] });
    expect(await financeOn()).toBe(false);
    await db.query("delete from public.department_members where id = $1", [placed.id]);
  });

  it("leaves Finance as it is when a member holds one of its jobs since, or another department sends its work there", async () => {
    await financeOffAndEmpty();
    expect((await applyPlan(db, SLUG, TODAY)).ok).toBe(true);
    await db.query(
      `insert into public.department_member_jobs (school_id, member_id, job_id)
       select m.school_id, m.id, j.id from public.department_members m join public.department_jobs j on j.department_id = m.department_id and j.built_in_key = 'payslips'
        join public.departments d on d.id = m.department_id where d.school_id = $1 and d.built_in_key = 'finance'`,
      [schoolId],
    );
    await db.query(
      "update public.departments set work_goes_to = (select id from public.departments where school_id = $1 and built_in_key = 'finance') where school_id = $1 and built_in_key = 'hr'",
      [schoolId],
    );
    const out = await putBackPlan(db, SLUG);
    expect(out).toMatchObject({
      ok: true,
      putBack: ["Added to the rulebook: Payslips are checked by the principal before they go out."],
      leftAsItIs: [
        { summary: "Switched Finance on", why: APPLY_DB_WORDS.takesWork("HR") },
        { summary: "Put Kiran Das Mini in Finance", why: APPLY_DB_WORDS.holdsJob },
      ],
    });
    expect(await financeOn()).toBe(true);
    expect(await financeMembers()).toEqual(["Kiran Das Mini"]);
  });

  it("writes nothing when the plan names someone for Finance the school does not have today, who leaves it empty, is a teacher, the admin or in the Office, or two people could be meant", async () => {
    await financeOffAndEmpty();
    const before = (await one("select count(*)::int as n from public.case_applications where case_id = $1", [caseId])).n;
    const rules = (await one("select count(*)::int as n from public.school_rulebook where school_id = $1", [schoolId])).n;

    await versionWithGoAhead(["Nobody Of That Name"]);
    expect(await applyPlan(db, SLUG, TODAY)).toEqual({ ok: false, why: APPLY_DB_WORDS.financeName("Nobody Of That Name") });

    await versionWithGoAhead(FINANCE);
    await db.query("update public.staff set joined_on = '2026-12-01' where school_id = $1 and full_name = 'Kiran Das Mini'", [schoolId]);
    expect(await applyPlan(db, SLUG, TODAY)).toEqual({ ok: false, why: APPLY_DB_WORDS.financeName("Kiran Das Mini") });
    await db.query("update public.staff set joined_on = '2018-06-01', left_on = '2099-12-15' where school_id = $1 and full_name = 'Kiran Das Mini'", [schoolId]);
    expect(await applyPlan(db, SLUG, TODAY)).toEqual({ ok: false, why: APPLY_DB_WORDS.financeEmpty("2099-12-16") });
    await db.query("update public.staff set left_on = null where school_id = $1 and full_name = 'Kiran Das Mini'", [schoolId]);
    // A place in Finance that ends on a set day, or starts later, is named, not taken as Kiran staying.
    for (const [from, to] of [[TODAY, "2099-01-31"], ["2099-02-01", null]] as const) {
      const placed = await one(
        `insert into public.department_members (school_id, department_id, staff_id, valid_from, valid_to)
           select $1, d.id, st.id, $2, $3 from public.departments d, public.staff st
            where d.school_id = $1 and d.built_in_key = 'finance' and st.school_id = $1 and st.full_name = 'Kiran Das Mini'
         returning id`,
        [schoolId, from, to],
      );
      expect(await applyPlan(db, SLUG, TODAY)).toEqual({ ok: false, why: APPLY_DB_WORDS.financeDated("Kiran Das Mini") });
      await db.query("delete from public.department_members where id = $1", [placed.id]);
    }

    // A teacher is never in Finance, nor is the admin, nor someone in the Office that day (Harsh, 26 December 2026).
    for (const kind of ["teacher", "admin"] as const) {
      const person = await one(
        "update public.staff set joined_on = '2018-06-01' where id = (select id from public.staff where school_id = $1 and role = $2 and left_on is null order by full_name limit 1) returning full_name",
        [schoolId, kind],
      );
      await versionWithGoAhead([person.full_name as string]);
      expect(await applyPlan(db, SLUG, TODAY)).toEqual({ ok: false, why: APPLY_DB_WORDS.financeKind(person.full_name as string, kind) });
    }
    await versionWithGoAhead(FINANCE);
    const officePlace = (to: string | null) =>
      db.query(
        `update public.department_members m set valid_to = $2 from public.departments d, public.staff st
          where d.id = m.department_id and d.school_id = $1 and d.built_in_key = 'office' and st.id = m.staff_id and st.full_name = 'Kiran Das Mini'`,
        [schoolId, to],
      );
    await officePlace(null);
    const other = await applyPlan(db, SLUG, TODAY);
    expect(other).toEqual({ ok: false, why: APPLY_DB_WORDS.financeOther("Kiran Das Mini", "Office", "office") });
    expect(other).toMatchObject({ why: "Kiran Das Mini is in the Office, and nobody is in the Office and Finance at the same time. End that place in School set-up, or name someone else in a new version of the plan." });
    // Up to a last day set already, there is nothing to end: the plan is applied from the day after it.
    const until = (await one("select ((now() at time zone 'Asia/Kolkata')::date + 20)::text as d", [])).d as string;
    await officePlace(until);
    expect(await applyPlan(db, SLUG, TODAY)).toEqual({
      ok: false,
      why: `Kiran Das Mini has a place in the Office up to ${dayInWords(until)}, and nobody is in the Office and Finance at the same time. Apply the plan from the day after it, or name someone else in a new version of the plan.`,
    });
    await officePlace(null);
    // A place there that has not begun can only be removed, since its last day can't be before its first.
    const from = (day: string) =>
      db.query(
        `update public.department_members m set valid_from = $2 from public.departments d, public.staff st
          where d.id = m.department_id and d.school_id = $1 and d.built_in_key = 'office' and st.id = m.staff_id and st.full_name = 'Kiran Das Mini'`,
        [schoolId, day],
      );
    const began = (
      await one(
        `select m.valid_from::text as d from public.department_members m join public.departments d on d.id = m.department_id join public.staff st on st.id = m.staff_id
          where d.school_id = $1 and d.built_in_key = 'office' and st.full_name = 'Kiran Das Mini'`,
        [schoolId],
      )
    ).d as string;
    const next = (await one("select ((now() at time zone 'Asia/Kolkata')::date + 30)::text as d", [])).d as string;
    await from(next);
    expect(await applyPlan(db, SLUG, TODAY)).toEqual({
      ok: false,
      why: `Kiran Das Mini is to be in the Office from ${dayInWords(next)}, and nobody is in the Office and Finance at the same time. Remove that place in School set-up, or name someone else in a new version of the plan.`,
    });
    await from(began);
    await officePlace("2026-10-31");

    await db.query("insert into public.staff (school_id, role, full_name) values ($1, 'teacher', 'Kiran Das Mini')", [schoolId]);
    expect(await applyPlan(db, SLUG, TODAY)).toEqual({ ok: false, why: APPLY_DB_WORDS.financeTwice("Kiran Das Mini") });

    expect((await one("select count(*)::int as n from public.case_applications where case_id = $1", [caseId])).n).toBe(before);
    expect((await one("select count(*)::int as n from public.school_rulebook where school_id = $1", [schoolId])).n).toBe(rules);
    expect(await financeMembers()).toEqual([]);
  });
  it("offers the admin on School rules the same people a rule can be for as the plan's own list: the school's own word for a responsibility, nothing it stopped using, no retired kind", async () => {
    // The school calls the Class teacher by its own word, stopped using Examination in-charge, and retired a kind of account
    // of its own (not Driver, a kind of Rahat's own since 20261223130000; Harsh, 22 December 2026).
    await db.query("insert into public.vocab (school_id, domain, code, label, sort_order) values ($1, 'responsibility', 'class_teacher', 'Form tutor', 0)", [schoolId]);
    await db.query("update public.vocab set archived_at = now() where school_id = $1 and domain = 'responsibility' and code = 'examination_in_charge'", [schoolId]);
    const retired = (await one("insert into public.staff_kinds (school_id, name, status) values ($1, 'Tailor', 'retired') returning id", [schoolId])).id as string;
    try {
      const kinds = (await db.query("select id, name, status from public.staff_kinds where school_id = $1", [schoolId])).rows;
      const vocab = (
        await db.query("select code, label, sort_order, archived_at, school_id from public.vocab where domain = 'responsibility' and (school_id is null or school_id = $1)", [schoolId])
      ).rows;
      const database = whoForOf((await one("select public.school_who_for($1) as w", [schoolId])).w);
      const page = whoForFromRows(kinds, vocab, schoolId);
      expect(page).toEqual(database);
      expect(page.responsibilities.find((r) => r.code === "class_teacher")?.name).toBe("Form tutor");
      expect(page.responsibilities.map((r) => r.code)).not.toContain("examination_in_charge");
      expect(page.responsibilities.length).toBeGreaterThan(5);
      expect(page.kinds.map((k) => k.id)).not.toContain(retired);
    } finally {
      await db.query("delete from public.vocab where school_id = $1 and domain = 'responsibility' and code = 'class_teacher'", [schoolId]);
      await db.query("update public.vocab set archived_at = null where school_id = $1 and domain = 'responsibility' and code = 'examination_in_charge'", [schoolId]);
      await db.query("delete from public.staff_kinds where id = $1", [retired]);
    }
  });
});
