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

  let staffList: { source: string; path: string; reading: string };
  let studentList: { source: string; path: string; reading: string };

  beforeAll(async () => {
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
  }, testLimit(180_000));

  afterAll(async () => {
    await db?.end();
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
});
