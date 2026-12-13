/**
 * The item in "Waiting for you" for whoever arranges cover: one for each day,
 * today or one of the next 14, with a period in their Sections that still
 * needs cover ("2 periods need cover tomorrow", "Mrs Sharma is away."), due
 * that day, opening the Cover page on it. It goes once every period is
 * covered or over, so it is never cleared by hand.
 *
 * Beside them, one item for each teacher who leaves and whose lessons nobody
 * has taken over (leftWaitingItems()).
 *
 * Pure: no Supabase, no React.
 */

import { addDays } from "@/lib/calendar/days";
import type { WaitingItem } from "@/lib/waiting/items";
import type { Terms } from "@/lib/terms";
import { coverCopy, dayNamed, namesSaid, whenSaid } from "./copy";
import type { CoverNeedDay, LeftNeed } from "./read";

/**
 * Whether "Waiting for you" asks the person about substitutions. The admin
 * arranges them for every Section (sections_i_arrange(); the owner, 13
 * December 2026) but is not asked to, as with attendance registers (#1025):
 * the Substitution in Charge and the principal are asked, so nobody is
 * reminded twice. An admin who holds the Substitution in Charge is asked.
 */
export function askedAboutCover(admin: boolean, holdsSubstitutionInCharge: boolean): boolean {
  return !admin || holdsSubstitutionInCharge;
}

export function coverWaitingItems(slug: string, needs: readonly CoverNeedDay[], today: string, terms: Terms): WaitingItem[] {
  const w = coverCopy(terms).waiting;
  return needs.map((n) => ({
    key: `cover:${n.day}`,
    what: w.what(n.periods, whenSaid(n.day, today)),
    detail: n.names.length > 0 ? w.detail(namesSaid(n.names)) : null,
    dueOn: n.day,
    arrivedOn: today,
    arrived: null,
    urgent: false,
    href: n.day === today ? `/${slug}/cover` : `/${slug}/cover?on=${n.day}`,
    action: w.action,
  }));
}

/**
 * One item for each teacher whose lessons in the person's Sections will have
 * no teacher in the next 14 days, because her last day passes and nobody has
 * taken them over (#1106): due on the first such day, opening the
 * Substitution page on it. It stays until each such lesson has a substitute
 * for its day (confirm_cover(), L6b) or the admin gives it to another teacher
 * in the timetable. Before her last day it says to give them away the day
 * after: a change in the timetable starts the day it is made.
 */
export function leftWaitingItems(slug: string, left: readonly LeftNeed[], today: string, terms: Terms): WaitingItem[] {
  const w = coverCopy(terms).left;
  return left.map((n) => ({
    key: `cover-left:${n.staffId}`,
    what: w.what(n.name, n.from === today ? "today" : n.from === addDays(today, 1) ? "from tomorrow" : `from ${dayNamed(n.from)}`),
    detail: w.detail(dayNamed(n.leftOn), dayNamed(addDays(n.leftOn, 1)), n.leftOn < today),
    dueOn: n.from,
    arrivedOn: today,
    arrived: null,
    urgent: false,
    href: n.from === today ? `/${slug}/cover` : `/${slug}/cover?on=${n.from}`,
    action: w.action,
  }));
}
