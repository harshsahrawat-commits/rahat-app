/**
 * The Rahat team's command for applying a school's week-two plan, and
 * putting it back (A12, part 2; ./apply-db.ts), on a database on this
 * machine only, as the loader is:
 *
 *   PLAN_SCHOOL=<slug> npm run plan:apply
 *   PLAN_SCHOOL=<slug> npm run plan:put-back
 *
 * with DATABASE_URL the local stack's address (supabase status shows it).
 * The connection refuses any database not on this machine, so it never
 * reaches the live system; A13 brings applying there as the team's action.
 * A plan with a student list also needs the stack's API to open the list's
 * file (NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY, from .env.local or
 * the environment, never printed), and that is refused off this machine too.
 * A plan with lines about a setting ("The pass mark is 40 percent.") also
 * needs PLAN_SETTINGS=<file.json>, the exact change for each of them
 * (./apply-settings.ts shows the shape); without it the command lists the
 * lines and applies nothing. A plan with a timetable needs
 * PLAN_BELL=<file.json> the same way, the times its periods ring, which the
 * sheet does not have (./apply-timetable.ts shows the shape); a file holding
 * only null leaves the timetable to set up by hand.
 * Applying prints each record it wrote, what the Rahat team should know and
 * the count; putting back prints what went back and what was left as it is,
 * and why. A refusal says why in plain words and writes nothing.
 */

import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { describe, it } from "vitest";
import { todayInIndia } from "@/lib/attendance/register";
import { WORKSPACE_BUCKET } from "@/lib/documents/rules";
import { testLimit } from "@/lib/test-time";
import { connectLocal } from "@/scripts/school-import/db.mjs";
import { applyPlan, putBackPlan } from "./apply-db";

const KEYS = ["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SECRET_KEY"] as const;
try {
  const text = readFileSync(".env.local", "utf8");
  for (const key of KEYS) {
    if (process.env[key]) continue;
    const match = text.match(new RegExp(`^${key}=(.+)$`, "m"));
    if (match) process.env[key] = match[1]!.trim().replace(/^["']|["']$/g, "");
  }
} catch {
  // No .env.local: only a plan with a student list needs it.
}
const LOCAL = new Set(["127.0.0.1", "localhost"]);

/** A file of the case, from the local stack's Storage. */
async function fetchFile(path: string): Promise<Buffer> {
  const [api, key] = KEYS.map((k) => process.env[k]);
  if (!api || !key) throw new Error(`${KEYS.join(" and ")} are needed to open the student list's file`);
  if (!LOCAL.has(new URL(api).hostname)) throw new Error("a school's file is opened only on a local stack here");
  const got = await createClient(api, key, { auth: { persistSession: false, autoRefreshToken: false } }).storage.from(WORKSPACE_BUCKET).download(path);
  if (got.error) throw got.error;
  return Buffer.from(await got.data.arrayBuffer());
}

/** What the Rahat team wrote for this applying, from the file a variable names (PLAN_SETTINGS, PLAN_BELL); undefined where none is named. */
function written(variable: "PLAN_SETTINGS" | "PLAN_BELL"): unknown {
  const path = process.env[variable];
  if (!path) return undefined;
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch {
    throw new Error(`the file ${variable} names cannot be opened: ${path}`);
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`the file ${variable} names is not JSON: ${path}`);
  }
}

const SKIP = process.env.SKIP_PLAN_APPLY !== "0";
const STEP = process.env.PLAN_STEP === "put-back" ? "put-back" : "apply";
const say = (what: string) => console.log(`[plan ${STEP}] ${what}`);

describe.skipIf(SKIP)(`the week-two plan: ${STEP} (local only)`, () => {
  it(`${STEP === "apply" ? "applies" : "puts back"} the plan of the school PLAN_SCHOOL names`, async () => {
    const slug = process.env.PLAN_SCHOOL;
    if (!slug) throw new Error("PLAN_SCHOOL is not set: name the school by its address, as in PLAN_SCHOOL=sunrise npm run plan:apply");
    const db = await connectLocal(process.env.DATABASE_URL);
    try {
      if (STEP === "apply") {
        const out = await applyPlan(db, slug, todayInIndia(), { fetchFile, settings: written("PLAN_SETTINGS"), bell: written("PLAN_BELL") });
        if (!out.ok) throw new Error(out.why);
        say(`Applied version ${out.batch.version} of the plan to /${slug}:`);
        for (const line of out.changes) say(`  ${line}`);
        if (out.notes.length > 0) say("To know:");
        for (const line of out.notes) say(`  ${line}`);
        const c = out.counted;
        const listsRead = [c.sections, c.staff, c.children].some((t) => t.inList !== null);
        if (!listsRead) say("No list of the school's was read, so the count checked only the Class teachers and Finance.");
        say(c.matches ? "The count matches." : "The count does not match:");
        for (const line of out.counted.lines) say(`  ${line}`);
      } else {
        const out = await putBackPlan(db, slug);
        if (!out.ok) throw new Error(out.why);
        say(`Put back the plan of /${slug}:`);
        for (const line of out.putBack) say(`  ${line}`);
        if (out.leftAsItIs.length > 0) say("Left as it is:");
        for (const line of out.leftAsItIs) say(`  ${line.summary} (${line.why})`);
      }
    } finally {
      await db.end();
    }
  }, testLimit(600_000));
});
