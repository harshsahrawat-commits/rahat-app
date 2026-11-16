/**
 * The item in "Waiting for you" for whoever arranges cover: one for each day,
 * today or one of the next 14, with a period in their Sections that still
 * needs cover ("2 periods need cover tomorrow", "Mrs Sharma is away."), due
 * that day, opening the Cover page on it. It goes once every period is
 * covered or over, so it is never cleared by hand.
 *
 * Pure: no Supabase, no React.
 */

import type { WaitingItem } from "@/lib/waiting/items";
import type { Terms } from "@/lib/terms";
import { coverCopy, namesSaid, whenSaid } from "./copy";
import type { CoverNeedDay } from "./read";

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
