#!/usr/bin/env node
// scripts/school-import/school-signin.mjs
//
// Gives a few people of a loaded school a sign-in, on a database on this
// machine: nobody a package loads can sign in (docs/school-import-format.md),
// so the people a test needs are named in a small file and signed in here.
// A member of staff signs in as themselves; a parent signs in with their
// family's links already confirmed, as if they had said "yes, this is my
// child"; one address can be both, for a member of staff who is also a
// parent. Signing in is by the six-digit code the stack's Mailpit receives.
//
//   npm run school:signin -- scripts/nextgen/people.json
//
// The file:
//   { "school": "nextgen", "source": "nextgen-v2",
//     "people": [ { "email": "principal@nextgen.test", "staff": "<package id>", "why": "The Principal" },
//                 { "email": "parent.twins@nextgen.test", "guardian": "<package id>", "why": "Mother of twins" } ] }
// The ids are the package's own, found through import_records. Running it
// again changes nothing; a person already signing in with another address
// is listed and left as they are.

import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { LoadRefusal, connectLocal, describeUrl, inTransaction } from "./db.mjs";
import { ensureAccount } from "./school-create.mjs";

const USAGE = `Usage:
  npm run school:signin -- <people file>

Environment: DATABASE_URL, a database on this machine.`;

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/**
 * @typedef {{ email: string, staff?: string, guardian?: string, why: string }} Person
 * @typedef {{ school: string, source: string, people: Person[] }} People
 * @typedef {{ email: string, why: string, staff: string | null, children: string[], created: boolean, problem: string | null }} SignedIn
 */

/**
 * Read and check the people file.
 * @param {string} path
 * @returns {People}
 */
export function readPeople(path) {
  /** @type {any} */
  let f;
  try {
    f = JSON.parse(readFileSync(path, "utf8"));
  } catch (e) {
    throw new LoadRefusal(`cannot read ${path}: ${/** @type {Error} */ (e).message}`);
  }
  if (typeof f?.school !== "string" || typeof f?.source !== "string" || !Array.isArray(f?.people)) {
    throw new LoadRefusal(`${path} names the school, the package's source and a list of people`);
  }
  const seen = new Set();
  f.people.forEach((/** @type {any} */ p, /** @type {number} */ i) => {
    const where = `person ${i + 1} in ${path}`;
    if (typeof p?.email !== "string" || !EMAIL_RE.test(p.email)) throw new LoadRefusal(`${where} needs an email address`);
    p.email = p.email.trim().toLowerCase();
    if (seen.has(p.email)) throw new LoadRefusal(`${where}: ${p.email} appears twice`);
    seen.add(p.email);
    if (typeof p.staff !== "string" && typeof p.guardian !== "string") throw new LoadRefusal(`${where} names a member of staff, a parent, or both`);
    if (typeof p.why !== "string" || !p.why.trim()) throw new LoadRefusal(`${where} says why they sign in`);
  });
  return f;
}

/**
 * The Rahat row a package record became.
 * @param {import("pg").Client} db
 * @param {string} school
 * @param {string} source
 * @param {string} kind
 * @param {string} id
 * @returns {Promise<string | null>}
 */
async function loaded(db, school, source, kind, id) {
  const { rows } = await db.query(
    "select rahat_id from public.import_records where school_id = $1 and source = $2 and kind = $3 and source_id = $4",
    [school, source, kind, id],
  );
  return rows[0]?.rahat_id ?? null;
}

/**
 * Sign in each person, one transaction each, so one refusal leaves the rest.
 * @param {import("pg").Client} db
 * @param {People} file
 * @returns {Promise<SignedIn[]>}
 */
export async function signIn(db, file) {
  const school = await db.query("select id from public.schools where slug = $1", [file.school]);
  const S = school.rows[0]?.id;
  if (!S) throw new LoadRefusal(`there is no school at /${file.school}`);
  /** @type {SignedIn[]} */
  const out = [];
  for (const p of file.people) {
    /** @type {SignedIn} */
    const row = { email: p.email, why: p.why, staff: null, children: [], created: false, problem: null };
    try {
      await inTransaction(db, async () => {
        const staffId = p.staff ? await loaded(db, S, file.source, "staff", p.staff) : null;
        const guardianId = p.guardian ? await loaded(db, S, file.source, "guardians", p.guardian) : null;
        if (p.staff && !staffId) throw new LoadRefusal("that member of staff is not loaded");
        if (p.guardian && !guardianId) throw new LoadRefusal("that parent is not loaded yet: none of their children has been admitted by the loading day");
        const account = await ensureAccount(db, p.email);
        row.created = account.created;
        const admin = await db.query("select 1 from public.staff where user_id = $1 and role = 'admin' limit 1", [account.id]);
        if (admin.rows[0]) throw new LoadRefusal("that address is a school admin's sign-in, which is its own");
        // The database refuses it too (rahat_team_account_guard()); said here in words.
        const onTeam = await db.query(
          "select 1 from public.rahat_team_members where user_id = $1 and ended_at is null limit 1",
          [account.id],
        );
        if (onTeam.rows[0]) throw new LoadRefusal("that address is on the Rahat team, and belongs to no school or family");
        if (staffId) {
          // A driver or a marshal signs in to their own bus only: their account is
          // held in bus_user_id, never in user_id (docs/transport.md).
          const onABus = await db.query(
            `select 1 from public.staff s join public.staff_kinds k on k.id = s.kind_id
              where s.id = $1 and k.built_in_key in ('driver', 'marshal')`,
            [staffId],
          );
          const column = onABus.rows[0] ? "bus_user_id" : "user_id";
          const { rows } = await db.query(
            `update public.staff set ${column} = $2, email = $3
              where id = $1 and (${column} is null or ${column} = $2) returning full_name`,
            [staffId, account.id, p.email],
          );
          if (!rows[0]) throw new LoadRefusal("that member of staff already signs in with another address");
          row.staff = rows[0].full_name;
        }
        if (guardianId) {
          const { rows } = await db.query(
            "update public.guardians set user_id = $2 where id = $1 and (user_id is null or user_id = $2) returning id",
            [guardianId, account.id],
          );
          if (!rows[0]) throw new LoadRefusal("that parent already signs in with another address");
          // The family is the one the school holds: the parent's "yes, this is
          // my child", which only the parent's own sign-in can give.
          await db.query(
            `update public.student_guardians set confirmed_at = now(), confirmed_by = $2
              where guardian_id = $1 and school_id = $3 and confirmed_at is null and denied_at is null`,
            [guardianId, account.id, S],
          );
          const children = await db.query(
            `select s.full_name from public.student_guardians sg
               join public.students s on s.id = sg.student_id
              where sg.guardian_id = $1 and sg.confirmed_by = $2 order by s.full_name`,
            [guardianId, account.id],
          );
          row.children = children.rows.map((r) => r.full_name);
        }
      });
    } catch (e) {
      if (!(e instanceof LoadRefusal)) throw e;
      row.problem = e.message;
    }
    out.push(row);
  }
  return out;
}

/**
 * The table the command prints.
 * @param {SignedIn[]} rows
 */
export function describeSignIns(rows) {
  const lines = [];
  for (const r of rows) {
    const who = [r.staff, r.children.length ? `parent of ${r.children.join(", ")}` : null].filter(Boolean).join("; ");
    lines.push(`  ${r.email.padEnd(34)} ${r.problem ? `NOT SIGNED IN: ${r.problem}` : who}`);
    lines.push(`  ${"".padEnd(34)} ${r.why}`);
  }
  return lines.join("\n");
}

async function main() {
  const argv = process.argv.slice(2);
  if (argv.length !== 1 || argv[0].startsWith("--")) throw new LoadRefusal(USAGE);
  const file = readPeople(argv[0]);
  const db = await connectLocal(process.env.DATABASE_URL);
  try {
    console.log(`Database: ${describeUrl(/** @type {string} */ (process.env.DATABASE_URL))}`);
    const rows = await signIn(db, file);
    console.log(`Sign-ins at /${file.school} (the six-digit code arrives in this stack's Mailpit):`);
    console.log(describeSignIns(rows));
    if (rows.some((r) => r.problem)) process.exitCode = 1;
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
