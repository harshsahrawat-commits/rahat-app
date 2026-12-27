/**
 * One day of the signed-in driver's or marshal's own bus, as the page and its
 * phone keep it (lib/transport/bus-day.ts). The database decides whose bus it
 * is, which children are on it and what each of the two may read of them
 * (my_bus_day(), my_bus_journeys(), bus_safety(), migration 20261224030000);
 * nothing here narrows it. Read by the page itself and by
 * app/api/your-bus/[school], which the page asks from then on.
 */

import { todayInIndia } from "@/lib/attendance/register";
import type { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";
import type { BusDay, Collector, JourneyToday, RiderState, Safety } from "./bus-day";
import type { Trip } from "./form";

type Supabase = Awaited<ReturnType<typeof createClient>>;

const time = (moment: string | null) => (moment === null ? null : Date.parse(moment));

/** Throws when a read fails: a list with a child missing from it must never look whole. */
export async function readBusDay(supabase: Supabase, schoolId: string, now: Date = new Date()): Promise<BusDay> {
  const at = { p_school: schoolId };
  const [stopRows, journeyRows, riderRows] = await Promise.all([supabase.rpc("my_bus_stops", at), supabase.rpc("my_bus_journeys", at), supabase.rpc("my_bus_day", at)]);
  const journeys = (readData(journeyRows) ?? []).map(
    (j): JourneyToday => ({ route: j.route_id, trip: j.trip as Trip, startedAt: Date.parse(j.started_at), leftAt: time(j.left_at), finishedAt: time(j.finished_at) }),
  );
  // The driver is answered nothing here, and nobody is before the journey has started.
  const safety = await Promise.all(
    journeys
      .filter((j) => j.finishedAt === null)
      .map(async ({ route, trip }) =>
        (readData(await supabase.rpc("bus_safety", { ...at, p_route: route, p_trip: trip })) ?? []).map(
          (s): Safety => ({
            route,
            trip,
            student: s.student_id,
            bloodGroup: s.blood_group,
            allergies: s.allergies,
            phones: s.phones as Safety["phones"],
            mayCollect: (s.may_collect as { guardian: string | null; person: string | null; name: string; relation: string | null }[]).flatMap((c): Collector[] => {
              const id = c.guardian ?? c.person;
              return id === null ? [] : [{ kind: c.guardian ? "guardian" : "person", id, name: c.name, relation: c.relation }];
            }),
          }),
        ),
      ),
  );
  return {
    day: todayInIndia(now),
    readAt: now.getTime(),
    stops: (readData(stopRows) ?? []).map((s) => ({ route: s.route_id, routeName: s.route, id: s.stop_id, name: s.stop, to_school: s.to_school, to_home: s.to_home })),
    journeys,
    riders: (readData(riderRows) ?? []).map((r) => ({
      id: r.passenger_id,
      route: r.route_id,
      trip: r.trip as Trip,
      student: r.student_id,
      name: r.child,
      section: r.section,
      notListed: r.not_listed,
      stop: r.stop_id,
      whyNot: r.why_not,
      isNew: r.is_new,
      needsPerson: r.needs_person,
      state: r.state as RiderState | null,
      mark: r.mark_id,
      at: time(r.state_at),
      atStop: r.state_stop,
      to: r.to_name,
      note: r.note,
    })),
    safety: safety.flat(),
  };
}
