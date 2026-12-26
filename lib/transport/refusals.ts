/**
 * What the database refused of a change to the school's buses (the hints of
 * migration 20261223090000), as the word the Transport pages say it with
 * (TRANSPORT_ERRORS), the same whether it was typed on a page or came in with
 * the school's sheet.
 */

import type { TransportError } from "./words";

export type DatabaseRefusal = { code?: string; hint?: string | null };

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

/** The refusal's word; one nobody expected is written in the server's log and asks for another try. */
export function refusalOf(error: DatabaseRefusal, what: string): TransportError {
  const known = error.hint ? REFUSALS[error.hint] : undefined;
  if (known) return known;
  if (error.code === "23505") return "name_taken";
  if (error.code === "42501") return "not_yours";
  console.error(`[transport] ${what} failed:`, error);
  return "try_again";
}

/**
 * The same for children put on a bus: the refusals of a bus with fewer seats
 * and of a stop with no time, but here it is the children's choice that
 * doesn't fit.
 */
export function placingRefusalOf(error: DatabaseRefusal, what: string): TransportError {
  if (error.hint === "bus_full") return "no_seat";
  if (error.hint === "bus_stop_no_time") return "stop_no_time";
  return refusalOf(error, what);
}
