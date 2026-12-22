#!/usr/bin/env node
// scripts/team/team-member.mjs
//
// Puts a person on the Rahat team, gives them a password, or takes them off
// the team, in a database on this machine. The Rahat team is Rahat's own
// people: they belong to no school and no family, sign in at
// /sign-in/team/password with their password and no other way (audit F-106:
// the database refuses a team account a sign-in by emailed code,
// check_sign_in()), land on /team, and are the only ones who read a school's
// onboarding case file (docs/adapting-plan.md, section 5.1; docs/operations.md,
// "The Rahat team's accounts"). No screen can do this: the database lets only
// Rahat's own tools call add_rahat_team_member() and end_rahat_team_member()
// (migration 20261124010000).
//
//   npm run team:add -- --email harsh@rahat.test --name "Harsh"
//   npm run team:password -- --email harsh@rahat.test
//   npm run team:end -- --email harsh@rahat.test
//
// A PASSWORD (the owner, 24 November 2026): team:password gives one only to a
// team account and refuses any other, so it never gives a teacher or a parent
// one (Supabase itself still lets a signed-in person set their own, but
// check_sign_in() refuses a sign-in with it to anyone not on the team: #1022). It asks for the password twice in the Terminal without
// showing it, never takes it on the command line (where the shell would keep
// it), and stores only Supabase Auth's bcrypt hash of it. team:end takes the
// password away with the place on the team. It is also the only way back in
// for a member who forgets the password: no emailed code opens a team account.
//
// AN AUTHENTICATOR APP (#1003, Harsh, 21 December 2026): after the password a
// member types the code from an authenticator app on their phone, set up by
// scanning a QR code at their first sign-in (/sign-in/team/code). Supabase
// will not let a sign-in that has not passed that step add or remove an app,
// so a member who loses the phone asks Rahat: team:reset-app removes the app,
// and the next sign-in after the password shows a new QR code. team:end
// removes it with the place on the team.
//
// DATABASE_URL is the local stack's address (`supabase status` prints it).
// Adding someone who is already on the team only updates their name; someone
// who had left is brought back. An address that works at a school or signs
// in as a parent is refused: a team member's account is its own.

import { pathToFileURL } from "node:url";
import { LoadRefusal, connectLocal, describeUrl, inTransaction } from "../school-import/db.mjs";
import { ensureAccount } from "../school-import/school-create.mjs";

const USAGE = `Usage:
  npm run team:add -- --email <address> --name <full name>
  npm run team:password -- --email <address>
  npm run team:reset-app -- --email <address>
  npm run team:end -- --email <address>

Environment: DATABASE_URL, a database on this machine.`;

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/**
 * @typedef {{ action: "add", email: string, name: string } | { action: "password" | "reset-app" | "end", email: string }} TeamCommand
 */

/** The shortest password team:password takes. */
export const PASSWORD_MIN_CHARACTERS = 12;
// Supabase Auth hashes a password with bcrypt, which reads only its first 72
// bytes, and refuses a longer one at sign-in.
const PASSWORD_MAX_BYTES = 72;

/**
 * Read the command line: the action first, then its flags.
 * @param {string[]} argv
 * @returns {TeamCommand}
 */
export function parseTeamArgs(argv) {
  const [action, ...rest] = argv;
  if (action !== "add" && action !== "end" && action !== "password" && action !== "reset-app") throw new LoadRefusal(USAGE);
  /** @type {Record<string, string>} */
  const flags = {};
  for (let i = 0; i < rest.length; i += 1) {
    const a = rest[i];
    if (!a.startsWith("--")) throw new LoadRefusal(`unexpected ${a}\n${USAGE}`);
    const value = rest[i + 1];
    if (value === undefined || value.startsWith("--")) throw new LoadRefusal(`${a} needs a value\n${USAGE}`);
    flags[a.slice(2)] = value;
    i += 1;
  }
  const allowed = action === "add" ? ["email", "name"] : ["email"];
  for (const k of Object.keys(flags)) {
    if (!allowed.includes(k)) throw new LoadRefusal(`unknown flag --${k}\n${USAGE}`);
  }
  const email = flags.email?.trim().toLowerCase();
  if (!email || !EMAIL_RE.test(email)) throw new LoadRefusal(`--email must be an email address\n${USAGE}`);
  if (action === "end" || action === "password" || action === "reset-app") return { action, email };
  const name = flags.name?.trim();
  if (!name || name.length > 200) throw new LoadRefusal(`--name is the person's name, up to 200 characters\n${USAGE}`);
  return { action, email, name };
}

/**
 * What is wrong with a password, or null when team:password takes it.
 * @param {string} password
 * @returns {string | null}
 */
export function passwordProblem(password) {
  if ([...password].length < PASSWORD_MIN_CHARACTERS) {
    return `the password must be at least ${PASSWORD_MIN_CHARACTERS} characters`;
  }
  if (Buffer.byteLength(password, "utf8") > PASSWORD_MAX_BYTES) {
    return `the password must be at most ${PASSWORD_MAX_BYTES} bytes (72 plain letters, fewer in Hindi)`;
  }
  // The sign-in page sends a password exactly as typed; a space at either end
  // is far more often a slip than meant.
  if (password.trim() !== password) return "the password cannot start or end with a space";
  return null;
}

/** What the database's refusals mean, by the hint each carries. */
const REFUSALS = {
  team_member_school_account: (/** @type {string} */ email) =>
    `${email} works at a school or signs in as a parent; a Rahat team member's account is its own. Use another address.`,
  team_member_name: () => "the name must be one to 200 characters",
  team_member_account: (/** @type {string} */ email) => `there is no account for ${email}`,
};

/**
 * Put the person on the team, making their account if they have none, in one
 * transaction: a refusal leaves no account behind.
 * @param {import("pg").Client} db
 * @param {{ email: string, name: string }} who
 * @returns {Promise<{ userId: string, accountCreated: boolean, wasMember: boolean }>}
 */
export async function addTeamMember(db, who) {
  return inTransaction(db, async () => {
    const account = await ensureAccount(db, who.email);
    const before = await db.query(
      "select 1 from public.rahat_team_members where user_id = $1 and ended_at is null",
      [account.id],
    );
    try {
      await db.query("select public.add_rahat_team_member($1, $2)", [account.id, who.name]);
    } catch (e) {
      const hint = /** @type {{ hint?: string }} */ (e).hint;
      const say = hint ? REFUSALS[/** @type {keyof typeof REFUSALS} */ (hint)] : undefined;
      if (say) throw new LoadRefusal(say(who.email));
      throw e;
    }
    return { userId: account.id, accountCreated: account.created, wasMember: before.rows.length > 0 };
  });
}

/**
 * The account of someone on the Rahat team today, or a refusal that says why
 * not: team:password gives a password to nobody else.
 * @param {import("pg").Client} db
 * @param {string} email
 * @returns {Promise<string>} the account's id
 */
export async function teamAccount(db, email) {
  const found = await db.query(
    `select u.id,
            exists (select 1 from public.rahat_team_members m where m.user_id = u.id and m.ended_at is null) as on_team
       from auth.users u
      where lower(u.email) = lower($1)`,
    [email],
  );
  const row = found.rows[0];
  if (!row) throw new LoadRefusal(`there is no account for ${email}`);
  if (!row.on_team) {
    throw new LoadRefusal(
      `${email} is not on the Rahat team, and Rahat gives a password only to a team account. Put them on the team first: npm run team:add.`,
    );
  }
  return row.id;
}

/**
 * Give a member of the Rahat team a password, or a new one, in one
 * transaction. Stored as Supabase Auth stores one it sets itself, a bcrypt
 * hash in auth.users.encrypted_password, so the password sign-in checks it.
 * @param {import("pg").Client} db
 * @param {{ email: string, password: string }} who
 * @returns {Promise<void>}
 */
export async function setTeamPassword(db, who) {
  const problem = passwordProblem(who.password);
  if (problem) throw new LoadRefusal(problem);
  await inTransaction(db, async () => {
    const id = await teamAccount(db, who.email);
    await db.query(
      `update auth.users
          set encrypted_password = extensions.crypt($2, extensions.gen_salt('bf', 10)), updated_at = now()
        where id = $1`,
      [id, who.password],
    );
  });
}

/**
 * Remove a team member's authenticator app (a lost or changed phone), so the
 * next sign-in after the password shows a new QR code to scan. Only for an
 * account on the team today, like team:password.
 * @param {import("pg").Client} db
 * @param {{ email: string }} who
 * @returns {Promise<{ removed: number }>}
 */
export async function resetTeamApp(db, who) {
  return inTransaction(db, async () => {
    const id = await teamAccount(db, who.email);
    // Supabase's own table of a person's apps; its challenges go with them.
    const out = await db.query("delete from auth.mfa_factors where user_id = $1", [id]);
    return { removed: out.rowCount ?? 0 };
  });
}

/**
 * Take the person off the team: from that moment they read no case. Their
 * row is kept, marked ended, and so is their account; the password and the
 * authenticator app they had as a team member are taken away.
 * @param {import("pg").Client} db
 * @param {{ email: string }} who
 * @returns {Promise<{ ended: boolean }>}
 */
export async function endTeamMember(db, who) {
  return inTransaction(db, async () => {
    const found = await db.query("select id from auth.users where lower(email) = lower($1)", [who.email]);
    if (!found.rows[0]) return { ended: false };
    const out = await db.query("select public.end_rahat_team_member($1) as ended", [found.rows[0].id]);
    const ended = out.rows[0].ended === true;
    // Only with the place on the team: when nobody is taken off, nothing
    // changes, a password included.
    if (ended) {
      await db.query(
        "update auth.users set encrypted_password = null, updated_at = now() where id = $1 and encrypted_password is not null",
        [found.rows[0].id],
      );
      await db.query("delete from auth.mfa_factors where user_id = $1", [found.rows[0].id]);
    }
    return { ended };
  });
}

/**
 * Ask for one line in the Terminal without showing what is typed: the prompt
 * is written, then everything readline would echo is dropped.
 * @param {string} question
 * @returns {Promise<string>}
 */
async function askHidden(question) {
  const { createInterface } = await import("node:readline");
  const { Writable } = await import("node:stream");
  let muted = false;
  const output = new Writable({
    write(chunk, encoding, done) {
      if (!muted) process.stdout.write(chunk, encoding);
      done();
    },
  });
  const rl = createInterface({ input: process.stdin, output, terminal: true });
  return new Promise((resolve, reject) => {
    let answered = false;
    // Ctrl+C, or Ctrl+D (the input closes with no answer): stop, never hang.
    rl.on("SIGINT", () => rl.close());
    rl.on("close", () => {
      if (answered) return;
      process.stdout.write("\n");
      reject(new LoadRefusal("Stopped. Nothing changed."));
    });
    rl.question(question, (answer) => {
      answered = true;
      rl.close();
      process.stdout.write("\n");
      resolve(answer);
    });
    muted = true;
  });
}

async function main() {
  const command = parseTeamArgs(process.argv.slice(2));
  const db = await connectLocal(process.env.DATABASE_URL);
  try {
    console.log(`Database: ${describeUrl(/** @type {string} */ (process.env.DATABASE_URL))}`);
    if (command.action === "add") {
      const out = await addTeamMember(db, command);
      console.log(
        out.wasMember
          ? `${command.email} is already on the Rahat team; the name is now ${command.name}.`
          : `${command.email} is on the Rahat team as ${command.name}.`,
      );
      console.log(
        `They sign in with a password at /sign-in/team/password once npm run team:password -- --email ${command.email} gives them one. No emailed code opens a team account.`,
      );
    } else if (command.action === "password") {
      // Checked before anyone types a password for an address that is refused.
      await teamAccount(db, command.email);
      if (!process.stdin.isTTY) {
        throw new LoadRefusal("team:password asks for the password in a Terminal, without showing it. Run it there, not through a pipe.");
      }
      console.log(`A password for ${command.email}: at least ${PASSWORD_MIN_CHARACTERS} characters. Nothing you type is shown.`);
      const first = await askHidden("Password: ");
      const problem = passwordProblem(first);
      if (problem) throw new LoadRefusal(`${problem}. Nothing changed.`);
      const again = await askHidden("The same password again: ");
      if (again !== first) throw new LoadRefusal("The two passwords differ. Nothing changed.");
      await setTeamPassword(db, { email: command.email, password: first });
      console.log(`${command.email} signs in with that password at /sign-in/team/password and then the code from their authenticator app.`);
    } else if (command.action === "reset-app") {
      const out = await resetTeamApp(db, command);
      console.log(
        out.removed
          ? `${command.email}'s authenticator app is removed. Their next sign-in shows a new QR code to scan once the password is in.`
          : `${command.email} had no authenticator app set up; their next sign-in after the password shows the QR code.`,
      );
    } else {
      const out = await endTeamMember(db, command);
      console.log(
        out.ended
          ? `${command.email} is off the Rahat team and reads no case file from now. Their account is kept; their password and authenticator app are gone.`
          : `${command.email} is not on the Rahat team; nothing changed.`,
      );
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
