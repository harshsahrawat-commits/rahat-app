/**
 * The cover news for the signed-in member of staff (./news.ts): whoever
 * covers, the teacher who is away, the Section's Class teacher, and whoever
 * confirmed one the teacher's return called off. Cached per
 * request, so "Waiting for you" (../waiting.ts) and "For your information"
 * (../information.ts) share one set of reads. The admin covers nothing,
 * teaches no lesson and is Class teacher of no Section, so nothing is read
 * for them.
 */

import { cache } from "react";
import { todayInIndia } from "@/lib/attendance/register";
import { isAdminRole } from "@/lib/roles";
import { staffForPage } from "@/lib/school/staff-actor";
import { clockInIndia } from "@/lib/timetable/times";
import type { InfoItem } from "@/lib/waiting/information";
import type { WaitingItem } from "@/lib/waiting/items";
import { schoolWords } from "../admin/school-words";
import { schoolCalendars } from "../calendar-reads";
import { coverNews } from "./news";
import { readCoverNews } from "./read";

export type CoverNews = { waiting: WaitingItem[]; information: InfoItem[] };

const NOTHING: CoverNews = { waiting: [], information: [] };

/** The person's cover news at the school in the address, or null when they are not its staff. */
export const staffCoverNews = cache(async (slug: string): Promise<CoverNews | null> => {
  const actor = await staffForPage(slug);
  if (!actor) return null;
  if (isAdminRole(actor.role)) return NOTHING;
  const today = todayInIndia();
  const [{ rows, classSections, registers }, { terms }] = await Promise.all([
    schoolCalendars(actor.schoolId).then((calendars) => readCoverNews(actor, today, calendars)),
    schoolWords(actor.schoolId),
  ]);
  if (rows.length === 0) return NOTHING;
  return coverNews(slug, rows, { me: actor.staffId, today, now: clockInIndia(), classSections, registers }, terms);
});
