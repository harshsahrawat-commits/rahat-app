/**
 * The reads behind the Transport pages (docs/transport.md): who may open them,
 * the school's buses with their driver and marshal, and its routes with their
 * bus, stops and times.
 *
 * Every page asks transportForPage() first: the signed-in person's staff row
 * in the school of the address (staffForPage), and the database's own answer
 * that they keep transport there today with the module on
 * (schools_i_keep_transport(), the rule the bus tables' write rules keep),
 * which answers the admin too. Everyone else finds the page not there.
 *
 * Every read is through the person's own client, so the database's read
 * rules hold as well. A failed read throws, through readData(), so the page
 * shows "couldn't load" rather than a school with no buses.
 */

import { cache } from "react";
import { everyRow } from "@/lib/fees/reads";
import { staffForPage, type StaffActor } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";
import { shortTime } from "@/lib/timetable/times";
import { isCrewJob, type Trip } from "./form";
import { ahead, byBusName, staffToChoose, stopsInOrder, type BusStaff, type CrewTurn, type Route, type Stop } from "./view";

type Reader = Pick<StaffActor, "supabase" | "schoolId">;

/** Whether this person keeps transport at this school, as the database answers it. */
export async function keepsTransportAt(actor: Reader): Promise<boolean> {
  const schools = readData(await actor.supabase.rpc("schools_i_keep_transport")) ?? [];
  return schools.includes(actor.schoolId);
}

/** The person and the school, when they keep transport there today; null otherwise, and the page answers not found. */
export const transportForPage = cache(async (slug: string): Promise<StaffActor | null> => {
  const actor = await staffForPage(slug);
  if (!actor) return null;
  return (await keepsTransportAt(actor)) ? actor : null;
});

export type Bus = { id: string; name: string; numberPlate: string | null; seats: number };

export type SchoolBuses = {
  buses: Bus[];
  /** The turns on the buses in use that run today or are still to begin; a turn already ends on a last day at the school. */
  turns: CrewTurn[];
  /** The names of everyone with a turn. */
  names: Map<string, string>;
};

/** Rows that hold today or on a day to come. */
const fromTodayOn = (today: string) => `valid_to.is.null,valid_to.gte.${today}`;

/** The school's buses in use, with their drivers' and marshals' turns from `today` on. A removed bus is left out. */
export async function readBuses(actor: Reader, today: string): Promise<SchoolBuses> {
  const { supabase, schoolId } = actor;
  const [buses, crew] = await Promise.all([
    supabase.from("buses").select("id, name, number_plate, seats").eq("school_id", schoolId).is("removed_at", null),
    supabase.rpc("bus_crew_of", { p_school: schoolId }).or(fromTodayOn(today)),
  ]);
  const busRows = readData(buses) ?? [];
  const turns = (readData(crew) ?? []).flatMap((c): CrewTurn[] =>
    isCrewJob(c.job) ? [{ busId: c.bus_id, job: c.job, staffId: c.staff_id, from: c.valid_from, to: c.valid_to }] : [],
  );
  const staffIds = [...new Set(turns.map((t) => t.staffId))];
  const people = staffIds.length ? (readData(await supabase.from("staff").select("id, full_name").eq("school_id", schoolId).in("id", staffIds)) ?? []) : [];
  return {
    buses: busRows.map((b) => ({ id: b.id, name: b.name, numberPlate: b.number_plate, seats: b.seats })).sort(byBusName),
    turns,
    names: new Map(people.map((p) => [p.id, p.full_name ?? ""])),
  };
}

/** The people a driver or marshal is chosen from (staffToChoose). */
export async function readBusStaff(actor: Reader, school: Pick<SchoolBuses, "buses" | "turns">, today: string): Promise<BusStaff[]> {
  const rows =
    readData(
      await actor.supabase
        .from("staff")
        .select("id, full_name, left_on, staff_designations(name, built_in_key)")
        .eq("school_id", actor.schoolId)
        // The admin is an account of its own, never a driver (the owner, 3 October 2026).
        .neq("role", "admin")
        .or(`left_on.is.null,left_on.gte.${today}`),
    ) ?? [];
  return staffToChoose(rows, school.turns, school.buses, today);
}

/** The school's routes in use, by name, each with its bus today and as planned, and how many stops it has. */
export async function readRoutes(actor: Reader, today: string): Promise<Route[]> {
  const { supabase, schoolId } = actor;
  const [routes, runs, stops] = await Promise.all([
    supabase.from("bus_routes").select("id, name").eq("school_id", schoolId).is("removed_at", null),
    // Planned changes and a large school's stops can pass the 1,000 rows one read answers.
    everyRow((from, to) =>
      supabase
        .from("bus_route_buses")
        .select("id, route_id, bus_id, valid_from, valid_to")
        .eq("school_id", schoolId)
        .or(fromTodayOn(today))
        .order("id")
        .range(from, to),
    ),
    everyRow((from, to) => supabase.from("bus_stops").select("id, route_id").eq("school_id", schoolId).is("removed_at", null).order("id").range(from, to)),
  ]);
  return (readData(routes) ?? [])
    .map((r) => ({
      id: r.id,
      name: r.name,
      stopCount: stops.filter((s) => s.route_id === r.id).length,
      bus: ahead(
        runs.filter((b) => b.route_id === r.id).map((b) => ({ from: b.valid_from, to: b.valid_to, value: b.bus_id })),
        today,
      ),
    }))
    .sort(byBusName);
}

/** The stops of one route in use, in the order the bus reaches them, with their times today and as planned. */
export async function readStops(actor: Reader, routeId: string, today: string): Promise<Stop[]> {
  const { supabase, schoolId } = actor;
  const stops =
    readData(await supabase.from("bus_stops").select("id, name").eq("school_id", schoolId).eq("route_id", routeId).is("removed_at", null)) ?? [];
  if (stops.length === 0) return [];
  const times =
    readData(
      await supabase
        .from("bus_stop_times")
        .select("stop_id, trip, at, valid_from, valid_to")
        .eq("school_id", schoolId)
        .in(
          "stop_id",
          stops.map((s) => s.id),
        )
        .or(fromTodayOn(today)),
    ) ?? [];
  const on = (stopId: string, trip: Trip) =>
    ahead(
      times.filter((t) => t.stop_id === stopId && t.trip === trip).map((t) => ({ from: t.valid_from, to: t.valid_to, value: shortTime(t.at) })),
      today,
    );
  return stopsInOrder(stops.map((s) => ({ id: s.id, name: s.name, times: { to_school: on(s.id, "to_school"), to_home: on(s.id, "to_home") } })));
}
