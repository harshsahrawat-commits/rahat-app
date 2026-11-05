/**
 * Skills, for every member of staff (the Rahat bar, pull request 19): the
 * skills the person can use, with their steps, and a card to keep a new one
 * ("keep what we just did as a skill"). Using a skill needs no tool: Rahat
 * matches a skill's name in the question itself and hands its steps to the
 * run (lib/agent/skills.ts, namedSkill; socket.ts).
 *
 * The read is the person's own (lib/agent/skills-read.ts): their skills and
 * the school's, as the database lets them see. The card writes nothing: the
 * skill is kept only once they approve it (lib/agent/changes/skills.ts and
 * skills-run.ts).
 */

import { z } from "zod";
import { CARD_WAITING } from "../cards";
import { KEEP_SKILL_TOOL, KeepSkill, keepSkillChange } from "../changes/skills";
import { readSkills, type FoundSkill } from "../skills-read";
import { keptSteps, sameSkillName, SKILL_MAX_STEPS, SKILL_NAME_MAX, SKILL_STEP_MAX, skillName, stepList } from "../skills";
import type { StaffToolContext } from "./context";
import type { AnyRahatTool, RahatTool } from "./shape";

const STATUS_WORDS: Record<FoundSkill["status"], string> = {
  active: "in use",
  waiting: "waiting for the admin's approval",
  declined: "declined by the admin",
  stopped: "stopped",
};

/** What the tools read, handed in so the tests run without a database. */
export type SkillReads = {
  /** The person's own user, from their sign-in. */
  me(ctx: StaffToolContext): Promise<string | null>;
  skills(ctx: StaffToolContext, userId: string): Promise<FoundSkill[]>;
};

const REAL_READS: SkillReads = {
  async me(ctx) {
    const {
      data: { user },
    } = await ctx.db.auth.getUser();
    return user?.id ?? null;
  },
  skills: (ctx, userId) => readSkills(ctx.db, ctx.schoolId, userId),
};

export function skillsTools(ctx: StaffToolContext, reads: SkillReads = REAL_READS): AnyRahatTool[] {
  const mySkills: RahatTool<Record<string, never>> = {
    name: "my_skills",
    does: "read",
    description:
      "Lists the skills the person can use: their own and the school's, each with its steps, its version and whether it is in use. A skill is a short list of steps the person uses by saying its name (\"Friday absences\"). Use it when they ask what skills they have, or what a skill's steps are.",
    input: z.object({}),
    async run() {
      const userId = await reads.me(ctx);
      if (!userId) return { output: { notFound: "The person is not signed in." }, line: "Not signed in" };
      const found = (await reads.skills(ctx, userId)).filter((s) => s.status === "active" || s.status === "waiting");
      if (found.length === 0) return { output: { skills: [], note: "The person has no skills yet. They can ask you to keep what you just did as a skill." }, line: "No skills" };
      return {
        output: {
          skills: found.map((s) => ({
            name: s.name,
            whose: s.scope === "personal" ? "theirs" : "the school's",
            status: STATUS_WORDS[s.status],
            version: s.n,
            steps: stepList(s.steps),
          })),
        },
        line: `${found.length} skill${found.length === 1 ? "" : "s"}`,
      };
    },
  };

  const keepAsSkill: RahatTool<{ name: string; steps: string[]; forWholeSchool: boolean }> = {
    name: KEEP_SKILL_TOOL,
    does: "draft",
    description:
      "Proposes keeping a skill: a short list of steps, in the person's own words, that you follow next time they say its name. Use it when the person asks to keep or save what you just did, or a routine they describe, as a skill. Write each step as one short instruction that works on another day: name the Class or Section and the kind of work, never this time's children or dates (\"List who in 3-A was absent twice or more this week\", \"Draft a note to each of their families, in the words used last time\"). Name it in two to four words the person would say (\"Friday absences\"). Set forWholeSchool only when they ask for it to be the school's, for all staff; the admin approves it first. It writes nothing: the person sees a card and presses Approve, Edit or Decline.",
    input: z.object({
      name: z.string().min(1).max(SKILL_NAME_MAX).describe("The skill's name, two to four words the person would say"),
      steps: z.array(z.string().min(1).max(SKILL_STEP_MAX)).min(1).max(SKILL_MAX_STEPS).describe("Its steps in order, one short instruction each"),
      forWholeSchool: z.boolean().describe("True only when the person asks for it to be the school's skill, for all staff"),
    }),
    async run(input) {
      const name = skillName(input.name);
      const steps = keptSteps(input.steps.join("\n"));
      const proposal = KeepSkill.safeParse({ name, steps: steps ?? "", scope: input.forWholeSchool ? "school" : "personal" });
      if (!proposal.success || steps === null) {
        return {
          output: { notProposed: `Give a name of at most ${SKILL_NAME_MAX} characters and 1 to ${SKILL_MAX_STEPS} steps, each one short line.` },
          line: "Nothing to propose",
        };
      }
      const userId = await reads.me(ctx);
      if (!userId) return { output: { notProposed: "The person is not signed in." }, line: "Not signed in" };
      // A name already in use, theirs or the school's, would be refused at Approve: say so now.
      const scope = proposal.data.scope;
      const taken = (await reads.skills(ctx, userId)).find(
        (s) => sameSkillName(s.name, name) && (scope === "personal" ? s.scope === "personal" && s.status === "active" : s.scope === "school" && (s.status === "active" || s.status === "waiting")),
      );
      if (taken) {
        return {
          output: { notProposed: `${scope === "personal" ? "The person already has" : "The school already has"} a skill called "${taken.name}". Ask them for another name, or whether they want to change that skill.` },
          line: "Name in use",
        };
      }
      return {
        output: { waiting: CARD_WAITING },
        line: "Card waiting: keep as a skill",
        card: { tool: KEEP_SKILL_TOOL, title: keepSkillChange.title, proposal: proposal.data, cannotUndo: false },
      };
    },
  };

  return [keepAsSkill, mySkills];
}
