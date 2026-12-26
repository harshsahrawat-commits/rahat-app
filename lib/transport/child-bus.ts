/**
 * One child's bus for the pages that are about the child: the family's
 * (GET /api/parent/children/[studentId]/bus) and the staff's child page
 * (docs/transport.md, part 3). Mr Khan's (Transport in-charge) own pages read
 * it through ./reads.ts.
 *
 * Null when there is nothing to show, so the page then says nothing about
 * buses: the school does not use transport in Rahat (check 10), the person
 * may not read this child's bus (check 6), or the child rides none today or
 * on a day to come. The database decides the first two (transport_on(),
 * child_bus()). A child taken off the bus is said to be on none for as long as
 * the news of it stands (INFO_DAYS), because its "See bus" opens this part.
 *
 * Server-only.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { addDays } from "@/lib/calendar/days";
import type { Database } from "@/lib/supabase/database.types";
import { INFO_DAYS } from "@/lib/waiting/information";
import { childRides, ridesABus, type ChildRides } from "./riders";

type Read = { data: ChildRides | null; error: null } | { data: null; error: unknown };

/** The answer goes to readData() on a page, so a failed read is never a child on no bus. */
export async function readChildBus(db: SupabaseClient<Database>, at: { schoolId: string; studentId: string; today: string }): Promise<Read> {
  // Asked first, so a school without transport, which most are, is never answered with a refusal.
  const on = await db.rpc("transport_on", { s: at.schoolId });
  if (on.error) return { data: null, error: on.error };
  if (on.data !== true) return { data: null, error: null };
  const bus = await db.rpc("child_bus", { p_school: at.schoolId, p_student: at.studentId });
  if (bus.error) return bus.error.hint === "transport_not_yours" ? { data: null, error: null } : { data: null, error: bus.error };
  const rides = childRides(bus.data ?? [], at.today);
  if (ridesABus(rides)) return { data: rides, error: null };
  // The same days as the news on the home pages (app/[school]/information.ts, GET /api/parent/waiting).
  const since = `${addDays(at.today, -(INFO_DAYS - 1))}T00:00:00+05:30`;
  const news = await db.rpc("bus_rides_changed", { p_school: at.schoolId, p_since: since }).eq("student_id", at.studentId).limit(1);
  if (news.error) return { data: null, error: news.error };
  return { data: news.data?.length ? rides : null, error: null };
}
