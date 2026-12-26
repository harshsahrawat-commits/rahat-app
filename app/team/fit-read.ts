/**
 * The read behind the Rahat team's list of Fit my school requests
 * (docs/fit-my-school.md): every school's requests, through
 * team_fit_requests() (migration 20261223010000), which refuses anyone who is
 * not the Rahat team before anything is read.
 *
 * The function answers the most recently changed request first, settled ones
 * included, and a read stops at 1,000 rows without an error (max_rows in
 * supabase/config.toml). Read once, the list would lose the requests that
 * have waited longest as soon as all the schools together had sent more than
 * 1,000, and those are the ones the team must answer first. So it is read a
 * page at a time, as lib/pay/reads.ts reads payslips; the function's order
 * (last change, then id) is the same on every page.
 *
 * A failed read throws (readData), so the page shows "couldn't load", never
 * an empty list.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { readData } from "@/lib/supabase/read-guard";
import type { TeamFitRow } from "./fit-view";

/** One page of rows; PostgREST answers at most 1,000 rows a request. */
export const FIT_READ_PAGE = 1000;

export async function readTeamFitRows(supabase: SupabaseClient): Promise<TeamFitRow[]> {
  const rows: TeamFitRow[] = [];
  for (let from = 0; ; from += FIT_READ_PAGE) {
    const page = (readData(await supabase.rpc("team_fit_requests").range(from, from + FIT_READ_PAGE - 1)) ?? []) as TeamFitRow[];
    rows.push(...page);
    if (page.length < FIT_READ_PAGE) break;
  }
  return rows;
}
