/**
 * The words of the Transport pages (docs/transport.md, part 2), kept in one
 * place so a test can read every one of them: vitest here cannot render a
 * component. Buttons and labels are one or two words (CLAUDE.md).
 */

import { dayInWords } from "@/lib/school/dates";
import type { CrewJob, Trip } from "./form";

const day = (iso: string) => dayInWords(iso) ?? iso;

export const TRANSPORT_WORDS = {
  title: "Transport",
  back: "Home",
  intro: "The school's buses, who drives each one, who its marshal is, and the routes they run.",
  noBuses: "No buses yet. Add the first one below.",

  // One bus.
  bus: "Bus",
  busHint: "As the school calls it, such as Bus 4.",
  plate: "Number plate",
  seats: "Seats",
  seatsHint: "How many children it takes. Rahat puts no more than that on it.",
  seatsCount: (n: number) => (n === 1 ? "1 seat" : `${n} seats`),
  addBus: "Add bus",
  edit: "Edit",
  save: "Save",
  remove: "Remove",

  // Its driver and marshal.
  crewTitle: "Driver and marshal",
  crewIntro: "The marshal sees that every child boards and gets down. A person has one job on one bus at a time.",
  job: { driver: "Driver", marshal: "Marshal" } satisfies Record<CrewJob, string>,
  nobodyToday: { driver: "No driver today", marshal: "No marshal today" } satisfies Record<CrewJob, string>,
  since: (from: string) => `Since ${day(from)}`,
  upTo: (to: string) => `Up to ${day(to)}`,
  onwards: (from: string) => `From ${day(from)}`,
  days: (from: string, to: string) => (from === to ? day(from) : `${day(from)} to ${day(to)}`),
  choose: "Choose",
  nobody: "Nobody",
  busStaff: "Bus staff",
  otherStaff: "Other staff",
  /** In the list to choose from: "Ramesh Kumar, Driver (Bus 4)". */
  person: (name: string, post: string | null, onBus: string | null) => `${name}${post ? `, ${post}` : ""}${onBus ? ` (${onBus})` : ""}`,
  noStaff: "No one is on the school's staff list yet. The admin adds drivers and marshals in School set-up.",

  // The routes, and which bus runs each.
  routesTitle: "Routes",
  routesIntro: "A bus may run two routes, one after the other. Each is a journey of its own, with all the seats free again.",
  noRoutes: "No routes yet.",
  busFirst: "Add a bus first, then the route it runs.",
  noRouteOnBus: "This bus runs no route. Add one on the Transport page.",
  route: "Route",
  routeHint: "Such as Rohini Sector 21.",
  addRoute: "Add route",
  stopsCount: (n: number) => (n === 0 ? "No stops yet" : n === 1 ? "1 stop" : `${n} stops`),
  noBus: "No bus",
  noBusToday: "No bus today",
  changeBus: "Change bus",
  routeBusIntro: "For the week a bus is in the workshop, choose another one with a last day.",
  routeBusHint: "Leave Until empty when it is for good. With a last day, the bus before it runs the route again by itself the day after.",

  // A route's stops and their times.
  stopsTitle: "Stops",
  stopsIntro: "In the order the bus reaches them. Pick-up is on the way to school, drop on the way home.",
  noStops: "No stops yet. Add the first one below.",
  stop: "Stop",
  time: { to_school: "Pick-up", to_home: "Drop" } satisfies Record<Trip, string>,
  notUsed: "Not used",
  addStop: "Add stop",
  oneWayHint: "Leave one time empty for a stop used one way only.",
  emptyTimeHint: "An empty time means that the bus does not stop there on that way.",
  addDaysHint: "Leave Until empty when it is for good.",
  timesHint: "Leave Until empty when it is for good. With a last day, the time before it is back by itself the day after. A time you don't touch stays as planned.",
  changeStop: (stop: string) => `Change ${stop}`,

  // The children, each with the stop they board and get off at.
  childrenTitle: "Children",
  childrenIntro: "Find a child to put them on a bus, move them to another stop or take them off. Nothing here changes the child's fees.",
  findChild: "Find child",
  findHint: "Type part of the name, or the admission number.",
  find: "Find",
  noMatch: "No child of the school has that name or number.",
  moreMatch: "More children match. Type more of the name.",
  routeChildrenIntro: "Everyone who boards or gets off on this route, today or from a day to come, in the order the bus meets them.",
  noRiders: "No child rides this route yet.",
  child: "Child",
  section: "Section",
  seatsLeft: (n: number | null) => (n === null ? "No bus" : n <= 0 ? "No seat left" : n === 1 ? "1 seat left" : `${n} seats left`),
  /** "Sector 21 market at 7:05 am, Rohini Sector 21, Bus 4". */
  ride: (stop: string, at: string | null, route: string, bus: string) => `${stop}${at ? ` at ${at}` : ""}, ${route}, ${bus}`,
  /** "Bus 4, Sector 21 market at 7:05 am". */
  childRide: (bus: string, stop: string, at: string) => `${bus}, ${stop} at ${at}`,
  noStopNow: "Not on a bus",
  offRoute: "Not on this route",
  noChange: "No change",
  placeTitle: "Stops",
  placeIntro: "Choose the stop for the way to school, the way home, or both. The bus must have a seat free on every one of those days.",
  placeHint: "Leave Until empty when it is for good. With a last day, the stop before it holds again by itself the day after.",
  takeOff: "Take off",
  takeOffHint: "From is the first day without the bus. Leave Until empty when it is for good. With a last day, the child rides again by itself the day after.",
  journey: "Journey",
  bothWays: "Both ways",
  move: "Move",
  moveIntro: "Tick children above, then choose their new stop and the days. A child who goes to another route leaves this one the same day. A journey a child doesn't ride on this route stays as it is.",
  tick: (child: string) => `Move ${child}`,

  // On the child's own pages: the family's, and the staff's.
  childBus: "School bus",

  // The news of a change: to the family, and to the school's staff who hear of it.
  at: (where: string, time: string) => `${where} at ${time}`,
  noBusThen: "no bus",
  noBusBefore: (now: string) => `${now}, no bus before`,
  insteadOf: (now: string, was: string) => `${now} instead of ${was}`,
  /** "To school, 11 January 2027 to 15 January 2027: Bus 4, Sector 21 market at 6:55 am instead of 7:05 am". */
  rideOn: (way: string, from: string, to: string | null, ride: string) =>
    `${way}, ${to === null ? `from ${day(from)}` : from === to ? day(from) : `${day(from)} to ${day(to)}`}: ${ride}`,

  // One day's changes, for the school's staff who look after the children.
  busChanges: "Bus changes",
  busChangesOn: (on: string) => `Saved on ${day(on)}. Each family reads its own child's change in Rahat too.`,
  noBusChanges: (on: string) => `No change to the bus of a child you look after was saved on ${day(on)}.`,

  // The printed list for the bus.
  busList: "Bus list",
  busListIntro: "Print it and keep it on the bus. It holds children's blood groups and family phones, so give it only to the driver and the marshal, and tear up the old one.",
  busListFor: (on: string) => `Bus list for ${day(on)}`,
  day: "Day",
  show: "Show",
  print: "Print",
  printHint: "Printing leaves only the list, on A4 lying sideways.",
  noRidersOn: (on: string) => `No child rides this route on ${day(on)}.`,
  listHeads: { number: "No.", blood: "Blood group", family: "Family" },
  notGiven: "Not given",
  listCount: (n: number) => (n === 1 ? "1 child" : `${n} children`),

  // What is planned: "Bus 9 from 11 January 2027 to 15 January 2027".
  planned: (what: string, from: string, to: string | null) => (to === from ? `${what} on ${day(from)}` : `${what} from ${day(from)}${to ? ` to ${day(to)}` : ""}`),
  /** On which days a bus runs a route, when there is more to say than "from now on": "Up to 10 January 2027", "Bus 4 from 16 January 2027". */
  runs: (bus: string, spans: readonly { from: string; to: string | null }[], today: string): string[] =>
    spans.flatMap((s) => (s.from > today ? [TRANSPORT_WORDS.planned(bus, s.from, s.to)] : s.to ? [TRANSPORT_WORDS.upTo(s.to)] : [])),
  keepTime: "Keep",
  keepTimeOf: (time: string) => `Keep ${time}`,
  keepTimeHint: "To take back a planned change, tick Keep under that time: the time in the box then holds from the first day on.",
  // A later first day with Keep changes nothing, because from that day on nothing differs; so the way to start it later is said too.
  notBegunHint:
    "For a time that has not begun, tick Keep to start it earlier or hold it for longer. To start it later, empty its box from its first day until the day before the new one. To take it back, empty its box from today.",
  takeBackChild: "To take back a planned change, save the stop before it again, or take the child off if there was none, from the day the change begins.",
  takeBack: "To take back a planned change, save what stood before again, from the day the change begins.",

  // The days of a change, and why.
  from: "From",
  until: "Until",
  reason: "Reason",
  daysHint: "Leave Until empty when it is for good. With a last day, the job goes back by itself the day after.",
  crewReasonHint: "the school's staff can read it, so leave out anything private.",
  familyReasonHint: "the families it reaches read it, so leave out anything private.",

  // The list of every change.
  changes: "Changes",
  changesIntro: "Every change to the buses, their drivers and marshals, the routes, the stops and the children's places, newest first. Nobody can alter a line.",
  changesOf: (thing: string) => `The changes to ${thing}. A child's own moves are under All changes.`,
  allChanges: "All changes",
  noChanges: "Nothing was changed yet.",
  noMoreChanges: "No changes before these.",
  older: "Older",
  newer: "Newer",
  changeHeads: { what: "Change", days: "Days", was: "Before", becomes: "After" },
  /** Who made a change and when: "Mr Khan, 22 December 2026 at 4:12 pm". */
  madeBy: (who: string | null, on: string, at: string) => `${who ? `${who}, ` : ""}${day(on)} at ${at}`,
  /** Nothing to say on that side: a bus had nothing before it was added. */
  nothing: "–",
  /** A name the reader no longer finds. */
  unknown: "No longer listed",
  noPlate: "No number plate",
  way: { to_school: "To school", to_home: "To home" } satisfies Record<Trip, string>,
  changed: {
    bus_added: "Bus added",
    bus_changed: "Bus changed",
    bus_removed: "Bus removed",
    route_added: "Route added",
    route_changed: "Route renamed",
    route_removed: "Route removed",
    route_bus: "Bus for the route",
    stop_added: "Stop added",
    stop_changed: "Stop renamed",
    stop_removed: "Stop removed",
    stop_times: "Stop times",
    child_placed: "Child's stop",
    child_taken_off: "Child taken off",
  } as Readonly<Record<string, string>>,
  changedOther: "Changed",

  // Removing. What was past stays written down; nothing of it is erased.
  removeRouteNote: "The route goes with its stops. What is past stays written down.",
  removeStopNote: "The stop leaves the route. What is past stays written down.",
  removeBusNote: "For a new vehicle in its place, change its number plate and seats instead. What is past stays written down.",

  // After a save, and refusals.
  saved: "Saved.",
  signIn: "Sign in again to change the buses.",
  notYours: "Only whoever keeps transport at this school, and the admin, changes the buses.",
  couldntSave: "Couldn't save just now. Try again.",
  badBusName: "Type the bus's name, 1 to 40 letters.",
  badPlate: "Type a number plate of up to 20 letters, or leave it empty.",
  badSeats: "Type the seats as a whole number from 1 to 100.",
  badPlaceName: "Type a name of 1 to 80 letters.",
  badTime: "Choose a pick-up time, a drop time, or both.",
  badTimes: "Type a time as the box asks for it, or leave it empty.",
  sameTimes: "Neither time was changed. Type a new one, or tick Keep where a change is planned.",
  badBus: "Choose the bus.",
  badPerson: "Choose who has the job, or Nobody.",
  badDay: "Choose the first day.",
  badPastDay: "Choose today or a later day.",
  badUntil: "Choose a last day that is not before the first and not already past, or leave it empty.",
  badReason: "Type a reason of up to 200 letters, or leave it empty.",
  nameTaken: "That name is already used. Choose another.",
  removed: "That was removed meanwhile. Reload the page.",
  busGone: "That bus was removed meanwhile, so nothing was saved.",
  routeGone: "That route was removed meanwhile, so nothing was saved.",
  hasRoutes: "This bus still has a route, now or from a coming day. Give the route another bus first.",
  seatsTaken: "More children ride this bus than that. Move some off it first.",
  routeFull: "More children ride this route than that bus has seats, on some of those days. Move some off it first, or choose a larger bus.",
  routeInUse: "Children ride this route on some of those days, so it needs a bus. Move them to another route first.",
  routeRidden: "Children ride this route, now or from a coming day. Move them to another route first.",
  stopInUse: "Children use this stop, now or from a coming day. Move them to another stop first.",
  crewBegun: "Someone began this job after that day. Choose a later day.",
  crewNotHere: "They don't work at the school on the first day. Choose another day or another person.",
  badChild: "Tick the children to move.",
  notOnRoute: "A ticked child doesn't ride the chosen journey on this route on every one of those days, so nobody was moved. Untick that child, or change them on their own page.",
  badChildStop: "Choose a stop for the way to school, the way home, or both.",
  noSeat: "No seat is free on that bus on some of those days. The route's page shows which. Choose other days, or another stop.",
  placeBegun: "A child began on a bus after that day. Choose a later day.",
  childNotHere: "A child is not at the school on the first day. Choose another day.",
  stopNoTime: "The bus doesn't stop there on that journey on some of those days. Choose another stop.",
  routeNoBus: "No bus runs that route on some of those days. Give the route a bus first.",
  noPlace: "The child has no bus to be taken off on those days.",
  crewElsewhere: "They have a job on another bus, or the other job on this one, on those days. Take them off it first.",
} as const;

/** The errors a save can come back with, by the short word the address carries. */
export const TRANSPORT_ERRORS = {
  sign_in: TRANSPORT_WORDS.signIn,
  not_yours: TRANSPORT_WORDS.notYours,
  try_again: TRANSPORT_WORDS.couldntSave,
  bus_name: TRANSPORT_WORDS.badBusName,
  plate: TRANSPORT_WORDS.badPlate,
  seats: TRANSPORT_WORDS.badSeats,
  place_name: TRANSPORT_WORDS.badPlaceName,
  time: TRANSPORT_WORDS.badTime,
  bad_time: TRANSPORT_WORDS.badTimes,
  same_times: TRANSPORT_WORDS.sameTimes,
  bus: TRANSPORT_WORDS.badBus,
  person: TRANSPORT_WORDS.badPerson,
  day: TRANSPORT_WORDS.badDay,
  past_day: TRANSPORT_WORDS.badPastDay,
  until: TRANSPORT_WORDS.badUntil,
  reason: TRANSPORT_WORDS.badReason,
  name_taken: TRANSPORT_WORDS.nameTaken,
  removed: TRANSPORT_WORDS.removed,
  bus_gone: TRANSPORT_WORDS.busGone,
  route_gone: TRANSPORT_WORDS.routeGone,
  has_routes: TRANSPORT_WORDS.hasRoutes,
  seats_taken: TRANSPORT_WORDS.seatsTaken,
  route_full: TRANSPORT_WORDS.routeFull,
  route_in_use: TRANSPORT_WORDS.routeInUse,
  route_ridden: TRANSPORT_WORDS.routeRidden,
  stop_in_use: TRANSPORT_WORDS.stopInUse,
  crew_begun: TRANSPORT_WORDS.crewBegun,
  crew_not_here: TRANSPORT_WORDS.crewNotHere,
  crew_elsewhere: TRANSPORT_WORDS.crewElsewhere,
  child: TRANSPORT_WORDS.badChild,
  not_on_route: TRANSPORT_WORDS.notOnRoute,
  child_stop: TRANSPORT_WORDS.badChildStop,
  no_seat: TRANSPORT_WORDS.noSeat,
  place_begun: TRANSPORT_WORDS.placeBegun,
  child_not_here: TRANSPORT_WORDS.childNotHere,
  stop_no_time: TRANSPORT_WORDS.stopNoTime,
  route_no_bus: TRANSPORT_WORDS.routeNoBus,
  no_place: TRANSPORT_WORDS.noPlace,
} as const;

export type TransportError = keyof typeof TRANSPORT_ERRORS;

/** The words for an error the address carries; null for none or one Rahat never sends. */
export function transportError(raw: unknown): string | null {
  return typeof raw === "string" && Object.hasOwn(TRANSPORT_ERRORS, raw) ? TRANSPORT_ERRORS[raw as TransportError] : null;
}
