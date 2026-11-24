#!/usr/bin/env node
// scripts/team/team-member.mjs
//
// Puts a person on the Rahat team, or takes them off it, in a database on
// this machine. The Rahat team is Rahat's own people: they belong to no
// school and no family, sign in at /sign-in/team with the emailed code, land
// on /team, and are the only ones who read a school's onboarding case file
// (docs/adapting-plan.md, section 5.1; docs/operations.md, "The Rahat team's
// accounts"). No screen can do this: the database lets only Rahat's own tools
// call add_rahat_team_member() and end_rahat_team_member() (migration
// 20261124010000).
//
//   npm run team:add -- --email harsh@rahat.test --name "Harsh"
//   npm run team:end -- --email harsh@rahat.test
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
  npm run team:end -- --email <address>

Environment: DATABASE_URL, a database on this machine.`;

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/**
 * @typedef {{ action: "add", email: string, name: string } | { action: "end", email: string }} TeamCommand
 */

/**
 * Read the command line: the action first, then its flags.
 * @param {string[]} argv
 * @returns {TeamCommand}
 */
export function parseTeamArgs(argv) {
  const [action, ...rest] = argv;
  if (action !== "add" && action !== "end") throw new LoadRefusal(USAGE);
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
  if (action === "end") return { action, email };
  const name = flags.name?.trim();
  if (!name || name.length > 200) throw new LoadRefusal(`--name is the person's name, up to 200 characters\n${USAGE}`);
  return { action, email, name };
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
 * Take the person off the team: from that moment they read no case. Their
 * row is kept, marked ended, and so is their account.
 * @param {import("pg").Client} db
 * @param {{ email: string }} who
 * @returns {Promise<{ ended: boolean }>}
 */
export async function endTeamMember(db, who) {
  return inTransaction(db, async () => {
    const found = await db.query("select id from auth.users where lower(email) = lower($1)", [who.email]);
    if (!found.rows[0]) return { ended: false };
    const out = await db.query("select public.end_rahat_team_member($1) as ended", [found.rows[0].id]);
    return { ended: out.rows[0].ended === true };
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
      console.log("They sign in at /sign-in/team with that address; the six-digit code arrives in this stack's Mailpit.");
    } else {
      const out = await endTeamMember(db, command);
      console.log(
        out.ended
          ? `${command.email} is off the Rahat team and reads no case file from now. Their account is kept.`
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
