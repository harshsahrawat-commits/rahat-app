// The loading tools against a real database (docs/school-import-format.md):
// school:create makes the school with Rahat's defaults and an admin who can
// sign in, and a second run changes nothing; school:import loads the mini
// school up to a loading day through the tables' own rules, keeps the
// package's moments, adds nothing on a second run, carries on when the
// loading day moves, and names each record a rule refuses; school:signin
// gives a member of staff and a parent a sign-in; team:add and team:end put an
// account on the Rahat team and take it off, and team:password gives a team
// account a password and refuses any other, and team:reset-app takes a team
// account's authenticator app away. Runs on a database of its own
// on the RLS suite's disposable server, with the real migrations replayed.
//
// Self-skips when RLS_TEST_DATABASE_URL is unset, so `npm test` stays green
// with no database; `npm run test:rls` and the CI job set it.

import { appendFileSync, cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testLimit } from "@/lib/test-time";
import { createSchool, parseCreateArgs } from "./school-create.mjs";
import { importPackage } from "./school-import.mjs";
import { readPeople, signIn } from "./school-signin.mjs";
import { addTeamMember, endTeamMember, resetTeamApp, setTeamPassword } from "../team/team-member.mjs";
import { freshDatabase } from "./test-database";

type Report = Awaited<ReturnType<typeof importPackage>>;

const BASE = process.env.RLS_TEST_DATABASE_URL;
const dbDescribe = BASE ? describe : describe.skip;
const MINI = "scripts/school-import/mini-school";

dbDescribe("school:create", () => {
  let db: pg.Client;

  beforeAll(async () => {
    const url = await freshDatabase(BASE as string, "rahat_school_import_test");
    db = new pg.Client({ connectionString: url });
    await db.connect();
  }, testLimit(120_000));

  afterAll(async () => {
    await db?.end();
  });

  it("makes the school, Rahat's defaults and its admin's account", async () => {
    const out = await createSchool(db, parseCreateArgs(["--package", MINI, "--admin-email", "admin@mini-school.test"]));
    expect(out.created).toBe(true);

    const school = await db.query("select id, name, board from public.schools where slug = 'mini-school'");
    expect(school.rows).toEqual([{ id: out.schoolId, name: "Mini School", board: "CBSE" }]);

    // The defaults every new school starts with, from the school's own triggers.
    // Driver and Marshal are kinds of their own since 20261223130000 (Harsh, 22 December 2026).
    const kinds = await db.query("select built_in_key from public.staff_kinds where school_id = $1 order by 1", [out.schoolId]);
    expect(kinds.rows.map((r) => r.built_in_key)).toEqual([
      "accounts", "admin", "counselor", "driver", "library_lab", "marshal", "medical", "office", "principal", "support", "teacher", "transport",
    ]);
    const posts = await db.query("select count(*)::int as n from public.staff_designations where school_id = $1", [out.schoolId]);
    expect(posts.rows[0].n).toBeGreaterThan(30);

    // The admin: an account of their own, on the admin kind, able to sign in.
    const admin = await db.query(
      `select st.role, k.built_in_key, st.email, u.email as account, u.email_confirmed_at is not null as confirmed,
              (select count(*)::int from auth.identities i where i.user_id = u.id and i.provider = 'email') as identities
         from public.staff st
         join public.staff_kinds k on k.id = st.kind_id
         join auth.users u on u.id = st.user_id
        where st.school_id = $1`,
      [out.schoolId],
    );
    expect(admin.rows).toEqual([
      {
        role: "admin", built_in_key: "admin", email: "admin@mini-school.test", account: "admin@mini-school.test",
        confirmed: true, identities: 1,
      },
    ]);
    expect(out.adminUserId).toBeTruthy();
  });

  it("changes nothing the second time", async () => {
    const before = await db.query("select count(*)::int as n from public.staff");
    const out = await createSchool(db, parseCreateArgs(["--package", MINI, "--admin-email", "admin@mini-school.test"]));
    expect(out.created).toBe(false);
    const after = await db.query("select count(*)::int as n from public.staff");
    expect(after.rows[0].n).toBe(before.rows[0].n);
  });

  it("refuses an address Rahat keeps for itself, and leaves nothing behind", async () => {
    await expect(
      createSchool(db, parseCreateArgs(["--slug", "api", "--name", "Api School", "--admin-email", "a@api.test"])),
    ).rejects.toThrow(/cannot be a school's address/);
    const left = await db.query("select count(*)::int as n from auth.users where email = 'a@api.test'");
    expect(left.rows[0].n).toBe(0);
  });

  // team:add and team:end (scripts/team/team-member.mjs), on this database
  // because it already holds a school and its admin's account.
  it("team:add makes the account and puts it on the Rahat team; again, it only renames; team:end takes it off and keeps the row", async () => {
    const who = { email: "harsh@rahat.test", name: "Harsh" };
    const first = await addTeamMember(db, who);
    expect(first).toMatchObject({ accountCreated: true, wasMember: false });
    const account = await db.query(
      `select u.email_confirmed_at is not null as confirmed,
              (select count(*)::int from auth.identities i where i.user_id = u.id and i.provider = 'email') as identities
         from auth.users u where u.id = $1`,
      [first.userId],
    );
    expect(account.rows).toEqual([{ confirmed: true, identities: 1 }]);
    const member = () =>
      db.query("select full_name, ended_at is null as on_team from public.rahat_team_members where user_id = $1", [first.userId]);
    expect((await member()).rows).toEqual([{ full_name: "Harsh", on_team: true }]);

    const again = await addTeamMember(db, { ...who, name: "Harsh S" });
    expect(again).toMatchObject({ userId: first.userId, accountCreated: false, wasMember: true });
    expect((await member()).rows).toEqual([{ full_name: "Harsh S", on_team: true }]);

    expect(await endTeamMember(db, who)).toEqual({ ended: true });
    expect((await member()).rows).toEqual([{ full_name: "Harsh S", on_team: false }]);
    // Not on the team any more, and an address nobody has: nothing to end.
    expect(await endTeamMember(db, who)).toEqual({ ended: false });
    expect(await endTeamMember(db, { email: "nobody@rahat.test" })).toEqual({ ended: false });

    // Brought back, as the same account.
    expect(await addTeamMember(db, who)).toMatchObject({ userId: first.userId, accountCreated: false, wasMember: false });
    expect((await member()).rows).toEqual([{ full_name: "Harsh", on_team: true }]);
  });

  it("team:add refuses an address that works at a school, and leaves nothing behind", async () => {
    await expect(addTeamMember(db, { email: "admin@mini-school.test", name: "The admin" })).rejects.toThrow(
      /works at a school or signs in as a parent/,
    );
    const onTeam = await db.query(
      `select count(*)::int as n from public.rahat_team_members m join auth.users u on u.id = m.user_id
        where u.email = 'admin@mini-school.test'`,
    );
    expect(onTeam.rows[0].n).toBe(0);
  });

  it("team:password gives a team account a password Supabase Auth can check, and team:end takes it away", async () => {
    const email = "pw@rahat.test";
    const { userId } = await addTeamMember(db, { email, name: "Priya Password" });
    /** Whether the stored hash is bcrypt's and matches this password, as Supabase Auth checks it. */
    const matches = async (password: string) =>
      (
        await db.query(
          `select encrypted_password like '$2a$10$%' and encrypted_password = extensions.crypt($2, encrypted_password) as ok
             from auth.users where id = $1`,
          [userId, password],
        )
      ).rows[0].ok;
    const stored = async () => (await db.query("select encrypted_password from auth.users where id = $1", [userId])).rows[0].encrypted_password;

    expect(await stored()).toBeNull();
    await setTeamPassword(db, { email: "PW@Rahat.Test", password: "a long first secret" });
    expect(await matches("a long first secret")).toBe(true);
    expect(await matches("a long other secret")).toBe(false);
    // Never the password itself.
    expect(await stored()).not.toContain("secret");

    // A new one replaces it.
    await setTeamPassword(db, { email, password: "the second secret" });
    expect(await matches("the second secret")).toBe(true);
    expect(await matches("a long first secret")).toBe(false);

    // A password the command does not take changes nothing.
    await expect(setTeamPassword(db, { email, password: "too short" })).rejects.toThrow(/at least 12 characters/);
    expect(await matches("the second secret")).toBe(true);

    // Off the team, the password goes, and none can be given until they are back.
    expect(await endTeamMember(db, { email })).toEqual({ ended: true });
    expect(await stored()).toBeNull();
    await expect(setTeamPassword(db, { email, password: "the third secret" })).rejects.toThrow(/not on the Rahat team/);
    expect(await stored()).toBeNull();
  });

  it("team:password gives no password to an account that is not on the team, or to an address with no account", async () => {
    await expect(setTeamPassword(db, { email: "admin@mini-school.test", password: "a school admin's secret" })).rejects.toThrow(
      /admin@mini-school\.test is not on the Rahat team/,
    );
    await expect(setTeamPassword(db, { email: "nobody@rahat.test", password: "nobody's long secret" })).rejects.toThrow(
      /there is no account for nobody@rahat\.test/,
    );
    const admin = await db.query("select encrypted_password from auth.users where email = 'admin@mini-school.test'");
    expect(admin.rows).toEqual([{ encrypted_password: null }]);
    expect((await db.query("select count(*)::int as n from auth.users where email = 'nobody@rahat.test'")).rows[0].n).toBe(0);
  });

  it("team:end touches no password when it takes nobody off, whether or not the account was once on the team", async () => {
    // Set by hand, as Supabase lets a signed-in person set their own (it opens
    // nothing since #1022, but it is stored).
    const own = (email: string) =>
      db.query("update auth.users set encrypted_password = extensions.crypt('own secret here', extensions.gen_salt('bf')) where email = $1", [
        email,
      ]);
    const kept = async (email: string) =>
      (await db.query("select encrypted_password is not null as kept from auth.users where email = $1", [email])).rows[0].kept;

    await own("admin@mini-school.test");
    expect(await endTeamMember(db, { email: "admin@mini-school.test" })).toEqual({ ended: false });
    expect(await kept("admin@mini-school.test")).toBe(true);

    // pw@rahat.test left the team in the test above.
    await own("pw@rahat.test");
    expect(await endTeamMember(db, { email: "pw@rahat.test" })).toEqual({ ended: false });
    expect(await kept("pw@rahat.test")).toBe(true);

    await db.query("update auth.users set encrypted_password = null where email in ('admin@mini-school.test', 'pw@rahat.test')");
  });

  it("team:reset-app takes away a team member's authenticator app so the next sign-in shows a new QR code, and team:end takes it away too (#1003)", async () => {
    const email = "app@rahat.test";
    const { userId } = await addTeamMember(db, { email, name: "Anil App" });
    /** Adds an authenticator app the way Supabase Auth stores one once its QR code is scanned. */
    const scan = (id: string) =>
      db.query(
        `insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at, secret)
         values (gen_random_uuid(), $1, 'Rahat', 'totp', 'verified', now(), now(), 'JBSWY3DPEHPK3PXP')`,
        [id],
      );
    const apps = async (id: string) =>
      (await db.query("select count(*)::int as n from auth.mfa_factors where user_id = $1", [id])).rows[0].n;

    await scan(userId);
    expect(await resetTeamApp(db, { email: "APP@Rahat.Test" })).toEqual({ removed: 1 });
    expect(await apps(userId)).toBe(0);
    // Nothing left to take: it says so, and changes nothing.
    expect(await resetTeamApp(db, { email })).toEqual({ removed: 0 });

    await scan(userId);
    expect(await endTeamMember(db, { email })).toEqual({ ended: true });
    expect(await apps(userId)).toBe(0);
  });

  it("team:reset-app touches no app of anyone who is not on the team, or of an address with no account", async () => {
    const admin = (await db.query("select id from auth.users where email = 'admin@mini-school.test'")).rows[0].id;
    await db.query(
      `insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at, secret)
       values (gen_random_uuid(), $1, 'Admin', 'totp', 'verified', now(), now(), 'JBSWY3DPEHPK3PXP')`,
      [admin],
    );
    await expect(resetTeamApp(db, { email: "admin@mini-school.test" })).rejects.toThrow(/admin@mini-school\.test is not on the Rahat team/);
    await expect(resetTeamApp(db, { email: "nobody@rahat.test" })).rejects.toThrow(/there is no account for nobody@rahat\.test/);
    expect((await db.query("select count(*)::int as n from auth.mfa_factors where user_id = $1", [admin])).rows[0].n).toBe(1);
    await db.query("delete from auth.mfa_factors where user_id = $1", [admin]);
  });

  it("school:create refuses an admin who is on the Rahat team, and the database refuses it by any other way", async () => {
    await expect(
      createSchool(db, parseCreateArgs(["--slug", "team-school", "--name", "Team School", "--admin-email", "harsh@rahat.test"])),
    ).rejects.toThrow(/is on the Rahat team/);
    expect((await db.query("select count(*)::int as n from public.schools where slug = 'team-school'")).rows[0].n).toBe(0);
    await expect(
      db.query(
        `insert into public.staff (school_id, user_id, role, full_name, email)
         select s.id, u.id, 'teacher', 'Harsh', u.email from public.schools s, auth.users u
          where s.slug = 'mini-school' and u.email = 'harsh@rahat.test'`,
      ),
    ).rejects.toMatchObject({ hint: "rahat_team_account" });
  });
});

dbDescribe("school:import", () => {
  let db: pg.Client;
  let school: string;
  const UP_TO = "2026-10-30";
  const made: string[] = [];
  /** Each kind's [loaded, already in, waiting, left out]. */
  const counts = (report: Report) =>
    Object.fromEntries(Object.entries(report.tallies).map(([k, t]) => [k, [t.loaded, t.there, t.waiting, t.leftOut]]));
  const value = async <T>(sql: string, params: unknown[] = []): Promise<T> => (await db.query(sql, params)).rows[0]?.v as T;
  const iso = (d: Date) => d.toISOString();
  const DIYA_EVS = [
    { source: "section_default", status: "active", f: "2025-04-01", t: "2025-11-30" },
    { source: "chosen", status: "exempt", f: "2025-12-01", t: "2026-01-31" },
    { source: "section_default", status: "active", f: "2026-02-01", t: "2026-03-31" },
    { source: "section_default", status: "active", f: "2026-04-01", t: null },
  ];
  /** One child's lines for one subject, oldest first. */
  const subjectLines = async (schoolId: string, child: string, subject: string) =>
    (
      await db.query(
        `select se.source, se.status, se.valid_from::text as f, se.valid_to::text as t
           from public.subject_enrollments se
           join public.students s on s.id = se.student_id
           join public.subjects sj on sj.id = se.subject_id
          where s.school_id = $1 and s.full_name = $2 and sj.name = $3
          order by se.valid_from, se.source desc`,
        [schoolId, child, subject],
      )
    ).rows;
  /** A copy of the mini school under another name, its records changed by `edit`. */
  const copyOfMini = (slug: string) => {
    const dir = mkdtempSync(join(tmpdir(), `rahat-${slug}-`));
    made.push(dir);
    cpSync(MINI, dir, { recursive: true });
    const manifest = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
    manifest.school = { ...manifest.school, name: slug, slug };
    writeFileSync(join(dir, "package.json"), JSON.stringify(manifest));
    const edit = (kind: string, change: (r: Record<string, unknown>) => Record<string, unknown>) => {
      const path = join(dir, `${kind}.jsonl`);
      const lines = readFileSync(path, "utf8").split("\n").filter(Boolean).map((l) => JSON.stringify(change(JSON.parse(l))));
      writeFileSync(path, lines.join("\n") + "\n");
    };
    /** Add records of one kind, and count them in the manifest. */
    const add = (kind: string, records: Record<string, unknown>[]) => {
      appendFileSync(join(dir, `${kind}.jsonl`), records.map((r) => JSON.stringify(r) + "\n").join(""));
      const m = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
      m.files[kind] += records.length;
      writeFileSync(join(dir, "package.json"), JSON.stringify(m));
    };
    return { dir, edit, add };
  };

  beforeAll(async () => {
    const url = await freshDatabase(BASE as string, "rahat_school_import_load");
    db = new pg.Client({ connectionString: url });
    await db.connect();
  }, testLimit(120_000));

  afterAll(async () => {
    await db?.end();
    while (made.length) rmSync(made.pop() as string, { recursive: true, force: true });
  });

  it("refuses a school school:create has not made", async () => {
    await expect(importPackage(db, MINI, { upTo: UP_TO })).rejects.toThrow(/no school at \/mini-school: npm run school:create/);
  });

  it("loads the mini school up to the loading day, and leaves what came after waiting", async () => {
    school = (await createSchool(db, parseCreateArgs(["--package", MINI, "--admin-email", "admin@mini-school.test"]))).schoolId;
    const report = await importPackage(db, MINI, { upTo: UP_TO });
    expect(report.problems).toEqual([]);
    expect(counts(report)).toEqual({
      sessions: [2, 0, 0, 0],
      classes: [2, 0, 0, 0],
      sections: [3, 0, 0, 0],
      subjects: [5, 0, 0, 0],
      class_subjects: [11, 0, 0, 0],
      staff: [6, 0, 0, 0],
      responsibilities: [6, 0, 0, 0],
      // Arjun joins the Library on 1 November.
      department_members: [3, 0, 1, 0],
      groups: [11, 0, 0, 0],
      teaching: [11, 0, 0, 0],
      periods: [2, 0, 0, 0],
      rooms: [2, 0, 0, 0],
      lessons: [3, 0, 0, 0],
      children: [21, 0, 0, 0],
      places: [31, 0, 0, 0],
      subject_choices: [13, 0, 0, 0],
      guardians: [39, 0, 0, 0],
      guardian_links: [41, 0, 0, 0],
      calendar_weeks: [2, 0, 0, 0],
      calendar_days: [8, 0, 0, 0],
      // The register of 2 November, a test held in December and its marks,
      // a remark and a notice written after 30 October wait.
      attendance: [286, 0, 10, 0],
      tests: [4, 0, 1, 0],
      marks: [32, 0, 9, 0],
      mark_corrections: [1, 0, 0, 0],
      releases: [4, 0, 0, 0],
      remarks: [2, 0, 1, 0],
      notices: [3, 0, 1, 0],
      // Ravi's leave of 10 November, applied for on the 9th, and its
      // substitution wait.
      staff_leaves: [1, 0, 1, 0],
      substitutions: [2, 0, 1, 0],
      // October's pay, recorded on 1 November, waits.
      payslips: [2, 0, 1, 0],
    });
    // The Hindi test of 28 October is held, two marks are in and it is not
    // published: the teacher's work waiting, as at a real school.
    expect(
      await value("select count(*)::int as v from public.assessments where school_id = $1 and published_at is null", [school]),
    ).toBe(1);
  });

  it("leaves the school as the screens would: the current session, places ended or current, a child gone, an exemption", async () => {
    expect(
      await value("select a.name as v from public.schools s join public.academic_sessions a on a.id = s.current_session_id where s.id = $1", [school]),
    ).toBe("2026-27");
    const ayaan = await db.query(
      `select e.status, e.valid_to::text as to, a.left_on::text as left_on, a.leaving_reason
         from public.students s
         join public.student_admissions a on a.student_id = s.id
         join public.enrollments e on e.student_id = s.id and e.valid_to is not null and e.valid_from >= '2026-04-01'
        where s.school_id = $1 and s.full_name = 'Ayaan Mini'`,
      [school],
    );
    expect(ayaan.rows).toEqual([{ status: "withdrawn", to: "2026-08-31", left_on: "2026-08-31", leaving_reason: "Moved to another city" }]);
    // Every child still at school has one current place, in 2026-27.
    expect(
      await value(
        `select count(*)::int as v from public.enrollments e join public.academic_sessions a on a.id = e.session_id
          where e.school_id = $1 and e.valid_to is null and a.name = '2026-27'`,
        [school],
      ),
    ).toBe(20);
    // Ira's exemption from EVS ends her whole-Section EVS the day before.
    const ira = await db.query(
      `select se.source, se.status, se.valid_from::text as f, se.valid_to::text as t
         from public.subject_enrollments se
         join public.students s on s.id = se.student_id
         join public.subjects sj on sj.id = se.subject_id
        where s.school_id = $1 and s.full_name = 'Ira Mini' and sj.name = 'EVS' and se.valid_from >= '2026-04-01'
        order by se.valid_from`,
      [school],
    );
    expect(ira.rows).toEqual([
      { source: "section_default", status: "active", f: "2026-04-01", t: "2026-07-31" },
      { source: "chosen", status: "exempt", f: "2026-08-01", t: null },
    ]);
    // So does Vihaan's last December, in a session that has ended; in 5-A he takes EVS again.
    expect(await subjectLines(school, "Vihaan Mini", "EVS")).toEqual([
      { source: "section_default", status: "active", f: "2025-04-01", t: "2025-11-30" },
      { source: "chosen", status: "exempt", f: "2025-12-01", t: "2026-03-31" },
      { source: "section_default", status: "active", f: "2026-04-01", t: null },
    ]);
    // Diya's ended in January: she was back in 4-A's EVS group from 1 February.
    expect(await subjectLines(school, "Diya Mini", "EVS")).toEqual(DIYA_EVS);
    // The PTM moved from 25 to 18 July: the first is off the calendar from the moment the second was written.
    const ptm = await db.query(
      `select starts_on::text as day, removed_at, created_at, replaces_id is not null as replaces
         from public.calendar_days where school_id = $1 and kind = 'ptm' order by starts_on`,
      [school],
    );
    expect(ptm.rows.map((r) => [r.day, r.replaces, r.removed_at && iso(r.removed_at)])).toEqual([
      ["2026-07-18", true, null],
      ["2026-07-25", false, iso(ptm.rows[0].created_at)],
    ]);
  });

  it("keeps the package's own moments: a mark, a register line, a test's releases, a correction", async () => {
    const tz = "+05:30";
    expect(
      iso(
        await value(
          `select m.mark_changed_at as v from public.marks m join public.students s on s.id = m.student_id
             join public.assessments a on a.id = m.assessment_id
            where a.school_id = $1 and a.name = 'Annual examination' and s.full_name = 'Aanya Mini'`,
          [school],
        ),
      ),
    ).toBe(iso(new Date(`2026-03-06T17:00:00${tz}`)));
    expect(await value("select count(*)::int as v from public.attendance where school_id = $1 and marked_at is null", [school])).toBe(0);
    // The corrected test: published, shared, then unshared, unpublished,
    // published and shared again at the correction's moment.
    const steps = await db.query(
      `select r.step, r.at from public.assessment_releases r join public.assessments a on a.id = r.assessment_id
        where a.school_id = $1 and a.name = 'Periodic test 1' and a.conducted_on = '2026-07-15' order by r.seq`,
      [school],
    );
    const at = (s: string) => iso(new Date(`${s}${tz}`));
    expect(steps.rows.map((r) => [r.step, iso(r.at)])).toEqual([
      ["published", at("2026-07-20T15:30:00")],
      ["shared", at("2026-07-21T09:00:00")],
      ["unshared", at("2026-07-24T11:00:00")],
      ["unpublished", at("2026-07-24T11:00:00")],
      ["published", at("2026-07-24T11:00:00")],
      ["shared", at("2026-07-24T11:00:00")],
    ]);
    // Parents see the corrected mark as "Corrected on 24 July": changed after it was first shared.
    const corrected = await db.query(
      `select m.obtained_marks::float as marks, m.mark_changed_at > (
                select min(r.at) from public.assessment_releases r where r.assessment_id = a.id and r.step = 'shared'
              ) as corrected
         from public.marks m join public.assessments a on a.id = m.assessment_id
        where a.school_id = $1 and a.conducted_on = '2026-07-15' and m.obtained_marks is not null
        order by corrected desc, m.student_id
        limit 2`,
      [school],
    );
    expect(corrected.rows).toEqual([
      { marks: 12, corrected: true },
      { marks: expect.any(Number), corrected: false },
    ]);
  });

  it("adds nothing the second time", async () => {
    const report = await importPackage(db, MINI, { upTo: UP_TO });
    expect(report.problems).toEqual([]);
    for (const [kind, [loaded, , , leftOut]] of Object.entries(counts(report))) {
      expect([kind, loaded, leftOut]).toEqual([kind, 0, 0]);
    }
    expect(counts(report).children).toEqual([0, 21, 0, 0]);
    expect(counts(report).attendance).toEqual([0, 286, 10, 0]);
    // Sunita heads Sports until 31 January, after the loading day, so she
    // heads it now with no end yet, as a place that ends later loads as current.
    expect(
      await value(
        `select m.valid_to is null and m.head_to is null and m.is_head as v from public.department_members m
           join public.departments d on d.id = m.department_id where m.school_id = $1 and d.built_in_key = 'sports'`,
        [school],
      ),
    ).toBe(true);
  });

  it("loads what was waiting when the loading day moves on", async () => {
    const report = await importPackage(db, MINI, { upTo: "2027-03-31" });
    expect(report.problems).toEqual([]);
    const c = counts(report);
    expect([c.attendance, c.tests, c.marks, c.releases, c.remarks, c.notices, c.staff_leaves, c.substitutions, c.department_members, c.payslips]).toEqual([
      [10, 286, 0, 0],
      [1, 4, 0, 0],
      [9, 32, 0, 0],
      [1, 4, 0, 0],
      [1, 2, 0, 0],
      [1, 3, 0, 0],
      [1, 1, 0, 0],
      [1, 2, 0, 0],
      [1, 3, 0, 0],
      [1, 2, 0, 0],
    ]);
  });

  it("puts people in their departments and pays each month as Accounts' sheet records it", async () => {
    // Kiran, the admissions clerk who also keeps the salaries, in the Exam cell and
    // Sunita heading Sports from April to January, Arjun in the Library from
    // 1 November; each department is switched on once someone is in it, and
    // Sports, empty once the loading day passed Sunita's last day there, is
    // switched off with its work going to the Office, as an admin must switch
    // it off before its last member goes. Medical, which nobody is in, stays off.
    // Kiran is in the Office too, once: the package names her place there,
    // since Rahat puts nobody in it by itself (20261222050000).
    expect(
      await value(
        `select count(*)::int as v from public.department_members m join public.departments d on d.id = m.department_id
          where m.school_id = $1 and d.built_in_key = 'office' and m.staff_id = (select id from public.staff where school_id = $1 and full_name = 'Kiran Das Mini')`,
        [school],
      ),
    ).toBe(1);
    const members = await db.query(
      `select d.built_in_key as dept, st.full_name as who, m.valid_from::text as f, m.valid_to::text as t, m.is_head as head,
              m.head_to::text as head_to, d.is_on as dept_on, w.built_in_key as work_to
         from public.department_members m
         join public.departments d on d.id = m.department_id
         left join public.departments w on w.id = d.work_goes_to
         join public.staff st on st.id = m.staff_id
        where m.school_id = $1 and d.built_in_key <> 'office' order by m.valid_from, d.built_in_key`,
      [school],
    );
    expect(members.rows).toEqual([
      { dept: "exam_cell", who: "Kiran Das Mini", f: "2026-04-01", t: null, head: false, head_to: null, dept_on: true, work_to: null },
      { dept: "sports", who: "Sunita Rao Mini", f: "2026-04-01", t: "2027-01-31", head: true, head_to: "2027-01-31", dept_on: false, work_to: "office" },
      { dept: "library", who: "Arjun Mehta Mini", f: "2026-11-01", t: null, head: false, head_to: null, dept_on: true, work_to: null },
    ]);
    expect(await value("select is_on as v from public.departments where school_id = $1 and built_in_key = 'medical'", [school])).toBe(false);
    // One save a month, by Kiran, each payslip the first version, paid on
    // the 1st and adding up; Bhola's June pay before he left on 30 June.
    const pay = await db.query(
      `select p.month::text as month, st.full_name as who, p.version, p.paid_on::text as paid, p.net::float as net, p.adds_up,
              b.source, b.file_name as file, b.saved, r.full_name as by
         from public.payslips p
         join public.pay_batches b on b.id = p.batch_id
         join public.staff st on st.id = p.staff_id
         join public.staff r on r.id = b.recorded_by
        where p.school_id = $1 order by p.month`,
      [school],
    );
    expect(pay.rows).toEqual([
      { month: "2026-06-01", who: "Bhola Ram Mini", version: 1, paid: "2026-07-01", net: 6160, adds_up: true, source: "sheet", file: "Salaries June 2026.xlsx", saved: 1, by: "Kiran Das Mini" },
      { month: "2026-09-01", who: "Kiran Das Mini", version: 1, paid: "2026-10-01", net: 14560, adds_up: true, source: "sheet", file: "Salaries September 2026.xlsx", saved: 1, by: "Kiran Das Mini" },
      { month: "2026-10-01", who: "Kiran Das Mini", version: 1, paid: "2026-11-01", net: 14560, adds_up: true, source: "sheet", file: "Salaries October 2026.xlsx", saved: 1, by: "Kiran Das Mini" },
    ]);
  });

  it("loads the week, the leave and its substitutions as the screens write them", async () => {
    // Ravi's Monday: English in 5-A, Period 1 at 8:00, in Room 5.
    const week = await db.query(
      `select l.weekday, tp.name as period, tp.starts_at::text as starts, r.name as room, sj.name as subject,
              l.valid_from::text as f, l.valid_to::text as t
         from public.lessons l
         join public.staff st on st.id = l.staff_id
         join public.timetable_periods tp on tp.id = l.period_id
         join public.rooms r on r.id = l.room_id
         join public.teaching_groups g on g.id = l.teaching_group_id
         join public.subjects sj on sj.id = g.subject_id
        where l.school_id = $1 and st.full_name = 'Ravi Iyer Mini'
        order by l.weekday`,
      [school],
    );
    expect(week.rows).toEqual([
      { weekday: 1, period: "Period 1", starts: "08:00:00", room: "Room 5", subject: "English", f: "2026-04-01", t: "2027-03-31" },
      { weekday: 2, period: "Period 2", starts: "08:40:00", room: "Room 5", subject: "Mathematics", f: "2026-04-01", t: "2027-03-31" },
    ]);
    // His casual leave of 12 and 13 October, approved by the Principal, and
    // his earned-leave day of 10 November, approved by the admin (earned leave
    // is not in Rahat's starting list, so the load adds it as the admin
    // would, a kind of the school's own); each made the
    // absence that puts his lessons up for substitution.
    const leave = await db.query(
      `select coalesce(lt.built_in_key, lt.name || (case when lt.paid then ', paid, ' || lt.days || ' a ' || lt.allowance else '' end)) as type, l.starts_on::text as f, l.ends_on::text as t, l.state, l.source, d.role as decider,
              a.source as absence, a.starts_on::text as af, a.ends_on::text as at, a.staff_id = l.staff_id as his
         from public.staff_leaves l
         join public.leave_types lt on lt.id = l.leave_type_id
         join public.staff d on d.id = l.decided_by
         join public.staff_absences a on a.id = l.absence_id
        where l.school_id = $1 order by l.starts_on`,
      [school],
    );
    expect(leave.rows).toEqual([
      { type: "casual", f: "2026-10-12", t: "2026-10-13", state: "approved", source: "applied", decider: "principal", absence: "leave", af: "2026-10-12", at: "2026-10-13", his: true },
      { type: "Earned leave, paid, 30.0 a year", f: "2026-11-10", t: "2026-11-10", state: "approved", source: "applied", decider: "admin", absence: "leave", af: "2026-11-10", at: "2026-11-10", his: true },
    ]);
    // Each substitution names its lesson, its day, the substitute and the
    // Principal who confirmed it, and covers the absence his leave made.
    const subs = await db.query(
      `select s.on_date::text as day, tp.name as period, sub.full_name as substitute, c.full_name as confirmed_by,
              s.kind, s.cancelled_at is null as live, s.absence_id = l.absence_id as for_leave
         from public.substitutions s
         join public.lessons le on le.id = s.lesson_id
         join public.timetable_periods tp on tp.id = le.period_id
         join public.staff sub on sub.id = s.staff_id
         join public.staff c on c.id = s.confirmed_by
         join public.staff_leaves l on l.absence_id = s.absence_id
        where s.school_id = $1 order by s.on_date`,
      [school],
    );
    expect(subs.rows).toEqual([
      { day: "2026-10-12", period: "Period 1", substitute: "Arjun Mehta Mini", confirmed_by: "Meena Kapoor Mini", kind: "substitute", live: true, for_leave: true },
      { day: "2026-10-13", period: "Period 2", substitute: "Sunita Rao Mini", confirmed_by: "Meena Kapoor Mini", kind: "substitute", live: true, for_leave: true },
      { day: "2026-11-10", period: "Period 2", substitute: "Arjun Mehta Mini", confirmed_by: "Meena Kapoor Mini", kind: "substitute", live: true, for_leave: true },
    ]);
  });

  it("signs in a member of staff and a parent, whose family is then confirmed, and changes nothing the second time", async () => {
    const dir = mkdtempSync(join(tmpdir(), "rahat-people-"));
    made.push(dir);
    const path = join(dir, "people.json");
    writeFileSync(
      path,
      JSON.stringify({
        school: "mini-school",
        source: "mini-school",
        people: [
          { email: "ravi@mini-school.test", staff: "st-t1", why: "A teacher" },
          { email: "Mother1@mini-school.test", guardian: "g-01-m", why: "A mother" },
          { email: "nobody@mini-school.test", staff: "st-nobody", why: "Not in the package" },
        ],
      }),
    );
    const people = readPeople(path);
    const first = await signIn(db, people);
    expect(first.map((r) => [r.email, r.staff, r.children, r.created, r.problem])).toEqual([
      ["ravi@mini-school.test", "Ravi Iyer Mini", [], true, null],
      ["mother1@mini-school.test", null, ["Aanya Mini"], true, null],
      ["nobody@mini-school.test", null, [], false, "that member of staff is not loaded"],
    ]);
    // The confirmation is the parent's own: confirmed_by is their sign-in.
    const links = await db.query(
      `select sg.confirmed_at is not null and sg.confirmed_by = g.user_id as own
         from public.student_guardians sg join public.guardians g on g.id = sg.guardian_id
        where g.email = 'mother1@mini-school.test'`,
    );
    expect(links.rows).toEqual([{ own: true }]);
    const staff = await db.query("select count(*)::int as n from public.staff s join auth.users u on u.id = s.user_id where u.email = 'ravi@mini-school.test'");
    expect(staff.rows[0].n).toBe(1);

    const again = await signIn(db, people);
    expect(again.map((r) => [r.created, r.problem === null])).toEqual([
      [false, true],
      [false, true],
      [false, false],
    ]);
  });

  it("signs in a driver to his own bus only, and changes nothing the second time", async () => {
    const { dir, edit } = copyOfMini("driver-signs-in");
    edit("staff", (r) => (r.id === "st-gar" ? { ...r, designation: "Driver" } : r));
    await createSchool(db, parseCreateArgs(["--package", dir, "--admin-email", "admin@driver-signs-in.test"]));
    expect((await importPackage(db, dir, { upTo: UP_TO })).problems).toEqual([]);
    const path = join(dir, "people.json");
    const { source } = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
    writeFileSync(path, JSON.stringify({ school: "driver-signs-in", source, people: [{ email: "bhola@driver-signs-in.test", staff: "st-gar", why: "A driver" }] }));
    for (const created of [true, false]) {
      expect((await signIn(db, readPeople(path))).map((r) => [r.staff, r.created, r.problem])).toEqual([["Bhola Ram Mini", created, null]]);
      const { rows } = await db.query(
        "select s.user_id, u.email from public.staff s join auth.users u on u.id = s.bus_user_id where s.email = 'bhola@driver-signs-in.test'",
      );
      expect(rows).toEqual([{ user_id: null, email: "bhola@driver-signs-in.test" }]);
    }
  }, testLimit(20000));

  it("leaves out a record a rule refuses, names it, and loads the rest", async () => {
    const { dir, edit } = copyOfMini("spoiled-school");
    // A mark above its test's maximum, and a second Class teacher for 4-A.
    edit("marks", (r) => (r.test === "tst-26-4-eng" && r.child === "ch-11" ? { ...r, marks: 25 } : r));
    edit("responsibilities", (r) => (r.id === "r-exam" ? { ...r, code: "class_teacher", section: "s26-4a" } : r));

    await createSchool(db, parseCreateArgs(["--package", dir, "--admin-email", "admin@spoiled-school.test"]));
    const report = await importPackage(db, dir, { upTo: UP_TO });
    expect(report.problems).toEqual([
      { kind: "responsibilities", key: "r-exam", problem: expect.stringMatching(/already has a Class teacher on those dates/) },
      { kind: "marks", key: "tst-26-4-eng ch-11", problem: expect.stringMatching(/cannot be above the test's maximum/) },
    ]);
    const c = counts(report);
    expect(c.responsibilities).toEqual([5, 0, 0, 1]);
    expect(c.marks).toEqual([31, 0, 9, 1]);
    expect(c.children).toEqual([21, 0, 0, 0]);
    // The English test of 4-A stays unpublished while a mark of it is out.
    expect(c.releases).toEqual([3, 0, 1, 0]);
    const english = () =>
      db.query(
        `select a.published_at is not null as published, count(m.id)::int as marks
           from public.assessments a join public.schools s on s.id = a.school_id
           left join public.marks m on m.assessment_id = a.id
          where s.slug = 'spoiled-school' and a.conducted_on = '2026-07-16'
          group by a.id`,
      );
    expect((await english()).rows).toEqual([{ published: false, marks: 9 }]);

    // Put right, the package loads the rest: the mark, then the publishing.
    for (const kind of ["marks", "responsibilities"]) cpSync(join(MINI, `${kind}.jsonl`), join(dir, `${kind}.jsonl`));
    const again = await importPackage(db, dir, { upTo: UP_TO });
    expect(again.problems).toEqual([]);
    expect([counts(again).responsibilities, counts(again).marks, counts(again).releases]).toEqual([
      [1, 5, 0, 0],
      [1, 31, 9, 0],
      [1, 3, 0, 0],
    ]);
    expect((await english()).rows).toEqual([{ published: true, marks: 10 }]);
  });

  it("names and leaves out a lesson that puts a teacher in two classes at once, and loads the rest", async () => {
    const { dir, add } = copyOfMini("clash-school");
    // Ravi already teaches English in 5-A in Monday's Period 1.
    add("lessons", [
      { id: "les-4a-mat-mon-1", session: "s26", period: "per-26-1", weekday: 1, group: "g-s26-4a-mat", staff: "st-t1", from: "2026-04-01", to: "2027-03-31" },
    ]);
    await createSchool(db, parseCreateArgs(["--package", dir, "--admin-email", "admin@clash-school.test"]));
    const report = await importPackage(db, dir, { upTo: UP_TO });
    expect(report.problems).toEqual([
      { kind: "lessons", key: "les-4a-mat-mon-1", problem: expect.stringMatching(/already teaches or covers another class then/) },
    ]);
    expect(counts(report).lessons).toEqual([3, 0, 0, 1]);
    expect(counts(report).substitutions).toEqual([2, 0, 1, 0]);
  });

  it("leaves a department the admin switched off, even when a later member joins it, and a salary sheet Accounts saved in Rahat as they were", async () => {
    const { dir, add } = copyOfMini("own-choices-school");
    // Arjun joins the Exam cell on 15 January, after the admin has switched it off.
    add("department_members", [{ id: "dm-t3-exams", department: "exam_cell", staff: "st-t3", from: "2027-01-15" }]);
    // Kiran's November pay has paise in it: HRA of 1,250.57 rupees.
    add("payslips", [
      {
        id: "pay-off-2026-11", staff: "st-off", month: "2026-11-01",
        lines: [{ label: "Basic", amount: 12000, side: "earning" }, { label: "HRA", amount: 1250.57, side: "earning" }],
        net: 13250.57, paid_on: "2026-12-01", recorded_by: "st-off", recorded_at: "2026-12-01T11:00:00+05:30",
      },
    ]);
    await createSchool(db, parseCreateArgs(["--package", dir, "--admin-email", "admin@own-choices-school.test"]));
    expect((await importPackage(db, dir, { upTo: UP_TO })).problems).toEqual([]);
    const own = await value("select id as v from public.schools where slug = 'own-choices-school'");
    const office = await value("select id as v from public.departments where school_id = $1 and built_in_key = 'office'", [own]);
    // The admin switches the Exam cell off and sends its work to the Office, and
    // Kiran uploads a November sheet of her own in Rahat.
    await db.query("update public.departments set is_on = false, work_goes_to = $2 where school_id = $1 and built_in_key = 'exam_cell'", [own, office]);
    const kiran = await value("select id as v from public.staff where school_id = $1 and full_name = 'Kiran Das Mini'", [own]);
    const hers = await value(
      `insert into public.pay_batches (school_id, month, source, file_name, file_sha256, layout, recorded_by, saved, unchanged)
       values ($1, '2026-11-01', 'sheet', 'Salaries November 2026.xlsx', repeat('a', 64), '{}'::jsonb, $2, 3, 2) returning id as v`,
      [own, kiran],
    );
    const report = await importPackage(db, dir, { upTo: "2027-03-31" });
    expect(report.problems).toEqual([]);
    expect(counts(report).department_members).toEqual([2, 3, 0, 0]);
    expect(
      (await db.query("select is_on, work_goes_to = $2 as to_office from public.departments where school_id = $1 and built_in_key = 'exam_cell'", [own, office])).rows,
    ).toEqual([{ is_on: false, to_office: true }]);
    expect((await db.query("select saved, unchanged from public.pay_batches where id = $1", [hers])).rows).toEqual([{ saved: 3, unchanged: 2 }]);
    expect(
      (
        await db.query(
          `select p.batch_id = $2 as in_hers, b.saved, p.lines -> 1 ->> 'amount' as hra, p.adds_up
             from public.payslips p join public.pay_batches b on b.id = p.batch_id
            where p.school_id = $1 and p.month = '2026-11-01'`,
          [own, hers],
        )
      ).rows,
    ).toEqual([{ in_hers: false, saved: 1, hra: "1250.57", adds_up: true }]);
  });

  it("leaves out leave on days already on leave, a substitution that could not happen, and a leaver's later department and pay, and keeps leave approved after the loading day waiting", async () => {
    const { dir, add, edit } = copyOfMini("odd-leave-school");
    add("staff_leaves", [
      // Ravi is already on casual leave on 12 and 13 October.
      { id: "lv-t1-again", staff: "st-t1", type: "medical", starts_on: "2026-10-13", ends_on: "2026-10-14", applied_at: "2026-10-10T15:00:00+05:30", decided_by: "st-pri", decided_at: "2026-10-10T16:00:00+05:30" },
      // Sunita applies on 29 October; the Principal approves on 1 November, after the loading day.
      { id: "lv-t2-late", staff: "st-t2", type: "casual", starts_on: "2026-11-02", ends_on: "2026-11-02", applied_at: "2026-10-29T15:00:00+05:30", decided_by: "st-pri", decided_at: "2026-11-01T09:00:00+05:30" },
    ]);
    add("substitutions", [
      // Ravi's Monday English lesson is not taught on Tuesday 13 October.
      { id: "sub-wrong-day", lesson: "les-5a-eng-mon-1", on_date: "2026-10-13", leave: "lv-t1-oct", staff: "st-t3", confirmed_by: "st-pri", confirmed_at: "2026-10-13T07:20:00+05:30" },
      // Sunita teaches 4-A in Monday's Period 1, so she cannot take 5-A then.
      { id: "sub-busy", lesson: "les-5a-eng-mon-1", on_date: "2026-10-12", leave: "lv-t1-oct", staff: "st-t2", confirmed_by: "st-pri", confirmed_at: "2026-10-12T07:10:00+05:30" },
      // Bhola left the school on 30 June.
      { id: "sub-left", lesson: "les-5a-eng-mon-1", on_date: "2026-10-12", leave: "lv-t1-oct", staff: "st-gar", confirmed_by: "st-pri", confirmed_at: "2026-10-12T07:15:00+05:30" },
    ]);
    // 5-A's Mathematics group closes on 13 October, so its Tuesday lesson is not taught that day.
    edit("groups", (r) => (r.id === "g-s26-5a-mat" ? { ...r, closed_on: "2026-10-13" } : r));
    // Bhola left on 30 June: he joins no department and draws no pay after it.
    add("department_members", [{ id: "dm-gar-sports", department: "sports", staff: "st-gar", from: "2026-07-01" }]);
    add("payslips", [
      { id: "pay-gar-2026-07", staff: "st-gar", month: "2026-07-01", lines: [{ label: "Basic", amount: 7000, side: "earning" }], net: 7000, paid_on: "2026-08-01", recorded_by: "st-off", recorded_at: "2026-08-01T11:00:00+05:30" },
      // Kiran's September pay a second time.
      { id: "pay-off-2026-09-again", staff: "st-off", month: "2026-09-01", lines: [{ label: "Basic", amount: 12000, side: "earning" }], net: 12000, paid_on: "2026-10-01", recorded_by: "st-off", recorded_at: "2026-10-01T11:00:00+05:30" },
    ]);
    await createSchool(db, parseCreateArgs(["--package", dir, "--admin-email", "admin@odd-leave-school.test"]));
    const report = await importPackage(db, dir, { upTo: UP_TO });
    expect(report.problems).toEqual([
      { kind: "department_members", key: "dm-gar-sports", problem: expect.stringMatching(/last day at the school is before the membership begins/) },
      { kind: "staff_leaves", key: "lv-t1-again", problem: "they already have leave on some of those days" },
      { kind: "substitutions", key: "sub-oct-13", problem: "the lesson is not taught that day" },
      { kind: "substitutions", key: "sub-wrong-day", problem: "the lesson is not taught that day" },
      { kind: "substitutions", key: "sub-busy", problem: "the substitute teaches or substitutes in another class then" },
      { kind: "substitutions", key: "sub-left", problem: "the substitute has left the school by then" },
      { kind: "payslips", key: "pay-gar-2026-07", problem: "they are not on the staff that month" },
      { kind: "payslips", key: "pay-off-2026-09-again", problem: "they already have a payslip for that month" },
    ]);
    expect(counts(report).staff_leaves).toEqual([1, 0, 2, 1]);
    expect(counts(report).substitutions).toEqual([1, 0, 1, 4]);
    expect(counts(report).department_members).toEqual([3, 0, 1, 1]);
    expect(counts(report).payslips).toEqual([2, 0, 1, 2]);
  });

  it("calls off a substitution its substitute can no longer take once her own leave is approved on a later loading day", async () => {
    const { dir, edit, add } = copyOfMini("away-school");
    // Ravi's earned day of 10 November is approved on 5 November, and Arjun
    // is booked to take his Tuesday Mathematics on 6 November.
    edit("staff_leaves", (r) =>
      r.id === "lv-t1-nov" ? { ...r, applied_at: "2026-11-05T15:00:00+05:30", decided_at: "2026-11-05T15:30:00+05:30" } : r,
    );
    edit("substitutions", (r) => (r.id === "sub-nov-10" ? { ...r, confirmed_at: "2026-11-06T10:00:00+05:30" } : r));
    // On 9 November Arjun's own leave for 10 November is approved.
    add("staff_leaves", [
      { id: "lv-t3-nov", staff: "st-t3", type: "casual", starts_on: "2026-11-10", ends_on: "2026-11-10", applied_at: "2026-11-09T14:00:00+05:30", decided_by: "st-pri", decided_at: "2026-11-09T16:00:00+05:30" },
    ]);
    const away = (await createSchool(db, parseCreateArgs(["--package", dir, "--admin-email", "admin@away-school.test"]))).schoolId;
    const nov10 = () =>
      db.query(
        `select s.cancelled_why as why, c.role as by, s.cancelled_at = '2026-11-09T16:00:00+05:30'::timestamptz as at_approval
           from public.substitutions s left join public.staff c on c.id = s.cancelled_by
          where s.school_id = $1 and s.on_date = '2026-11-10'`,
        [away],
      );
    expect((await importPackage(db, dir, { upTo: "2026-11-06" })).problems).toEqual([]);
    expect((await nov10()).rows).toEqual([{ why: null, by: null, at_approval: null }]);
    expect((await importPackage(db, dir, { upTo: "2026-11-30" })).problems).toEqual([]);
    expect((await nov10()).rows).toEqual([{ why: "substitute_away", by: "principal", at_approval: true }]);
  });

  it("calls off the same substitution when everything loads in one go", async () => {
    const { dir, edit, add } = copyOfMini("away-once-school");
    edit("staff_leaves", (r) =>
      r.id === "lv-t1-nov" ? { ...r, applied_at: "2026-11-05T15:00:00+05:30", decided_at: "2026-11-05T15:30:00+05:30" } : r,
    );
    edit("substitutions", (r) => (r.id === "sub-nov-10" ? { ...r, confirmed_at: "2026-11-06T10:00:00+05:30" } : r));
    add("staff_leaves", [
      { id: "lv-t3-nov", staff: "st-t3", type: "casual", starts_on: "2026-11-10", ends_on: "2026-11-10", applied_at: "2026-11-09T14:00:00+05:30", decided_by: "st-pri", decided_at: "2026-11-09T16:00:00+05:30" },
    ]);
    const once = (await createSchool(db, parseCreateArgs(["--package", dir, "--admin-email", "admin@away-once-school.test"]))).schoolId;
    const report = await importPackage(db, dir, { upTo: "2026-11-30" });
    expect(report.problems).toEqual([]);
    const nov10 = await db.query(
      `select s.cancelled_why as why, c.role as by, s.cancelled_at = '2026-11-09T16:00:00+05:30'::timestamptz as at_approval
         from public.substitutions s left join public.staff c on c.id = s.cancelled_by
        where s.school_id = $1 and s.on_date = '2026-11-10'`,
      [once],
    );
    expect(nov10.rows).toEqual([{ why: "substitute_away", by: "principal", at_approval: true }]);
  });

  it("keeps the order of days across loading days: the current session, exemptions before their place ends, a mark with its test's publishing", async () => {
    const { dir, edit, add } = copyOfMini("later-school");
    // The package names no current session: the loading day's is current.
    edit("sessions", (r) => ({ ...r, current: undefined }));
    // Kabir is exempt from EVS twice in 4-A: in November, and from 15 December to 15 January.
    const kabir = { child: "ch-04", session: "s25", subject: "evs", exempt: true };
    add("subject_choices", [
      { id: "sc-ch-04-evs-1", ...kabir, from: "2025-11-01", to: "2025-11-30" },
      { id: "sc-ch-04-evs-2", ...kabir, from: "2025-12-15", to: "2026-01-15" },
    ]);
    // The Hindi test of 28 October is published on 2 November, and its
    // marks do not say when they were given.
    edit("tests", (r) => (r.id === "tst-26-5-hin" ? { ...r, published_at: "2026-11-02T10:00:00+05:30", published_by: "st-t3" } : r));
    edit("marks", (r) => (r.test === "tst-26-5-hin" ? { ...r, given_at: undefined } : r));
    const later = (await createSchool(db, parseCreateArgs(["--package", dir, "--admin-email", "admin@later-school.test"]))).schoolId;
    const hindiMarks = () =>
      db.query(
        `select m.mark_changed_at as at from public.marks m join public.assessments a on a.id = m.assessment_id
          where a.school_id = $1 and a.name = 'Periodic test 2' and a.component = 'oral'`,
        [later],
      );

    const current = () =>
      value("select a.name as v from public.schools s join public.academic_sessions a on a.id = s.current_session_id where s.id = $1", [later]);

    // Loaded to 15 November 2025 first: the children's places in 4-A are
    // current, Kabir's first exemption is in and still open, and the
    // exemptions from 1 December on wait.
    expect((await importPackage(db, dir, { upTo: "2025-11-15" })).problems).toEqual([]);
    expect(await current()).toBe("2025-26");
    const second = await importPackage(db, dir, { upTo: UP_TO });
    expect(second.problems).toEqual([]);
    expect(await current()).toBe("2026-27");
    expect(await subjectLines(later, "Vihaan Mini", "EVS")).toEqual([
      { source: "section_default", status: "active", f: "2025-04-01", t: "2025-11-30" },
      { source: "chosen", status: "exempt", f: "2025-12-01", t: "2026-03-31" },
      { source: "section_default", status: "active", f: "2026-04-01", t: null },
    ]);
    expect(await subjectLines(later, "Diya Mini", "EVS")).toEqual(DIYA_EVS);
    // Kabir's first exemption ended before his second began.
    expect(await subjectLines(later, "Kabir Mini", "EVS")).toEqual([
      { source: "section_default", status: "active", f: "2025-04-01", t: "2025-10-31" },
      { source: "chosen", status: "exempt", f: "2025-11-01", t: "2025-11-30" },
      { source: "section_default", status: "active", f: "2025-12-01", t: "2025-12-14" },
      { source: "chosen", status: "exempt", f: "2025-12-15", t: "2026-01-15" },
      { source: "section_default", status: "active", f: "2026-01-16", t: "2026-03-31" },
      { source: "section_default", status: "active", f: "2026-04-01", t: null },
    ]);
    // The Hindi marks count as given on 2 November, after this loading day.
    expect((await hindiMarks()).rows).toEqual([]);
    expect(counts(second).marks).toEqual([30, 0, 11, 0]);

    expect((await importPackage(db, dir, { upTo: "2027-03-31" })).problems).toEqual([]);
    expect((await hindiMarks()).rows.map((m) => iso(m.at))).toEqual([
      iso(new Date("2026-11-02T10:00:00+05:30")),
      iso(new Date("2026-11-02T10:00:00+05:30")),
    ]);
  });

  // Heavy: up to 3 seconds on GitHub's machines, against a default limit of 5, so it takes a limit of its own (#1266).
  it("ends an exemption in the Section the child moved to, over one loading day or several", async () => {
    // Reyansh starts 2025-26 in 4-B, is exempt from EVS from June to August,
    // and moves to 4-A on 15 July: EVS comes back in 4-A from 1 September.
    const reyansh = [
      { source: "section_default", status: "active", f: "2025-04-01", t: "2025-05-31" },
      { source: "chosen", status: "exempt", f: "2025-06-01", t: "2025-08-31" },
      { source: "section_default", status: "active", f: "2025-09-01", t: "2026-03-31" },
      { source: "section_default", status: "active", f: "2026-04-01", t: null },
    ];
    for (const [n, days] of [[UP_TO], ["2025-07-01", UP_TO], ["2025-08-15", UP_TO]].entries()) {
      const slug = `moving-school-${n}`;
      const { dir, edit, add } = copyOfMini(slug);
      add("sections", [{ id: "s25-4b", session: "s25", class: "c4", name: "B", capacity: 30 }]);
      add("groups", [{ id: "g-s25-4b-evs", session: "s25", subject: "evs", kind: "whole_section", sections: ["s25-4b"] }]);
      edit("places", (r) =>
        r.id === "p-ch-06-25" ? { ...r, section: "s25-4b", to: "2025-07-14", ended_as: "section_changed" } : r,
      );
      add("places", [
        { id: "p-ch-06-25-4a", child: "ch-06", section: "s25-4a", from: "2025-07-15", to: "2026-03-31", ended_as: "promoted", roll_no: "6" },
      ]);
      add("subject_choices", [
        { id: "sc-ch-06-evs", child: "ch-06", session: "s25", subject: "evs", from: "2025-06-01", to: "2025-08-31", exempt: true },
      ]);
      const school = (await createSchool(db, parseCreateArgs(["--package", dir, "--admin-email", `admin@${slug}.test`]))).schoolId;
      for (const upTo of days) expect((await importPackage(db, dir, { upTo })).problems).toEqual([]);
      expect(await subjectLines(school, "Reyansh Mini", "EVS")).toEqual(reyansh);
    }
  }, testLimit(20000));

  it("a driver and a bus attendant whom an older package calls support come in as Driver and Marshal", async () => {
    for (const [title, kind] of [["Driver", "driver"], ["Bus Attendant", "marshal"]]) {
      const slug = `older-package-${kind}`;
      const { dir, edit } = copyOfMini(slug);
      edit("staff", (r) => (r.id === "st-gar" ? { ...r, designation: title } : r));
      await createSchool(db, parseCreateArgs(["--package", dir, "--admin-email", `admin@${slug}.test`]));
      expect((await importPackage(db, dir, { upTo: UP_TO })).problems).toEqual([]);
      const { rows } = await db.query(
        `select k.built_in_key as kind, d.name as title from public.staff st join public.schools s on s.id = st.school_id
           join public.staff_kinds k on k.id = st.kind_id join public.staff_designations d on d.id = st.designation_id
          where s.slug = $1 and st.full_name = 'Bhola Ram Mini'`,
        [slug],
      );
      expect(rows).toEqual([{ kind, title }]);
    }
  }, testLimit(20000));

  it("keeps what a member of staff left out did waiting until they are in", async () => {
    const { dir, edit } = copyOfMini("notice-school");
    // 4-A's English group, which she teaches, closed on 15 October.
    edit("groups", (r) => (r.id === "g-s26-4a-eng" ? { ...r, closed_on: "2026-10-15" } : r));
    const staff = join(dir, "staff.jsonl");
    // Sunita's post title belongs to the Principal, so she is left out.
    writeFileSync(
      staff,
      readFileSync(staff, "utf8").replace('"designation":"PRT","joined_on":"2020-07-01"', '"designation":"Principal","joined_on":"2020-07-01"'),
    );
    await createSchool(db, parseCreateArgs(["--package", dir, "--admin-email", "admin@notice-school.test"]));
    const first = await importPackage(db, dir, { upTo: UP_TO });
    expect(first.problems).toEqual(
      expect.arrayContaining([
        { kind: "notices", key: "n-staff", problem: "1 of the people it reached was not loaded (st-t2)" },
        { kind: "releases", key: "tst-26-4-eng", problem: "st-t2, who published it, was not loaded" },
      ]),
    );
    // The 116 register lines she marked up to the loading day wait too.
    expect(counts(first).attendance).toEqual([170, 0, 10, 116]);
    const sunita = () =>
      db.query(
        `select (select n.recipient_count from public.notices n where n.school_id = s.id and n.audience = 'staff') as notice,
                (select st.full_name from public.assessments a join public.staff st on st.id = a.published_by
                  where a.school_id = s.id and a.conducted_on = '2026-07-16') as published_by,
                (select count(*)::int from public.attendance a join public.staff st on st.id = a.marked_by
                  where a.school_id = s.id and st.full_name = 'Sunita Rao Mini') as marked
           from public.schools s where s.slug = 'notice-school'`,
      );
    expect((await sunita()).rows).toEqual([{ notice: null, published_by: null, marked: 0 }]);
    // Her group stays open, so she can still be given it.
    const english = () =>
      db.query(
        `select g.closed_on::text as closed, (select count(*)::int from public.teaching_assignments ta where ta.teaching_group_id = g.id) as teachers
           from public.import_records ir join public.teaching_groups g on g.id = ir.rahat_id join public.schools s on s.id = ir.school_id
          where s.slug = 'notice-school' and ir.kind = 'groups' and ir.source_id = 'g-s26-4a-eng'`,
      );
    expect((await english()).rows).toEqual([{ closed: null, teachers: 0 }]);

    // Put right, the next run brings in all she did.
    cpSync(join(MINI, "staff.jsonl"), staff);
    const again = await importPackage(db, dir, { upTo: UP_TO });
    expect(again.problems).toEqual([]);
    expect(counts(again).notices).toEqual([1, 2, 1, 0]);
    expect((await sunita()).rows).toEqual([{ notice: 3, published_by: "Sunita Rao Mini", marked: 116 }]);
    expect((await english()).rows).toEqual([{ closed: "2026-10-15", teachers: 1 }]);
  });

  it("loads inside the caller's own transaction, where nothing stays unless the caller commits, and points at records the school already has", async () => {
    // How a week-two plan loads the school's own lists in its one transaction (lib/adapting/apply-lists-db.ts).
    const { dir, edit } = copyOfMini("inside-school");
    edit("marks", (r) => (r.test === "tst-26-4-eng" && r.child === "ch-11" ? { ...r, marks: 25 } : r));
    const school = (await createSchool(db, parseCreateArgs(["--package", dir, "--admin-email", "admin@inside-school.test"]))).schoolId;
    const klass = (await db.query("insert into public.class_levels (school_id, name, short_name, sort_order, standard_level) values ($1, 'Class IV', '4', 7, 4) returning id", [school])).rows[0].id;
    const held = async () =>
      (
        await db.query(
          `select (select count(*)::int from public.students where school_id = $1) as children,
                  (select count(*)::int from public.class_levels where school_id = $1) as classes,
                  (select count(*)::int from public.import_records where school_id = $1 and kind = 'classes') as noted`,
          [school],
        )
      ).rows[0];
    const known = { classes: new Map([["c4", klass]]) };

    await db.query("begin");
    const first = await importPackage(db, dir, { upTo: UP_TO, inside: true, known });
    // A refused record is still left out by itself, in the one transaction that goes on.
    expect(first.problems.map((p) => p.key)).toEqual(["tst-26-4-eng ch-11"]);
    expect(counts(first).children).toEqual([21, 0, 0, 0]);
    expect(await held()).toEqual({ children: 21, classes: 2, noted: 1 });
    await db.query("rollback");
    expect(await held()).toEqual({ children: 0, classes: 1, noted: 0 });

    await db.query("begin");
    await importPackage(db, dir, { upTo: UP_TO, inside: true, known });
    await db.query("commit");
    // Class V came with the package; Class IV is the one the school had, and is not noted as the package's.
    expect(await held()).toEqual({ children: 21, classes: 2, noted: 1 });
  }, testLimit(20000));

  // Heavy: up to 3 seconds on GitHub's machines, against a default limit of 5, so it takes a limit of its own (#1266).
  it("ends a leaver's choice of a group on their last day, and on its own day when that came first (#981)", async () => {
    // Ayaan left on 31 August. His Hindi group: the file ends it on 31 July, or forgets to end it at all.
    const hindi = (schoolId: string) => subjectLines(schoolId, "Ayaan Mini", "Hindi");
    for (const [n, to, days, ends] of [
      // Loaded in one go, the choice never ended in the file: it ends with him.
      [0, undefined, [UP_TO], "2026-08-31"],
      // Loaded on 15 July with the choice still open, then to the loading day: its own end, a month before he left.
      [1, "2026-07-31", ["2026-07-15", UP_TO], "2026-07-31"],
      // And never ended in the file, across the same two days.
      [2, undefined, ["2026-07-15", UP_TO], "2026-08-31"],
      // The file ends it a month after he left: he holds no group after his last day.
      [3, "2026-09-30", [UP_TO], "2026-08-31"],
      // The same, first loaded while he was still at the school, and first loaded after he had left.
      [4, "2026-09-30", ["2026-07-15", UP_TO], "2026-08-31"],
      [5, "2026-09-30", ["2026-09-10", UP_TO], "2026-08-31"],
    ] as const) {
      const slug = `leaver-school-${n}`;
      const { dir, edit } = copyOfMini(slug);
      edit("subject_choices", (r) => (r.id === "sc-ch-10" ? { ...r, to } : r));
      const leaver = (await createSchool(db, parseCreateArgs(["--package", dir, "--admin-email", `admin@${slug}.test`]))).schoolId;
      for (const upTo of days) expect((await importPackage(db, dir, { upTo })).problems, slug).toEqual([]);
      expect(await hindi(leaver), slug).toEqual([{ source: "chosen", status: "active", f: "2026-04-01", t: ends }]);
    }
  }, testLimit(20000));

  it("closes a group on its closing day for a child whose last day the load wrote after it (#1021)", async () => {
    // Ayaan left on 31 August; 5-A's EVS stopped being taught to the whole Section on 1 August. The load ends his
    // place, and his EVS with it, before it closes the group, which waits for everyone who joins it to be in.
    for (const [n, days] of [
      [0, [UP_TO]],
      [1, ["2026-07-15", UP_TO]],
    ] as const) {
      const slug = `closed-evs-school-${n}`;
      const { dir, edit } = copyOfMini(slug);
      edit("groups", (r) => (r.id === "g-s26-5a-evs" ? { ...r, closed_on: "2026-08-01" } : r));
      const closed = (await createSchool(db, parseCreateArgs(["--package", dir, "--admin-email", `admin@${slug}.test`]))).schoolId;
      for (const upTo of days) expect((await importPackage(db, dir, { upTo })).problems, slug).toEqual([]);
      const thisYear = async (child: string) => (await subjectLines(closed, child, "EVS")).filter((l) => l.f >= "2026-04-01");
      // Before, the history showed Ayaan alone in the closed group from 2 to 31 August.
      expect(await thisYear("Ayaan Mini"), slug).toEqual([{ source: "section_default", status: "active", f: "2026-04-01", t: "2026-08-01" }]);
      expect(await thisYear("Aanya Mini"), slug).toEqual([{ source: "section_default", status: "active", f: "2026-04-01", t: "2026-08-01" }]);
    }
  });

  it("names and leaves out a choice that begins after its group closed, and still closes the group (#1021)", async () => {
    const slug = "late-choice-school";
    const { dir, edit, add } = copyOfMini(slug);
    edit("groups", (r) => (r.id === "g-s26-5-san" ? { ...r, closed_on: "2026-08-01" } : r));
    add("subject_choices", [{ id: "sc-ch-01-san", child: "ch-01", session: "s26", subject: "san", group: "g-s26-5-san", from: "2026-08-15" }]);
    const late = (await createSchool(db, parseCreateArgs(["--package", dir, "--admin-email", `admin@${slug}.test`]))).schoolId;
    const report = await importPackage(db, dir, { upTo: UP_TO });
    expect(report.problems).toEqual([
      { kind: "subject_choices", key: "sc-ch-01-san", problem: "it begins after its group closed on 2026-08-01" },
    ]);
    expect(counts(report).subject_choices).toEqual([13, 0, 0, 1]);
    expect(
      await value("select closed_on::text as v from public.teaching_groups where school_id = $1 and name = 'Sanskrit (5-A)'", [late]),
    ).toBe("2026-08-01");
    expect(await subjectLines(late, "Aanya Mini", "Sanskrit")).toEqual([]);
    // The second run names it again and loads nothing more.
    const again = await importPackage(db, dir, { upTo: UP_TO });
    expect(again.problems.map((p) => p.key)).toEqual(["sc-ch-01-san"]);
  });

  it("names and leaves out a teacher whose teaching begins after its group closed, loads one who begins on the closing day, and still closes the group (#1065)", async () => {
    const slug = "late-teacher-school";
    const { dir, edit, add } = copyOfMini(slug);
    edit("groups", (r) => (r.id === "g-s26-5-san" ? { ...r, closed_on: "2026-08-01" } : r));
    add("teaching", [
      { id: "t-s26-5-san-late", staff: "st-t2", group: "g-s26-5-san", from: "2026-08-15" },
      // Beginning on the closing day itself is not after it: loaded, ending that day.
      { id: "t-s26-5-san-closing-day", staff: "st-t1", group: "g-s26-5-san", from: "2026-08-01" },
    ]);
    const late = (await createSchool(db, parseCreateArgs(["--package", dir, "--admin-email", `admin@${slug}.test`]))).schoolId;
    const report = await importPackage(db, dir, { upTo: UP_TO });
    expect(report.problems).toEqual([{ kind: "teaching", key: "t-s26-5-san-late", problem: "it begins after its group closed on 2026-08-01" }]);
    expect(
      await value("select closed_on::text as v from public.teaching_groups where school_id = $1 and name = 'Sanskrit (5-A)'", [late]),
    ).toBe("2026-08-01");
    // The teacher who taught it and the one who began on its closing day are on record, both ended on the closing day.
    expect(
      (
        await db.query(
          `select ta.valid_from::text as f, ta.valid_to::text as t from public.teaching_assignments ta
             join public.teaching_groups g on g.id = ta.teaching_group_id
            where g.school_id = $1 and g.name = 'Sanskrit (5-A)'
            order by ta.valid_from`,
          [late],
        )
      ).rows,
    ).toEqual([{ f: "2026-04-01", t: "2026-08-01" }, { f: "2026-08-01", t: "2026-08-01" }]);
    // The second run names it again and loads nothing more.
    const again = await importPackage(db, dir, { upTo: UP_TO });
    expect(again.problems.map((p) => p.key)).toEqual(["t-s26-5-san-late"]);
  });

  it("leaves a child admitted again since the leaving it loaded in the group they were ticked into (#981)", async () => {
    const slug = "back-school";
    const { dir } = copyOfMini(slug);
    const school = (await createSchool(db, parseCreateArgs(["--package", dir, "--admin-email", `admin@${slug}.test`]))).schoolId;
    expect((await importPackage(db, dir, { upTo: "2026-09-30" })).problems).toEqual([]);
    // On the screens since: the office admits Ayaan again on 5 October, back into 5-A, and the admin ticks him
    // into the Hindi group from the next day.
    const was = (
      await db.query(
        `select s.id as child, a.class_level_id as class, e.section_id as section, e.session_id as session,
                se.subject_id as subject, se.teaching_group_id as "group"
           from public.students s
           join public.student_admissions a on a.student_id = s.id
           join public.enrollments e on e.student_id = s.id and e.valid_to = '2026-08-31'
           join public.subject_enrollments se on se.student_id = s.id and se.source = 'chosen' and se.teaching_group_id is not null
          where s.school_id = $1 and s.full_name = 'Ayaan Mini'`,
        [school],
      )
    ).rows[0];
    const again = (
      await db.query(
        "insert into public.student_admissions (school_id, student_id, admitted_on, class_level_id) values ($1, $2, '2026-10-05', $3) returning id",
        [school, was.child, was.class],
      )
    ).rows[0].id;
    await db.query(
      `insert into public.enrollments (school_id, student_id, admission_id, section_id, session_id, valid_from)
       values ($1, $2, $3, $4, $5, '2026-10-05')`,
      [school, was.child, again, was.section, was.session],
    );
    await db.query(
      `insert into public.subject_enrollments (school_id, student_id, session_id, subject_id, teaching_group_id, source, status, valid_from)
       values ($1, $2, $3, $4, $5, 'chosen', 'active', '2026-10-06')`,
      [school, was.child, was.session, was.subject, was.group],
    );
    // A later loading day carries on, and leaves what happened on the screens since as it is.
    expect((await importPackage(db, dir, { upTo: UP_TO })).problems).toEqual([]);
    expect(await subjectLines(school, "Ayaan Mini", "Hindi")).toEqual([
      { source: "chosen", status: "active", f: "2026-04-01", t: "2026-08-31" },
      { source: "chosen", status: "active", f: "2026-10-06", t: null },
    ]);
  });

  it("keeps a child's admission open while one of their places is left out", async () => {
    const { dir, edit } = copyOfMini("held-school");
    // Ayaan, who left on 31 August, has a place in 5-A that starts before
    // his place in 4-A ends.
    edit("places", (r) => (r.id === "p-ch-10-26" ? { ...r, from: "2026-03-25" } : r));
    const school = (await createSchool(db, parseCreateArgs(["--package", dir, "--admin-email", "admin@held-school.test"]))).schoolId;
    const places = (child: string) =>
      db.query(
        `select e.valid_from::text as f, e.valid_to::text as t from public.enrollments e join public.students s on s.id = e.student_id
          where s.school_id = $1 and s.full_name = $2 order by e.valid_from`,
        [school, child],
      );
    const leftOn = (child: string) =>
      value(
        `select a.left_on::text as v from public.student_admissions a join public.students s on s.id = a.student_id
          where s.school_id = $1 and s.full_name = $2`,
        [school, child],
      );

    const first = await importPackage(db, dir, { upTo: UP_TO });
    expect(first.problems).toEqual(expect.arrayContaining([expect.objectContaining({ kind: "places", key: "p-ch-10-26" })]));
    // His admission stays open, so the place can still go in.
    expect((await places("Ayaan Mini")).rows).toEqual([{ f: "2025-04-01", t: "2026-03-31" }]);
    expect(await leftOn("Ayaan Mini")).toBe(null);

    // Put right, the next run brings it in and then closes the admission.
    cpSync(join(MINI, "places.jsonl"), join(dir, "places.jsonl"));
    expect((await importPackage(db, dir, { upTo: UP_TO })).problems).toEqual([]);
    expect((await places("Ayaan Mini")).rows).toEqual([
      { f: "2025-04-01", t: "2026-03-31" },
      { f: "2026-04-01", t: "2026-08-31" },
    ]);
    expect(await leftOn("Ayaan Mini")).toBe("2026-08-31");
  });

  it("refuses a package with problems, before writing anything", async () => {
    const dir = mkdtempSync(join(tmpdir(), "rahat-broken-"));
    made.push(dir);
    cpSync(MINI, dir, { recursive: true });
    writeFileSync(join(dir, "places.jsonl"), readFileSync(join(dir, "places.jsonl"), "utf8").replace('"section":"s26-4a"', '"section":"nowhere"'));
    await expect(importPackage(db, dir, { upTo: UP_TO })).rejects.toThrow(/problem\(s\); npm run school:check/);
  });
});
