/**
 * Reading what Mr Khan (Transport in-charge) types on the Transport pages
 * (docs/transport.md): a bus's name, number plate and seats, a route's and a
 * stop's name, a stop's two times, and the days and the reason of a change.
 * Checked here only so a mistake comes back in plain words before the database
 * refuses it; the database holds every rule itself (migration
 * 20261223090000): a bus's name of 1 to 40 letters, a route's and a stop's of 1
 * to 80, a number plate of up to 20, 1 to 100 seats, a last day that is not
 * before the first nor already past, and a reason of up to 200 letters.
 *
 * Pure, so it is tested without a database.
 */

import { dayInWords } from "@/lib/school/dates";
import { isUuid } from "@/lib/school/sessions";
import { checkTime } from "@/lib/timetable/times";

export const BUS_NAME_MAX = 40;
/** A route's and a stop's name. */
export const PLACE_NAME_MAX = 80;
export const PLATE_MAX = 20;
export const SEATS_MAX = 100;
export const REASON_MAX = 200;

/** The two jobs on a bus, as the database names them (bus_crew_job_check). */
export const CREW_JOBS = ["driver", "marshal"] as const;
export type CrewJob = (typeof CREW_JOBS)[number];

export function isCrewJob(value: unknown): value is CrewJob {
  return value === "driver" || value === "marshal";
}

/** What the driver or marshal list sends when nobody has the job from that day. */
export const NOBODY = "nobody";

/** What a route's bus list sends when no bus runs it on those days. */
export const NO_BUS = "none";

/** The two journeys of a school day, as the database names them (bus_stop_times_trip_check). */
export const TRIPS = ["to_school", "to_home"] as const;
export type Trip = (typeof TRIPS)[number];

export function isTrip(value: unknown): value is Trip {
  return value === "to_school" || value === "to_home";
}

const tidy = (raw: string) => raw.trim().replace(/\s+/g, " ");

/** A name as the database keeps it: trimmed, 1 to `max` letters; null otherwise. */
export function nameFrom(raw: unknown, max: number): string | null {
  if (typeof raw !== "string") return null;
  const name = tidy(raw);
  // Counted as the database counts them: "é" and "क" are one letter each.
  const letters = [...name].length;
  return letters >= 1 && letters <= max ? name : null;
}

/** A number plate in capitals, null for an empty box, undefined for one too long to be a plate. */
export function plateFrom(raw: unknown): string | null | undefined {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== "string") return undefined;
  const plate = tidy(raw).toUpperCase();
  if (plate === "") return null;
  return [...plate].length <= PLATE_MAX ? plate : undefined;
}

/** The seats, a whole number from 1 to 100; null otherwise. */
export function seatsFrom(raw: unknown): number | null {
  if (typeof raw !== "string" || !/^\d{1,3}$/.test(raw.trim())) return null;
  const seats = Number(raw.trim());
  return seats >= 1 && seats <= SEATS_MAX ? seats : null;
}

/** A real calendar day ("2027-01-11"); null otherwise. */
export function dayFrom(raw: unknown): string | null {
  return typeof raw === "string" && dayInWords(raw) !== null ? raw : null;
}

/** The days of a change as the database's functions take them: from a day, until a day or for good, and why. */
export type ChangeDays = { from: string; until: string | null; reason: string | null };

/**
 * The Starts, Until and Reason boxes. Until left empty is for good: what is
 * chosen holds from the first day on. With a last day, whatever ran before
 * runs again from the day after.
 */
export function changeDaysFrom(boxes: { from: unknown; until: unknown; reason: unknown }, today: string): ChangeDays | { error: "day" | "until" | "reason" } {
  const from = dayFrom(boxes.from);
  if (!from) return { error: "day" };
  const empty = boxes.until === null || boxes.until === undefined || boxes.until === "";
  const until = empty ? null : dayFrom(boxes.until);
  if (!empty && (until === null || until < from || until < today)) return { error: "until" };
  const reason = typeof boxes.reason === "string" ? tidy(boxes.reason) : "";
  if ([...reason].length > REASON_MAX) return { error: "reason" };
  return { from, until, reason: reason || null };
}

/** A time from a time box ("07:05"), null for an empty one, undefined for anything else. */
export function timeFrom(raw: unknown): string | null | undefined {
  if (raw === null || raw === undefined || (typeof raw === "string" && raw.trim() === "")) return null;
  const checked = checkTime(raw);
  return checked.ok ? checked.time : undefined;
}

/** A stop's two times, null on a journey the bus does not stop there. */
export type StopTimes = Record<Trip, string | null>;

/** The two time boxes of a stop in use, which may both be empty; undefined for a time that is none. */
export function timesFrom(boxes: Record<Trip, unknown>): StopTimes | undefined {
  const toSchool = timeFrom(boxes.to_school);
  const toHome = timeFrom(boxes.to_home);
  return toSchool === undefined || toHome === undefined ? undefined : { to_school: toSchool, to_home: toHome };
}

/** The same for a new stop, which needs one time at least; undefined with neither. */
export function stopTimesFrom(boxes: Record<Trip, unknown>): StopTimes | undefined {
  const times = timesFrom(boxes);
  return times && (times.to_school !== null || times.to_home !== null) ? times : undefined;
}

/**
 * The journeys a change of a stop's times names. The boxes start with today's
 * times, or the first one planned, so a time the person left as it was is not
 * a change: it is left out, and whatever is planned for that journey stays. To
 * take a planned change back, or to start a planned time earlier or hold it
 * for longer, the person ticks Keep under that time, and it is sent as it
 * stands. Undefined when nothing was changed or kept.
 */
export function timesToChange(now: StopTimes, typed: StopTimes, keep: readonly Trip[] = []): Partial<StopTimes> | undefined {
  const moved = TRIPS.filter((trip) => typed[trip] !== now[trip] || keep.includes(trip));
  return moved.length ? Object.fromEntries(moved.map((trip) => [trip, typed[trip]])) : undefined;
}

/** What a child's stop list sends when that journey is left as it is. */
export const NO_CHANGE = "";

/** A stop with the journeys a child rides from or to it, as place_children_on_buses() takes them. */
export type StopForTrips = { stop: string; trips: Trip[] };

/**
 * The stops chosen for a child: one for the way to school, one for the way
 * home, or both, with a journey left as it is not sent at all. One stop for
 * both ways is one entry, so the log holds one line for it. Undefined when
 * neither was chosen, or for anything that is no stop.
 */
export function childStopsFrom(boxes: Record<Trip, unknown>): StopForTrips[] | undefined {
  const chosen: StopForTrips[] = [];
  for (const trip of TRIPS) {
    const stop = boxes[trip];
    if (stop === NO_CHANGE || stop === null || stop === undefined) continue;
    if (!isUuid(stop)) return undefined;
    const same = chosen.find((c) => c.stop === stop);
    if (same) same.trips.push(trip);
    else chosen.push({ stop, trips: [trip] });
  }
  return chosen.length ? chosen : undefined;
}

/** What the Journey list sends for both ways. */
export const BOTH_WAYS = "both";

/** The journeys a child is taken off: one of them or both; undefined for anything else. */
export function tripsFrom(raw: unknown): Trip[] | undefined {
  if (raw === BOTH_WAYS) return [...TRIPS];
  return isTrip(raw) ? [raw] : undefined;
}
