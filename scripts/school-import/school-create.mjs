#!/usr/bin/env node
// scripts/school-import/school-create.mjs
//
// Makes an empty school and its admin's account in a database on this
// machine, as a new school starts in Rahat: inserting the school brings its
// default kinds of account, post titles and responsibilities (the trigger
// schools_seed_staff_kinds), and the admin is an account of its own, never a
// principal with extra powers (docs/school-architecture.md, part 10). The
// first step of loading a package (docs/school-import-format.md).
//
//   npm run school:create -- --package <folder> --admin-email admin@nextgen.test
//   npm run school:create -- --slug nextgen --name "NextGen Public School" --admin-email admin@nextgen.test
//
// DATABASE_URL is the local stack's address (`supabase status` prints it).
// Running it again for a school that is already there changes nothing.

import { pathToFileURL } from "node:url";
import { LoadRefusal, connectLocal, describeUrl, inTransaction } from "./db.mjs";
import { readManifest } from "./package.mjs";

const USAGE = `Usage:
  npm run school:create -- --package <folder> --admin-email <address> [--admin-name <name>]
  npm run school:create -- --slug <slug> --name <school name> --admin-email <address> [--admin-name <name>] [--board <board>]

Environment: DATABASE_URL, a database on this machine.`;

/**
 * @typedef {{ slug: string, name: string, board?: string | null, udiseCode?: string | null, adminEmail: string, adminName?: string | null }} NewSchool
 */

/**
 * Read the command line.
 * @param {string[]} argv
 * @returns {NewSchool}
 */
export function parseCreateArgs(argv) {
  /** @type {Record<string, string>} */
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (!a.startsWith("--")) throw new LoadRefusal(`unexpected ${a}\n${USAGE}`);
    const value = argv[i + 1];
    if (value === undefined || value.startsWith("--")) throw new LoadRefusal(`${a} needs a value\n${USAGE}`);
    flags[a.slice(2)] = value;
    i += 1;
  }
  for (const k of Object.keys(flags)) {
    if (!["package", "slug", "name", "board", "admin-email", "admin-name"].includes(k)) {
      throw new LoadRefusal(`unknown flag --${k}\n${USAGE}`);
    }
  }
  const school = flags.package ? readManifest(flags.package).school : null;
  const slug = flags.slug ?? school?.slug;
  const name = flags.name ?? school?.name;
  if (!slug || !name) throw new LoadRefusal(`give --package, or --slug and --name\n${USAGE}`);
  const adminEmail = flags["admin-email"]?.trim().toLowerCase();
  if (!adminEmail || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(adminEmail)) {
    throw new LoadRefusal(`--admin-email must be an email address\n${USAGE}`);
  }
  return {
    slug,
    name,
    board: flags.board ?? school?.board ?? null,
    udiseCode: school?.udise_code ?? null,
    adminEmail,
    adminName: flags["admin-name"] ?? school?.admin_name ?? null,
  };
}

/**
 * The account a person signs in with: found by its address, or made the way
 * supabase/seed.sql makes one (no password; signing in is by emailed code).
 * The four token columns must be '' rather than null: GoTrue reads them as
 * Go strings and fails on null.
 * @param {import("pg").Client} db
 * @param {string} email
 * @returns {Promise<{ id: string, created: boolean }>}
 */
export async function ensureAccount(db, email) {
  const found = await db.query("select id from auth.users where lower(email) = lower($1)", [email]);
  if (found.rows[0]) return { id: found.rows[0].id, created: false };
  const { rows } = await db.query(
    `insert into auth.users (
       instance_id, id, aud, role, email, email_confirmed_at,
       raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
       confirmation_token, recovery_token, email_change_token_new, email_change
     ) values (
       '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated', $1, now(),
       '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''
     ) returning id`,
    [email],
  );
  const id = rows[0].id;
  await db.query(
    `insert into auth.identities (id, user_id, provider, provider_id, identity_data, last_sign_in_at, created_at, updated_at)
     values (gen_random_uuid(), $1::uuid, 'email', $2::text,
             jsonb_build_object('sub', $2::text, 'email', $3::text, 'email_verified', true, 'phone_verified', false),
             now(), now(), now())`,
    [id, String(id), email],
  );
  return { id, created: true };
}

/**
 * Make the school and its admin, in one transaction. A school already at
 * that address is left as it is.
 * @param {import("pg").Client} db
 * @param {NewSchool} s
 * @returns {Promise<{ schoolId: string, created: boolean, adminUserId: string | null }>}
 */
export async function createSchool(db, s) {
  return inTransaction(db, async () => {
    const existing = await db.query("select id from public.schools where slug = $1", [s.slug]);
    if (existing.rows[0]) return { schoolId: existing.rows[0].id, created: false, adminUserId: null };

    const allowed = await db.query("select public.school_slug_is_allowed($1) as ok", [s.slug]);
    if (!allowed.rows[0]?.ok) throw new LoadRefusal(`"${s.slug}" cannot be a school's address in Rahat`);

    const school = await db.query(
      "insert into public.schools (slug, name, board, udise_code) values ($1, $2, $3, $4) returning id",
      [s.slug, s.name, s.board ?? null, s.udiseCode ?? null],
    );
    const schoolId = school.rows[0].id;

    const account = await ensureAccount(db, s.adminEmail);
    const elsewhere = await db.query(
      "select 1 from public.guardians where user_id = $1 limit 1",
      [account.id],
    );
    if (elsewhere.rows[0]) throw new LoadRefusal(`${s.adminEmail} signs in as a parent; an admin's account is its own`);
    // The database refuses it too (rahat_team_account_guard()); said here in words.
    const onTeam = await db.query(
      "select 1 from public.rahat_team_members where user_id = $1 and ended_at is null limit 1",
      [account.id],
    );
    if (onTeam.rows[0]) throw new LoadRefusal(`${s.adminEmail} is on the Rahat team; that account belongs to no school`);
    await db.query(
      `insert into public.staff (school_id, user_id, role, full_name, email, joined_on)
       values ($1, $2, 'admin', $3, $4, (now() at time zone 'Asia/Kolkata')::date)`,
      [schoolId, account.id, s.adminName ?? `${s.name} admin`, s.adminEmail],
    );
    return { schoolId, created: true, adminUserId: account.id };
  });
}

async function main() {
  const args = parseCreateArgs(process.argv.slice(2));
  const db = await connectLocal(process.env.DATABASE_URL);
  try {
    console.log(`Database: ${describeUrl(/** @type {string} */ (process.env.DATABASE_URL))}`);
    const out = await createSchool(db, args);
    if (out.created) {
      console.log(`Made ${args.name} at /${args.slug}, with its admin ${args.adminEmail}.`);
      console.log("The admin signs in with that address; the six-digit code arrives in this stack's Mailpit.");
    } else {
      console.log(`${args.name} is already at /${args.slug}; nothing changed.`);
    }
  } finally {
    await db.end();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((e) => {
    console.error(e instanceof LoadRefusal ? e.message : e);
    process.exit(1);
  });
}
