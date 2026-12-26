/**
 * The children on a school's buses as the Transport pages show them
 * (docs/transport.md): where each boards and gets off, today and on the days a
 * change is planned for, and how many seats a route has left on each journey.
 * Built from the rows the database answers (lib/transport/reads.ts).
 *
 * The database alone decides whether a seat is free (bus_route_overfull(),
 * migration 20261223090000); seatsLeft() counts the same way so Mr Khan
 * (Transport in-charge) sees it before he asks, and the tenant-isolation suite
 * compares the two.
 *
 * Pure, so it is tested without a database.
 */

import { addDays } from "@/lib/calendar/days";
import { shortTime } from "@/lib/timetable/times";
import { TRIPS, type StopForTrips, type Trip } from "./form";
import { ahead, firstOf, onDay, stopsInOrder, type Ahead, type Route, type Span, type Stop } from "./view";

/** A child's place as bus_places holds it: a stop for one journey, from a day, until a day or open. */
export type Place = { studentId: string; stopId: string; trip: Trip; from: string; to: string | null };

/** A route with its stops, in the order the bus reaches them. */
export type RouteWithStops = { route: Route; stops: Stop[] };

/** A child with the stop of each journey, today and as planned. */
export type Rider = { id: string; stops: Record<Trip, Ahead<string>> };

const spansOf = (places: readonly Place[], trip: Trip): Span<string>[] =>
  places.filter((p) => p.trip === trip).map((p) => ({ from: p.from, to: p.to, value: p.stopId }));

/** One child's stops on each journey from `today` on. */
export function stopsOf(places: readonly Place[], studentId: string, today: string): Rider["stops"] {
  const mine = places.filter((p) => p.studentId === studentId);
  return { to_school: ahead(spansOf(mine, "to_school"), today), to_home: ahead(spansOf(mine, "to_home"), today) };
}

/**
 * The children with one of these places from `today` on, in the order the bus
 * meets them: by the stop they board at, then the stop they get off at, then
 * by name.
 */
export function ridersOf(places: readonly Place[], stops: readonly { id: string }[], names: ReadonlyMap<string, { name: string }>, today: string): Rider[] {
  const order = new Map(stops.map((s, i) => [s.id, i]));
  const at = (rider: Rider, trip: Trip) => order.get(firstOf(rider.stops[trip]) ?? "") ?? order.size;
  const name = (id: string) => names.get(id)?.name ?? "";
  return [...new Set(places.map((p) => p.studentId))]
    .map((id) => ({ id, stops: stopsOf(places, id, today) }))
    .filter((r) => TRIPS.some((trip) => firstOf(r.stops[trip]) !== null))
    .sort((a, b) => at(a, "to_school") - at(b, "to_school") || at(a, "to_home") - at(b, "to_home") || name(a.id).localeCompare(name(b.id), "en-IN"));
}

/** The children who ride on one `day`, one way or both, in the order the bus meets them that day, whatever order the stops are given in: the Bus list. */
export function ridersOn(places: readonly Place[], stops: readonly Stop[], names: ReadonlyMap<string, { name: string }>, day: string): Rider[] {
  const riding = places.filter((p) => p.from <= day && (p.to === null || p.to >= day));
  return ridersOf(riding, stopsInOrder(stops, day), names, day);
}

/**
 * What Move saves for the children ticked on a route's page: each child only
 * on the journeys they ride this route, so moving many at once never puts a
 * child on a bus they don't ride, nor takes a way home from another route.
 * `places` are the ones at this route's stops. Null when a ticked child rides
 * a chosen journey here on only some of the days (they are to join or leave),
 * or rides neither: then nobody is moved, and Mr Khan (Transport in-charge)
 * changes that child on their own page.
 */
export function placesToMove(
  children: readonly string[],
  chosen: readonly StopForTrips[],
  places: readonly Place[],
  from: string,
  until: string | null,
): ({ student: string } & StopForTrips)[] | null {
  const moves: ({ student: string } & StopForTrips)[] = [];
  for (const student of children) {
    const stops = stopsOf(places, student, from);
    const on = (trip: Trip) => [stops[trip].now, ...stops[trip].next].filter((s) => until === null || s.from <= until).map((s) => s.value !== null);
    const mine = chosen
      .map(({ stop, trips }) => ({ student, stop, trips: trips.filter((trip) => on(trip).includes(true)) }))
      .filter((c) => c.trips.length > 0);
    if (mine.length === 0 || mine.some((c) => c.trips.some((trip) => on(trip).includes(false)))) return null;
    moves.push(...mine);
  }
  return moves;
}

/**
 * How many seats a route has left on one journey, from `today` on: the seats
 * of the bus of the day less the children who ride that day, written again
 * from each day it differs. Null on days no bus runs the route.
 */
export function seatsLeft(bus: Ahead<string>, seats: ReadonlyMap<string, number>, places: readonly Place[], trip: Trip, today: string): Ahead<number> {
  const rides = places.filter((p) => p.trip === trip);
  const days = new Set([today, ...bus.next.map((s) => s.from)]);
  for (const ride of rides) {
    if (ride.from > today) days.add(ride.from);
    if (ride.to !== null && ride.to >= today) days.add(addDays(ride.to, 1));
  }
  const left = (day: string) => {
    const has = seats.get(onDay(bus, day) ?? "");
    return has === undefined ? null : has - rides.filter((r) => r.from <= day && (r.to === null || r.to >= day)).length;
  };
  const spans: Span<number | null>[] = [];
  for (const day of [...days].sort()) {
    const value = left(day);
    const last = spans.at(-1);
    if (last && last.value === value) continue;
    if (last) last.to = addDays(day, -1);
    spans.push({ from: day, to: null, value });
  }
  const [now, ...next] = spans as [Span<number | null>, ...Span<number | null>[]];
  return { now, next };
}

/** A child's ride as child_bus() answers it, the same the family reads: the bus, the stop and the time. */
export type ChildRide = { bus: string; stop: string; at: string };

/** A child's rides on each journey, today and as planned. */
export type ChildRides = Record<Trip, Ahead<ChildRide>>;

/** What child_bus() answers, put in order for each journey, with the days on no bus said. */
export function childRides(
  rows: readonly { trip: string; bus: string; stop: string; at: string; valid_from: string; valid_to: string | null }[],
  today: string,
): ChildRides {
  const on = (trip: Trip) =>
    ahead(
      rows
        .filter((r) => r.trip === trip)
        .map((r) => ({ from: r.valid_from, to: r.valid_to, value: { bus: r.bus, stop: r.stop, at: shortTime(r.at) } })),
      today,
    );
  return { to_school: on("to_school"), to_home: on("to_home") };
}

/** Whether the child rides a bus today or on a day to come, on either journey. */
export function ridesABus(rides: ChildRides): boolean {
  return TRIPS.some((trip) => firstOf(rides[trip]) !== null);
}

/** A child's ride on one day: the stop, when the bus is there, the route and the bus that runs it that day. */
export type Ride = { stop: string; at: string | null; routeId: string; route: string; busId: string | null };

/** What a stop means on a day; null for a stop that is no longer in use. */
export function rideAt(routes: readonly RouteWithStops[], stopId: string, trip: Trip, day: string): Ride | null {
  for (const { route, stops } of routes) {
    const stop = stops.find((s) => s.id === stopId);
    if (stop) return { stop: stop.name, at: onDay(stop.times[trip], day), routeId: route.id, route: route.name, busId: onDay(route.bus, day) };
  }
  return null;
}

/** The stops a child can be given for a journey: those with a time on it, now or on a day to come, under their route. */
export function stopsForTrip(routes: readonly RouteWithStops[], trip: Trip): { route: Route; stops: Stop[] }[] {
  return routes
    .map(({ route, stops }) => ({ route, stops: stops.filter((s) => firstOf(s.times[trip]) !== null) }))
    .filter((r) => r.stops.length > 0);
}
