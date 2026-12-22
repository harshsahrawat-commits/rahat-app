/**
 * The reads behind the Transport pages (docs/transport.md): who may open them,
 * and the school's buses with their driver and marshal.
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
import { staffForPage, type StaffActor } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";
import { isCrewJob } from "./form";
import { byBusName, staffToChoose, type BusStaff, type CrewTurn } from "./view";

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

/** The school's buses in use, with their drivers' and marshals' turns from `today` on. A removed bus is left out. */
export async function readBuses(actor: Reader, today: string): Promise<SchoolBuses> {
  const { supabase, schoolId } = actor;
  const [buses, crew] = await Promise.all([
    supabase.from("buses").select("id, name, number_plate, seats").eq("school_id", schoolId).is("removed_at", null),
    supabase.rpc("bus_crew_of", { p_school: schoolId }).or(`valid_to.is.null,valid_to.gte.${today}`),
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
