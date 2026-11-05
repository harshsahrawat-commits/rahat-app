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
 *
 * Then (its second part) a skill's versions, and cards to change its steps,
 * go back to an older version and stop using it: the person's own skills,
 * and the school's for the admin, as the skill functions allow. The admin
 * also answers a skill proposed for the school (Approve or Decline). A
 * member of staff who is not the admin is told that the school's skills are
 * the admin's to change, before any card.
 *
 * And (pull request 21) the habits engine's offer: when Rahat is told that
 * the person often does this job (lib/agent/skill-offers.ts) and has just
 * done it, keep_as_skill names the offer, and its card says how often, from
 * the person's own open offer as the database holds it.
 */

import { z } from "zod";
import { CARD_WAITING } from "../cards";
import {
  ANSWER_SKILL_TOOL,
  answerTitle,
  CHANGE_SKILL_TOOL,
  ChangeSkill,
  changeSkillChange,
  KEEP_SKILL_TOOL,
  KeepSkill,
  keepSkillChange,
  STOP_SKILL_TOOL,
  stopSkillChange,
  USE_VERSION_TOOL,
  useVersionChange,
} from "../changes/skills";
import { OFFER_KEY_MAX, type SkillOffer } from "../skill-offers";
import { readOpenOffers } from "../skill-offers-read";
import { readSkills, readSkillVersions, type FoundSkill, type SkillVersion } from "../skills-read";
import { keptSteps, sameSkillName, SKILL_MAX_STEPS, SKILL_NAME_MAX, SKILL_STEP_MAX, skillName, stepList, toolWordIn } from "../skills";
import { readData } from "@/lib/supabase/read-guard";
import type { StaffToolContext } from "./context";
import type { AnyRahatTool, RahatTool } from "./shape";

/** The two reads' names, which Your skills also needs (a run that only read a skill is not a use of it). */
export const MY_SKILLS_TOOL = "my_skills";
export const SKILL_VERSIONS_TOOL = "skill_versions";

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
  versions(ctx: StaffToolContext, skillId: string): Promise<SkillVersion[]>;
  /** A member of staff's name at the school, by their sign-in, or null. */
  staffName(ctx: StaffToolContext, userId: string): Promise<string | null>;
  /** The person's open skill offers (the habits engine's), on the tools' day. */
  offers(ctx: StaffToolContext): Promise<SkillOffer[]>;
};

const REAL_READS: SkillReads = {
  async me(ctx) {
    const {
      data: { user },
    } = await ctx.db.auth.getUser();
    return user?.id ?? null;
  },
  skills: (ctx, userId) => readSkills(ctx.db, ctx.schoolId, userId),
  versions: (ctx, skillId) => readSkillVersions(ctx.db, ctx.schoolId, skillId),
  async staffName(ctx, userId) {
    const rows = readData(await ctx.db.from("staff").select("full_name").eq("school_id", ctx.schoolId).eq("user_id", userId).limit(1)) ?? [];
    return rows[0]?.full_name ?? null;
  },
  offers: (ctx) => readOpenOffers(ctx.db, ctx.schoolId, ctx.today),
};

/** Which skill the person means: theirs, the school's, or either (their own first). */
const Whose = z.enum(["mine", "school"]).nullable().describe('"mine" for their own skill, "school" for the school\'s, null when they did not say');

type Whose = z.infer<typeof Whose>;

/** The skill a tool names, among those in use or waiting, or what to tell the model instead. */
function pick(found: readonly FoundSkill[], name: string, whose: Whose): { skill: FoundSkill } | { output: unknown; line: string } {
  const named = found.filter((s) => sameSkillName(s.name, name) && (s.status === "active" || s.status === "waiting"));
  const mine = named.find((s) => s.scope === "personal");
  const school = named.find((s) => s.scope === "school");
  const skill = whose === "mine" ? mine : whose === "school" ? school : (mine ?? school);
  if (skill) return { skill };
  const names = found.filter((s) => s.status === "active" || s.status === "waiting").map((s) => s.name);
  return { output: { notFound: `No skill called "${name}".`, skills: names }, line: "No such skill" };
}

/** Only the admin changes or stops the school's skills (rahat_skill_to_change); say so before any card. */
function notTheAdmins(ctx: StaffToolContext, skill: FoundSkill) {
  if (skill.scope !== "school" || ctx.who.admin) return null;
  return { output: { notProposed: `"${skill.name}" is the school's skill: only the school's admin changes or stops it.` }, line: "The admin's skill" };
}

/** Steps that name a tool go back to the model, before any card: the person reads them on the card and on Your skills. */
function inTheirWords(toolWord: string) {
  return {
    output: { notProposed: `"${toolWord}" is a tool's name, which the person never sees. Write each step in their own words, such as "Check 8-A's register for the day".` },
    line: "Steps not in plain words",
  };
}

export function skillsTools(ctx: StaffToolContext, reads: SkillReads = REAL_READS): AnyRahatTool[] {
  const mySkills: RahatTool<Record<string, never>> = {
    name: MY_SKILLS_TOOL,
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

  const keepAsSkill: RahatTool<{ name: string; steps: string[]; forWholeSchool: boolean; offer: string | null }> = {
    name: KEEP_SKILL_TOOL,
    does: "draft",
    description:
      "Proposes keeping a skill: a short list of steps, in the person's own words, that you follow next time they say its name. Use it when the person asks to keep or save what you just did, or a routine they describe, as a skill. Write each step as one short instruction that works on another day: name the Class or Section and the kind of work, never this time's children or dates (\"List who in 3-A was absent twice or more this week\", \"Draft a note to each of their families, in the words used last time\"). Write the steps in the person's words, as they would say them, never a tool's name (\"Check 8-A's register for the day\", not section_attendance). Name it in two to four words the person would say (\"Friday absences\"). Set forWholeSchool only when they ask for it to be the school's, for all staff; the admin approves it first. Pass offer only when your instructions offer this job as a skill. It writes nothing: the person sees a card and presses Approve, Edit or Decline.",
    input: z.object({
      name: z.string().min(1).max(SKILL_NAME_MAX).describe("The skill's name, two to four words the person would say"),
      steps: z.array(z.string().min(1).max(SKILL_STEP_MAX)).min(1).max(SKILL_MAX_STEPS).describe("Its steps in order, one short instruction each"),
      forWholeSchool: z.boolean().describe("True only when the person asks for it to be the school's skill, for all staff"),
      offer: z.string().max(OFFER_KEY_MAX).nullable().describe("The offer named in your instructions, when you are offering that job as a skill; else null"),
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
      const toolWord = toolWordIn(steps);
      if (toolWord) return inTheirWords(toolWord);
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
      // The offer as the database holds it, only while it is open: an
      // unknown, answered or already offered one is left off the card.
      const offer = input.offer ? (await reads.offers(ctx)).find((o) => o.key === input.offer) : undefined;
      const card = offer ? { ...proposal.data, offer: { key: offer.key, weekday: offer.weekday, days: offer.days, outOf: offer.outOf } } : proposal.data;
      return {
        output: { waiting: CARD_WAITING },
        line: offer ? "Card waiting: keep as a skill, as offered" : "Card waiting: keep as a skill",
        card: { tool: KEEP_SKILL_TOOL, title: keepSkillChange.title, proposal: card, cannotUndo: false },
      };
    },
  };

  const skillVersions: RahatTool<{ skill: string; whose: Whose }> = {
    name: SKILL_VERSIONS_TOOL,
    does: "read",
    description:
      "Lists every version of one of the person's skills, or of the school's, with each version's steps and the day it was written, and which version is in use. Use it before going back to an older version, or when they ask how a skill changed.",
    input: z.object({ skill: z.string().min(1).max(SKILL_NAME_MAX).describe("The skill's name"), whose: Whose }),
    async run(input) {
      const userId = await reads.me(ctx);
      if (!userId) return { output: { notFound: "The person is not signed in." }, line: "Not signed in" };
      const found = pick(await reads.skills(ctx, userId), input.skill, input.whose);
      if (!("skill" in found)) return found;
      const versions = await reads.versions(ctx, found.skill.skillId);
      return {
        output: {
          skill: found.skill.name,
          inUse: found.skill.n,
          versions: versions.map((v) => ({ version: v.n, written: v.writtenAt.slice(0, 10), steps: stepList(v.steps) })),
        },
        line: `${versions.length} version${versions.length === 1 ? "" : "s"}`,
      };
    },
  };

  const changeSkill: RahatTool<{ skill: string; whose: Whose; steps: string[] }> = {
    name: CHANGE_SKILL_TOOL,
    does: "draft",
    description:
      "Proposes new steps for one of the person's skills (or, for the admin, one of the school's): a new version, which the skill then uses, while the steps in use now stay as an older version. Give the whole list of steps, changed as the person asked. It writes nothing: the person sees a card and presses Approve, Edit or Decline.",
    input: z.object({
      skill: z.string().min(1).max(SKILL_NAME_MAX).describe("The skill's name"),
      whose: Whose,
      steps: z.array(z.string().min(1).max(SKILL_STEP_MAX)).min(1).max(SKILL_MAX_STEPS).describe("All its steps, in order, as they should be"),
    }),
    async run(input) {
      const userId = await reads.me(ctx);
      if (!userId) return { output: { notProposed: "The person is not signed in." }, line: "Not signed in" };
      const found = pick(await reads.skills(ctx, userId), input.skill, input.whose);
      if (!("skill" in found)) return found;
      const refused = notTheAdmins(ctx, found.skill);
      if (refused) return refused;
      const steps = keptSteps(input.steps.join("\n"));
      const proposal = ChangeSkill.safeParse({ skillId: found.skill.skillId, name: found.skill.name, steps: steps ?? "", fromVersion: found.skill.n });
      if (!proposal.success || steps === null) return { output: { notProposed: `Give 1 to ${SKILL_MAX_STEPS} steps, each one short line.` }, line: "Nothing to propose" };
      const toolWord = toolWordIn(steps);
      if (toolWord) return inTheirWords(toolWord);
      if (steps === found.skill.steps) return { output: { notProposed: "Those are the steps it already has." }, line: "No change" };
      return {
        output: { waiting: CARD_WAITING },
        line: "Card waiting: change a skill",
        card: { tool: CHANGE_SKILL_TOOL, title: changeSkillChange.title, proposal: proposal.data, cannotUndo: false },
      };
    },
  };

  const useOlderVersion: RahatTool<{ skill: string; whose: Whose; version: number }> = {
    name: USE_VERSION_TOOL,
    does: "draft",
    description:
      "Proposes going back to another version of one of the person's skills (or, for the admin, one of the school's), so the skill uses that version's steps again. Read skill_versions first for the version's number. It writes nothing: the person sees a card and presses Approve or Decline.",
    input: z.object({
      skill: z.string().min(1).max(SKILL_NAME_MAX).describe("The skill's name"),
      whose: Whose,
      version: z.number().int().min(1).describe("The version to use again"),
    }),
    async run(input) {
      const userId = await reads.me(ctx);
      if (!userId) return { output: { notProposed: "The person is not signed in." }, line: "Not signed in" };
      const found = pick(await reads.skills(ctx, userId), input.skill, input.whose);
      if (!("skill" in found)) return found;
      const refused = notTheAdmins(ctx, found.skill);
      if (refused) return refused;
      if (input.version === found.skill.n) return { output: { notProposed: `"${found.skill.name}" already uses version ${input.version}.` }, line: "Already in use" };
      const versions = await reads.versions(ctx, found.skill.skillId);
      const wanted = versions.find((v) => v.n === input.version);
      if (!wanted) return { output: { notProposed: `"${found.skill.name}" has no version ${input.version}.`, versions: versions.map((v) => v.n) }, line: "No such version" };
      const proposal = { skillId: found.skill.skillId, name: found.skill.name, version: wanted.n, fromVersion: found.skill.n, steps: wanted.steps };
      return {
        output: { waiting: CARD_WAITING },
        line: "Card waiting: go back to an older version",
        card: { tool: USE_VERSION_TOOL, title: useVersionChange.title, proposal, cannotUndo: false },
      };
    },
  };

  const stopSkill: RahatTool<{ skill: string; whose: Whose }> = {
    name: STOP_SKILL_TOOL,
    does: "draft",
    description:
      "Proposes stopping one of the person's skills for good (or, for the admin, one of the school's), when they ask to stop using it or delete it. A stopped skill can't be started again; the person can keep a new one. It writes nothing: the person sees a card that says it cannot be undone, and presses Approve or Decline.",
    input: z.object({ skill: z.string().min(1).max(SKILL_NAME_MAX).describe("The skill's name"), whose: Whose }),
    async run(input) {
      const userId = await reads.me(ctx);
      if (!userId) return { output: { notProposed: "The person is not signed in." }, line: "Not signed in" };
      const found = pick(await reads.skills(ctx, userId), input.skill, input.whose);
      if (!("skill" in found)) return found;
      const refused = notTheAdmins(ctx, found.skill);
      if (refused) return refused;
      const proposal = { skillId: found.skill.skillId, name: found.skill.name, scope: found.skill.scope };
      return {
        output: { waiting: CARD_WAITING },
        line: "Card waiting: stop using a skill",
        card: { tool: STOP_SKILL_TOOL, title: stopSkillChange.title, proposal, cannotUndo: true },
      };
    },
  };

  const answerSchoolSkill: RahatTool<{ skill: string; approve: boolean }> = {
    name: ANSWER_SKILL_TOOL,
    does: "draft",
    description:
      "For the school's admin only: proposes their answer on a skill a member of staff proposed for the whole school, Approve (every member of staff can then use it) or Decline. Use my_skills to see the skills waiting for the admin. It writes nothing: the admin sees a card that says it cannot be undone, and presses Approve or Decline.",
    input: z.object({ skill: z.string().min(1).max(SKILL_NAME_MAX).describe("The waiting skill's name"), approve: z.boolean().describe("True to approve it for all staff, false to decline it") }),
    async run(input) {
      if (!ctx.who.admin) return { output: { notProposed: "Only the school's admin answers a skill proposed for the school." }, line: "Not the admin" };
      const userId = await reads.me(ctx);
      if (!userId) return { output: { notProposed: "The person is not signed in." }, line: "Not signed in" };
      const found = pick(await reads.skills(ctx, userId), input.skill, "school");
      if (!("skill" in found)) return found;
      if (found.skill.status !== "waiting") return { output: { notProposed: `"${found.skill.name}" is not waiting for an answer: it is ${STATUS_WORDS[found.skill.status]}.` }, line: "Not waiting" };
      const proposedBy = found.skill.proposedBy ? await reads.staffName(ctx, found.skill.proposedBy) : null;
      const proposal = { skillId: found.skill.skillId, name: found.skill.name, approve: input.approve, proposedBy, steps: found.skill.steps };
      return {
        output: { waiting: CARD_WAITING },
        line: `Card waiting: ${input.approve ? "approve" : "decline"} a skill for the school`,
        card: { tool: ANSWER_SKILL_TOOL, title: answerTitle(input.approve), proposal, cannotUndo: true },
      };
    },
  };

  return [answerSchoolSkill, changeSkill, keepAsSkill, mySkills, skillVersions, stopSkill, useOlderVersion];
}
