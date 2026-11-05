/**
 * Keeping a skill (the Rahat bar, pull request 19; docs/rahat-bar.md, decision
 * 6): "keep what we just did as a skill" becomes a card, "Keep as a skill:
 * Friday absences", with its steps, one a line, and who uses it. Once
 * approved it is the person's own skill, in use at once; or, kept for the
 * whole school, a skill the admin approves before all staff use it (the
 * admin's own Approve is that approval).
 *
 * Undo, for 30 minutes, removes it, unless it was changed since: a new
 * version, the admin's answer, or stopped.
 *
 * Then the cards that change a skill (its second part): new steps (a new
 * version, the older ones kept), going back to an older version, stopping it
 * for good, and the admin's answer on a skill proposed for the school. The
 * first two undo to the version that was in use; a stopped or declined skill
 * stays so, by the database's own rule, so those cards cannot be undone, and
 * neither can an approval, which the whole staff may have used since.
 */

import { z } from "zod";
import { OFFER_KEY, OFFER_KEY_MAX, offerLine } from "../skill-offers";
import { keptSteps, numberedSteps, SKILL_MAX_STEPS, SKILL_NAME_MAX, SKILL_STEP_MAX } from "../skills";
import type { ChangeSpec } from "./spec";

export const KEEP_SKILL_TOOL = "keep_as_skill";

/**
 * The habits engine's offer a card names (pull request 21): the routine's key
 * and the evidence, from the database, never from the model. Approved, the
 * skill is kept as offered (origin 'pattern') and the routine is never
 * offered again; declined, not for four weeks (migration 20261105120000's
 * trigger on the card records which).
 */
export const OfferOnCard = z.object({
  key: z.string().max(OFFER_KEY_MAX).regex(OFFER_KEY),
  weekday: z.number().int().min(1).max(7).nullable(),
  days: z.number().int().min(1).max(20),
  outOf: z.number().int().min(1).max(20),
});
export type OfferOnCard = z.infer<typeof OfferOnCard>;

export const KeepSkill = z.object({
  name: z.string().trim().min(1).max(SKILL_NAME_MAX),
  /** One step a line; the numbers a person types are taken off when kept. */
  steps: z
    .string()
    .trim()
    .min(1)
    .max(8000)
    .refine((s) => keptSteps(s) !== null, `Between 1 and ${SKILL_MAX_STEPS} steps, one a line, each at most ${SKILL_STEP_MAX} characters.`),
  /** The person's own, or the school's for all staff once the admin approves it. */
  scope: z.enum(["personal", "school"]),
  /** Offered by the habits engine; absent when the person asked. Edit keeps it, as no field touches it. */
  offer: OfferOnCard.optional(),
});
export type KeepSkill = z.infer<typeof KeepSkill>;

export const SCOPE_WORDS = {
  personal: "Only you use it",
  school: "For all staff at the school, once the admin approves it",
} as const;

export const keepSkillChange: ChangeSpec<KeepSkill> = {
  tool: KEEP_SKILL_TOOL,
  title: "Keep as a skill",
  schema: KeepSkill,
  lines: (p) => [`"${p.name}"`, ...numberedSteps(p.steps), SCOPE_WORDS[p.scope], ...(p.offer ? [offerLine(p.offer)] : [])],
  fields: [
    { key: "name", label: "Its name", kind: "text", hint: "What you will say to use it, such as Friday absences." },
    { key: "steps", label: "Its steps, one a line", kind: "long" },
    {
      key: "scope",
      label: "Who uses it",
      kind: "choice",
      options: [
        { value: "personal", label: "Only me" },
        { value: "school", label: "All staff, once the admin approves it" },
      ],
    },
  ],
};

/** The line "What Rahat did for you" keeps for it (`rahat_steps.summary`, at most 300 characters). */
export function keepSkillSummary(p: { name: string; scope: KeepSkill["scope"] }, waiting: boolean): string {
  const name = p.name.length <= 200 ? p.name : `${p.name.slice(0, 199)}…`;
  if (p.scope === "personal") return `Kept a skill: ${name}`;
  return waiting ? `Asked the admin to approve a skill for the school: ${name}` : `Kept a skill for the school: ${name}`;
}

// ─── Changing a skill (pull request 19, its second part) ─────────────────────
// Each is read and carried out under the person's own sign-in, through the
// skill functions of migration 20261104120000, which let only a skill's
// owner, or the admin for a school's skill, change it.

const SkillRef = {
  skillId: z.guid(),
  name: z.string().trim().min(1).max(SKILL_NAME_MAX),
};

/** Edit the steps: a new version, which the skill then uses; the older ones stay. */
export const CHANGE_SKILL_TOOL = "change_skill";

export const ChangeSkill = z.object({
  ...SkillRef,
  steps: KeepSkill.shape.steps,
  /** The version in use when Rahat proposed it: a card on a skill changed since is refused. */
  fromVersion: z.number().int().min(1),
});
export type ChangeSkill = z.infer<typeof ChangeSkill>;

export const changeSkillChange: ChangeSpec<ChangeSkill> = {
  tool: CHANGE_SKILL_TOOL,
  title: "Change a skill's steps",
  schema: ChangeSkill,
  lines: (p) => [`"${p.name}"`, ...numberedSteps(p.steps), `Version ${p.fromVersion}, in use now, stays under Older versions`],
  fields: [{ key: "steps", label: "Its steps, one a line", kind: "long" }],
};

/** Go back: use one of the skill's own versions again. */
export const USE_VERSION_TOOL = "use_skill_version";

export const UseVersion = z.object({
  ...SkillRef,
  version: z.number().int().min(1),
  fromVersion: z.number().int().min(1),
  /** That version's steps, as the card shows them. */
  steps: z.string().min(1).max(8000),
});
export type UseVersion = z.infer<typeof UseVersion>;

export const useVersionChange: ChangeSpec<UseVersion> = {
  tool: USE_VERSION_TOOL,
  title: "Go back to an older version",
  schema: UseVersion,
  lines: (p) => [`"${p.name}"`, `Use version ${p.version} again, in place of version ${p.fromVersion}`, ...numberedSteps(p.steps)],
  fields: [],
};

/** Stop using it, for good. */
export const STOP_SKILL_TOOL = "stop_skill";

export const StopSkill = z.object({ ...SkillRef, scope: z.enum(["personal", "school"]) });
export type StopSkill = z.infer<typeof StopSkill>;

export const stopSkillChange: ChangeSpec<StopSkill> = {
  tool: STOP_SKILL_TOOL,
  title: "Stop using a skill",
  schema: StopSkill,
  lines: (p) => [
    `"${p.name}"`,
    p.scope === "school" ? "No member of staff can use it after this" : "You can't use it after this",
    "A stopped skill can't be started again; you can keep a new one",
  ],
  fields: [],
};

/** The admin's answer on a skill proposed for the whole school. */
export const ANSWER_SKILL_TOOL = "answer_school_skill";

export const AnswerSkill = z.object({
  ...SkillRef,
  approve: z.boolean(),
  /** Who proposed it, by name, when Rahat could read it. */
  proposedBy: z.string().max(200).nullable(),
  /** Its steps, as the card shows them. */
  steps: z.string().min(1).max(8000),
});
export type AnswerSkill = z.infer<typeof AnswerSkill>;

export const answerSkillChange: ChangeSpec<AnswerSkill> = {
  tool: ANSWER_SKILL_TOOL,
  title: "Answer a skill for the school",
  schema: AnswerSkill,
  lines: (p) => [
    `"${p.name}"`,
    ...(p.proposedBy ? [`Proposed by ${p.proposedBy}`] : []),
    ...numberedSteps(p.steps),
    p.approve ? "Approve: every member of staff can use it" : "Decline: nobody uses it, and it can't be approved later",
  ],
  fields: [],
};

/** The title a card on the admin's answer shows. */
export function answerTitle(approve: boolean): string {
  return approve ? "Approve a skill for the school" : "Decline a skill for the school";
}

const shortName = (name: string) => (name.length <= 200 ? name : `${name.slice(0, 199)}…`);

/** The line "What Rahat did for you" keeps for each change of a skill. */
export const skillChangeSummary = {
  changed: (name: string, n: number) => `Changed the steps of the skill ${shortName(name)} (now version ${n})`,
  wentBack: (name: string, n: number) => `Went back to version ${n} of the skill ${shortName(name)}`,
  stopped: (name: string) => `Stopped using the skill ${shortName(name)}`,
  answered: (name: string, approve: boolean) => `${approve ? "Approved" : "Declined"} the skill ${shortName(name)} for the school`,
};
