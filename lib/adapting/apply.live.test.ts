import { describe, it } from "vitest";
import { todayInIndia } from "@/lib/attendance/register";
import { testLimit } from "@/lib/test-time";
import { connectLocal } from "@/scripts/school-import/db.mjs";
import { applyPlan, putBackPlan } from "./apply-db";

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
 * Applying prints each record it wrote and the count; putting back prints
 * what went back and what was left because it changed since. A refusal
 * says why in plain words and writes nothing.
 */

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
        const out = await applyPlan(db, slug, todayInIndia());
        if (!out.ok) throw new Error(out.why);
        say(`Applied version ${out.batch.version} of the plan to /${slug}:`);
        for (const line of out.changes) say(`  ${line}`);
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
        if (out.leftAsItIs.length > 0) say("Left as it is, because it changed since:");
        for (const line of out.leftAsItIs) say(`  ${line}`);
      }
    } finally {
      await db.end();
    }
  }, testLimit(120_000));
});
