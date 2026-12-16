/**
 * Whether a row on a person's School set-up page still holds (#400), kept apart
 * from work-read.ts (server-only) so the page's client component can use it.
 */

import { todayInIndia } from "../subjects/logic";

/**
 * Still held: its last day is not yet past and, for teaching, its group has not
 * been closed. Closing a group keeps a later end date already set on an
 * assignment, so a closed group counts as over whatever that date says, as the
 * teacher's home page does (`my-responsibilities.ts`).
 */
export function stillHolds(item: { to: string | null; closedOn?: string | null }, today = todayInIndia()): boolean {
  if (item.closedOn) return false;
  return item.to === null || item.to >= today;
}
