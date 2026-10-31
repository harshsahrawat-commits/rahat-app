#!/usr/bin/env node
// scripts/test-bank/bank.mjs
//
// Runs a test bank on NextGen's own local stack: each case signs in as a
// NextGen person, does or asks one thing the way the app would, through the
// same API and the same row security, and checks what comes back against the
// case's pass rule. Every gate of the five capabilities writes its own bank
// in this one format (docs/test-bank-format.md; docs/build-plan.md, 4.2).
//
//   npm run bank -- sample --stack ~/Desktop/Rahat-NextGen/stack
//   npm run bank -- path/to/bank.jsonl --stack <folder> [--people <file>]
//
// A person signs in once, by a six-digit code the stack's Auth gives the
// runner directly (no email), as the app's sign-in page verifies one. Only
// the people in the people file (scripts/nextgen/people.json unless
// --people names another) sign in, so a typo never makes a stray account.
// A case asking for something Rahat cannot do yet is listed as waiting, not
// failed, so a gate's bank can be written before its screens exist.

import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { readPeople } from "../school-import/school-signin.mjs";
import { StackRefusal, nextgenStatus } from "../nextgen/stack.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..", "..");

const USAGE = `Usage:
  npm run bank -- <bank name or file> --stack <NextGen stack folder> [--people <file>]`;

/** The things a case can do today; a gate adds its own as its flow arrives. */
export const ACTIONS = ["read", "rpc"];
export const RULES = ["exactly", "includes", "excludes", "count", "none", "refused"];

/**
 * @typedef {{ read?: string, rpc?: string, select?: string, where?: Record<string, string | number | boolean | null>, args?: Record<string, unknown>, show?: string } & Record<string, unknown>} Doing
 * @typedef {{ id: string, gate: string, case: string, who: string, do: Doing, pass: string, expect?: unknown }} Case
 * @typedef {{ rows?: unknown[], count?: number, refused?: string }} Outcome
 * @typedef {{ verdict: "passed" | "failed" | "waiting", why: string }} Judgement
 */

/**
 * Read and check a bank: one case per line, JSON. Blank lines are skipped.
 * @param {string} text
 * @param {string} where
 * @returns {Case[]}
 */
export function readBank(text, where) {
  /** @type {Case[]} */
  const cases = [];
  const ids = new Set();
  text.split("\n").forEach((line, i) => {
    if (!line.trim()) return;
    const at = `${where}, line ${i + 1}`;
    /** @type {any} */
    let c;
    try {
      c = JSON.parse(line);
    } catch (e) {
      throw new StackRefusal(`${at} is not JSON: ${/** @type {Error} */ (e).message}`);
    }
    for (const field of ["id", "gate", "case", "who", "pass"]) {
      if (typeof c?.[field] !== "string" || !c[field].trim()) throw new StackRefusal(`${at} needs ${field}`);
    }
    if (ids.has(c.id)) throw new StackRefusal(`${at}: the id ${c.id} appears twice`);
    ids.add(c.id);
    c.who = c.who.trim().toLowerCase();
    if (typeof c.do !== "object" || c.do === null || Array.isArray(c.do) || !actionOf(c.do)) {
      throw new StackRefusal(`${at} needs do: the one thing the person does or asks`);
    }
    if (!RULES.includes(c.pass)) throw new StackRefusal(`${at}: pass is one of ${RULES.join(", ")}`);
    if (["exactly", "includes", "excludes"].includes(c.pass) && !Array.isArray(c.expect)) {
      throw new StackRefusal(`${at}: pass ${c.pass} needs expect, a list of what should come back`);
    }
    if (c.pass === "count" && !Number.isInteger(c.expect)) throw new StackRefusal(`${at}: pass count needs expect, a whole number`);
    cases.push(c);
  });
  if (!cases.length) throw new StackRefusal(`${where} holds no cases`);
  return cases;
}

/**
 * The values a case compares: each row's `show` column, or the row's only
 * column, as text.
 * @param {unknown[]} rows
 * @param {string | undefined} show
 * @returns {string[]}
 */
export function valuesOf(rows, show) {
  return rows.map((r) => {
    if (typeof r !== "object" || r === null) return r === null || r === undefined ? "" : String(r);
    const row = /** @type {Record<string, unknown>} */ (r);
    const keys = Object.keys(row);
    const v = show ? row[show] : keys.length === 1 ? row[keys[0]] : JSON.stringify(row);
    return v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
  });
}

/**
 * Judge what came back against the case's pass rule.
 * @param {Case} c
 * @param {Outcome} got
 * @returns {Judgement}
 */
export function judge(c, got) {
  if (got.refused !== undefined) {
    return c.pass === "refused"
      ? { verdict: "passed", why: `refused: ${got.refused}` }
      : { verdict: "failed", why: `refused: ${got.refused}` };
  }
  const rows = got.rows ?? [];
  const values = valuesOf(rows, c.do.show);
  const shown = values.length > 8 ? `${values.slice(0, 8).join("; ")}; and ${values.length - 8} more` : values.join("; ") || "nothing";
  const expect = /** @type {string[]} */ (Array.isArray(c.expect) ? c.expect.map(String) : []);
  /** @param {boolean} ok @param {string} why */
  const verdict = (ok, why) => ({ verdict: /** @type {"passed" | "failed"} */ (ok ? "passed" : "failed"), why });
  switch (c.pass) {
    case "refused":
      return verdict(false, `not refused; came back: ${shown}`);
    case "none":
      return verdict((got.count ?? rows.length) === 0, `came back: ${shown}`);
    case "count": {
      const n = got.count ?? rows.length;
      return verdict(n === c.expect, `${n} came back, expected ${c.expect}`);
    }
    case "exactly": {
      const a = [...values].sort();
      const b = [...expect].sort();
      return verdict(a.length === b.length && a.every((v, i) => v === b[i]), `came back: ${shown}`);
    }
    case "includes": {
      const missing = expect.filter((v) => !values.includes(v));
      return verdict(missing.length === 0, missing.length ? `missing: ${missing.join("; ")}` : `came back: ${shown}`);
    }
    case "excludes": {
      const found = expect.filter((v) => values.includes(v));
      return verdict(found.length === 0, found.length ? `should not see: ${found.join("; ")}` : `came back: ${shown}`);
    }
    default:
      return verdict(false, `unknown pass rule ${c.pass}`);
  }
}

/**
 * What the case does, if Rahat can do it yet.
 * @param {Doing} doing
 * @returns {string | null}
 */
export function actionOf(doing) {
  const named = Object.keys(doing).filter((k) => !["select", "where", "args", "show"].includes(k));
  if (named.length !== 1) return null;
  return named[0];
}

/**
 * A person's own client, signed in by a code Auth hands the runner.
 * @param {Record<string, string>} status
 * @param {import("@supabase/supabase-js").SupabaseClient} admin
 * @param {string} email
 */
async function signInAs(status, admin, email) {
  const link = await admin.auth.admin.generateLink({ type: "magiclink", email });
  const code = link.data?.properties?.email_otp;
  if (link.error || !code) throw new StackRefusal(`could not get a sign-in code for ${email}: ${link.error?.message ?? "none came back"}`);
  const client = createClient(status.API_URL, status.PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await client.auth.verifyOtp({ email, token: code, type: "email" });
  if (error) throw new StackRefusal(`${email} could not sign in: ${error.message}`);
  return client;
}

/**
 * Put the person's own ids where a case names them: `@school` is the
 * school's id, `@me` the person's own place on its staff. Ids differ from
 * one load to the next, so a bank never holds one.
 * @param {Record<string, unknown>} values
 * @param {{ school: () => Promise<string>, me: () => Promise<string> }} ids
 */
export async function withIds(values, ids) {
  /** @type {Record<string, unknown>} */
  const out = {};
  for (const [k, v] of Object.entries(values)) out[k] = v === "@school" ? await ids.school() : v === "@me" ? await ids.me() : v;
  return out;
}

/**
 * The person's own ids, asked once, as the person.
 * @param {import("@supabase/supabase-js").SupabaseClient} client
 * @param {string} slug
 */
function idsOf(client, slug) {
  /** @type {Promise<string> | undefined} */
  let school;
  /** @type {Promise<string> | undefined} */
  let me;
  const ids = {
    school: () =>
      (school ??= client
        .from("schools")
        .select("id")
        .eq("slug", slug)
        .maybeSingle()
        .then(({ data }) => {
          if (!data) throw new StackRefusal(`the person cannot see the school /${slug}`);
          return /** @type {string} */ (data.id);
        })),
    me: () =>
      (me ??= ids.school().then(async (s) => {
        const { data } = await client.rpc("my_staff_id", { s });
        if (!data) throw new StackRefusal(`the person is not on the staff of /${slug}`);
        return /** @type {string} */ (data);
      })),
  };
  return ids;
}

/**
 * Do the case as the signed-in person.
 * @param {import("@supabase/supabase-js").SupabaseClient} client
 * @param {ReturnType<typeof idsOf>} ids
 * @param {Doing} doing
 * @param {string} action
 * @returns {Promise<Outcome>}
 */
async function run(client, ids, doing, action) {
  // The API returns at most max_rows rows (supabase/config.toml), so a count
  // is asked of the database, not counted from the rows.
  /** @type {any} */
  let q =
    action === "rpc"
      ? client.rpc(/** @type {string} */ (doing.rpc), await withIds(doing.args ?? {}, ids), { count: "exact" })
      : client.from(/** @type {string} */ (doing.read)).select(doing.select ?? "*", { count: "exact" });
  if (action === "rpc" && doing.select) q = q.select(doing.select);
  for (const [k, v] of Object.entries(await withIds(doing.where ?? {}, ids))) q = v === null ? q.is(k, null) : q.eq(k, v);
  const { data, error, count } = await q;
  if (error) return { refused: error.code ? `${error.code} ${error.message}` : error.message };
  const rows = Array.isArray(data) ? data : data === null ? [] : [data];
  return { rows, count: typeof count === "number" ? count : rows.length };
}

/**
 * @param {string} name
 * @returns {string}
 */
function bankPath(name) {
  if (existsSync(name)) return name;
  const own = join(HERE, "banks", `${name}.jsonl`);
  if (existsSync(own)) return own;
  throw new StackRefusal(`there is no bank ${name}: give a file, or a name in scripts/test-bank/banks/`);
}

async function main() {
  const argv = process.argv.slice(2);
  /** @type {Record<string, string>} */
  const flags = {};
  /** @type {string[]} */
  const rest = [];
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i].startsWith("--")) {
      if (!["--stack", "--people"].includes(argv[i]) || argv[i + 1] === undefined) throw new StackRefusal(USAGE);
      flags[argv[i].slice(2)] = argv[i + 1];
      i += 1;
    } else rest.push(argv[i]);
  }
  if (rest.length !== 1 || !flags.stack) throw new StackRefusal(USAGE);
  const file = bankPath(rest[0]);
  const cases = readBank(readFileSync(file, "utf8"), file);
  const people = readPeople(flags.people ?? join(ROOT, "scripts", "nextgen", "people.json"));
  const known = new Set(people.people.map((p) => p.email));
  const strangers = [...new Set(cases.map((c) => c.who))].filter((w) => !known.has(w));
  if (strangers.length) throw new StackRefusal(`not in the people file, so not signed in: ${strangers.join(", ")}`);

  const status = nextgenStatus(resolve(flags.stack));
  const admin = createClient(status.API_URL, status.SECRET_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  /** @type {Map<string, { client: import("@supabase/supabase-js").SupabaseClient, ids: ReturnType<typeof idsOf> }>} */
  const clients = new Map();
  const tally = { passed: 0, failed: 0, waiting: 0 };
  console.log(`Bank ${file}, on NextGen's stack (${status.API_URL}): ${cases.length} cases.`);
  for (const c of cases) {
    const action = /** @type {string} */ (actionOf(c.do));
    /** @type {Judgement} */
    let j;
    if (!ACTIONS.includes(action)) {
      j = { verdict: "waiting", why: `the runner cannot "${action}" yet: its flow adds it` };
    } else {
      if (!clients.has(c.who)) {
        const client = await signInAs(status, admin, c.who);
        clients.set(c.who, { client, ids: idsOf(client, people.school) });
      }
      const me = /** @type {{ client: any, ids: ReturnType<typeof idsOf> }} */ (clients.get(c.who));
      try {
        j = judge(c, await run(me.client, me.ids, c.do, action));
      } catch (e) {
        if (!(e instanceof StackRefusal)) throw e;
        j = { verdict: "failed", why: e.message };
      }
    }
    tally[j.verdict] += 1;
    console.log(`  ${j.verdict.toUpperCase().padEnd(8)} ${c.id}  ${c.case}`);
    console.log(`  ${"".padEnd(8)} ${c.who}: ${j.why}`);
  }
  console.log(`${tally.passed} of ${cases.length} passed, ${tally.failed} failed, ${tally.waiting} waiting for their flow.`);
  if (tally.failed) process.exitCode = 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((e) => {
    console.error(e instanceof StackRefusal ? e.message : e);
    process.exit(1);
  });
}
