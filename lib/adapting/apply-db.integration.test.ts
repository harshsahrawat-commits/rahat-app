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
import { ruleIsOut } from "@/lib/agent/skills-read";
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

  it("writes nothing when the plan names someone for Finance the school does not have today, who leaves it empty, or two people could be meant", async () => {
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

  describe("a procedure with steps becomes a school skill (Harsh, 28 November 2026)", () => {
    const LATE_BUS = "Added the school skill: Late bus";
    const CASH = "Added the school skill: Cash counting";
    const LATE_RULE = "Added to the rulebook: A late bus is told to the parents.";
    const CASH_RULE = "Added to the rulebook: Cash is counted every evening.";
    const STEPS = "Ring the driver\nIf the bus is more than 15 minutes late: ring each parent";
    const users = { admin: "", sharma: randomUUID(), das: randomUUID(), dev: randomUUID() };

    /** Runs one statement as someone signed in, under the rules of the tables. */
    const as = async (userId: string, sql: string, values: unknown[] = []) => {
      await db.query("begin");
      await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: userId, role: "authenticated" })]);
      await db.query("set local role authenticated");
      try {
        return (await db.query(sql, values)).rows;
      } finally {
        await db.query("commit");
      }
    };
    /** The school skills in use a person's sign-in reads, with the steps in use. */
    const inUseFor = async (userId: string) =>
      (
        await as(
          userId,
          "select s.name, v.steps from public.rahat_skills s join public.rahat_skill_versions v on v.skill_id = s.id and v.n = s.current_version where s.school_id = $1 and s.scope = 'school' and s.status = 'active' order by s.name",
          [schoolId],
        )
      ).map((r) => [r.name, r.steps]);
    /** The same for the admin, with whether the skill's rule is taken out, worked out as Your skills does (ruleIsOut). */
    const adminFinds = async () =>
      (
        await as(
          users.admin,
          "select s.name, s.rulebook_id, (select jsonb_build_object('removed_at', r.removed_at) from public.school_rulebook r where r.id = s.rulebook_id) as school_rulebook from public.rahat_skills s where s.school_id = $1 and s.scope = 'school' and s.status = 'active' order by s.name",
          [schoolId],
        )
      ).map((r) => [r.name, ruleIsOut(r as Parameters<typeof ruleIsOut>[0]) ? "rule out" : "in use"]);
    const skill = (name: string) => one("select id, status, rulebook_id from public.rahat_skills where school_id = $1 and name = $2 order by created_at desc limit 1", [schoolId, name]);
    const ruleOf = async (name: string) => {
      const s = await skill(name);
      return one("select words, removed_at is not null as out from public.school_rulebook where id = $1", [s.rulebook_id]);
    };
    const procedure = (sentence: string, name: string, steps: string, forKind: string | null = null) =>
      db.query(
        `insert into public.case_findings (case_id, school_id, source_id, page, kind, read_kind, sentence, read_sentence, words, outcome, for_kind, procedure_name, procedure_steps)
         select case_id, school_id, id, 2, 'written_policy', 'written_policy', $2, $2, 'as written', 'written_down', $3, $4, $5 from public.case_sources where case_id = $1 and title = 'Staff handbook'`,
        [caseId, sentence, forKind, name, steps],
      );
    const applied = async () => {
      const out = await applyPlan(db, SLUG, TODAY);
      if (!out.ok) throw new Error(out.why);
      return out;
    };
    const back = async () => {
      const out = await putBackPlan(db, SLUG);
      if (!out.ok) throw new Error(out.why);
      return out;
    };

    beforeAll(async () => {
      await financeOffAndEmpty();
      await db.query("delete from public.staff where school_id = $1 and full_name = 'Kiran Das Mini' and role = 'teacher'", [schoolId]);
      users.admin = (await one("select user_id from public.staff where school_id = $1 and role = 'admin'", [schoolId])).user_id as string;
      for (const [user, role, name] of [
        [users.sharma, "teacher", "Mrs Sharma"],
        [users.das, "office", "Mrs Das"],
        [users.dev, "teacher", "Mr Dev"],
      ] as const) {
        await db.query("insert into auth.users (id, email) values ($1, $2)", [user, `${user}@mini-school.test`]);
        await db.query("insert into public.staff (school_id, role, full_name, user_id) values ($1, $2, $3, $4)", [schoolId, role, name, user]);
      }
      await procedure("A late bus is told to the parents.", "Late bus", STEPS);
      await procedure("Cash is counted every evening.", "Cash counting", "Count the cash with a second person\nLock the cash box", officeKind);
      await versionWithGoAhead(FINANCE);
    }, testLimit(60_000));

    it("gives Mrs Sharma (teacher) Late bus with its steps, and Cash counting, which is for the office, to Mrs Das (office) and the admin only", async () => {
      const out = await applied();
      expect(out.changes.filter((c) => [LATE_BUS, CASH, LATE_RULE, CASH_RULE].includes(c))).toEqual([LATE_RULE, LATE_BUS, CASH_RULE, CASH]);
      const late = ["Late bus", STEPS];
      const cash = ["Cash counting", "Count the cash with a second person\nLock the cash box"];
      expect(await inUseFor(users.sharma)).toEqual([late]);
      expect(await inUseFor(users.dev)).toEqual([late]);
      expect(await inUseFor(users.das)).toEqual([cash, late]);
      expect(await inUseFor(users.admin)).toEqual([cash, late]);
      expect(await ruleOf("Late bus")).toEqual({ words: "A late bus is told to the parents.", out: false });
      expect(await one("select origin, decided_by, decided_at is not null as decided, proposed_by, side from public.rahat_skills where school_id = $1 and name = 'Late bus'", [schoolId])).toEqual({
        origin: "onboarding",
        decided_by: null,
        decided: true,
        proposed_by: null,
        side: "staff",
      });
    });

    it("stops a skill when the plan is put back, but leaves Late bus, whose steps the admin changed, and the rule it was made from", async () => {
      await as(users.admin, "select public.rahat_skill_new_version($1, $2)", [(await skill("Late bus")).id, `${STEPS}\nTell the front desk`]);
      const out = await back();
      expect(out.putBack).toEqual(expect.arrayContaining([CASH, CASH_RULE]));
      expect(out.leftAsItIs).toEqual(
        expect.arrayContaining([
          { summary: LATE_BUS, why: APPLY_DB_WORDS.changedSince },
          { summary: LATE_RULE, why: APPLY_DB_WORDS.skillInUse },
        ]),
      );
      expect((await skill("Cash counting")).status).toBe("stopped");
      expect(await ruleOf("Cash counting")).toMatchObject({ out: true });
      expect(await inUseFor(users.sharma)).toEqual([["Late bus", `${STEPS}\nTell the front desk`]]);
      expect(await inUseFor(users.das)).toEqual([["Late bus", `${STEPS}\nTell the front desk`]]);
    });

    it("adds no skill twice when the plan is applied again: Late bus stays as the admin has it, Cash counting comes back", async () => {
      const out = await applied();
      expect(out.changes).not.toContain(LATE_BUS);
      expect(out.changes).not.toContain(LATE_RULE);
      expect(out.changes).toEqual(expect.arrayContaining([CASH_RULE, CASH]));
      expect(out.notes).toContain(APPLY_DB_WORDS.skillStays("Late bus"));
      expect(await inUseFor(users.das)).toEqual([
        ["Cash counting", "Count the cash with a second person\nLock the cash box"],
        ["Late bus", `${STEPS}\nTell the front desk`],
      ]);
      expect((await one("select count(*)::int as n from public.rahat_skills where school_id = $1 and status = 'active'", [schoolId])).n).toBe(2);
    });

    it("does not bring back a skill the admin stopped", async () => {
      await as(users.admin, "select public.rahat_stop_skill($1)", [(await skill("Cash counting")).id]);
      const out = await back();
      expect(out.leftAsItIs).toContainEqual({ summary: CASH, why: APPLY_DB_WORDS.changedSince });
      expect(out.putBack).toContain(CASH_RULE);
      const again = await applied();
      expect(again.changes).toContain(CASH_RULE);
      expect(again.changes).not.toContain(CASH);
      expect(again.notes).toContain(APPLY_DB_WORDS.skillStopped("Cash counting"));
      expect((await skill("Cash counting")).status).toBe("stopped");
      await back();
    });

    it("gives Late bus back to its rule when the admin changed its steps, took its rule out, and the plan is applied again", async () => {
      const old = (await skill("Late bus")).rulebook_id;
      expect(await adminFinds()).toEqual([["Late bus", "in use"]]);
      await db.query("update public.school_rulebook set removed_at = now() where id = $1", [old]);
      expect(await inUseFor(users.sharma)).toEqual([]);
      // The admin still finds it, to stop it, and Your skills tells her that nobody uses it for now.
      expect(await adminFinds()).toEqual([["Late bus", "rule out"]]);
      // Rahat's server can still tell that it only waits for its rule (readSkillsWaiting), so a task on it is not ended.
      await db.query("begin");
      await db.query("set local role service_role");
      const waits = await db.query("select name from public.rahat_skills where school_id = $1 and scope = 'school' and status = 'active' and rulebook_id is not null", [schoolId]);
      await db.query("commit");
      expect(waits.rows).toEqual([{ name: "Late bus" }]);
      const out = await applied();
      expect(out.changes).toEqual(expect.arrayContaining([LATE_RULE, "Tied the school skill to its rule again: Late bus"]));
      expect(out.changes).not.toContain(LATE_BUS);
      expect(out.notes).toContain(APPLY_DB_WORDS.skillStays("Late bus"));
      expect(await inUseFor(users.sharma)).toEqual([["Late bus", `${STEPS}\nTell the front desk`]]);
      expect(await ruleOf("Late bus")).toEqual({ words: "A late bus is told to the parents.", out: false });
      // Put back, both are as the admin left them: the rule out, the skill in use for whenever the rule is.
      const put = await back();
      expect(put.putBack).toEqual(expect.arrayContaining([LATE_RULE, "Tied the school skill to its rule again: Late bus"]));
      expect(await skill("Late bus")).toMatchObject({ status: "active", rulebook_id: old });
      expect(await ruleOf("Late bus")).toMatchObject({ out: true });
    });

    it("keeps one rule said for everyone and for the office as two rules, each with its own procedure, also when it is applied again", async () => {
      const PASS = "A gate pass is given to a visitor.";
      await procedure(PASS, "Gate pass", "Ask the front desk for a pass");
      await procedure(PASS, "Gate pass desk", "Write the visitor's name in the gate book\nGive the pass", officeKind);
      await versionWithGoAhead(FINANCE);
      const passRules = async () =>
        (
          await db.query(
            "select r.words, r.for_kind = $2 as office, k.name from public.school_rulebook r left join public.rahat_skills k on k.rulebook_id = r.id and k.status = 'active' where r.school_id = $1 and r.applied_words = $3 and r.removed_at is null order by k.name",
            [schoolId, officeKind, PASS],
          )
        ).rows;
      await applied();
      expect(await passRules()).toEqual([
        { words: PASS, office: null, name: "Gate pass" },
        { words: PASS, office: true, name: "Gate pass desk" },
      ]);
      expect((await inUseFor(users.sharma)).map(([name]) => name)).toContain("Gate pass");
      expect((await inUseFor(users.sharma)).map(([name]) => name)).not.toContain("Gate pass desk");
      expect((await inUseFor(users.das)).map(([name]) => name)).toEqual(expect.arrayContaining(["Gate pass", "Gate pass desk"]));

      // The admin corrects the office's rule, so it stays when the plan is put back; applied again, only the other one is added.
      await db.query("update public.school_rulebook set words = 'The front desk gives each visitor a gate pass.' where school_id = $1 and applied_words = $2 and for_kind = $3 and removed_at is null", [schoolId, PASS, officeKind]);
      await back();
      await applied();
      expect(await passRules()).toEqual([
        { words: PASS, office: null, name: "Gate pass" },
        { words: "The front desk gives each visitor a gate pass.", office: true, name: "Gate pass desk" },
      ]);

      // The admin marks the other one for the teachers: it stays theirs, and is not added for everyone beside it.
      await db.query(
        "update public.school_rulebook set for_kind = (select id from public.staff_kinds where school_id = $1 and built_in_key = 'teacher') where school_id = $1 and applied_words = $2 and for_kind is null and removed_at is null",
        [schoolId, PASS],
      );
      await back();
      await applied();
      expect(await passRules()).toEqual([
        { words: PASS, office: false, name: "Gate pass" },
        { words: "The front desk gives each visitor a gate pass.", office: true, name: "Gate pass desk" },
      ]);
      expect((await inUseFor(users.das)).map(([name]) => name)).not.toContain("Gate pass");
      await back();
    });

    it("applies nothing when the school already has a skill of a procedure's name, even one still waiting for the admin", async () => {
      await db.query("insert into public.rahat_skills (school_id, scope, name, origin, status, proposed_by) values ($1, 'school', 'fire-drill', 'asked', 'waiting', $2)", [schoolId, users.sharma]);
      await procedure("A fire drill is held every month.", "Fire drill", "Ring the long bell");
      await versionWithGoAhead(FINANCE);
      const rules = (await one("select count(*)::int as n from public.school_rulebook where school_id = $1", [schoolId])).n;
      expect(await applyPlan(db, SLUG, TODAY)).toEqual({ ok: false, why: APPLY_DB_WORDS.skillClash("Fire drill") });
      expect((await one("select count(*)::int as n from public.school_rulebook where school_id = $1", [schoolId])).n).toBe(rules);
      expect((await one("select count(*)::int as n from public.rahat_skills where school_id = $1 and name = 'Fire drill'", [schoolId])).n).toBe(0);
    });

    it("applies the plan when only another school, or Mr Dev (teacher) for himself, has a skill of a procedure's name", async () => {
      await db.query("update public.rahat_skills set status = 'declined', decided_at = now() where school_id = $1 and name = 'fire-drill'", [schoolId]);
      const other = (await one("insert into public.schools (slug, name) values ('school-next-door', 'The school next door') returning id", [])).id as string;
      await db.query("insert into public.rahat_skills (school_id, scope, name, origin, status) values ($1, 'school', 'Fire drill', 'asked', 'active')", [other]);
      await db.query("insert into public.rahat_skills (school_id, scope, owner_user_id, name, origin, status) values ($1, 'personal', $2, 'Fire drill', 'asked', 'active')", [schoolId, users.dev]);
      const out = await applied();
      expect(out.changes).toContain("Added the school skill: Fire drill");
      expect((await inUseFor(users.sharma)).filter(([name]) => name === "Fire drill")).toEqual([["Fire drill", "Ring the long bell"]]);
    });
  });
});
