"use server";

/**
 * The presses on "Your skills" (app/[school]/memory/skills; the Rahat bar
 * plan, pull request 20): new steps for a skill, using one of its versions
 * again, stopping it for good, and the admin's Approve or Decline on a skill
 * proposed for the school. These are the person's own taps on their own
 * screen, so no card stands between: each goes straight to the skill
 * functions of migration 20261104120000 under the person's sign-in, which
 * let only a skill's owner, or the admin for a school's skill, change it and
 * keep a stopped or declined skill so. The same functions carry out Rahat's
 * cards (lib/agent/changes/skills-run.ts), with the same words for a refusal.
 *
 * The school comes from the address; a failed check answers "Couldn't reach
 * Rahat just now", never a wrong refusal (#142).
 */

import { revalidatePath } from "next/cache";
import { REAL_SKILL_TAPS, refusedTap } from "@/lib/agent/changes/skills-run";
import { keptSteps, SKILL_MAX_STEPS, SKILL_STEP_MAX } from "@/lib/agent/skills";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction, type StaffActor } from "@/lib/school/staff-actor";

export type SkillPressResult = { ok: true } | { ok: false; error: string };

const WORDS = {
  signIn: "Sign in again to change your skills.",
  notStaff: "You're not on this school's staff.",
  tryAgain: "Couldn't reach Rahat just now. Try again.",
  notFound: "That skill isn't one you can change.",
  badSteps: `Write between 1 and ${SKILL_MAX_STEPS} steps, one a line, each at most ${SKILL_STEP_MAX} characters.`,
  badVersion: "That version isn't one this skill has.",
} as const;

async function gate(slug: string): Promise<{ ok: true; actor: StaffActor } | { ok: false; error: string }> {
  const result = await staffForAction(slug);
  if (result.ok) return result;
  return { ok: false, error: result.refusal === "sign_in" ? WORDS.signIn : result.refusal === "not_staff" ? WORDS.notStaff : WORDS.tryAgain };
}

function done(r: { ok: true } | { ok: false; hint: string | null }): SkillPressResult {
  if (r.ok) {
    revalidatePath("/[school]/memory/skills", "page");
    return { ok: true };
  }
  return { ok: false, error: refusedTap(r.hint).words };
}

/** Edit the steps: a new version, which the skill then uses; the one in use stays under Older versions. */
export async function changeSkillSteps(slug: string, skillId: string, steps: string): Promise<SkillPressResult> {
  const g = await gate(slug);
  if (!g.ok) return g;
  if (!isUuid(skillId)) return { ok: false, error: WORDS.notFound };
  const kept = typeof steps === "string" ? keptSteps(steps) : null;
  if (kept === null) return { ok: false, error: WORDS.badSteps };
  return done(await REAL_SKILL_TAPS.newVersion(g.actor.supabase, skillId, kept));
}

/** Use one of the skill's own versions again. */
export async function goBackToSkillVersion(slug: string, skillId: string, version: number): Promise<SkillPressResult> {
  const g = await gate(slug);
  if (!g.ok) return g;
  if (!isUuid(skillId)) return { ok: false, error: WORDS.notFound };
  if (!Number.isInteger(version) || version < 1) return { ok: false, error: WORDS.badVersion };
  return done(await REAL_SKILL_TAPS.goBack(g.actor.supabase, skillId, version));
}

/** Stop using it, for good. */
export async function stopSkill(slug: string, skillId: string): Promise<SkillPressResult> {
  const g = await gate(slug);
  if (!g.ok) return g;
  if (!isUuid(skillId)) return { ok: false, error: WORDS.notFound };
  return done(await REAL_SKILL_TAPS.stop(g.actor.supabase, skillId));
}

/** The admin's answer on a skill proposed for the school. */
export async function answerSchoolSkill(slug: string, skillId: string, approve: boolean): Promise<SkillPressResult> {
  const g = await gate(slug);
  if (!g.ok) return g;
  if (!isUuid(skillId) || typeof approve !== "boolean") return { ok: false, error: WORDS.notFound };
  return done(await REAL_SKILL_TAPS.answer(g.actor.supabase, skillId, approve));
}
