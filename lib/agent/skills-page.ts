/**
 * "Your skills" under My memory (the Rahat bar plan, pull request 20; mock-up
 * 4), the pure half: from the skills the person's own sign-in reads, each
 * skill as the page shows it, in the page's four lists.
 *
 * - Yours: the person's own skills in use, each with its steps, the line
 *   "Version 2, changed on 30 October. Used 6 times, last on 6 November",
 *   and Edit steps, Older versions and Stop using it. A skill the person
 *   has on a schedule says when ("On a schedule: every Friday at 3 pm"), here
 *   and under From the school.
 * - From the school: the school's skills in use, read by all its staff, or,
 *   for one that came with a line of School rules, by whoever that line is
 *   for; the admin alone changes or stops them (rahat_skill_to_change). One
 *   whose line is taken out shows to the admin alone, and says that nobody
 *   can use it for now.
 * - Waiting for your answer: for the admin, the school's skills a member of
 *   staff proposed, with Approve and Decline.
 * - Waiting for the admin: for whoever proposed one, while it waits.
 *
 * The reads are in app/[school]/memory/skills/read.ts; the presses are the
 * person's own, carried out by app/actions/skills.ts.
 */

import { istToday } from "@/lib/dates";
import { whenWords } from "./schedule";
import { stepList } from "./skills";
import type { SkillScope } from "./skills";

/** A skill in use or waiting, as the person's sign-in reads it. */
export type PageSkill = {
  id: string;
  name: string;
  scope: SkillScope;
  status: "active" | "waiting";
  currentVersion: number;
  createdAt: string;
  proposedBy: string | null;
  decidedAt: string | null;
  decidedBy: string | null;
  /** Kept with a line of School rules when the school's plan was applied: for whoever that line is for. */
  fromRules?: boolean;
  /** That line is taken out of School rules: only the admin still finds the skill, and nobody uses it. */
  ruleOut?: boolean;
};

export type PageVersion = { id: string; skillId: string; n: number; steps: string; writtenAt: string };

/** One of the person's own runs that followed a skill's version. */
export type PageUse = { versionId: string; startedAt: string };

/** One of the person's own running scheduled tasks that follows a skill: when it runs ("15:30", Indian time). */
export type PageSchedule = { skillId: string; title: string; weekdays: number[]; onDate: string | null; at: string };

export type SkillCard = {
  skillId: string;
  name: string;
  scope: SkillScope;
  /** The version in use, and its steps, one a line. */
  version: number;
  steps: string[];
  /** The steps as Edit opens them, one a line. */
  stepsText: string;
  /** Who and when, which version, and how often the person used it. */
  line: string;
  /** "On a schedule: every Friday at 3 pm", one a scheduled task of the person's that follows it. */
  schedules: string[];
  /** Every other version, the newest first, for Older versions. */
  older: { n: number; line: string; steps: string[] }[];
  /** Edit, Older versions and Stop using it: the owner's own, or the school's for the admin. */
  mayChange: boolean;
  /** Set when it belongs to a line of School rules. */
  fromRules?: true;
  /** Set while that line is taken out, so nobody can use it. */
  ruleOut?: true;
};

export type SkillsPageModel = {
  yours: SkillCard[];
  school: SkillCard[];
  /** The admin's to answer. */
  toAnswer: SkillCard[];
  /** The person's own proposals, still waiting for the admin. */
  proposed: SkillCard[];
};

export const SKILLS_PAGE_COPY = {
  title: "Your skills",
  back: "My memory",
  intro:
    "Steps Rahat follows when you say a skill's name in the Rahat bar, such as Friday absences. A skill never sends or changes anything without your tap.",
  none: 'You have no skills yet. After Rahat has done something for you in the Rahat bar, say "keep this as a skill" and give it a name, or describe the steps and ask Rahat to keep them.',
  yours: "Yours",
  school: "From the school",
  schoolHint: "The school keeps these for you to use. Only the school's admin changes them.",
  toAnswer: "Waiting for your answer",
  toAnswerHint: "A member of staff asked for these to be the school's skills. Once you approve one, every member of staff can use it.",
  proposed: "Waiting for the admin",
  proposedHint: "You asked for these to be the school's skills. The admin approves one before all staff can use it.",

  edit: "Edit steps",
  editLabel: (name: string) => `Edit steps of ${name}`,
  stepsLabel: "Steps",
  stepsHint: "At most 12 steps. The steps in use now stay under Older versions.",
  save: "Save steps",
  saving: "Saving…",
  cancel: "Cancel",

  older: "Older versions",
  olderLabel: (name: string) => `Older versions of ${name}`,
  hideOlder: "Hide older",
  again: "Use again",
  againLabel: (name: string, n: number) => `Use version ${n} of ${name} again`,

  stop: "Stop using it",
  stopLabel: (name: string) => `Stop using ${name}`,
  stopQuestion: (name: string, school: boolean, scheduled = false, fromRules = false, ruleOut = false) =>
    `${
      school && ruleOut
        ? `Stop "${name}" for good? It won't come back with its rule. A stopped skill can't be started again; you can keep a new one.`
        : school && fromRules
        ? `Stop "${name}" for everyone its line in School rules is for? The line stays. A stopped skill can't be started again; you can keep a new one.`
        : school
        ? `Stop "${name}" for every member of staff? A stopped skill can't be started again; you can keep a new one.`
        : `Stop using "${name}"? A stopped skill can't be started again; you can keep a new one.`
    }${school || scheduled ? " A scheduled task that follows it won't run again." : ""}`,
  ruleOut: "Its rule is taken out of School rules, so nobody can use it for now. It comes back with the rule.",
  onSchedule: (when: string) => `On a schedule: ${when.charAt(0).toLowerCase()}${when.slice(1)}`,
  stopConfirm: "Stop using it",
  stopping: "Stopping…",

  approve: "Approve",
  approveLabel: (name: string) => `Approve ${name} for all staff`,
  decline: "Decline",
  declineLabel: (name: string) => `Decline ${name}`,
  declineQuestion: (name: string) => `Decline "${name}"? Nobody uses it, and it can't be approved later.`,
  declining: "Declining…",
  approving: "Approving…",

  failed: "That didn't work. Try again.",

  // On My memory, the way in.
  onMemoryHeading: "Your skills",
  onMemoryLine: (inUse: number, toAnswer: number) => {
    const used = inUse === 0 ? 'None in use yet. Say "keep this as a skill" in the Rahat bar.' : inUse === 1 ? "1 skill in use." : `${inUse} skills in use.`;
    return toAnswer === 0 ? used : `${used} ${toAnswer === 1 ? "1 is" : `${toAnswer} are`} waiting for your answer.`;
  },
  onMemoryLink: "Open skills",
} as const;

/** A moment's day in India, as YYYY-MM-DD. */
function indiaDay(d: Date): string {
  const t = istToday(d);
  return `${t.year}-${String(t.month).padStart(2, "0")}-${String(t.day).padStart(2, "0")}`;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** A moment as its day in India: "30 October", with the year when it is not this year's. */
export function dayWords(at: string, today: string): string {
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return at;
  const day = indiaDay(d);
  const [y, m, n] = day.split("-").map(Number);
  return y === Number(today.slice(0, 4)) ? `${n} ${MONTHS[m - 1]}` : `${n} ${MONTHS[m - 1]} ${y}`;
}

function usedLine(uses: readonly PageUse[], today: string): string {
  if (uses.length === 0) return "Not used yet";
  const last = uses.reduce((a, b) => (a.startedAt > b.startedAt ? a : b)).startedAt;
  const times = uses.length === 1 ? "Used once" : uses.length === 2 ? "Used twice" : `Used ${uses.length} times`;
  return uses.length === 1 ? `${times}, on ${dayWords(last, today)}` : `${times}, last on ${dayWords(last, today)}`;
}

/** The page's four lists, each by name. */
export function skillsPage(
  input: {
    skills: readonly PageSkill[];
    versions: readonly PageVersion[];
    uses: readonly PageUse[];
    /** Staff names by their sign-in, for who proposed or approved a school's skill. */
    names: ReadonlyMap<string, string>;
    /** The person's own running scheduled tasks that follow a skill. */
    schedules?: readonly PageSchedule[];
    me: string;
    admin: boolean;
  },
  now: Date = new Date(),
): SkillsPageModel {
  const today = indiaDay(now);
  const model: SkillsPageModel = { yours: [], school: [], toAnswer: [], proposed: [] };
  const byName = [...input.skills].sort((a, b) => a.name.localeCompare(b.name, "en-IN"));
  for (const s of byName) {
    const versions = input.versions.filter((v) => v.skillId === s.id).sort((a, b) => b.n - a.n);
    const current = versions.find((v) => v.n === s.currentVersion);
    if (!current) continue;
    const ids = new Set(versions.map((v) => v.id));
    const uses = input.uses.filter((u) => ids.has(u.versionId));
    // "Version 1, kept on 21 October" for one never changed; else the version in use and its day.
    const written = versions.length === 1 ? null : `Version ${current.n}, written on ${dayWords(current.writtenAt, today)}`;
    const who = (id: string | null) => (id ? (input.names.get(id) ?? null) : null);
    let line: string;
    if (s.scope === "personal") line = `${written ?? `Version 1, kept on ${dayWords(s.createdAt, today)}`}. ${usedLine(uses, today)}`;
    else if (s.status === "waiting") {
      const by = s.proposedBy === input.me ? "you" : who(s.proposedBy);
      line = `${by ? `Proposed by ${by}` : "Proposed"} on ${dayWords(s.createdAt, today)}. ${written ?? "Version 1"}`;
    } else {
      const by = who(s.decidedBy);
      line = `${s.fromRules ? "From School rules" : by ? `Approved by ${by}` : "For all staff"} on ${dayWords(s.decidedAt ?? s.createdAt, today)}. ${written ?? "Version 1"}. ${usedLine(uses, today)}`;
    }
    const card: SkillCard = {
      skillId: s.id,
      name: s.name,
      scope: s.scope,
      version: current.n,
      steps: stepList(current.steps),
      stepsText: stepList(current.steps).join("\n"),
      line,
      schedules: (input.schedules ?? [])
        .filter((t) => t.skillId === s.id)
        .map((t) => SKILLS_PAGE_COPY.onSchedule(whenWords(t)))
        .filter((w, i, all) => all.indexOf(w) === i),
      older: versions
        .filter((v) => v.n !== current.n)
        .map((v) => ({ n: v.n, line: `Version ${v.n}, written on ${dayWords(v.writtenAt, today)}`, steps: stepList(v.steps) })),
      mayChange: s.scope === "personal" || input.admin,
      ...(s.fromRules ? { fromRules: true as const } : {}),
      ...(s.ruleOut ? { ruleOut: true as const } : {}),
    };
    if (s.scope === "personal") model.yours.push(card);
    else if (s.status === "active") model.school.push(card);
    else if (input.admin) model.toAnswer.push({ ...card, older: [] });
    else if (s.proposedBy === input.me) model.proposed.push({ ...card, older: [], mayChange: false });
  }
  return model;
}
