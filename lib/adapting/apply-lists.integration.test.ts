// Applying a week-two plan whose case holds the school's own staff list and
// student list (./apply-lists-db.ts), on a real school with nothing in it but
// its admin: the lists go in through the loader's import code in the plan's
// one transaction, the count measures the school against them, a put back
// keeps the staff and children marked as loaded by the plan (the owner, 28
// November 2026), and applying again adds nobody twice. Runs on a database of
// its own on the RLS suite's disposable server, with the real migrations.
//
// Self-skips when RLS_TEST_DATABASE_URL is unset, so `npm test` stays green
// with no database; `npm run test:rls` and the CI job set it.

import { createHash, randomUUID } from "node:crypto";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { planBody, planNow } from "@/app/team/[school]/plan/plan-view";
import { testLimit } from "@/lib/test-time";
import { createSchool, parseCreateArgs } from "@/scripts/school-import/school-create.mjs";
import { freshDatabase } from "@/scripts/school-import/test-database";
import { applyPlan, putBackPlan, readSchoolCase, type ApplyResult } from "./apply-db";
import { LIST_WORDS } from "./apply-lists";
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
const SLUG = "sunrise-lists";
const TODAY = "2026-11-28";
const SESSION = { name: "2026-27", startsOn: "2026-04-01", endsOn: "2027-03-31" };

const STAFF = ["Name,Designation,Email,Mobile", "Meena Kapoor,Principal,principal@sunrise.test,", "Anita Sharma,PRT,anita@sunrise.test,9810000001", "Kiran Das,Accountant,kiran@sunrise.test,"];
const CHILD_HEADINGS = "Adm No,Student Name,Class,Section,Date of Birth,Father Name,Father Mobile,Date of Admission";
const CHILDREN = [
  "101,Aarav Sharma,VIII,A,2013-05-02,Rajesh Sharma,9810000101,2019-04-01",
  "102,Diya Verma,VIII,B,2013-08-11,Sunil Verma,9810000102,2020-04-01",
  "103,Kabir Verma,IV,A,2017-01-20,Sunil Verma,9810000102,2023-04-01",
];

dbDescribe("applying a plan whose case holds the school's staff list and student list", () => {
  let db: pg.Client;
  let schoolId: string;
  let caseId: string;
  /** What the case's file area holds, by path. */
  const stored = new Map<string, Buffer>();
  const fetchFile = async (path: string) => {
    const bytes = stored.get(path);
    if (!bytes) throw new Error("not found");
    return bytes;
  };

  const one = async (sql: string, values: unknown[] = []) => (await db.query(sql, values)).rows[0]!;
  const count = async (table: string) => (await one(`select count(*)::int as n from public.${table} where school_id = $1`, [schoolId])).n as number;
  const staffNames = async () => (await db.query("select full_name from public.staff where school_id = $1 and role <> 'admin' order by 1", [schoolId])).rows.map((r) => r.full_name as string);
  /** Each child with the Section they are in today. */
  const placed = async () =>
    (
      await db.query(
        `select s.full_name || ' ' || coalesce(public.section_label(c.name, c.short_name, sec.name), 'no Section') as line
           from public.students s
           left join public.enrollments e on e.student_id = s.id and e.valid_to is null
           left join public.sections sec on sec.id = e.section_id
           left join public.class_levels c on c.id = sec.class_level_id
          where s.school_id = $1 order by s.full_name`,
        [schoolId],
      )
    ).rows.map((r) => r.line as string);

  /** Every table of the school's records with a print of all its rows, so nothing a step touches goes unseen. */
  const everyRow = async (): Promise<Map<string, string>> => {
    const tables = await db.query(
      `select c.table_name as name from information_schema.columns c join information_schema.tables t using (table_schema, table_name)
        where c.table_schema = 'public' and c.column_name = 'school_id' and t.table_type = 'BASE TABLE' order by 1`,
    );
    const prints = new Map<string, string>();
    for (const { name } of tables.rows as { name: string }[]) {
      prints.set(name, (await one(`select count(*) || ' ' || coalesce(md5(string_agg(to_jsonb(t.*)::text, ',' order by to_jsonb(t.*)::text)), '') as print from public.${name} t where t.school_id = $1`, [schoolId])).print as string);
    }
    return prints;
  };

  /** A list handed over, read as the team's page reads it, and checked: a document of the case with one reading in use. */
  const handOver = async (kind: "staff_list" | "student_list", lines: string[], session = SESSION): Promise<{ source: string; path: string; reading: string }> => {
    const bytes = Buffer.from(lines.join("\n") + "\n");
    const file = { name: "list.csv", type: "text/csv", bytes };
    const read =
      kind === "staff_list"
        ? await readList({ reader: "staff_list", file, answers: { headingsRow: null, columns: null, kinds: [] } })
        : await readList({ reader: "student_list", session, file, answers: { headingsRow: null, columns: null, admittedOn: null, classes: [], under: null, classWord: null } });
    if (!read.ok) throw new Error(`the list should read: ${read.reason}`);
    const source = (await one("insert into public.case_sources (case_id, school_id, kind, via, title) values ($1, $2, 'document', 'document', $3) returning id", [caseId, schoolId, `${kind} ${stored.size}`])).id as string;
    const fileId = randomUUID();
    const path = `${schoolId}/case/${caseId}/${fileId}.csv`;
    stored.set(path, bytes);
    await db.query(
      `insert into public.case_files (file_id, case_id, school_id, source_id, part_no, storage_path, content_type, size_bytes, sha256, original_name)
       values ($1, $2, $3, $4, 1, $5, 'text/csv', $6, $7, 'list.csv')`,
      [fileId, caseId, schoolId, source, path, bytes.byteLength, createHash("sha256").update(bytes).digest("hex")],
    );
    const reading = (await one("insert into public.case_proposals (case_id, school_id, source_id, kind, body) values ($1, $2, $3, $4, $5) returning id", [caseId, schoolId, source, kind, JSON.stringify(read.proposal)])).id as string;
    await db.query("update public.case_proposals set checked_at = now() where id = $1", [reading]);
    return { source, path, reading };
  };
  const setAside = (reading: string) => db.query("update public.case_proposals set removed_at = now() where id = $1", [reading]);

  /** A new version of the plan made from the case as it stands, checked and carrying the heads' go-ahead. */
  const goAhead = async (finance: string[] = ["Kiran Das"]) => {
    await db.query("update public.case_plans set go_ahead_at = null, go_ahead_from = null where case_id = $1 and go_ahead_at is not null", [caseId]);
    const read = await readSchoolCase(db, SLUG);
    if ("why" in read) throw new Error(read.why);
    const body = planBody(planNow(read.c, TODAY, { finance, access: ["Kiran Das in Finance will be able to see every payslip"] }));
    expect(body.missing).toEqual([]);
    const n = (await one("select coalesce(max(version_no), 0) + 1 as n from public.case_plans where case_id = $1", [caseId])).n as number;
    const plan = (await one("insert into public.case_plans (case_id, school_id, version_no, body) values ($1, $2, $3, $4) returning id", [caseId, schoolId, n, JSON.stringify(body)])).id as string;
    await db.query("update public.case_plans set checked_at = now() where id = $1", [plan]);
    await db.query("update public.case_plans set go_ahead_at = now(), go_ahead_from = 'Mrs Kapoor, the principal' where id = $1", [plan]);
  };
  const applied = (out: ApplyResult) => {
    if (!out.ok) throw new Error(out.why);
    return out;
  };

  /** The student list changed for another with these rows, and the plan applied with it on 7 December. */
  const applyWith = async (...rows: string[]) => {
    await setAside(studentList.reading);
    studentList = await handOver("student_list", [CHILD_HEADINGS, ...rows]);
    await goAhead();
    return applied(await applyPlan(db, SLUG, "2026-12-07", { fetchFile }));
  };
  const putBack = async () => expect((await putBackPlan(db, SLUG)).ok).toBe(true);
  /** Runs one statement as someone signed in, under the rules of the tables. */
  const as = async (userId: string, sql: string, values: unknown[]) => {
    await db.query("begin");
    await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: userId, role: "authenticated" })]);
    await db.query("set local role authenticated");
    const { rows } = await db.query(sql, values);
    await db.query("commit");
    return rows;
  };
  const childId = async (name: string) => (await one("select id from public.students where school_id = $1 and full_name = $2 order by created_at desc limit 1", [schoolId, name])).id as string;
  /** A child the admin typed in by hand: admitted to Class IV, with no Section yet. */
  const typedIn = async (name: string, number: string | null, admittedOn: string, bornOn: string | null = null) => {
    const id = (await one("insert into public.students (school_id, full_name, admission_no, date_of_birth) values ($1, $2, $3, $4) returning id", [schoolId, name, number, bornOn])).id as string;
    await db.query(
      "insert into public.student_admissions (school_id, student_id, admitted_on, class_level_id) select $1, $2, $3, id from public.class_levels where school_id = $1 and short_name = 'IV'",
      [schoolId, id, admittedOn],
    );
    return id;
  };
  /** The places a child has had, each with its days and how it stands. */
  const placesOf = async (id: string) =>
    (await db.query("select valid_from::text as from, valid_to::text as to, status from public.enrollments where student_id = $1 order by valid_from", [id])).rows;

  let staffList: { source: string; path: string; reading: string };
  let studentList: { source: string; path: string; reading: string };

  /** Where this file's packages are written, so another test's never show among them. */
  const temp = mkdtempSync(join(tmpdir(), "lists-test-"));

  beforeAll(async () => {
    vi.stubEnv("TMPDIR", temp);
    db = new pg.Client({ connectionString: await freshDatabase(BASE as string, "rahat_plan_lists_test") });
    await db.connect();
    schoolId = (await createSchool(db, parseCreateArgs(["--slug", SLUG, "--name", "Sunrise School", "--admin-email", "admin@sunrise.test", "--admin-name", "Harish Menon"]))).schoolId;
    caseId = (await one("insert into public.onboarding_cases (school_id) values ($1) returning id", [schoolId])).id as string;
    const handbook = (await one("insert into public.case_sources (case_id, school_id, kind, via, title) values ($1, $2, 'document', 'document', 'Staff handbook') returning id", [caseId, schoolId])).id as string;
    await db.query(
      `insert into public.case_findings (case_id, school_id, source_id, page, kind, read_kind, sentence, read_sentence, words, outcome, place)
       values ($1, $2, $3, 1, 'written_policy', 'written_policy', 'Late children report to the office.', 'Late children report to the office.', 'as written', 'written_down', null)`,
      [caseId, schoolId, handbook],
    );
    staffList = await handOver("staff_list", STAFF);
    studentList = await handOver("student_list", [CHILD_HEADINGS, ...CHILDREN]);
    // Another school in Rahat with people of the same names, email, number and phone: they are not this school's.
    const other = (await createSchool(db, parseCreateArgs(["--slug", "moonrise-lists", "--name", "Moonrise School", "--admin-email", "admin@moonrise.test", "--admin-name", "Leela Iyer"]))).schoolId;
    await db.query(
      `insert into public.staff (school_id, role, kind_id, full_name, email, phone)
       select $1, base_role, id, 'Anita Sharma', 'anita@sunrise.test', '9810000001' from public.staff_kinds where school_id = $1 and built_in_key = 'teacher'`,
      [other],
    );
    await db.query("insert into public.guardians (school_id, full_name, phone) values ($1, 'Rajesh Sharma', '9810000101')", [other]);
    const eight = (await one("insert into public.class_levels (school_id, name, short_name, sort_order, standard_level) values ($1, 'Class VIII', 'VIII', 1, 8) returning id", [other])).id;
    const aarav = (await one("insert into public.students (school_id, full_name, admission_no) values ($1, 'Aarav Sharma', '101') returning id", [other])).id;
    await db.query("insert into public.student_admissions (school_id, student_id, admitted_on, class_level_id) values ($1, $2, '2024-04-01', $3)", [other, aarav, eight]);
  }, testLimit(180_000));

  afterAll(async () => {
    await db?.end();
    vi.unstubAllEnvs();
    rmSync(temp, { recursive: true });
  });

  it("writes nothing at all when the school's rules refuse one record of a list, and says which", async () => {
    // A second student list, read for a session typed as June to May: it runs into 2026-27, which a school cannot have, so the plan stops whole.
    const clash = await handOver("student_list", [CHILD_HEADINGS, "109,Tara Nair,V,A,2016-02-02,Vijay Nair,9810000109,2022-04-01"], { name: "June 2026", startsOn: "2026-06-01", endsOn: "2027-05-31" });
    await goAhead();
    const out = await applyPlan(db, SLUG, TODAY, { fetchFile });
    expect(out.ok).toBe(false);
    if (out.ok) return;
    expect(out.why).toBe(`${LIST_WORDS.refused("student list")}\n  session June 2026: sessions of one school cannot overlap`);
    expect(await staffNames()).toEqual([]);
    for (const table of ["students", "guardians", "class_levels", "sections", "academic_sessions", "import_records", "school_rulebook", "case_applications", "case_applied_changes"]) {
      expect([table, await count(table)]).toEqual([table, 0]);
    }
    await setAside(clash.reading);
  });

  it("puts the staff and children of the school's lists into Rahat, and someone from the staff list into Finance, in one step", async () => {
    await goAhead();
    const out = applied(await applyPlan(db, SLUG, TODAY, { fetchFile }));
    expect(out.changes).toEqual([
      "Added from the staff list: 3 staff",
      "Added from the student list: the session 2026-27, 2 Classes, 3 Sections, 3 children and 2 parents",
      "Added to the rulebook: Late children report to the office.",
      "Put Kiran Das in Finance",
      "Switched Finance on",
    ]);
    expect(out.notes).toEqual([]);

    const staff = await db.query(
      "select st.full_name, k.built_in_key, st.email, st.phone from public.staff st join public.staff_kinds k on k.id = st.kind_id where st.school_id = $1 and st.role <> 'admin' order by 1",
      [schoolId],
    );
    expect(staff.rows).toEqual([
      { full_name: "Anita Sharma", built_in_key: "teacher", email: "anita@sunrise.test", phone: expect.stringContaining("9810000001") },
      { full_name: "Kiran Das", built_in_key: "accounts", email: "kiran@sunrise.test", phone: null },
      { full_name: "Meena Kapoor", built_in_key: "principal", email: "principal@sunrise.test", phone: null },
    ]);
    expect(await placed()).toEqual(["Aarav Sharma VIII-A", "Diya Verma VIII-B", "Kabir Verma IV-A"]);
    // The list gives each child's day of admission but not the Class they joined, before this session: the import marks the Class
    // it filled in from today's Class, and not the day, so their certificates leave only the Class empty (#1895).
    const admissions = await db.query(
      `select s.full_name, a.admitted_on::text, a.admitted_on_filled_in, a.class_level_filled_in
         from public.student_admissions a join public.students s on s.id = a.student_id where a.school_id = $1 order by 1`,
      [schoolId],
    );
    expect(admissions.rows).toEqual([
      { full_name: "Aarav Sharma", admitted_on: "2019-04-01", admitted_on_filled_in: false, class_level_filled_in: true },
      { full_name: "Diya Verma", admitted_on: "2020-04-01", admitted_on_filled_in: false, class_level_filled_in: true },
      { full_name: "Kabir Verma", admitted_on: "2023-04-01", admitted_on_filled_in: false, class_level_filled_in: true },
    ]);
    // Mr Verma is one parent of two children, and nobody's link is confirmed until the parent confirms it.
    const family = await db.query(
      "select g.full_name, count(*)::int as children, bool_or(sg.confirmed_at is not null) as confirmed from public.student_guardians sg join public.guardians g on g.id = sg.guardian_id where sg.school_id = $1 group by g.id order by 1",
      [schoolId],
    );
    expect(family.rows).toEqual([
      { full_name: "Rajesh Sharma", children: 1, confirmed: false },
      { full_name: "Sunil Verma", children: 2, confirmed: false },
    ]);
    // Classes in the school's order, IV before VIII.
    const classes = await db.query("select short_name from public.class_levels where school_id = $1 order by sort_order", [schoolId]);
    expect(classes.rows.map((r) => r.short_name)).toEqual(["IV", "VIII"]);
    expect((await one("select a.name from public.schools s join public.academic_sessions a on a.id = s.current_session_id where s.id = $1", [schoolId])).name).toBe("2026-27");

    // The count measures the school against its own lists: all three match.
    expect(out.counted).toMatchObject({ staff: { inRahat: 3, inList: 3 }, children: { inRahat: 3, inList: 3 }, sections: { inRahat: 3, inList: 3 } });
  });

  it("keeps the staff and children when the plan is put back, marked as loaded by the plan", async () => {
    const before = await everyRow();
    const lastLine = (await one("select coalesce(max(id), 0) as id from public.events")).id;
    const out = await putBackPlan(db, SLUG);
    expect(out).toMatchObject({
      ok: true,
      putBack: ["Switched Finance on", "Put Kiran Das in Finance", "Added to the rulebook: Late children report to the office."],
      leftAsItIs: [
        { summary: "Added from the student list: the session 2026-27, 2 Classes, 3 Sections, 3 children and 2 parents", why: LIST_WORDS.stay },
        { summary: "Added from the staff list: 3 staff", why: LIST_WORDS.stay },
      ],
    });
    expect(await staffNames()).toEqual(["Anita Sharma", "Kiran Das", "Meena Kapoor"]);
    expect(await placed()).toEqual(["Aarav Sharma VIII-A", "Diya Verma VIII-B", "Kabir Verma IV-A"]);
    // The mark: each came in with the plan's own reading of a list.
    const marks = await db.query("select source, kind, count(*)::int as n from public.import_records where school_id = $1 and kind in ('staff', 'children') group by 1, 2 order by 2", [schoolId]);
    expect(marks.rows).toEqual([
      { source: `plan-${studentList.reading.replaceAll("-", "")}`, kind: "children", n: 3 },
      { source: `plan-${staffList.reading.replaceAll("-", "")}`, kind: "staff", n: 3 },
    ]);
    // Not one row of theirs is removed or changed, wherever it is kept: Classes, Sections, admissions, parents and their links
    // included. Of all the school's tables only the plan's own record, the rulebook and Finance are touched, and the school's
    // history gains one line, that Kiran Das is out of Finance.
    const after = await everyRow();
    expect(before.get("student_guardians")).toMatch(/^3 /);
    expect([...before.keys()].filter((t) => after.get(t) !== before.get(t))).toEqual(["case_applications", "case_applied_changes", "department_members", "departments", "events", "school_rulebook"]);
    const said = await db.query("select action from public.events where school_id = $1 and id > $2 order by id", [schoolId, lastLine]);
    expect(said.rows.map((r) => r.action)).toEqual(["department.member_removed"]);
  });

  it("adds nobody twice when the plan is applied again, and still matches the lists", async () => {
    const out = applied(await applyPlan(db, SLUG, TODAY, { fetchFile }));
    expect(out.changes).toEqual(["Added to the rulebook: Late children report to the office.", "Put Kiran Das in Finance", "Switched Finance on"]);
    expect(out.notes).toEqual([LIST_WORDS.already("staff list", 3, "staff"), LIST_WORDS.already("student list", 3, "children")]);
    expect(await count("students")).toBe(3);
    expect(await count("guardians")).toBe(2);
    expect(out.counted).toMatchObject({ staff: { inRahat: 3, inList: 3 }, children: { inRahat: 3, inList: 3 }, sections: { inRahat: 3, inList: 3 } });
  });

  it("adds only who is new from a corrected list, leaves who is there as they are, and says where the two differ", async () => {
    expect((await putBackPlan(db, SLUG)).ok).toBe(true);
    await setAside(staffList.reading);
    await setAside(studentList.reading);
    staffList = await handOver("staff_list", [...STAFF, "Farah Khan,TGT,farah@sunrise.test,"]);
    // Diya is written in VIII-A now, Mr Sharma's younger son joins, Meher joins only in December, and one row names no Class.
    studentList = await handOver("student_list", [
      CHILD_HEADINGS,
      CHILDREN[0]!,
      "102,Diya Verma,VIII,A,2013-08-11,Sunil Verma,9810000102,2020-04-01",
      CHILDREN[2]!,
      "104,Vihaan Sharma,VI,A,2015-03-03,Rajesh Sharma,9810000101,2024-04-01",
      "105,Meher Gill,VI,A,2015-06-06,Harpreet Gill,9810000105,2026-12-07",
      "106,Zoya Ali,,A,2015-06-06,Imran Ali,9810000106,2024-04-01",
    ]);
    await goAhead();
    const out = applied(await applyPlan(db, SLUG, TODAY, { fetchFile }));
    expect(out.changes.slice(0, 2)).toEqual(["Added from the staff list: 1 member of staff", "Added from the student list: 1 Class, 1 Section and 1 child"]);
    expect(out.notes).toEqual([
      LIST_WORDS.already("staff list", 3, "staff"),
      LIST_WORDS.already("student list", 3, "children"),
      LIST_WORDS.section("Diya Verma", "VIII-B", "VIII-A"),
      LIST_WORDS.waiting("student list", ["Meher Gill (7 December 2026)"]),
      LIST_WORDS.didNotFit("student list", [7]),
    ]);
    expect(await staffNames()).toEqual(["Anita Sharma", "Farah Khan", "Kiran Das", "Meena Kapoor"]);
    expect(await placed()).toEqual(["Aarav Sharma VIII-A", "Diya Verma VIII-B", "Kabir Verma IV-A", "Vihaan Sharma VI-A"]);
    // Mr Sharma is not recorded a second time: his younger son joins the parent the school already has.
    expect((await db.query("select full_name from public.guardians where school_id = $1 order by 1", [schoolId])).rows.map((r) => r.full_name)).toEqual(["Rajesh Sharma", "Sunil Verma"]);
    // Meher is on the list and not in Rahat yet, so the count says so rather than hiding it.
    expect(out.counted.children).toEqual({ inRahat: 4, inList: 5 });
    expect(out.counted.staff).toEqual({ inRahat: 4, inList: 4 });
    const order = await db.query("select short_name from public.class_levels where school_id = $1 order by sort_order", [schoolId]);
    expect(order.rows.map((r) => r.short_name)).toEqual(["IV", "VI", "VIII"]);
  });

  it("brings in the child who was waiting when the plan is applied again on the day she joins", async () => {
    expect((await putBackPlan(db, SLUG)).ok).toBe(true);
    const out = applied(await applyPlan(db, SLUG, "2026-12-07", { fetchFile }));
    expect(out.changes[0]).toBe("Added from the student list: 1 child and 1 parent");
    expect(await placed()).toContain("Meher Gill VI-A");
    expect(out.counted.children).toEqual({ inRahat: 5, inList: 5 });
  });

  it("leaves the session the admin made current as it is, and says the list is for another", async () => {
    expect((await putBackPlan(db, SLUG)).ok).toBe(true);
    const next = (await one("insert into public.academic_sessions (school_id, name, starts_on, ends_on) values ($1, '2027-28', '2027-04-01', '2028-03-31') returning id", [schoolId])).id as string;
    await db.query("update public.schools set current_session_id = $2 where id = $1", [schoolId, next]);
    await setAside(studentList.reading);
    studentList = await handOver("student_list", [CHILD_HEADINGS, ...CHILDREN, "107,Ishaan Rao,IV,A,2017-02-02,Mohan Rao,9810000107,2023-04-01"]);
    await goAhead();
    const out = applied(await applyPlan(db, SLUG, "2026-12-07", { fetchFile }));
    expect(out.changes[0]).toBe("Added from the student list: 1 child and 1 parent");
    expect(out.notes).toContain(LIST_WORDS.notCurrent("2026-27", "2027-28"));
    expect((await one("select current_session_id as id from public.schools where id = $1", [schoolId])).id).toBe(next);
    expect(out.counted.children).toEqual({ inRahat: 0, inList: null });
    expect((await putBackPlan(db, SLUG)).ok).toBe(true);
    await db.query("update public.schools set current_session_id = (select id from public.academic_sessions where school_id = $1 and name = '2026-27') where id = $1", [schoolId]);
  });

  it("knows the admin when the staff list names them, and counts them on neither side", async () => {
    await setAside(staffList.reading);
    staffList = await handOver("staff_list", [...STAFF, "Farah Khan,TGT,farah@sunrise.test,", "Harish Menon,Vice Principal,admin@sunrise.test,"]);
    await goAhead();
    const out = applied(await applyPlan(db, SLUG, "2026-12-07", { fetchFile }));
    expect(await staffNames()).toEqual(["Anita Sharma", "Farah Khan", "Kiran Das", "Meena Kapoor"]);
    expect((await one("select count(*)::int as n from public.staff where school_id = $1 and full_name = 'Harish Menon'", [schoolId])).n).toBe(1);
    expect(out.counted.staff).toEqual({ inRahat: 4, inList: 4 });
  });

  it("applies nothing when a list's file is no longer the one the Rahat team checked, or cannot be opened", async () => {
    expect((await putBackPlan(db, SLUG)).ok).toBe(true);
    const was = stored.get(studentList.path)!;
    stored.set(studentList.path, Buffer.from(was.toString().replace("Aarav", "Aaravv")));
    expect(await applyPlan(db, SLUG, TODAY, { fetchFile })).toEqual({ ok: false, why: LIST_WORDS.fileChanged });
    stored.delete(studentList.path);
    expect(await applyPlan(db, SLUG, TODAY, { fetchFile })).toEqual({ ok: false, why: LIST_WORDS.noFile });
    expect(await applyPlan(db, SLUG, TODAY)).toEqual({ ok: false, why: LIST_WORDS.noFile });
    stored.set(studentList.path, was);
    expect((await one("select count(*)::int as n from public.case_applications where case_id = $1 and put_back_at is null", [caseId])).n).toBe(0);
  });

  it("does not bring back a child the admin entered by mistake and took out, until a corrected list names him again", async () => {
    const ishaan = await childId("Ishaan Rao");
    const admin = (await one("select user_id from public.staff where school_id = $1 and role = 'admin'", [schoolId])).user_id as string;
    await as(admin, "select public.enter_admission_in_error($1, 'Typed twice')", [ishaan]);
    // The same reading of the list brought him in: he is named, and not counted among the five in Rahat (Vihaan and Meher are on an older list).
    const same = applied(await applyPlan(db, SLUG, "2026-12-07", { fetchFile }));
    expect(same.changes[0]).toBe("Added to the rulebook: Late children report to the office.");
    expect(same.notes).toContain(LIST_WORDS.already("student list", 3, "children"));
    expect(same.notes).toContain(LIST_WORDS.removed("student list", ["Ishaan Rao"]));
    expect(same.counted.children).toEqual({ inRahat: 5, inList: 4 });
    await putBack();
    // Typed in again by hand, he is there, and the list gives him the Section he has not got.
    const again = await typedIn("Ishaan Rao", null, "2026-04-01", "2017-02-02");
    const byHand = applied(await applyPlan(db, SLUG, "2026-12-07", { fetchFile }));
    expect(byHand.changes[0]).toBe("Added from the student list: a place in a Section for 1 child already in Rahat");
    expect(await placesOf(again)).toEqual([{ from: "2026-04-01", to: null, status: "active" }]);
    await putBack();
    await as(admin, "select public.enter_admission_in_error($1, 'Typed twice')", [again]);
    expect((await applyWith("107,Ishaan Rao,IV,A,2017-02-02,Mohan Rao,9810000107,2023-04-01")).changes[0]).toBe("Added from the student list: 1 child");
    await putBack();
  });

  it("does not bring back someone the school took off its staff, and says so", async () => {
    await setAside(staffList.reading);
    staffList = await handOver("staff_list", [...STAFF, "Gopal Rao,TGT,gopal@sunrise.test,"]);
    await goAhead();
    expect(applied(await applyPlan(db, SLUG, "2026-12-07", { fetchFile })).changes[0]).toBe("Added from the staff list: 1 member of staff");
    await putBack();
    await db.query("delete from public.staff where school_id = $1 and full_name = 'Gopal Rao'", [schoolId]);
    const out = applied(await applyPlan(db, SLUG, "2026-12-07", { fetchFile }));
    expect(out.notes).toContain(LIST_WORDS.already("staff list", 3, "staff"));
    expect(out.notes).toContain(LIST_WORDS.removed("staff list", ["Gopal Rao"]));
    expect(await staffNames()).toEqual(["Anita Sharma", "Farah Khan", "Kiran Das", "Meena Kapoor"]);
    // On the list and not in Rahat, so the count shows the difference; Farah Khan is in Rahat and not on this list.
    expect(out.counted.staff).toEqual({ inRahat: 4, inList: 4 });
    await putBack();
  });

  it("does not bring someone back by another list of the same plan once the school has taken them out", async () => {
    // Tina Bose is on the junior and on the senior staff list, and Advik Rao on two student lists.
    await setAside(staffList.reading);
    await setAside(studentList.reading);
    const tina = "Tina Bose,TGT,tina@sunrise.test,9810000191";
    const advik = "191,Advik Rao,IV,A,2017-05-19,Mohan Rao,9810000107,2024-04-01";
    staffList = await handOver("staff_list", [...STAFF, "Farah Khan,TGT,farah@sunrise.test,", tina]);
    studentList = await handOver("student_list", [CHILD_HEADINGS, ...CHILDREN, advik]);
    const [seniors, more] = [await handOver("staff_list", [STAFF[0]!, tina, "Usha Rani,TGT,usha@sunrise.test,"]), await handOver("student_list", [CHILD_HEADINGS, advik])];
    await goAhead();
    const first = applied(await applyPlan(db, SLUG, "2026-12-07", { fetchFile }));
    expect(first.changes.slice(0, 3)).toEqual(["Added from the staff list: 1 member of staff", "Added from the staff list: 1 member of staff", "Added from the student list: 1 child"]);
    await putBack();
    // Tina is taken off the staff, and Advik was typed in by mistake.
    const [rowsOfTina, rowsOfAdvik] = [
      async () => (await one("select count(*)::int as n from public.staff where school_id = $1 and full_name = 'Tina Bose'", [schoolId])).n,
      async () => (await one("select count(*)::int as n from public.students where school_id = $1 and full_name = 'Advik Rao'", [schoolId])).n,
    ];
    expect([await rowsOfTina(), await rowsOfAdvik()]).toEqual([1, 1]);
    await db.query("delete from public.staff where school_id = $1 and full_name = 'Tina Bose'", [schoolId]);
    const admin = (await one("select user_id from public.staff where school_id = $1 and role = 'admin'", [schoolId])).user_id as string;
    await as(admin, "select public.enter_admission_in_error($1, 'Typed by mistake')", [await childId("Advik Rao")]);
    const again = applied(await applyPlan(db, SLUG, "2026-12-07", { fetchFile }));
    expect(again.changes[0]).toBe("Added to the rulebook: Late children report to the office.");
    expect([await rowsOfTina(), await rowsOfAdvik()]).toEqual([0, 1]);
    // Said of each list that names them, and each counted once: six on the staff lists and four children, one of each not in Rahat.
    expect(again.notes.filter((n) => n === LIST_WORDS.removed("staff list", ["Tina Bose"]))).toHaveLength(2);
    expect(again.notes.filter((n) => n === LIST_WORDS.removed("student list", ["Advik Rao"]))).toHaveLength(2);
    expect(again.counted.staff).toEqual({ inRahat: 5, inList: 6 });
    expect(again.counted.children.inList).toBe(4);
    await putBack();
    for (const list of [seniors, more]) await setAside(list.reading);
    await db.query("delete from public.staff where school_id = $1 and full_name = 'Usha Rani'", [schoolId]);
  });

  it("tells of a child who left before this session, and gives no place", async () => {
    const rohan = await typedIn("Rohan Dey", "150", "2024-04-01");
    await db.query("update public.student_admissions set left_on = '2026-03-31', leaving_reason = 'Moved' where student_id = $1", [rohan]);
    const out = await applyWith("150,Rohan Dey,IV,A,2017-02-09,,,2024-04-01");
    expect(out.notes).toContain(LIST_WORDS.left("Rohan Dey"));
    expect(await placesOf(rohan)).toEqual([]);
    await putBack();
  });

  it("gives a child whose last day is still ahead a place up to that day, and counts them until then", async () => {
    // Nobody has a Section yet; Neel's last day is that very day, and Kavya's is before the session ends.
    const kavya = await typedIn("Kavya Iyer", "170", "2024-04-01");
    const neel = await typedIn("Neel Bose", "171", "2024-04-01");
    await db.query("update public.student_admissions set left_on = '2026-12-31', leaving_reason = 'Moving to Pune' where student_id = $1", [kavya]);
    await db.query("update public.student_admissions set left_on = '2026-12-07', leaving_reason = 'Moving to Pune' where student_id = $1", [neel]);
    // Diya is in VIII-B, and the office has recorded that she leaves in January.
    await db.query("select public.withdraw_student($1, '2027-01-15', 'Moving to Agra')", [await childId("Diya Verma")]);
    const rows = ["170,Kavya Iyer,IV,A,2017-03-09,,,2024-04-01", "171,Neel Bose,IV,A,2017-03-10,,,2024-04-01", CHILDREN[1]!];
    const before = (await one("select count(distinct student_id)::int as n from public.enrollments where school_id = $1 and valid_from <= '2026-12-07' and (valid_to is null or valid_to >= '2026-12-07')", [schoolId])).n as number;
    const out = await applyWith(...rows);
    expect(out.changes[0]).toBe("Added from the student list: a place in a Section for 2 children already in Rahat");
    expect(out.notes).toEqual(
      expect.arrayContaining([LIST_WORDS.leaves("Kavya Iyer", "31 December 2026"), LIST_WORDS.leaves("Neel Bose", "7 December 2026"), LIST_WORDS.leaves("Diya Verma", "15 January 2027")]),
    );
    expect(await placesOf(kavya)).toEqual([{ from: "2026-04-01", to: "2026-12-31", status: "withdrawn" }]);
    expect(await placesOf(neel)).toEqual([{ from: "2026-04-01", to: "2026-12-07", status: "withdrawn" }]);
    expect(out.counted.children).toEqual({ inRahat: before + 2, inList: 3 });
    await putBack();
  });

  it("gives a child whose last day is still ahead the Section's subjects up to that day, as a child who already has a place there", async () => {
    // IV-A learns English; its Drawing group has closed, and the Choir takes only the children put in it.
    const section = await one(
      "select sec.id, sec.session_id from public.sections sec join public.class_levels c on c.id = sec.class_level_id where sec.school_id = $1 and c.short_name = 'IV' and sec.name = 'A'",
      [schoolId],
    );
    const groupOf = async (subject: string, custom: string | null = null) => {
      const taught = (await one("insert into public.subjects (school_id, name) values ($1, $2) returning id", [schoolId, subject])).id;
      const group = (
        await one("insert into public.teaching_groups (school_id, session_id, subject_id, kind, name) values ($1, $2, $3, $4, $5) returning id", [
          schoolId,
          section.session_id,
          taught,
          custom === null ? "whole_section" : "custom",
          custom,
        ])
      ).id as string;
      await db.query("insert into public.teaching_group_sections (school_id, teaching_group_id, session_id, section_id) values ($1, $2, $3, $4)", [schoolId, group, section.session_id, section.id]);
      return group;
    };
    await groupOf("English");
    await groupOf("Music", "Choir");
    await db.query("update public.teaching_groups set closed_on = '2026-10-31' where id = $1", [await groupOf("Drawing")]);
    const learns = async (id: string) =>
      (
        await db.query(
          `select s.name, se.source, se.status, se.valid_from::text as "from", se.valid_to::text as "to" from public.subject_enrollments se join public.subjects s on s.id = se.subject_id
            where se.student_id = $1 order by 1`,
          [id],
        )
      ).rows;
    // Kabir has been in IV-A since April; the office records that he leaves on the same day as Myra, who has no Section yet.
    const kabir = await childId("Kabir Verma");
    await db.query("select public.withdraw_student($1, '2027-02-28', 'Moving to Surat')", [kabir]);
    const myra = await typedIn("Myra Pillai", "190", "2024-04-01");
    await db.query("update public.student_admissions set left_on = '2027-02-28', leaving_reason = 'Moving to Surat' where student_id = $1", [myra]);
    await applyWith("190,Myra Pillai,IV,A,2017-04-19,,,2024-04-01");
    const english = { name: "English", source: "section_default", status: "active", from: "2026-04-01", to: "2027-02-28" };
    expect(await learns(kabir)).toEqual([{ ...english, name: "Drawing", to: "2026-10-31" }, english]);
    expect(await learns(myra)).toEqual([english]);
    await putBack();
  });

  it("knows the admission number sr/160 as the SR/160 in Rahat, and says her family is still to be added", async () => {
    const isha = await typedIn("Isha Sen", "SR/160", "2026-04-01");
    // Someone the office put down as her father has said she is not his, so she has no parent in Rahat.
    const notHis = (await one("insert into public.guardians (school_id, full_name) values ($1, 'Tapan Roy') returning id", [schoolId])).id;
    await db.query("insert into public.student_guardians (school_id, student_id, guardian_id, relation, denied_at) values ($1, $2, $3, 'father', now())", [schoolId, isha, notHis]);
    const out = await applyWith("sr/160,Isha Sen,IV,A,2017-02-10,Tapan Sen,9810000160,2026-04-01");
    expect(out.changes[0]).toBe("Added from the student list: a place in a Section for 1 child already in Rahat");
    expect(out.notes).toContain(LIST_WORDS.noParent(["Isha Sen"]));
    expect(await placesOf(isha)).toHaveLength(1);
    expect((await one("select count(*)::int as n from public.student_guardians where student_id = $1", [isha])).n).toBe(1);
    await putBack();
  });

  it("counts someone whose last day is today", async () => {
    await setAside(staffList.reading);
    staffList = await handOver("staff_list", [
      "Name,Designation,Email,Date of Leaving",
      "Kiran Das,Accountant,kiran@sunrise.test,",
      "Meena Kapoor,Principal,principal@sunrise.test,",
      "Anita Sharma,PRT,anita@sunrise.test,",
      "Farah Khan,TGT,farah@sunrise.test,",
      "Omar Ali,TGT,omar@sunrise.test,07/12/2026",
    ]);
    await goAhead();
    const out = applied(await applyPlan(db, SLUG, "2026-12-07", { fetchFile }));
    expect(out.counted.staff).toEqual({ inRahat: 5, inList: 5 });
    await putBack();
  });

  it("does not join a child to a parent by a number that a row left out of the list also has under another father", async () => {
    const rakesh = (await one("insert into public.guardians (school_id, full_name, phone) values ($1, 'Rakesh Jain', '9810000000') returning id", [schoolId])).id as string;
    // The agent's number: Zoya's row names no Class, so she does not come in, and her father has it too.
    const out = await applyWith("180,Veer Jain,IV,A,2017-04-04,Rakesh Jain,9810000000,2024-04-01", "181,Zoya Ali,,A,2015-06-06,Imran Ali,9810000000,2024-04-01");
    expect(out.notes).toContain(LIST_WORDS.parentAgain(["Rakesh Jain"]));
    expect((await one("select count(*)::int as n from public.student_guardians where guardian_id = $1", [rakesh])).n).toBe(0);
    await putBack();
  });

  it("does not give a parent who signs in another family's child, whatever name and phone he writes on his own record", async () => {
    // Rajesh Sharma, Aarav's father, signs in and says Aarav is his; then he calls himself Priya Nair, with her phone.
    const aarav = await childId("Aarav Sharma");
    const rajesh = (await one("select guardian_id as id from public.student_guardians where student_id = $1", [aarav])).id as string;
    const userId = randomUUID();
    await db.query("insert into auth.users (id, email) values ($1, 'rajesh@home.test')", [userId]);
    await db.query("update public.guardians set user_id = $2, email = 'rajesh@home.test' where id = $1", [rajesh, userId]);
    expect(await as(userId, "select public.parent_confirm_child($1, $2) as yes", [schoolId, aarav])).toEqual([{ yes: true }]);
    await as(userId, "select public.family_change_detail($1, 'parent_name', 'Priya Nair', $2, $2)", [aarav, rajesh]);
    await as(userId, "select public.family_change_detail($1, 'parent_phone', '9810000777', $2, $2)", [aarav, rajesh]);

    const out = await applyWith("501,Tara Nair,IV,A,2017-02-05,Priya Nair,9810000777,2026-04-01");
    expect(out.changes[0]).toBe("Added from the student list: 1 child and 1 parent");
    expect(out.notes).toContain(LIST_WORDS.parentAgain(["Priya Nair"]));
    const tara = await childId("Tara Nair");
    const hers = await db.query("select guardian_id = $2 as his, confirmed_at from public.student_guardians where student_id = $1", [tara, rajesh]);
    expect(hers.rows).toEqual([{ his: false, confirmed_at: null }]);
    // He is asked about his own younger son and not about her, cannot say she is his, and reads nothing of hers.
    expect(await as(userId, "select student_full_name as name from public.parent_pending_confirmations()", [])).toEqual([{ name: "Vihaan Sharma" }]);
    expect(await as(userId, "select public.parent_confirm_child($1, $2) as yes", [schoolId, tara])).toEqual([{ yes: false }]);
    expect(await as(userId, "select id from public.students where id = $1", [tara])).toEqual([]);
    await putBack();
  });

  it("does not join a child by a name alone, or a phone alone, that a father wrote on the mother's record, who does not sign in", async () => {
    // Rajesh, who has taken Priya Nair's name, writes on Aarav's mother's record.
    const aarav = await childId("Aarav Sharma");
    const father = await one("select g.id, g.user_id from public.student_guardians sg join public.guardians g on g.id = sg.guardian_id where sg.student_id = $1", [aarav]);
    const mother = async (phone: string) => {
      const id = (await one("insert into public.guardians (school_id, full_name, phone) values ($1, 'Neha Sharma', $2) returning id", [schoolId, phone])).id as string;
      await db.query("insert into public.student_guardians (school_id, student_id, guardian_id, relation) values ($1, $2, $3, 'mother')", [schoolId, aarav, id]);
      return id;
    };
    const childrenOf = async (id: string) => (await one("select count(*)::int as n from public.student_guardians where guardian_id = $1", [id])).n;
    // Only her name: he calls her Leena Das, his brother's wife, who has the same phone at home.
    const renamed = await mother("9810000103");
    await as(father.user_id, "select public.family_change_detail($1, 'parent_name', 'Leena Das', $2, $3)", [aarav, father.id, renamed]);
    expect((await applyWith("502,Ira Das,IV,A,2017-02-06,Leena Das,9810000103,2026-04-01")).notes).toContain(LIST_WORDS.parentAgain(["Leena Das"]));
    expect(await childrenOf(renamed)).toBe(1);
    await putBack();
    await db.query("delete from public.student_guardians where guardian_id = $1", [renamed]);
    // Only her phone: he writes the number of another Neha Sharma, whose son is new.
    const rung = await mother("9810000104");
    await as(father.user_id, "select public.family_change_detail($1, 'parent_phone', '9810000888', $2, $3)", [aarav, father.id, rung]);
    expect((await applyWith("505,Rudra Sharma,IV,A,2017-02-11,Neha Sharma,9810000888,2026-04-01")).notes).toContain(LIST_WORDS.parentAgain(["Neha Sharma"]));
    expect(await childrenOf(rung)).toBe(1);
    await putBack();
  });

  it("joins a child to a parent who signs in by the very email they sign in with, and not by the phone alone", async () => {
    const sunil = (await one("select id from public.guardians where school_id = $1 and full_name = 'Sunil Verma'", [schoolId])).id as string;
    const userId = randomUUID();
    await db.query("insert into auth.users (id, email) values ($1, 'sunil@home.test')", [userId]);
    await db.query("update public.guardians set user_id = $2 where id = $1", [sunil, userId]);
    await setAside(studentList.reading);
    studentList = await handOver("student_list", [
      "Adm No,Student Name,Class,Section,Date of Birth,Father Name,Father Mobile,Father Email,Date of Admission",
      "503,Om Verma,IV,A,2017-02-07,Sunil Verma,9810000102,sunil@home.test,2026-04-01",
    ]);
    await goAhead();
    const joined = applied(await applyPlan(db, SLUG, "2026-12-07", { fetchFile }));
    expect(joined.changes[0]).toBe("Added from the student list: 1 child");
    expect(joined.notes).not.toContain(LIST_WORDS.parentAgain(["Sunil Verma"]));
    expect((await one("select guardian_id as id from public.student_guardians where student_id = $1", [await childId("Om Verma")])).id).toBe(sunil);
    await putBack();
    const out = await applyWith("504,Mira Verma,IV,A,2017-02-08,Sunil Verma,9810000102,2026-04-01");
    expect(out.changes[0]).toBe("Added from the student list: 1 child and 1 parent");
    expect(out.notes).toContain(LIST_WORDS.parentAgain(["Sunil Verma"]));
    await putBack();
  });

  it("leaves no folder with the children's records behind", () => {
    expect(tmpdir()).toBe(temp);
    expect(readdirSync(temp)).toEqual([]);
  });
});
