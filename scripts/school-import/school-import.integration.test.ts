// The loading tools against a real database (docs/school-import-format.md):
// school:create makes the school with Rahat's defaults and an admin who can
// sign in, and a second run changes nothing. Runs on a database of its own
// on the RLS suite's disposable server, with the real migrations replayed.
//
// Self-skips when RLS_TEST_DATABASE_URL is unset, so `npm test` stays green
// with no database; `npm run test:rls` and the CI job set it.

import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createSchool, parseCreateArgs } from "./school-create.mjs";
import { freshDatabase } from "./test-database";

const BASE = process.env.RLS_TEST_DATABASE_URL;
const dbDescribe = BASE ? describe : describe.skip;
const MINI = "scripts/school-import/mini-school";

dbDescribe("school:create", () => {
  let db: pg.Client;

  beforeAll(async () => {
    const url = await freshDatabase(BASE as string, "rahat_school_import_test");
    db = new pg.Client({ connectionString: url });
    await db.connect();
  }, 120_000);

  afterAll(async () => {
    await db?.end();
  });

  it("makes the school, Rahat's defaults and its admin's account", async () => {
    const out = await createSchool(db, parseCreateArgs(["--package", MINI, "--admin-email", "admin@mini-school.test"]));
    expect(out.created).toBe(true);

    const school = await db.query("select id, name, board from public.schools where slug = 'mini-school'");
    expect(school.rows).toEqual([{ id: out.schoolId, name: "Mini School", board: "CBSE" }]);

    // The defaults every new school starts with, from the school's own triggers.
    const kinds = await db.query("select built_in_key from public.staff_kinds where school_id = $1 order by 1", [out.schoolId]);
    expect(kinds.rows.map((r) => r.built_in_key)).toEqual([
      "accounts", "admin", "counselor", "library_lab", "medical", "office", "principal", "support", "teacher", "transport",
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
});
