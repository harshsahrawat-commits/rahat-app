/**
 * Skills, the pure half (docs/rahat-bar.md, decision 6; the Rahat bar plan,
 * answer 4 and pull request 19): a skill is a short list of steps, in the
 * person's own words, that Rahat follows when the person names it ("Friday
 * absences"). Mrs Sharma keeps one by asking ("keep what we just did as a
 * skill"); later the habits engine's nightly count offers one (pull request
 * 21). It lives in Rahat as versioned rows (`rahat_skills`,
 * `rahat_skill_versions`, migration 20261104120000) and is handed to the run
 * when it starts; nothing is uploaded to the model's vendor.
 *
 * A skill only guides Rahat: every change it leads to is still a card the
 * person approves, so a skill never sends or changes anything by itself.
 *
 * Here: how steps are kept (one a line, without the numbers a person types),
 * how a question names a skill, and what Rahat is told about the person's
 * skills. Shared by the card in the browser and the server, so it imports
 * nothing that runs only on the server (./skills-read.ts reads the rows).
 */

import { dropControlCharacters } from "@/lib/school/validate";

/** The longest name, as `rahat_skills_name_check` allows. */
export const SKILL_NAME_MAX = 80;
/** A skill's steps at most: short enough to read on a card and follow in one question. */
export const SKILL_MAX_STEPS = 12;
/** One step's words at most. */
export const SKILL_STEP_MAX = 300;

/**
 * The skill tools themselves (tools/skills.ts): keeping, reading, changing,
 * going back on, stopping or answering a skill. A run that took only these
 * talked about a skill rather than doing its job, so it is no use of it
 * ("Used 3 times" on Your skills, `rahat_runs.followed_skill`); the same list
 * as the database's habits_skill_tools(), which no routine counts.
 */
export const SKILL_TOOL_NAMES: ReadonlySet<string> = new Set([
  "keep_as_skill",
  "change_skill",
  "use_skill_version",
  "stop_skill",
  "answer_school_skill",
  "my_skills",
  "skill_versions",
]);

/**
 * The scheduled task tools (tools/scheduled.ts): putting a job on a
 * schedule, listing the person's scheduled tasks or stopping one. "Run my
 * Friday absences skill every Friday at 2 pm" names the skill and puts it on
 * a schedule without doing its job, so like the skill tools it is no use of
 * it; each later run of the task that follows the skill is.
 */
export const SCHEDULE_TOOL_NAMES: ReadonlySet<string> = new Set(["schedule_task", "my_scheduled_tasks", "stop_scheduled_task"]);

/** Whether a run with a skill did its job: at least one step that is neither a skill tool nor a scheduled task tool. */
export function followedSkill(using: { versionId: string } | null, tools: readonly string[]): boolean {
  return using !== null && tools.some((t) => !SKILL_TOOL_NAMES.has(t) && !SCHEDULE_TOOL_NAMES.has(t));
}

/** Whose a skill is: the person's own, or the school's (for all staff, once the admin approves it). */
export type SkillScope = "personal" | "school";

/** A skill the person can use, at the version Rahat hands a run. */
export type ShelfSkill = {
  skillId: string;
  versionId: string;
  /** The version's number, from 1. */
  n: number;
  name: string;
  /** One step a line, as kept. */
  steps: string;
  scope: SkillScope;
};

// A step as a person may type it: "1. List…", "2) Draft…", "- Put…". A time the step starts with ("8.30 am: ring the
// first bell") is the step's own words, not its number.
const STEP_MARK = /^\s*(?:\d{1,2}\s*[.)](?!\d)|[-*•·])\s*/u;

/** The steps, one a line, without the numbers or bullets a person may type, each in single spaces. */
export function stepList(steps: string): string[] {
  return steps
    .split(/\r?\n/)
    .map((line) => line.replace(STEP_MARK, "").replace(/\s+/g, " ").trim())
    .filter((line) => line.length > 0);
}

/** The steps as kept (one a line), or null when there are none, too many, or one is too long. */
export function keptSteps(steps: string): string | null {
  const list = stepList(steps);
  if (list.length === 0 || list.length > SKILL_MAX_STEPS) return null;
  if (list.some((step) => step.length > SKILL_STEP_MAX)) return null;
  return list.join("\n");
}

// A tool's name as Rahat's tools spell them ("section_attendance",
// "mark_register"): words joined by "_", which no teacher writes.
const TOOL_WORD = /\b[a-z][a-z0-9]*(?:_[a-z0-9]+)+\b/i;

/**
 * The first tool's name in steps Rahat wrote, or null. A skill's steps are
 * read by the person on its card and on Your skills, so they are in the
 * person's words; the model, told which tools a job used, can copy one in
 * ("Check the Section's register with section_attendance"), as the browser
 * check of 5 November 2026 found.
 */
export function toolWordIn(steps: string): string | null {
  return TOOL_WORD.exec(steps)?.[0] ?? null;
}

/** The steps numbered for a card or a page: "1. List who…". */
export function numberedSteps(steps: string): string[] {
  return stepList(steps).map((step, i) => `${i + 1}. ${step}`);
}

/** A name in single spaces, as kept. */
export function skillName(name: string): string {
  return dropControlCharacters(name).replace(/\s+/g, " ").trim();
}

/** Words without case, accents' spacing or punctuation, for matching a name in a question. */
function plainWords(text: string): string {
  return text
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim();
}

/** Two names alike whatever their case and punctuation ("Friday absences" and "friday-absences"). */
export function sameSkillName(a: string, b: string): boolean {
  return plainWords(a) === plainWords(b);
}

/**
 * The skill a question names: one whose whole name appears in it as words
 * ("Friday absences", "do my friday absences for 3-A"). When several do,
 * the longest name wins, and the person's own before the school's. Matched
 * by Rahat itself, before any model reads the question, so the version
 * handed to the run is the one stamped on it.
 */
export function namedSkill(question: string, shelf: readonly ShelfSkill[]): ShelfSkill | null {
  const asked = ` ${plainWords(question)} `;
  let best: ShelfSkill | null = null;
  let bestLength = 0;
  for (const skill of shelf) {
    const name = plainWords(skill.name);
    if (name.length === 0 || !asked.includes(` ${name} `)) continue;
    const better = name.length > bestLength || (name.length === bestLength && skill.scope === "personal" && best?.scope === "school");
    if (better) {
      best = skill;
      bestLength = name.length;
    }
  }
  return best;
}

/**
 * What Rahat is told about the person's skills, after the person's line: the
 * names they can say, and the steps of the one this chat uses. The same text
 * for every question of a chat that uses a skill, so the chat's cached start
 * stays the same. A scheduled task that follows a skill (`scheduled`) is
 * told to follow its steps whatever the task's words say, since nobody is
 * there to ask.
 */
export function skillsNote(shelf: readonly ShelfSkill[], using: ShelfSkill | null, scheduled = false): string | null {
  const lines: string[] = [];
  if (shelf.length > 0) {
    const names = shelf.map((s) => `"${s.name}"${s.scope === "school" ? " (the school's)" : ""}`).join("; ");
    lines.push(`The person's skills, which they use by saying a skill's name: ${names}. When they seem to ask for one without its name, tell them its name.`);
  }
  if (using) {
    lines.push(
      scheduled
        ? `This is one of the person's scheduled tasks, and it follows their skill "${using.name}" (version ${using.n}). Follow its steps in order with your tools, for today; every change is still a card for them to approve, and you never send anything yourself.`
        : `This chat uses the skill "${using.name}" (version ${using.n}). When the person asks for it, follow its steps in order with your tools, for today; every change is still a card for them to approve, and you never send anything yourself. If they are asking for something else, answer that.`,
      "Its steps:",
      ...numberedSteps(using.steps),
    );
  }
  return lines.length > 0 ? lines.join("\n") : null;
}
