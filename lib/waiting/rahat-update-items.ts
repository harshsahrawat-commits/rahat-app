/**
 * "New updates in Rahat" as items of "For your information" (Harsh's answer
 * F-285, 5 December 2026; later lane L-D, a94): each update the Rahat team
 * released for the school, as a beta or a proper version, reaches its users
 * for 30 days, or until they clear it, and opens the page that lists every
 * update. Which updates a person reads is the database's: my_rahat_updates()
 * (migration 20261224130000) gives the staff side the updates for everyone
 * and for the staff, to a member of the school's staff today, and the parent
 * side the updates for everyone and for the families, to a parent who has
 * said yes to a child still at the school. An update that answers the
 * person's own feedback says so on its item (b68; my_rahat_update_thanks(),
 * migration 20261224140000).
 *
 * Pure: no Supabase, no React.
 */

import { istDayOf } from "@/lib/admissions/status-view";
import { addDays } from "@/lib/attendance/register";
import { UPDATES_WORDS } from "@/lib/updates/words";
import { INFO_DAYS, type InfoItem } from "./information";

/** One update as my_rahat_updates() gives it, and whether it answers this person's own feedback (my_rahat_update_thanks(), b68). */
export type RahatUpdate = { id: string; title: string; words: string; release: string; releasedAt: string; thanked?: boolean };

/** The same update keeps its key, so a clear holds. */
export const updateKey = (id: string) => `rahat-update:${id}`;

/** Whether an update is still within its 30 days, by India's days. */
const recent = (u: RahatUpdate, today: string) => istDayOf(u.releasedAt) > addDays(today, -INFO_DAYS);

/** The school's updates as staff items, opening the staff updates page. */
export function staffUpdateItems(slug: string, updates: readonly RahatUpdate[], today: string): InfoItem[] {
  return updates
    .filter((u) => recent(u, today))
    .map((u) => ({
      key: updateKey(u.id),
      what: UPDATES_WORDS.item.what(u.title),
      detail: UPDATES_WORDS.item.detail(u.release, u.thanked === true),
      arrivedAt: u.releasedAt,
      href: `/${slug}/updates`,
      action: UPDATES_WORDS.item.action,
    }));
}

/** One school's updates for a family, with the family's children there (from GET /api/parent/waiting). */
export type FamilySchoolUpdates = { schoolId: string; studentIds: readonly string[]; updates: readonly RahatUpdate[] };

/**
 * The family's updates as items, one for the family however many of its
 * children are at the school, on each of their pages, opening the family's
 * updates page. A school with no child of theirs gives nothing.
 */
export function familyUpdateItems(
  schools: readonly FamilySchoolUpdates[],
  today: string,
): (InfoItem & { studentId: string; studentIds: string[]; schoolId: string })[] {
  return schools.flatMap((s) => {
    const [first] = s.studentIds;
    if (first === undefined) return [];
    return s.updates
      .filter((u) => recent(u, today))
      .map((u) => ({
        key: updateKey(u.id),
        what: UPDATES_WORDS.item.what(u.title),
        detail: UPDATES_WORDS.item.detail(u.release, u.thanked === true),
        arrivedAt: u.releasedAt,
        href: "/parent/updates",
        action: UPDATES_WORDS.item.action,
        studentId: first,
        studentIds: [...s.studentIds],
        schoolId: s.schoolId,
      }));
  });
}
