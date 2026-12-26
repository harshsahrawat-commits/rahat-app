/**
 * Your bus: how the rows of the signed-in driver's or marshal's own bus become
 * the page (docs/transport.md, "Driver and Marshal"). The database decides
 * which bus, which stops and which children (my_bus_turns(), my_bus_stops(),
 * my_bus_children(), my_bus_joining_leaving(), migration 20261223130000);
 * here they are only put in order and into words.
 */

import type { Database } from "@/lib/supabase/database.types";
import { clockInWords, shortTime } from "@/lib/timetable/times";
import { TRIPS, type Trip } from "./form";
import { YOUR_BUS_WORDS as words } from "./your-bus-words";

type Rows<F extends keyof Database["public"]["Functions"]> = Database["public"]["Functions"][F]["Returns"] extends (infer R)[] ? R : never;
/** The generated types do not say which columns of a function can be null. */
type Nullable<R, K extends keyof R> = Omit<R, K> & { [P in K]: R[P] | null };

export type StopOnBus = Omit<Nullable<Rows<"my_bus_stops">, "to_school" | "to_home">, "bus_id">;
export type ChildOnBus = Omit<Nullable<Rows<"my_bus_children">, "section">, "bus_id">;
export type MoveRow = Omit<Nullable<Rows<"my_bus_joining_leaving">, "section" | "until" | "stop" | "at" | "was_stop">, "bus_id">;

/** `isNew`: the child joined this bus, or got this stop on it, today or in the week before. */
export type ChildHere = { id: string; name: string; section: string | null; isNew: boolean };
export type StopHere = { id: string; name: string; at: string; children: ChildHere[] };
/** One route the bus runs on a journey, with how many children ride it. */
export type RouteHere = { id: string; name: string; children: number; stops: StopHere[] };
export type Journeys = Record<Trip, RouteHere[]>;

/**
 * The stops of each journey in the order the bus reaches them, with the
 * children at each; two routes of one bus apart, the earlier first. `moved`
 * holds who joined or got another stop, today or before. On a route where
 * every child is new (a school's first week, or a bus that takes over
 * another's route) nobody is marked, because there the mark tells nothing.
 */
export function journeysOf(stops: readonly StopOnBus[], children: readonly ChildOnBus[], moved: readonly Pick<MoveRow, "student_id" | "trip">[] = []): Journeys {
  const on = (trip: Trip): RouteHere[] => {
    const routes = new Map<string, RouteHere>();
    const inOrder = stops
      .flatMap((s) => (s[trip] === null ? [] : [{ ...s, at: shortTime(s[trip]) }]))
      .sort((a, b) => a.at.localeCompare(b.at) || a.stop.localeCompare(b.stop, "en-IN"));
    for (const s of inOrder) {
      const route = routes.get(s.route_id) ?? { id: s.route_id, name: s.route, children: 0, stops: [] };
      const here = children.filter((c) => c.trip === trip && c.stop_id === s.stop_id).map((c) => ({
        id: c.student_id,
        name: c.child,
        section: c.section,
        isNew: moved.some((m) => m.student_id === c.student_id && m.trip === trip),
      }));
      route.stops.push({ id: s.stop_id, name: s.stop, at: s.at, children: here });
      route.children += here.length;
      routes.set(s.route_id, route);
    }
    return [...routes.values()];
  };
  const journeys: Journeys = { to_school: on("to_school"), to_home: on("to_home") };
  for (const route of TRIPS.flatMap((trip) => journeys[trip])) {
    const riding = route.stops.flatMap((s) => s.children);
    if (riding.every((c) => c.isNew)) riding.forEach((c) => (c.isNew = false));
  }
  return journeys;
}

/** How long after its last stop the way to school is still the one shown. */
const ARRIVING_MINUTES = 60;

const minutes = (clock: string) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5));

/** The journey the page opens on at a time of day in India, "HH:MM": the way to school until an hour after its last stop, then the way home. */
export function tripAt(journeys: Journeys, clock: string): Trip {
  if (journeys.to_home.length === 0) return "to_school";
  const pickUps = journeys.to_school.flatMap((r) => r.stops.map((s) => minutes(s.at)));
  return pickUps.length > 0 && minutes(clock) <= Math.max(...pickUps) + ARRIVING_MINUTES ? "to_school" : "to_home";
}

/** Everyone who joins, leaves or gets another stop on the same days, so that a bus's whole first list is one box and not 48. */
export type Moves = { key: string; what: string; days: string; children: { id: string; name: string; section: string | null; lines: string[] }[] };

function lineOf(row: MoveRow): string {
  const way = words.way[row.trip as Trip];
  if (row.what === "leaves") return words.leavesFrom(way, row.was_stop ?? "");
  const at = row.at === null ? "" : clockInWords(shortTime(row.at));
  return row.what === "moves" ? words.movesTo(way, row.stop ?? "", at, row.was_stop ?? "") : words.joinsAt(way, row.stop ?? "", at);
}

/** Who joins the bus, leaves it or gets another stop on it, in the database's order (by day, then by name); both journeys of one child on the same days are one. */
export function movesInWords(rows: readonly MoveRow[]): Moves[] {
  const groups = new Map<string, Moves>();
  for (const row of rows) {
    const key = `${row.what} ${row.on_day} ${row.until ?? ""}`;
    const group = groups.get(key) ?? { key, what: row.what, days: words.days(row.on_day, row.until), children: [] };
    let child = group.children.find((c) => c.id === row.student_id);
    if (!child) group.children.push((child = { id: row.student_id, name: row.child, section: row.section, lines: [] }));
    child.lines.push(lineOf(row));
    groups.set(key, group);
  }
  return [...groups.values()];
}
