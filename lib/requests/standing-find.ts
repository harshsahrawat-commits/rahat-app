/**
 * Rahat looking first for a kept answer (capability 3, R13's third part;
 * the owner, 17 October 2026, decision 8; docs/communication-plan.md,
 * "Standing answers"). A parent of 4-A asks their Rahat "Which chapters will
 * the Hindi test cover?"; Ritu Sharma typed "chapters 4 to 7" for another
 * parent of 4-A this morning, and Rahat keeps it for 36 hours
 * (./standing-keep.ts). Before proposing a message to Ritu, the parent's
 * Rahat looks among the answers kept for the parents of the child's Section
 * and teaching groups, newest first, and gives the first one both checks
 * pass (./standing-checks.ts), named by its author and day: "Ritu Sharma
 * answered this for the parents of 4-A today: chapters 4 to 7".
 *
 * WHOSE ANSWERS. Only those kept for the child's own Section (the Class
 * teacher's) or for one of the child's teaching groups (a subject
 * teacher's), at the chat's school, still inside their window. The child's
 * Section and groups come from the child's address book, read under the
 * parent's own sign-in (request_people(): each teacher with the Section or
 * group the child reaches them through). A teacher who is both the child's
 * Class teacher and a subject teacher is listed once, as the Class teacher,
 * as their questions reach them: so their answers kept for that group are
 * not looked at, which can only miss an answer, never give a wrong one.
 *
 * READ WITH THE SECRET KEY. A parent's own sign-in may not read kept answers
 * (only each author reads their own, request_standing_answers_author_read),
 * so the rows are read on the server with the secret key, kept to the
 * audiences above, and only the one given reaches the parent. Its count goes
 * up by one (`reuse_count`, the one column besides `not_what_asked_count`
 * the secret key may change).
 *
 * The reads and the checks are handed in, so the tests run without a
 * database or a model.
 */

import type { RequestPerson } from "./read";
import { checkStanding, type StandingChecks } from "./standing-checks";

/** At most this many kept answers are checked for one question, the newest first. */
export const KEPT_CHECKED = 3;

/** A kept answer as the search reads it. */
export type KeptAnswer = {
  id: string;
  authorStaffId: string | null;
  authorName: string;
  audience: "section" | "group";
  sectionId: string | null;
  groupId: string | null;
  question: string;
  answer: string;
  answeredAt: string;
  untilAt: string;
  reuseCount: number;
};

/** The child's Section and teaching groups, each with the words for its parents: "the parents of 4-A". */
export type ChildAudiences = { sections: Map<string, string>; groups: Map<string, string> };

/** A teacher in the child's address book, with the Section or group the child reaches them through. */
export type AddressedTeacher = Pick<RequestPerson, "via" | "label"> & { viaSectionId: string | null; viaGroupId: string | null };

/**
 * The parents of what, in words: the child's Section by its label, and a
 * group by its subject in the child's Section ("the parents of 4-A in
 * Hindi"), since a parent may not read a group's own name.
 */
export function childAudiences(teachers: readonly AddressedTeacher[], section: string | null): ChildAudiences {
  const sections = new Map<string, string>();
  const groups = new Map<string, string>();
  for (const t of teachers) {
    if (t.via === "class_teacher" && t.viaSectionId) sections.set(t.viaSectionId, section ? `the parents of ${section}` : "the parents of the child's Section");
    if (t.via === "subject_teacher" && t.viaGroupId) {
      const subject = t.label?.replace(/ teacher$/, "").trim();
      groups.set(t.viaGroupId, subject ? `the parents of ${section ?? "the class"} in ${subject}` : `the parents of ${section ?? "the class"}`);
    }
  }
  return { sections, groups };
}

/** When the answer was written, as the parent reads it: "today", "yesterday", "on 13 November". */
export function answeredWhen(answeredAt: string, now: Date): string {
  const day = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const then = day(new Date(answeredAt));
  if (then === day(now)) return "today";
  if (then === day(new Date(now.getTime() - 86_400_000))) return "yesterday";
  return `on ${new Date(answeredAt).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "long" })}`;
}

/** The kept answer in the words the parent reads, the same every time it is given. */
export function keptAnswerWords(k: Pick<KeptAnswer, "authorName" | "answer" | "answeredAt">, parents: string, now: Date): string {
  return `${k.authorName} answered this for ${parents} ${answeredWhen(k.answeredAt, now)}: ${k.answer}`;
}

/** What the search needs. */
export type KeptDeps = {
  /** The kept answers for these Sections and groups at the school, still inside their window, the newest first. */
  kept(schoolId: string, sectionIds: string[], groupIds: string[], now: Date): Promise<KeptAnswer[]>;
  /** One more parent given it. */
  countGiven(k: KeptAnswer): Promise<void>;
  /** Who answers the two checks; null when nobody can, and then nothing is given. */
  checks: StandingChecks | null;
};

/** What the search found. */
export type KeptFound =
  | { found: KeptAnswer; parents: string; says: string }
  | { none: "nothing_kept" | "none_fits" | "cannot_check"; checked: number };

/**
 * The newest kept answer for the child's Section and groups that both checks
 * pass, counted as given; or why none was.
 */
export async function findKeptAnswer(
  deps: KeptDeps,
  at: { schoolId: string; audiences: ChildAudiences; question: string; now: Date },
): Promise<KeptFound> {
  const sectionIds = [...at.audiences.sections.keys()];
  const groupIds = [...at.audiences.groups.keys()];
  if (sectionIds.length === 0 && groupIds.length === 0) return { none: "nothing_kept", checked: 0 };
  const kept = (await deps.kept(at.schoolId, sectionIds, groupIds, at.now)).filter(
    (k) => new Date(k.untilAt).getTime() > at.now.getTime() && (k.audience === "section" ? at.audiences.sections.has(k.sectionId ?? "") : at.audiences.groups.has(k.groupId ?? "")),
  );
  if (kept.length === 0) return { none: "nothing_kept", checked: 0 };
  if (!deps.checks) return { none: "cannot_check", checked: 0 };
  let checked = 0;
  for (const k of kept.slice(0, KEPT_CHECKED)) {
    const parents = (k.audience === "section" ? at.audiences.sections.get(k.sectionId!) : at.audiences.groups.get(k.groupId!))!;
    checked += 1;
    const outcome = await checkStanding(deps.checks, { parents, earlierQuestion: k.question, answer: k.answer, question: at.question });
    if (!outcome.give) continue;
    await deps.countGiven(k);
    return { found: k, parents, says: keptAnswerWords(k, parents, at.now) };
  }
  return { none: "none_fits", checked };
}
