/**
 * Keeping a skill (the Rahat bar, pull request 19; the agent plan, decision
 * 6): "keep what we just did as a skill" becomes a card, "Keep as a skill:
 * Friday absences", with its steps, one a line, and who uses it. Once
 * approved it is the person's own skill, in use at once; or, kept for the
 * whole school, a skill the admin approves before all staff use it (the
 * admin's own Approve is that approval).
 *
 * Undo, for 30 minutes, removes it, unless it was changed since: a new
 * version, the admin's answer, or stopped.
 */

import { z } from "zod";
import { keptSteps, numberedSteps, SKILL_MAX_STEPS, SKILL_NAME_MAX, SKILL_STEP_MAX } from "../skills";
import type { ChangeSpec } from "./spec";

export const KEEP_SKILL_TOOL = "keep_as_skill";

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
  lines: (p) => [`"${p.name}"`, ...numberedSteps(p.steps), SCOPE_WORDS[p.scope]],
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
