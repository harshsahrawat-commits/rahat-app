/**
 * The words of Upload, where a school's present buses come in from its own
 * Excel sheet (docs/transport.md, "A school's sheet"), kept in one place so a
 * test can read every one of them. Buttons and labels are one or two words
 * (CLAUDE.md).
 */

import { clockInWords } from "@/lib/timetable/times";
import type { CrewJob, StopTimes, Trip } from "./form";
import { TRANSPORT_WORDS } from "./words";

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
/** "Driver, Marshal and Seats"; one alone as it is. */
const inWords = (parts: readonly string[], last: "and" | "or") => (parts.length > 1 ? `${parts.slice(0, -1).join(", ")} ${last} ${parts.at(-1)}` : (parts[0] ?? ""));
const JOURNEY: Record<Trip, string> = { to_school: "on the way to school", to_home: "on the way home" };

export const UPLOAD_WORDS = {
  title: "Upload sheet",
  intro:
    "Bring in the buses the school already runs from one Excel file: its buses with their drivers and marshals, its routes with their stops and times, and the children with the stop each one uses. Rahat adds what is new from today and never changes what is there. Each line it cannot place is shown to you, and nothing is guessed.",
  emptyHint: "Does the school keep its buses on a sheet? Upload it instead.",
  template: "Template",
  templateHint:
    "Three sheets to fill in: Buses, Stops, and Children with every child's name written already. A fourth lists your staff as Rahat writes them. Write times as 7:05 am and 2:35 pm.",
  templateName: "School buses.xlsx",
  file: "Excel file",
  check: "Check",
  checking: "Checking…",
  save: "Save",
  saving: "Saving…",

  sheets: { buses: "Buses", stops: "Stops", children: "Children" },
  staffSheet: "Staff",
  columns: {
    buses: { bus: "Bus", plate: "Number plate", seats: "Seats", driver: "Driver", marshal: "Marshal" },
    stops: { route: "Route", bus: "Bus", stop: "Stop", to_school: "Pick-up", to_home: "Drop" },
    children: { admissionNo: "Admission number", child: "Child", section: "Section", route: "Route", to_school: "Pick-up stop", to_home: "Drop stop" },
  },

  // What a check found, and what a save did.
  found: "Ready to save",
  /** What saving does beyond this page, said before it is done. */
  familiesNext: "Once you save, each child's family sees its bus, stop and times in Rahat, and reads of it under For your information.",
  saved: "Saved",
  nothingNew: "Nothing new to save.",
  counts: {
    buses: (n: number) => count(n, "bus", "buses"),
    crew: (n: number) => count(n, "driver or marshal", "drivers and marshals"),
    routes: (n: number) => count(n, "route", "routes"),
    stops: (n: number) => count(n, "stop", "stops"),
    children: (n: number) => count(n, "child", "children"),
  },
  already: (n: number) => `${count(n, "line is", "lines are")} in Rahat already and ${n === 1 ? "stays" : "stay"} as ${n === 1 ? "it is" : "they are"}.`,
  noBus: (n: number) => `${count(n, "child", "children")} on the sheet ${n === 1 ? "has" : "have"} no route written, so no bus.`,
  leftTitle: "Left out",
  leftBefore: "Rahat saves the rest without these. Put them right on the sheet and upload it again, now or later: what is saved already is not added twice.",
  leftOnly: "Rahat could place none of the new lines. Put them right on the sheet and check it again.",
  leftAfter: "These were not saved. Put them right on the sheet and upload it again, or enter them on the Transport pages: what is saved already is not added twice.",
  /** Where on the file: "Children, row 14", or the sheet alone for a whole route's children. */
  where: (sheet: "buses" | "stops" | "children", row: number | null): string => `${UPLOAD_WORDS.sheets[sheet]}${row === null ? "" : `, row ${row}`}`,

  // Why a line, or a part of it, is left out.
  why: {
    heading: (words: string, missing: readonly string[]) => `Rahat does not know the heading “${words}”, so nothing under it is read. This sheet has no heading ${inWords(missing, "or")}.`,
    missing: (column: string) => `${column} is empty.`,
    noName: (column: string, words: string) => `${column}: “${words}” is not a name. Write the one your school uses.`,
    tooLong: (column: string, max: number) => `${column} is longer than ${max} letters.`,
    seats: (words: string) => `“${words}” is not a number of seats from 1 to 100.`,
    differ: (row: number) => `Row ${row} says something else about the same one, so both are left out. Keep the right line.`,
    twice: (row: number) => `The same as row ${row}, which is taken.`,
    many: (words: string) => `Rahat has more than one name like “${words}”. Write it exactly as Rahat does.`,
    busDiffers: (bus: string, seats: number, plate: string | null) =>
      `Rahat has ${bus} already, with ${TRANSPORT_WORDS.seatsCount(seats)}${plate ? ` and the number plate ${plate}` : " and no number plate"}. Change it on its own page if the sheet is right.`,
    noOne: (job: CrewJob, words: string) =>
      `${TRANSPORT_WORDS.job[job]}: nobody who works here today is called “${words}”. The admin adds staff in School set-up.`,
    sameName: (job: CrewJob, words: string) => `${TRANSPORT_WORDS.job[job]}: more than one colleague is called “${words}”. Write the email instead.`,
    otherEmail: (job: CrewJob, words: string, name: string) => `${TRANSPORT_WORDS.job[job]}: the email in “${words}” is ${name}'s. Write the name and the email of one colleague.`,
    twoJobs: (job: CrewJob, words: string, row: number) =>
      `${TRANSPORT_WORDS.job[job]}: “${words}” is written for another job too, on row ${row}. A person has one job on one bus.`,
    maybeTwoJobs: (job: CrewJob, words: string, row: number) =>
      `${TRANSPORT_WORDS.job[job]}: row ${row} may give “${words}” another job. A person has one job on one bus, so put that row right first.`,
    jobPlanned: (job: CrewJob, bus: string) => `${TRANSPORT_WORDS.job[job]}: a change is planned on ${bus} for a later day. Look at it on the bus's own page.`,
    namedMeanwhile: (job: CrewJob) => `${TRANSPORT_WORDS.job[job]}: a colleague named someone on a page while the sheet was being saved. That stays as it is.`,
    jobTaken: (job: CrewJob, bus: string, name: string) => `${TRANSPORT_WORDS.job[job]}: ${bus} already has ${name}. Change it on the bus's own page.`,
    elsewhere: (job: CrewJob, name: string, bus: string) => `${TRANSPORT_WORDS.job[job]}: ${name} already has a job on ${bus}.`,
    noBusNamed: (route: string) => `No bus is written for the route ${route}.`,
    twoBuses: (route: string) => `The sheet names more than one bus for the route ${route}.`,
    unknownBus: (words: string) => `No bus “${words}” is in Rahat, nor on a line of the sheet Buses that Rahat could take.`,
    routeDiffers: (route: string, bus: string | null) =>
      `Rahat has the route ${route} already, ${bus ? `run by ${bus}` : "with no bus today"}. Change it on the route's own page if the sheet is right.`,
    routePlanned: (route: string) => `Rahat has another bus, or none, planned for the route ${route} on a later day. Look at it on the route's own page.`,
    time: (column: string, words: string) => `${column}: “${words}” is not a time. Write it as 7:05 am.`,
    amOrPm: (column: string, words: string) => `${column}: is “${words}” in the morning or the afternoon? Write it as 2:35 pm or 14:35.`,
    noTime: "Pick-up and Drop are both empty.",
    dropFirst: "The drop is not later than the pick-up. Write am or pm beside both.",
    stopDiffers: (stop: string, times: StopTimes) =>
      `Rahat has the stop ${stop} already, with ${(["to_school", "to_home"] as const)
        .flatMap((trip) => (times[trip] ? [`${TRANSPORT_WORDS.time[trip].toLowerCase()} at ${clockInWords(times[trip])}`] : []))
        .join(" and ") || "no time today"}. Change it on the route's own page if the sheet is right.`,
    stopPlanned: (stop: string) => `Rahat has another time planned for the stop ${stop} on a later day. Look at it on the route's own page.`,
    noNumber: "Write the admission number, or the child's name and Section.",
    noChildNumber: (words: string) => `No child in a Section today has the admission number ${words}.`,
    longNumber: (words: string) => `The admission number ${words} is too long for Excel to keep as a number, so its last digits are lost. Write it as text, or write the child's name and Section instead.`,
    noChildName: (words: string, section: string) => `No child called “${words}” is in ${section} today.`,
    twoChildren: (words: string, section: string) => `More than one “${words}” is in ${section}. Write the admission number.`,
    otherChild: (number: string, name: string, section: string) => `The admission number ${number} is ${name}'s (${section}) in Rahat.`,
    unknownRoute: (words: string) => `No route “${words}” is in Rahat, nor on a line of the sheet Stops that Rahat could take.`,
    noStop: "Pick-up stop and Drop stop are both empty.",
    unknownStop: (words: string, route: string) => `No stop “${words}” is on the route ${route}, nor on a line of the sheet Stops that Rahat could take.`,
    stopNotUsed: (stop: string, trip: Trip) => `The bus does not stop at ${stop} ${JOURNEY[trip]}.`,
    childTwice: (row: number) => `This child is on row ${row} too, for the same journey. Keep one line.`,
    childMaybe: (row: number) => `Row ${row} may be about this child too, for the same journey, and says something else. Put that row right first.`,
    ridesAlready: (trip: Trip, stop: string) => `The child already has the stop ${stop} ${JOURNEY[trip]}. Change it on the child's own page if the sheet is right.`,
    ridesPlanned: (trip: Trip) => `Rahat has a change planned for the child's stop ${JOURNEY[trip]} on a later day. Look at it on the child's own page.`,
    placedMeanwhile: "A colleague gave the child a stop on a page while the sheet was being saved. That stays as it is.",
    routeNoBus: (route: string) => `No bus runs the route ${route} on some days to come, so none of its children were put on it. Give it a bus first.`,
    tooMany: (route: string, trip: Trip, children: number, bus: string, seats: number, riding: boolean) =>
      `${count(children, "child", "children")} on the route ${route} ${JOURNEY[trip]}, and ${bus} has ${riding ? `${seats <= 0 ? "no seat" : count(seats, "seat", "seats")} left` : count(seats, "seat", "seats")}. Rahat does not choose who stays off, so none of the sheet's children on this route is put on it.`,
  },

  errors: {
    noFile: "Choose a file first.",
    notASheet: "Choose an Excel (.xlsx) file.",
    tooBig: "This file is larger than 2 MB. Keep only the sheets Buses, Stops and Children in it.",
    fileChanged: "This file changed after you chose it. Choose it again, then check it.",
    unreadable: "Rahat could not read this file. Save it again as an Excel (.xlsx) file and try once more.",
    noSheets: "The file has no sheet called Buses, Stops or Children. Start from the template.",
    noHeadings: (sheet: string, needed: readonly string[]) => `The sheet ${sheet} needs the headings ${needed.join(" and ")} in its first rows. Start from the template.`,
    empty: "There is nothing under the headings.",
    tooMany: (sheet: string) => `The sheet ${sheet} has more than 10,000 lines.`,
    /** A save that stopped on the way: what is saved stays, and the next upload goes on from there. */
    stopped: (why: string, done: string) => `${why} ${done ? `Saved before it stopped: ${done}.` : "Nothing was saved."} Upload the sheet again to go on from there.`,
  },
} as const;

/** What an upload adds, or added, by kind. */
export type UploadCounts = Record<keyof typeof UPLOAD_WORDS.counts, number>;

/** "2 buses, 1 route and 40 children", without what there is none of; empty for nothing at all. */
export function countsInWords(counts: UploadCounts): string {
  const parts = (["buses", "crew", "routes", "stops", "children"] as const).flatMap((kind) => (counts[kind] > 0 ? [UPLOAD_WORDS.counts[kind](counts[kind])] : []));
  return inWords(parts, "and");
}
