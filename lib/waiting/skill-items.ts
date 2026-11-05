/**
 * A skill proposed for the whole school, waiting for the admin's answer, as
 * an item of the admin's "Waiting for you" and the bell (the Rahat bar plan,
 * pull request 20: "the admin's approvals"). A member of staff kept a skill
 * "for all staff" from the Rahat bar ("PTM slips"); until the admin approves
 * it nobody else can use it, so it is work for the admin like any other. It
 * counts in the bell from the day it was proposed, as an undated item a
 * person sent does, and leaves the list once the admin answers, on "Your
 * skills" or by Rahat's card.
 *
 * Only the admin reads a school's waiting skills (rahat_skills_read), and
 * only the admin is given these items (app/[school]/waiting.ts).
 *
 * Pure: no Supabase, no React.
 */

import { istDayOf } from "@/lib/admissions/status-view";
import type { WaitingItem } from "./items";

export const SKILL_ITEM_COPY = {
  what: (name: string) => `Approve a skill for the school: ${name}`,
  by: (name: string) => `Proposed by ${name}`,
  action: "Answer",
} as const;

/** A school's skill waiting for the admin, with who proposed it when the admin can read their name. */
export type WaitingSkill = { id: string; name: string; createdAt: string; proposedBy: string | null };

export function schoolSkillItem(slug: string, s: WaitingSkill): WaitingItem {
  return {
    key: `skill:${s.id}`,
    what: SKILL_ITEM_COPY.what(s.name),
    detail: s.proposedBy ? SKILL_ITEM_COPY.by(s.proposedBy) : null,
    dueOn: null,
    arrivedOn: istDayOf(s.createdAt),
    arrived: "Proposed",
    urgent: false,
    href: `/${slug}/memory/skills#to-answer`,
    action: SKILL_ITEM_COPY.action,
  };
}
