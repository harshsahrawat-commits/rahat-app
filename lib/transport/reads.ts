/**
 * The reads behind the Transport pages (docs/transport.md): who may open them,
 * the school's buses with their driver and marshal, its routes with their bus,
 * stops and times, and the log of every change to them.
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
import { relationWord } from "@/app/[school]/students/[studentId]/copy";
import { everyRow } from "@/lib/fees/reads";
import { sectionLabel } from "@/lib/school/labels";
import { staffForPage, type StaffActor } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";
import { shortTime } from "@/lib/timetable/times";
import { CHANGES_A_PAGE, changesInWords, idsNamed, type ChangeNames, type ChangeStep } from "./changes";
import { isCrewJob, isTrip, type Trip } from "./form";
import { childRides, type ChildRides, type Place, type RouteWithStops } from "./riders";
import type { Here } from "./upload";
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

/**
 * Whether a child is still in a Section on `today`, of the places that have
 * begun: an open place lasts at most to its school year's last day
 * (enrollments_guard()), so next year's can begin while this one is still open,
 * and on 5 April a child is in 7-B, no longer in 6-B.
 */
function stillIn(place: { valid_to: string | null; sections: { academic_sessions: { ends_on: string } | null } | null }, today: string): boolean {
  const lastDay = place.valid_to ?? place.sections?.academic_sessions?.ends_on ?? null;
  return lastDay === null || lastDay >= today;
}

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

type TimeRow = { stop_id: string; trip: string; at: string; valid_from: string; valid_to: string | null };

/** Stops with their times today and as planned, in the order the bus reaches them. */
function withTimes(stops: readonly { id: string; name: string }[], times: readonly TimeRow[], today: string): Stop[] {
  const on = (stopId: string, trip: Trip) =>
    ahead(
      times.filter((t) => t.stop_id === stopId && t.trip === trip).map((t) => ({ from: t.valid_from, to: t.valid_to, value: shortTime(t.at) })),
      today,
    );
  return stopsInOrder(stops.map((s) => ({ id: s.id, name: s.name, times: { to_school: on(s.id, "to_school"), to_home: on(s.id, "to_home") } })));
}

/** Every route in use with its stops, in the order the bus reaches them, with their times today and as planned. */
export async function readRoutesWithStops(actor: Reader, today: string): Promise<RouteWithStops[]> {
  const { supabase, schoolId } = actor;
  const [routes, stops, times] = await Promise.all([
    readRoutes(actor, today),
    everyRow((from, to) =>
      supabase.from("bus_stops").select("id, name, route_id").eq("school_id", schoolId).is("removed_at", null).order("id").range(from, to),
    ),
    everyRow((from, to) =>
      supabase
        .from("bus_stop_times")
        .select("id, stop_id, trip, at, valid_from, valid_to")
        .eq("school_id", schoolId)
        .or(fromTodayOn(today))
        .order("id")
        .range(from, to),
    ),
  ]);
  return routes.map((route) => ({ route, stops: withTimes(stops.filter((s) => s.route_id === route.id), times, today) }));
}

/** The children's places at these stops, or these children's places anywhere, that hold today or on a day to come. */
export async function readPlaces(actor: Reader, of: { stops: readonly string[] } | { children: readonly string[] }, today: string): Promise<Place[]> {
  const { supabase, schoolId } = actor;
  const [column, ids] = "stops" in of ? (["stop_id", of.stops] as const) : (["student_id", of.children] as const);
  const rows = await inParts(ids, (part) =>
    everyRow((from, to) =>
      supabase
        .from("bus_places")
        .select("id, student_id, stop_id, trip, valid_from, valid_to")
        .eq("school_id", schoolId)
        .in(column, part)
        .or(fromTodayOn(today))
        .order("id")
        .range(from, to),
    ),
  );
  return rows.flatMap((r) => (isTrip(r.trip) ? [{ studentId: r.student_id, stopId: r.stop_id, trip: r.trip, from: r.valid_from, to: r.valid_to }] : []));
}

/** The places at one route's stops that hold on `from` or a later day. */
export async function readPlacesOnRoute(actor: Reader, routeId: string, from: string): Promise<Place[]> {
  const stops = readData(await actor.supabase.from("bus_stops").select("id").eq("school_id", actor.schoolId).eq("route_id", routeId)) ?? [];
  return readPlaces(actor, { stops: stops.map((s) => s.id) }, from);
}

/** A child's bus, stop and time on each journey, today and as planned, as the family reads them (child_bus()). */
export async function readChildRides(actor: Reader, studentId: string, today: string): Promise<ChildRides> {
  return childRides(readData(await actor.supabase.rpc("child_bus", { p_school: actor.schoolId, p_student: studentId })) ?? [], today);
}

/** The ids one address can carry (#442), and the answers put together. */
const IDS_A_READ = 50;
async function inParts<T>(ids: readonly string[], read: (part: string[]) => Promise<T[]>): Promise<T[]> {
  const parts = Array.from({ length: Math.ceil(ids.length / IDS_A_READ) }, (_, i) => ids.slice(i * IDS_A_READ, (i + 1) * IDS_A_READ));
  return (await Promise.all(parts.map(read))).flat();
}

/** A child's name with the Section they are in on a day, null for none that day. */
export type ChildHere = { name: string; section: string | null };

/** These children, by id, each with the Section they are in on `today`; one who is not of this school is not in the answer. */
export async function readChildren(actor: Reader, studentIds: readonly string[], today: string): Promise<Map<string, ChildHere>> {
  const { supabase, schoolId } = actor;
  const [children, places] = await Promise.all([
    inParts(studentIds, async (part) => readData(await supabase.from("students").select("id, full_name").eq("school_id", schoolId).in("id", part)) ?? []),
    inParts(
      studentIds,
      async (part) =>
        readData(
          await supabase
            .from("enrollments")
            .select("student_id, valid_to, sections(name, class_levels(name, short_name), academic_sessions(ends_on))")
            .eq("school_id", schoolId)
            .in("student_id", part)
            .neq("status", "entered_in_error")
            .lte("valid_from", today)
            .or(fromTodayOn(today)),
        ) ?? [],
    ),
  ]);
  const section = new Map(
    places.flatMap((p) => {
      const of = p.sections?.class_levels;
      return of && stillIn(p, today) ? [[p.student_id, sectionLabel({ name: of.name, shortName: of.short_name }, p.sections!.name)] as const] : [];
    }),
  );
  return new Map(children.map((c) => [c.id, { name: c.full_name, section: section.get(c.id) ?? null }]));
}

/**
 * The names of these children, each with the Section they are in on `today`,
 * "Aarav Sharma (6-B)", so two of one name are told apart; one with no Section
 * that day has the name alone.
 */
export async function readChildNames(actor: Reader, studentIds: readonly string[], today: string): Promise<Map<string, string>> {
  const children = await readChildren(actor, studentIds, today);
  return new Map([...children].map(([id, c]) => [id, c.section ? `${c.name} (${c.section})` : c.name]));
}

/** What the Bus list says beside a child, from the "In an emergency" box: the blood group and one family phone. */
export type InEmergency = { bloodGroup: string | null; contact: string | null; phone: string | null };

/** How many children's boxes are asked for at once. */
const BOXES_AT_ONCE = 10;

/**
 * The blood group and the family's main contact of each child, for the Bus
 * list kept on the bus (the owner, 14 December 2026). child_emergency_card()
 * answers one child at a time, and only for staff of the child's own school;
 * the health notes, conditions and allergies are not printed.
 */
export async function readInEmergency(actor: Reader, studentIds: readonly string[]): Promise<Map<string, InEmergency>> {
  const boxes = new Map<string, InEmergency>();
  for (let i = 0; i < studentIds.length; i += BOXES_AT_ONCE) {
    const part = studentIds.slice(i, i + BOXES_AT_ONCE);
    const answers = await Promise.all(part.map((id) => actor.supabase.rpc("child_emergency_card", { p_student: id })));
    answers.forEach((answer, n) => {
      const box = readData(answer)?.[0];
      const contact = box?.contact_name ? `${box.contact_name} (${relationWord(box.contact_relation).toLowerCase()})` : null;
      boxes.set(part[n]!, { bloodGroup: box?.blood_group ?? null, contact, phone: box?.contact_phone ?? null });
    });
  }
  return boxes;
}

/**
 * What a school's sheet is matched to (readBusSheet()): the buses, routes,
 * stops and everyone's place on them, the people who work here today, whom
 * alone set_bus_crew() takes from today, and the children in a Section today.
 * The children come from their Sections, since whoever keeps transport may not
 * read the admissions themselves.
 */
export async function readHere(actor: Reader, today: string): Promise<Here> {
  const { supabase, schoolId } = actor;
  const [{ buses, turns }, routes, staff, enrolled] = await Promise.all([
    readBuses(actor, today),
    readRoutesWithStops(actor, today),
    everyRow((from, to) =>
      supabase
        .from("staff")
        .select("id, full_name, email")
        .eq("school_id", schoolId)
        // The admin is an account of its own, never a driver (the owner, 3 October 2026).
        .neq("role", "admin")
        .or(`joined_on.is.null,joined_on.lte.${today}`)
        .or(`left_on.is.null,left_on.gte.${today}`)
        .order("id")
        .range(from, to),
    ),
    everyRow((from, to) =>
      supabase
        .from("enrollments")
        .select("id, student_id, valid_to, students!inner(full_name, admission_no), sections!inner(name, class_levels!inner(name, short_name), academic_sessions!inner(ends_on))")
        .eq("school_id", schoolId)
        .neq("status", "entered_in_error")
        .lte("valid_from", today)
        .or(fromTodayOn(today))
        .order("id")
        .range(from, to),
    ),
  ]);
  const places = await readPlaces(actor, { stops: routes.flatMap((r) => r.stops.map((s) => s.id)) }, today);
  return {
    buses,
    turns,
    routes,
    places,
    staff: staff.flatMap((p) => (p.full_name ? [{ id: p.id, name: p.full_name, email: p.email }] : [])),
    children: enrolled.filter((e) => stillIn(e, today)).map((e) => ({
      id: e.student_id,
      name: e.students.full_name,
      admissionNo: e.students.admission_no,
      section: sectionLabel({ name: e.sections.class_levels.name, shortName: e.sections.class_levels.short_name }, e.sections.name),
    })),
  };
}

/** Which lines of the log to read: every one, or those about one bus or one route, without the children's own moves. */
export type ChangesOf = { bus: string } | { route: string } | null;

/** One page of the log of every change, newest first, and whether there are older ones. */
export async function readChanges(actor: Reader, of: ChangesOf, page: number, today: string): Promise<{ steps: ChangeStep[]; older: boolean }> {
  const { supabase, schoolId } = actor;
  let lines = supabase
    .from("bus_changes")
    .select("id, changed_at, changed_by, what, bus_id, route_id, stop_id, student_id, valid_from, valid_to, reason, was, becomes")
    .eq("school_id", schoolId);
  if (of && "bus" in of) {
    // A route's line names the buses it had and has only inside them.
    const names = JSON.stringify(JSON.stringify({ bus: [{ bus_id: of.bus }] }));
    lines = lines.is("student_id", null).or(`bus_id.eq.${of.bus},was.cs.${names},becomes.cs.${names}`);
  } else if (of) {
    // A stop renamed or removed names the stop alone. A removed stop's lines stay the route's.
    const stops = readData(await supabase.from("bus_stops").select("id").eq("school_id", schoolId).eq("route_id", of.route)) ?? [];
    lines = lines.is("student_id", null).or([`route_id.eq.${of.route}`, ...(stops.length ? [`stop_id.in.(${stops.map((s) => s.id).join(",")})`] : [])].join(","));
  }
  const first = (page - 1) * CHANGES_A_PAGE;
  // One more than a page holds, to know whether there are older ones. Lines of one moment keep one order (what, id).
  const rows =
    readData(await lines.order("changed_at", { ascending: false }).order("what").order("id").range(first, first + CHANGES_A_PAGE)) ?? [];
  const shown = rows.slice(0, CHANGES_A_PAGE);
  return { steps: changesInWords(shown, await readNames(actor, idsNamed(shown), today)), older: rows.length > CHANGES_A_PAGE };
}

async function readNames(actor: Reader, ids: ReturnType<typeof idsNamed>, today: string): Promise<ChangeNames> {
  const { supabase, schoolId } = actor;
  const none = Promise.resolve({ data: [], error: null });
  const [buses, routes, stops, staff, children] = await Promise.all([
    ids.buses.length ? supabase.from("buses").select("id, name").eq("school_id", schoolId).in("id", ids.buses) : none,
    ids.routes.length ? supabase.from("bus_routes").select("id, name").eq("school_id", schoolId).in("id", ids.routes) : none,
    ids.stops.length ? supabase.from("bus_stops").select("id, name, bus_routes(name)").eq("school_id", schoolId).in("id", ids.stops) : none,
    ids.staff.length ? supabase.from("staff").select("id, full_name").eq("school_id", schoolId).in("id", ids.staff) : none,
    readChildNames(actor, ids.children, today),
  ]);
  const byId = (rows: { id: string; name: string }[] | null) => new Map((rows ?? []).map((r) => [r.id, r.name]));
  return {
    buses: byId(readData(buses)),
    routes: byId(readData(routes)),
    stops: new Map((readData(stops) ?? []).map((s) => [s.id, s.bus_routes ? `${s.name}, ${s.bus_routes.name}` : s.name])),
    staff: new Map((readData(staff) ?? []).map((p) => [p.id, p.full_name ?? ""])),
    children,
  };
}
