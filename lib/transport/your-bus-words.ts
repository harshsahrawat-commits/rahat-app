/**
 * The words of Your bus, the one page a driver and a marshal have in Rahat
 * (app/[school]/your-bus; docs/transport.md). Kept out of the page so a test
 * can read every one of them. Short on purpose: it is read at a bus stop.
 */

import { dayInWords, dayWithWeekday } from "@/lib/school/dates";
import type { CrewJob, Trip } from "./form";

const day = (iso: string) => dayInWords(iso) ?? iso;

export const YOUR_BUS_WORDS = {
  title: "Your bus",
  opening: "Opening your bus…",
  you: "You",
  job: { driver: "Driver", marshal: "Marshal" } satisfies Record<CrewJob, string>,
  /** The page still open is of a day gone by, while today's is fetched: a moment, or as long as there is no signal. */
  old: (on: string) => `This is the list for ${dayWithWeekday(on) ?? on}, not today's. Getting today's list…`,
  on: (today: string) => dayWithWeekday(today) ?? today,
  plate: (plate: string | null) => plate ?? "No number plate",
  noOther: { driver: "No driver today", marshal: "No marshal today" } satisfies Record<CrewJob, string>,
  way: { to_school: "To school", to_home: "To home" } satisfies Record<Trip, string>,
  children: (n: number) => (n === 1 ? "1 child" : `${n} children`),
  /** "6 stops, 48 children". */
  counts: (stops: number, children: string) => `${stops === 1 ? "1 stop" : `${stops} stops`}, ${children}`,
  nobodyHere: "No child at this stop.",
  noStops: { to_school: "This bus has no stops on the way to school.", to_home: "This bus has no stops on the way home." } satisfies Record<Trip, string>,
  joined: "New",
  movesTitle: "Joining and leaving",
  noMoves: "Nobody joins or leaves this bus, from a week ago to a week from now.",
  what: { joins: "Joins", leaves: "Leaves", moves: "New stop" } as Readonly<Record<string, string>>,
  joinsAt: (way: string, stop: string, at: string) => `${way}: ${stop} at ${at}`,
  leavesFrom: (way: string, stop: string) => `${way}: no longer at ${stop}`,
  movesTo: (way: string, stop: string, at: string, was: string) => `${way}: ${stop} at ${at} instead of ${was}`,
  days: (from: string, to: string | null) => (to === null ? `From ${day(from)}` : from === to ? day(from) : `${day(from)} to ${day(to)}`),
  notToday: "You're not on a bus today.",
  notTodayNote: "When the school puts you on one, its stops and children show here.",
  removed: "The school has removed this bus.",
  listStays: "Its list stays here until the bus is empty.",
  comingTitle: "Coming",
  /** "Bus 7, driver". */
  turn: (bus: string, job: CrewJob) => `${bus}, ${job}`,
} as const;
