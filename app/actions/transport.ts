"use server";

/**
 * The Transport pages' saves (docs/transport.md, part 2): whoever keeps
 * transport, and the admin, add, change and remove a bus, a route and a stop,
 * and for good or for some days name a bus's driver and marshal, the bus of a
 * route, the times of a stop, and the stop each child boards and gets off at.
 * Nothing here changes a fee. Each runs from a SaveForm
 * (components/app/SaveForm.tsx) or a Remove box and answers with the page's
 * address, with ?saved or ?error=<word> (lib/transport/words.ts,
 * TRANSPORT_ERRORS), which the form opens; when a colleague removed the bus or
 * the route meanwhile, with the Transport page's.
 *
 * The database holds every rule (migration 20261223090000): who may write
 * (the bus tables' write rules, schools_i_keep_transport()), a name used
 * once, never more children on a route than its bus has seats, one person with
 * one job on one bus at a time, and no route or stop taken from under a child
 * who uses it. It writes every change in the log, and what a family is told,
 * itself (bus_changes, bus_ride_changes). The checks here come first only so a
 * mistake arrives in plain words.
 *
 * Removing sets removed_at and erases nothing: a child's past places are read
 * through the bus they rode.
 *
 * The school comes from the address (#34), and the person is re-read from
 * their sign-in (staffForAction, supabase.auth.getUser()). A read that fails
 * answers "try again", never a wrong refusal (#142).
 */

import { revalidatePath } from "next/cache";
import { todayInIndia } from "@/lib/attendance/register";
import { addDays } from "@/lib/calendar/days";
import { saveMark } from "@/lib/fees/plan-form";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction, type StaffActor } from "@/lib/school/staff-actor";
import {
  BUS_NAME_MAX,
  NOBODY,
  NO_BUS,
  PLACE_NAME_MAX,
  TRIPS,
  type StopForTrips,
  changeDaysFrom,
  childStopsFrom,
  isCrewJob,
  nameFrom,
  plateFrom,
  seatsFrom,
  stopTimesFrom,
  timeFrom,
  timesFrom,
  timesToChange,
  tripsFrom,
} from "@/lib/transport/form";
import { readPlacesOnRoute } from "@/lib/transport/reads";
import { placesToMove } from "@/lib/transport/riders";
import type { TransportError } from "@/lib/transport/words";

type Outcome = { ok: true } | { ok: false; error: TransportError };

const no = (error: TransportError): Outcome => ({ ok: false, error });

/** The database's refusals (their hints), as the page's words. */
const REFUSALS: Readonly<Record<string, TransportError>> = {
  transport_not_yours: "not_yours",
  transport_removed: "removed",
  bus_has_routes: "has_routes",
  bus_full: "seats_taken",
  bus_day: "day",
  bus_route_in_use: "route_in_use",
  bus_stop_in_use: "stop_in_use",
  bus_stop_no_time: "time",
  bus_crew_begun: "crew_begun",
  bus_crew_not_here: "crew_not_here",
  bus_crew_elsewhere: "crew_elsewhere",
  bus_place_begun: "place_begun",
  bus_child_not_here: "child_not_here",
  bus_route_no_bus: "route_no_bus",
  bus_no_place: "no_place",
};

function refused(error: { code?: string; hint?: string | null }, what: string): Outcome {
  const known = error.hint ? REFUSALS[error.hint] : undefined;
  if (known) return no(known);
  if (error.code === "23505") return no("name_taken");
  if (error.code === "42501") return no("not_yours");
  console.error(`[transport] ${what} failed:`, error);
  return no("try_again");
}

/** The person and the school, or why not. */
async function who(slug: string): Promise<{ ok: true; actor: StaffActor } | { ok: false; error: TransportError }> {
  const got = await staffForAction(slug);
  if (got.ok) return got;
  return { ok: false, error: got.refusal === "sign_in" ? "sign_in" : got.refusal === "try_again" ? "try_again" : "not_yours" };
}

/**
 * The page's address with the outcome, for the form to open. A save made
 * further down the page names its part (at), so the page opens there and says
 * the outcome there. The address carries a value new on every save (n), so
 * the load is never only a jump to the #part (#252).
 */
function answer(slug: string, path: string, outcome: Outcome, at?: string): string {
  revalidatePath(`/${slug}/transport`, "layout");
  const query = `${outcome.ok ? "saved=1" : `error=${outcome.error}`}${at ? `&at=${at}` : ""}&n=${saveMark()}`;
  return `/${slug}/transport${path}?${query}${at ? `#${at}` : ""}`;
}

const busPath = (busId: string) => (isUuid(busId) ? `/buses/${busId}` : "");
const routePath = (routeId: string) => (isUuid(routeId) ? `/routes/${routeId}` : "");
const childPath = (studentId: string) => (isUuid(studentId) ? `/children/${studentId}` : "/children");

/** Whose page a save was made on. */
type PageOf = { bus: string } | { route: string };

/**
 * The outcome on the page of the bus or the route the save was made on. When
 * a colleague has removed that bus or route meanwhile its page is not found
 * any more, so the Transport page opens and says it. Rahat looks after every
 * save that was refused, for a save can be refused for another reason first
 * (no time changed, a day already past, a child who rides another route by
 * now, for a route goes only once its children have one). When it cannot read
 * whether the bus or the route is still there, the Transport page, which
 * always is, says why the save was refused.
 */
async function answerOn(slug: string, page: PageOf, outcome: Outcome, at?: string): Promise<string> {
  const ofBus = "bus" in page;
  const own = ofBus ? busPath(page.bus) : routePath(page.route);
  if (outcome.ok) return answer(slug, own, outcome, at);
  const there = own === "" ? null : await stillInUse(slug, page);
  if (there) return answer(slug, own, outcome, at);
  const gone = there === null ? outcome : no(ofBus ? "bus_gone" : "route_gone");
  return ofBus ? answer(slug, "", gone) : answer(slug, "", gone, "routes");
}

/** Whether the bus or the route is in use at this school; null when it cannot be read. */
async function stillInUse(slug: string, page: PageOf): Promise<boolean | null> {
  const me = await who(slug);
  if (!me.ok) return null;
  const { supabase, schoolId } = me.actor;
  const { data, error } =
    "bus" in page
      ? await supabase.from("buses").select("id").eq("id", page.bus).eq("school_id", schoolId).is("removed_at", null)
      : await supabase.from("bus_routes").select("id").eq("id", page.route).eq("school_id", schoolId).is("removed_at", null);
  if (error) {
    console.error("[transport] reading whether a bus or a route is still in use failed:", error);
    return null;
  }
  return (data ?? []).length > 0;
}

/** What a change of one row answered: no row means it is not this person's to change, or not there. */
function changed(got: { data: unknown[] | null; error: { code?: string; hint?: string | null } | null }, what: string): Outcome {
  if (got.error) return refused(got.error, what);
  return got.data && got.data.length > 0 ? { ok: true } : no("not_yours");
}

/** The days and the reason of a change, as the database's functions take them; what is left out is for good, and with no reason. */
function daysFrom(form: FormData): { p_from: string; p_until?: string; p_reason?: string } | { error: TransportError } {
  const days = changeDaysFrom({ from: form.get("from"), until: form.get("until"), reason: form.get("reason") }, todayInIndia());
  if ("error" in days) return days;
  return { p_from: days.from, p_until: days.until ?? undefined, p_reason: days.reason ?? undefined };
}

// ─── a bus ──────────────────────────────────────────────────────────────────

type BusBoxes = { name: string; number_plate: string | null; seats: number };

function busFrom(form: FormData): BusBoxes | { error: TransportError } {
  const name = nameFrom(form.get("name"), BUS_NAME_MAX);
  if (!name) return { error: "bus_name" };
  const plate = plateFrom(form.get("plate"));
  if (plate === undefined) return { error: "plate" };
  const seats = seatsFrom(form.get("seats"));
  if (!seats) return { error: "seats" };
  return { name, number_plate: plate, seats };
}

/** Adds a bus, and opens its page. */
export async function addBus(slug: string, form: FormData): Promise<string> {
  const got = await insertBus(slug, form);
  return got.ok ? answer(slug, busPath(got.id), { ok: true }) : answer(slug, "", got);
}

async function insertBus(slug: string, form: FormData): Promise<{ ok: true; id: string } | { ok: false; error: TransportError }> {
  const me = await who(slug);
  if (!me.ok) return me;
  const bus = busFrom(form);
  if ("error" in bus) return { ok: false, error: bus.error };
  const { data, error } = await me.actor.supabase
    .from("buses")
    .insert({ school_id: me.actor.schoolId, ...bus })
    .select("id")
    .single();
  if (error) {
    const outcome = refused(error, "adding a bus");
    return outcome.ok ? { ok: false, error: "try_again" } : outcome;
  }
  return { ok: true, id: data.id };
}

/** Changes a bus's name, number plate and seats. */
export async function changeBus(slug: string, busId: string, form: FormData): Promise<string> {
  return answerOn(slug, { bus: busId }, await saveBus(slug, busId, form));
}

async function saveBus(slug: string, busId: string, form: FormData): Promise<Outcome> {
  const me = await who(slug);
  if (!me.ok) return me;
  if (!isUuid(busId)) return no("try_again");
  const bus = busFrom(form);
  if ("error" in bus) return no(bus.error);
  const { supabase, schoolId } = me.actor;
  return changed(await supabase.from("buses").update(bus).eq("id", busId).eq("school_id", schoolId).select("id"), "changing a bus");
}

/** Takes a bus with no route left out of use, and opens the list of buses. */
export async function removeBus(slug: string, busId: string): Promise<string> {
  const outcome = await endBus(slug, busId);
  return outcome.ok ? answer(slug, "", outcome) : answerOn(slug, { bus: busId }, outcome);
}

async function endBus(slug: string, busId: string): Promise<Outcome> {
  const me = await who(slug);
  if (!me.ok) return me;
  if (!isUuid(busId)) return no("try_again");
  const { supabase, schoolId } = me.actor;
  return changed(await supabase.from("buses").update({ removed_at: new Date().toISOString() }).eq("id", busId).eq("school_id", schoolId).select("id"), "removing a bus");
}

// ─── its driver and marshal ─────────────────────────────────────────────────

/** From a day, until a day or for good, names a bus's driver or marshal, or nobody. */
export async function setBusCrew(slug: string, busId: string, form: FormData): Promise<string> {
  return answerOn(slug, { bus: busId }, await saveCrew(slug, busId, form), "crew");
}

async function saveCrew(slug: string, busId: string, form: FormData): Promise<Outcome> {
  const me = await who(slug);
  if (!me.ok) return me;
  const job = form.get("job");
  const person = form.get("person");
  if (!isUuid(busId) || !isCrewJob(job)) return no("try_again");
  if (typeof person !== "string" || (person !== NOBODY && !isUuid(person))) return no("person");
  const days = daysFrom(form);
  if ("error" in days) return no(days.error);
  const { error } = await me.actor.supabase.rpc("set_bus_crew", { p_bus: busId, p_job: job, p_staff: person === NOBODY ? null : person, ...days });
  return error ? refused(error, "naming a driver or marshal") : { ok: true };
}

// ─── a route and the bus that runs it ───────────────────────────────────────

/** Adds a route with the bus that runs it, and opens its page for its stops. */
export async function addRoute(slug: string, form: FormData): Promise<string> {
  const got = await insertRoute(slug, form);
  return got.ok ? answer(slug, routePath(got.id), { ok: true }) : answer(slug, "", got, "routes");
}

async function insertRoute(slug: string, form: FormData): Promise<{ ok: true; id: string } | { ok: false; error: TransportError }> {
  const me = await who(slug);
  if (!me.ok) return me;
  const name = nameFrom(form.get("name"), PLACE_NAME_MAX);
  if (!name) return { ok: false, error: "place_name" };
  const bus = form.get("bus");
  if (!isUuid(bus)) return { ok: false, error: "bus" };
  const days = daysFrom(form);
  if ("error" in days) return { ok: false, error: days.error };
  const { data, error } = await me.actor.supabase.rpc("add_bus_route", { p_school: me.actor.schoolId, p_name: name, p_bus: bus, ...days });
  if (error) {
    const outcome = refused(error, "adding a route");
    return outcome.ok ? { ok: false, error: "try_again" } : outcome;
  }
  return { ok: true, id: data };
}

/** Changes a route's name. */
export async function changeRoute(slug: string, routeId: string, form: FormData): Promise<string> {
  return answerOn(slug, { route: routeId }, await saveRoute(slug, routeId, form));
}

async function saveRoute(slug: string, routeId: string, form: FormData): Promise<Outcome> {
  const me = await who(slug);
  if (!me.ok) return me;
  if (!isUuid(routeId)) return no("try_again");
  const name = nameFrom(form.get("name"), PLACE_NAME_MAX);
  if (!name) return no("place_name");
  const { supabase, schoolId } = me.actor;
  return changed(await supabase.from("bus_routes").update({ name }).eq("id", routeId).eq("school_id", schoolId).select("id"), "changing a route");
}

/** Takes a route out of use with its stops, while no child uses them, and opens the list of routes. */
export async function removeRoute(slug: string, routeId: string): Promise<string> {
  const outcome = await endRoute(slug, routeId);
  return outcome.ok ? answer(slug, "", outcome, "routes") : answerOn(slug, { route: routeId }, outcome);
}

async function endRoute(slug: string, routeId: string): Promise<Outcome> {
  const me = await who(slug);
  if (!me.ok) return me;
  if (!isUuid(routeId)) return no("try_again");
  const { supabase, schoolId } = me.actor;
  const got = await supabase.from("bus_routes").update({ removed_at: new Date().toISOString() }).eq("id", routeId).eq("school_id", schoolId).select("id");
  // The route's stops go with it, so the refusal names a stop; what helps is another route.
  if (got.error?.hint === "bus_stop_in_use") return no("route_ridden");
  return changed(got, "removing a route");
}

/** From a day, until a day or for good, gives a route another bus, or none. */
export async function setRouteBus(slug: string, routeId: string, form: FormData): Promise<string> {
  return answerOn(slug, { route: routeId }, await saveRouteBus(slug, routeId, form), "bus");
}

async function saveRouteBus(slug: string, routeId: string, form: FormData): Promise<Outcome> {
  const me = await who(slug);
  if (!me.ok) return me;
  if (!isUuid(routeId)) return no("try_again");
  const bus = form.get("bus");
  if (bus !== NO_BUS && !isUuid(bus)) return no("bus");
  const days = daysFrom(form);
  if ("error" in days) return no(days.error);
  const { error } = await me.actor.supabase.rpc("set_route_bus", { p_route: routeId, p_bus: bus === NO_BUS ? null : bus, ...days });
  // The same refusal as fewer seats on a bus, but here it is the other bus that is too small.
  if (error?.hint === "bus_full") return no("route_full");
  // daysFrom() has checked the days, so what is left to refuse is a first day already past.
  if (error?.hint === "bus_day") return no("past_day");
  return error ? refused(error, "giving a route a bus") : { ok: true };
}

// ─── a route's stops and their times ────────────────────────────────────────

/** Adds a stop to a route, with its time on the way to school, on the way home, or both. */
export async function addStop(slug: string, routeId: string, form: FormData): Promise<string> {
  return answerOn(slug, { route: routeId }, await insertStop(slug, routeId, form), "stops");
}

async function insertStop(slug: string, routeId: string, form: FormData): Promise<Outcome> {
  const me = await who(slug);
  if (!me.ok) return me;
  if (!isUuid(routeId)) return no("try_again");
  const name = nameFrom(form.get("name"), PLACE_NAME_MAX);
  if (!name) return no("place_name");
  const times = stopTimesFrom({ to_school: form.get("to_school"), to_home: form.get("to_home") });
  if (!times) return no("time");
  const days = daysFrom(form);
  if ("error" in days) return no(days.error);
  const { error } = await me.actor.supabase.rpc("add_bus_stop", { p_route: routeId, p_name: name, p_to_school: times.to_school, p_to_home: times.to_home, ...days });
  return error ? refused(error, "adding a stop") : { ok: true };
}

/** Changes a stop's name. */
export async function changeStop(slug: string, routeId: string, stopId: string, form: FormData): Promise<string> {
  return answerOn(slug, { route: routeId }, await saveStop(slug, stopId, form), "stops");
}

async function saveStop(slug: string, stopId: string, form: FormData): Promise<Outcome> {
  const me = await who(slug);
  if (!me.ok) return me;
  if (!isUuid(stopId)) return no("try_again");
  const name = nameFrom(form.get("name"), PLACE_NAME_MAX);
  if (!name) return no("place_name");
  const { supabase, schoolId } = me.actor;
  return changed(await supabase.from("bus_stops").update({ name }).eq("id", stopId).eq("school_id", schoolId).select("id"), "changing a stop");
}

/** From a day, until a day or for good, changes when the bus is at a stop, or says that it does not stop there; the database refuses that while a child uses it. */
export async function setStopTimes(slug: string, routeId: string, stopId: string, form: FormData): Promise<string> {
  return answerOn(slug, { route: routeId }, await saveStopTimes(slug, stopId, form), "stops");
}

async function saveStopTimes(slug: string, stopId: string, form: FormData): Promise<Outcome> {
  const me = await who(slug);
  if (!me.ok) return me;
  if (!isUuid(stopId)) return no("try_again");
  const typed = timesFrom({ to_school: form.get("to_school"), to_home: form.get("to_home") });
  if (!typed) return no("bad_time");
  const days = daysFrom(form);
  if ("error" in days) return no(days.error);
  // The times the boxes started with, so only a time that was changed or kept is sent (timesToChange).
  const shown = { to_school: timeFrom(form.get("shown_to_school")) ?? null, to_home: timeFrom(form.get("shown_to_home")) ?? null };
  const times = timesToChange(shown, typed, TRIPS.filter((trip) => form.get(`keep_${trip}`) !== null));
  if (!times) return no("same_times");
  const { error } = await me.actor.supabase.rpc("set_bus_stop_times", { p_stop: stopId, p_times: times, ...days });
  // As for a route's bus: only a first day already past is left to refuse.
  if (error?.hint === "bus_day") return no("past_day");
  return error ? refused(error, "changing a stop's times") : { ok: true };
}

/** Takes a stop out of its route, while no child uses it. */
export async function removeStop(slug: string, routeId: string, stopId: string): Promise<string> {
  return answerOn(slug, { route: routeId }, await endStop(slug, stopId), "stops");
}

async function endStop(slug: string, stopId: string): Promise<Outcome> {
  const me = await who(slug);
  if (!me.ok) return me;
  if (!isUuid(stopId)) return no("try_again");
  const { supabase, schoolId } = me.actor;
  return changed(
    await supabase.from("bus_stops").update({ removed_at: new Date().toISOString() }).eq("id", stopId).eq("school_id", schoolId).select("id"),
    "removing a stop",
  );
}

// ─── the children, and the stop each boards and gets off at ─────────────────

/** From a day, until a day or for good, gives one child a stop to school, a stop home, or both. */
export async function placeChild(slug: string, studentId: string, form: FormData): Promise<string> {
  return answer(slug, childPath(studentId), await savePlaces(slug, [studentId], form));
}

/** The same for the children ticked on a route's page, all of them or none, each only on the journeys they ride this route (placesToMove). */
export async function moveChildren(slug: string, routeId: string, form: FormData): Promise<string> {
  return answerOn(slug, { route: routeId }, await savePlaces(slug, [...new Set(form.getAll("child"))], form, { onRoute: routeId }), "children");
}

async function savePlaces(slug: string, children: readonly unknown[], form: FormData, move?: { onRoute: string }): Promise<Outcome> {
  const me = await who(slug);
  if (!me.ok) return me;
  if (children.length === 0) return no("child");
  if (!children.every(isUuid) || (move && !isUuid(move.onRoute))) return no("try_again");
  const stops = childStopsFrom({ to_school: form.get("to_school"), to_home: form.get("to_home") });
  if (!stops) return no("child_stop");
  const days = daysFrom(form);
  if ("error" in days) return no(days.error);
  let places: ({ student: string } & StopForTrips)[] | null = children.flatMap((student) => stops.map((s) => ({ student, ...s })));
  if (move) {
    try {
      places = placesToMove(children, stops, await readPlacesOnRoute(me.actor, move.onRoute, days.p_from), days.p_from, days.p_until ?? null);
    } catch (error) {
      console.error("[transport] reading a route's children failed:", error);
      return no("try_again");
    }
    if (!places) return no("not_on_route");
  }
  const { error } = await me.actor.supabase.rpc("place_children_on_buses", { p_school: me.actor.schoolId, p_places: places, ...days });
  // The same refusals as for a bus with fewer seats and a stop with no time, but here it is the children's choice that doesn't fit.
  if (error?.hint === "bus_full") return no("no_seat");
  if (error?.hint === "bus_stop_no_time") return no("stop_no_time");
  return error ? refused(error, "placing children on a bus") : { ok: true };
}

/** From a day, until a day or for good, takes a child off the bus, one way or both. */
export async function takeChildOff(slug: string, studentId: string, form: FormData): Promise<string> {
  return answer(slug, childPath(studentId), await endPlace(slug, studentId, form));
}

async function endPlace(slug: string, studentId: string, form: FormData): Promise<Outcome> {
  const me = await who(slug);
  if (!me.ok) return me;
  const trips = tripsFrom(form.get("journey"));
  if (!isUuid(studentId) || !trips) return no("try_again");
  const days = daysFrom(form);
  if ("error" in days) return no(days.error);
  // The page asks for the first day without the bus; the database takes the last day on it.
  const { p_from, ...rest } = days;
  const { error } = await me.actor.supabase.rpc("take_child_off_bus", { p_student: studentId, p_trips: trips, p_last: addDays(p_from, -1), ...rest });
  return error ? refused(error, "taking a child off the bus") : { ok: true };
}
