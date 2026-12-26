/**
 * A school's present buses read from its own Excel sheet (docs/transport.md,
 * "A school's sheet"), so a school that joins does not type forty routes: the
 * sheets Buses, Stops and Children, each line matched to what Rahat holds. It
 * only ever adds. A line that is there already is passed over, so the same
 * file can be put right and uploaded again, and one that says something else
 * than Rahat is listed with why, never written over.
 *
 * Nothing is guessed (check 19, 22 December 2026): two colleagues of one name,
 * a time that could be the morning or the afternoon, a child on two stops, an
 * admission number beside another child's name or Section, a name beside another
 * colleague's email, a route on another bus than Rahat has, a bus with more
 * children than seats are all left out and listed for Mr Khan (Transport
 * in-charge). Two lines about one bus, stop, person or child that do not agree
 * are both left out, also when one of them has a mistake: the right one of the
 * two may be the one Rahat could not read.
 *
 * Pure: app/actions/upload-buses.ts reads the file and what the school holds,
 * and saves what this returns through the same functions as the pages. The
 * database still decides every rule, seats above all.
 */

import { normalizeAdmissionNo } from "@/lib/admission-no";
import { classNumeral } from "@/lib/school/usual-classes";
import { nameKey, sectionKey } from "@/lib/timetable/upload";
import { BUS_NAME_MAX, CREW_JOBS, PLACE_NAME_MAX, PLATE_MAX, TRIPS, type CrewJob, type StopTimes, type Trip, nameFrom, plateFrom, seatsFrom } from "./form";
import { seatsLeft, stopsOf, type Place, type RouteWithStops } from "./riders";
import { UPLOAD_WORDS } from "./upload-words";
import type { CrewTurn } from "./view";

/** The largest file taken: a server action's body stops at 3 MB (next.config.ts). */
export const UPLOAD_MAX_BYTES = 2 * 1024 * 1024;
/** The template lists every child of the school, on a bus or not: more lines than any school has children. */
export const UPLOAD_MAX_LINES = 10_000;
/** Enough columns for ours and the school's own notes beside them. */
export const UPLOAD_MAX_COLUMNS = 40;

export const SHEETS = ["buses", "stops", "children"] as const;
export type SheetName = (typeof SHEETS)[number];
/** The file's sheets by name, each as rows of words; a sheet the file has not is left out. */
export type Sheets = Partial<Record<SheetName, readonly (readonly string[])[]>>;

/** What the school holds today, as the matching needs it. */
export type Here = {
  buses: readonly { id: string; name: string; numberPlate: string | null; seats: number }[];
  /** The drivers' and marshals' turns that run today or are still to begin. */
  turns: readonly CrewTurn[];
  /** Who works at the school today, but the admin's account. */
  staff: readonly { id: string; name: string; email: string | null }[];
  routes: readonly RouteWithStops[];
  /** Every child's place at those routes' stops, today or on a day to come. */
  places: readonly Place[];
  /** The children in a Section today. */
  children: readonly { id: string; name: string; admissionNo: string | null; section: string }[];
};

/**
 * What the sheet adds. A `ref` names a bus, a route or a stop: its id when
 * Rahat has it, or a mark of this file's own for one that is still to be made.
 */
export type BusUpload = {
  buses: { row: number; ref: string; name: string; plate: string | null; seats: number }[];
  crew: { row: number; bus: string; job: CrewJob; staffId: string }[];
  routes: { row: number; ref: string; name: string; bus: string }[];
  stops: { row: number; ref: string; route: string; name: string; times: StopTimes }[];
  children: { row: number; student: string; places: { stop: string; trips: Trip[] }[] }[];
  /** How many lines are in Rahat already, just as they stand. */
  already: number;
  /** How many children the sheet gives no route, on this line or another, and who have no place in Rahat. */
  noBus: number;
  /** What Rahat could not place, with its line; null for a whole route's children. */
  left: Left[];
};
export type Left = { sheet: SheetName; row: number | null; words: string };
export type SheetReading = { ok: true; upload: BusUpload } | { ok: false; error: string };

// ─── the headings and the lines under them ──────────────────────────────────

/** The words a heading may have, beside the template's own, as nameKey() writes them. */
const HEADINGS: { [S in SheetName]: Record<keyof (typeof UPLOAD_WORDS.columns)[S], readonly string[]> } = {
  buses: {
    bus: ["bus", "busno", "busnumber", "busname"],
    plate: ["numberplate", "registrationno", "registrationnumber", "regno", "vehicleno", "vehiclenumber"],
    seats: ["seats", "seatingcapacity", "capacity"],
    driver: ["driver", "drivername", "driversname"],
    marshal: ["marshal", "marshalname", "marshalsname", "conductor", "conductorname", "attendant", "busattendant"],
  },
  stops: {
    route: ["route", "routename", "routeno", "routenumber"],
    bus: ["bus", "busno", "busnumber", "busname"],
    stop: ["stop", "stopname", "busstop"],
    to_school: ["pickup", "pickuptime"],
    to_home: ["drop", "droptime"],
  },
  children: {
    admissionNo: ["admissionnumber", "admissionno", "admno", "admnumber"],
    child: ["child", "childname", "childsname", "student", "studentname", "studentsname", "name"],
    section: ["section", "classandsection", "classsection"],
    route: ["route", "routename", "routeno", "routenumber"],
    to_school: ["pickupstop", "pickuppoint"],
    to_home: ["dropstop", "droppoint"],
  },
};
/** The headings a sheet is known by. */
const NEEDED: { [S in SheetName]: readonly (keyof (typeof UPLOAD_WORDS.columns)[S])[] } = {
  buses: ["bus", "seats"],
  stops: ["route", "stop"],
  children: ["route"],
};

type Line<C extends string> = { row: number } & Record<C, string>;

/**
 * The filled lines under a sheet's headings, which stand in its first ten
 * rows; a sheet with nothing in it has none. `unread` is each heading Rahat
 * does not know while it misses one of its own columns, which that heading may
 * well be ("Driver & phone"): dropped in silence, a school's drivers would
 * look as if they were never written.
 */
function linesOf<S extends SheetName>(sheet: S, rows: readonly (readonly string[])[]): { lines: Line<keyof (typeof HEADINGS)[S] & string>[]; unread: Left[] } | { error: string } {
  type Column = keyof (typeof HEADINGS)[S] & string;
  const known = HEADINGS[sheet] as Record<Column, readonly string[]>;
  const needed = NEEDED[sheet] as readonly Column[];
  const filled = (row: readonly string[]) => row.some((c) => c.trim() !== "");
  const labels = UPLOAD_WORDS.columns[sheet] as Record<Column, string>;
  if (!rows.some(filled)) return { lines: [], unread: [] };
  for (let at = 0; at < Math.min(rows.length, 10); at++) {
    const keys = rows[at]!.map((cell) => nameKey(cell).replace(/[()'’:]/g, ""));
    const columns = Object.fromEntries(Object.entries<readonly string[]>(known).map(([c, words]) => [c, keys.findIndex((k) => words.includes(k))])) as Record<Column, number>;
    if (needed.some((c) => columns[c] < 0)) continue;
    const lines = rows.slice(at + 1).flatMap((row, i) =>
      // Excel counts rows from 1.
      filled(row) ? [{ row: at + 2 + i, ...Object.fromEntries(Object.entries<number>(columns).map(([c, n]) => [c, (row[n] ?? "").trim()])) } as Line<Column>] : [],
    );
    if (lines.length > UPLOAD_MAX_LINES) return { error: UPLOAD_WORDS.errors.tooMany(UPLOAD_WORDS.sheets[sheet]) };
    const missing = (Object.keys(known) as Column[]).filter((c) => columns[c] < 0).map((c) => labels[c]);
    const ours = Object.values<readonly string[]>(known).flat();
    const unread = rows[at]!.flatMap((cell, c): Left[] =>
      missing.length && cell.trim() !== "" && !ours.includes(keys[c]!) && rows.slice(at + 1).some((row) => (row[c] ?? "").trim() !== "")
        ? [{ sheet, row: at + 1, words: UPLOAD_WORDS.why.heading(cell.trim(), missing) }]
        : [],
    );
    return { lines, unread };
  }
  return { error: UPLOAD_WORDS.errors.noHeadings(UPLOAD_WORDS.sheets[sheet], needed.map((c) => labels[c])) };
}

// ─── a time as people write it ──────────────────────────────────────────────

/**
 * No school bus is out before five in the morning, and none brings children
 * home before ten, so an earlier time with no am or pm was meant for the
 * afternoon, or is a mistake.
 */
const FIRST_HOUR: Record<Trip, number> = { to_school: 5, to_home: 10 };

/**
 * A time from a cell, "07:05": as typed ("7:05 am", "7.05", "14:35"), or as
 * Excel keeps one (a moment of 30 December 1899, or a part of a day).
 * "amOrPm" when "2:35" could be either on that journey, "none" when it is no
 * time.
 */
export function sheetTime(words: string, trip: Trip): { time: string } | "amOrPm" | "none" {
  let said = words.trim().toLowerCase();
  if (/^0?\.\d{3,}$/.test(said)) {
    const minutes = Math.round(Number(said) * 24 * 60);
    said = `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`;
  }
  const m = /^(?:\d{2}\/\d{2}\/\d{4} )?(\d{1,2})(?:[:.](\d{2})(?::\d{2})?)?\s*([ap])?\.?(m)?\.?$/.exec(said);
  if (!m) return "none";
  const half = m[3] && m[4] ? m[3] : null;
  // "7" alone, or half of "am", is no time.
  if (Boolean(m[3]) !== Boolean(m[4]) || (m[2] === undefined && !half)) return "none";
  let hour = Number(m[1]);
  const minute = Number(m[2] ?? "0");
  if (minute > 59 || hour > 23 || (half && (hour < 1 || hour > 12))) return "none";
  if (half) hour = (hour % 12) + (half === "p" ? 12 : 0);
  else if (hour < FIRST_HOUR[trip]) return "amOrPm";
  return { time: `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}` };
}

/** A number too long for Excel, which holds 15 digits of it: "2.02600000104212E+15", as Excel shows one (numberInFull()). */
const TOO_LONG = /^\d(\.\d+)?E\+\d+$/i;

/**
 * A number from a cell in full, since an admission number can be a number with
 * more digits than a document's page shows (cellWords() keeps twelve): Excel
 * holds fifteen, and what is longer is written as Excel shows it, so that it
 * is listed and matched to nobody. Null for anything but a whole number.
 */
export function numberInFull(value: number): string | null {
  const kept = Number(value.toPrecision(15));
  if (!Number.isInteger(kept)) return null;
  return Math.abs(kept) < 1e15 ? String(kept) : kept.toExponential().replace("e", "E");
}

// ─── matching names ─────────────────────────────────────────────────────────

/** The name of a bus, a route or a stop as it is matched: nameKey(), but a mark between two digits counts, so "Gali 2/1" is not "Gali 21". */
const placeKey = (words: string): string => nameKey(words.normalize("NFKC").replace(/(\d)[\s.\-–—_/]+(?=\d)/g, "$1|"));

/** The one item of this name, however its spaces, dots and capitals are written; "many" when two could be meant and neither is written exactly so. */
function named<T extends { name: string }>(items: readonly T[], words: string): T | "many" | null {
  const alike = items.filter((i) => placeKey(i.name) === placeKey(words));
  if (alike.length < 2) return alike[0] ?? null;
  const exact = alike.filter((i) => i.name.toLowerCase() === words.toLowerCase());
  return exact.length === 1 ? exact[0]! : "many";
}

/** Why a cell cannot name a bus, a route or a stop; null when it can. One with no letter or number ("-") names nothing, and two such lines could not be told apart. */
function nameWrong(column: string, words: string, max: number): string | null {
  const { why } = UPLOAD_WORDS;
  if (words === "") return why.missing(column);
  if (!/[\p{L}\p{N}]/u.test(words)) return why.noName(column, words);
  return nameFrom(words, max) ? null : why.tooLong(column, max);
}

/** The words of a person's name, as they are matched. */
const wordsOf = (name: string): string[] => name.split(/[\s.]+/).map(nameKey).filter(Boolean);

/**
 * Whether two ways of writing a name can be one person: the same first name,
 * and every other word of the shorter one found in the longer, in its order,
 * an initial standing for its word. "Diya S. Nair" can be Diya Nair; Mohd Arif
 * is never Mohd Kaif.
 */
function canBeOnePerson(a: string, b: string): boolean {
  const [short, long] = [wordsOf(a), wordsOf(b)].sort((x, y) => x.length - y.length) as [string[], string[]];
  if (nameKey(a) === nameKey(b)) return true;
  if (short[0] === undefined || short[0] !== long[0]) return false;
  const agree = (x: string, y: string) => x === y || (Math.min(x.length, y.length) === 1 && x[0] === y[0]);
  let at = 1;
  return short.slice(1).every((word) => {
    while (at < long.length && !agree(word, long[at]!)) at += 1;
    return at++ < long.length;
  });
}

const ROMAN = new Map(Array.from({ length: 12 }, (_, i) => [classNumeral(i + 1, "roman").toLowerCase(), String(i + 1)]));
/** A Section as it is matched, whichever numerals the school writes: "VI-B", "Class 6 B" and "6-B" are one. */
function sectionOf(words: string): string {
  return sectionKey(words).replace(/^[ivx]+/, (glued) => {
    const numeral = /^\s*(?:(?:class|grade|std\.?|standard)\s+)?([ivx]+)[\s.\-–—_/]/i.exec(words)?.[1]?.toLowerCase();
    return numeral && ROMAN.has(numeral) ? ROMAN.get(numeral)! + glued.slice(numeral.length) : glued;
  });
}

/** Everyone a written name can be (canBeOnePerson()). Looked up by the first name, since a sheet can have thousands of lines and a school thousands of children. */
function whoCanBe<P extends { name: string }>(people: readonly P[]): (words: string) => P[] {
  const whole = gather(people, (p) => nameKey(p.name));
  const byFirst = gather(people, (p) => wordsOf(p.name)[0] ?? "");
  return (words) => {
    const [first] = wordsOf(words);
    if (first === undefined) return [];
    return [...new Set([...(whole.get(nameKey(words)) ?? []), ...(byFirst.get(first) ?? []).filter((p) => canBeOnePerson(words, p.name))])];
  };
}

function gather<T>(items: readonly T[], key: (item: T) => string): Map<string, T[]> {
  const by = new Map<string, T[]>();
  for (const item of items) {
    const same = by.get(key(item));
    if (same) same.push(item);
    else by.set(key(item), [item]);
  }
  return by;
}

/**
 * Of lines about one thing: the first when they all say the same, none when
 * they differ. The rest are told why. A line with a mistake (`wrong`) stands
 * among them, since what it was meant to say differs from the others for all
 * Rahat knows.
 */
function onlyOne<L extends { row: number; wrong: string | null }>(lines: readonly L[], key: (line: L) => string, says: (line: L) => string, leave: (row: number, words: string) => void): L[] {
  return [...gather(lines, key).values()].flatMap((same) => {
    const faulty = same.filter((l) => l.wrong !== null);
    for (const l of faulty) leave(l.row, l.wrong!);
    const [first, ...rest] = same.filter((l) => l.wrong === null);
    if (first === undefined) return [];
    if (faulty.length === 0 && rest.every((l) => says(l) === says(first))) {
      for (const l of rest) leave(l.row, UPLOAD_WORDS.why.twice(first.row));
      return [first];
    }
    for (const l of [first, ...rest]) leave(l.row, UPLOAD_WORDS.why.differ((faulty[0] ?? rest.find((o) => says(o) !== says(l)) ?? first).row));
    return [];
  });
}

// ─── the whole file ─────────────────────────────────────────────────────────

/** Reads the file's sheets against what the school holds on `today`: what is new, and every line that could not be placed. */
export function readBusSheet(sheets: Sheets, here: Here, today: string): SheetReading {
  const { why, columns, errors } = UPLOAD_WORDS;
  if (!SHEETS.some((s) => sheets[s])) return { ok: false, error: errors.noSheets };
  const busSheet = linesOf("buses", sheets.buses ?? []);
  if ("error" in busSheet) return { ok: false, error: busSheet.error };
  const stopSheet = linesOf("stops", sheets.stops ?? []);
  if ("error" in stopSheet) return { ok: false, error: stopSheet.error };
  const childSheet = linesOf("children", sheets.children ?? []);
  if ("error" in childSheet) return { ok: false, error: childSheet.error };
  if (busSheet.lines.length + stopSheet.lines.length + childSheet.lines.length === 0) return { ok: false, error: errors.empty };

  const got: BusUpload = { buses: [], crew: [], routes: [], stops: [], children: [], already: 0, noBus: 0, left: [...busSheet.unread, ...stopSheet.unread, ...childSheet.unread] };
  /** The lines something came of: new, or listed. The others are in Rahat already. */
  const touched = new Set<string>();
  const touch = (sheet: SheetName, row: number) => touched.add(`${sheet} ${row}`);
  const leaveOn = (sheet: SheetName) => (row: number, words: string) => {
    touch(sheet, row);
    got.left.push({ sheet, row, words });
  };

  // ── the buses, and who drives them ──
  const leaveBus = leaveOn("buses");
  type BusLine = (typeof busSheet.lines)[number] & { plateRead: string | null; seatsRead: number | null; wrong: string | null };
  /** The bus a line is about; a line that names none is about one of its own. */
  const busOf = (l: { row: number; bus: string }) => placeKey(l.bus) || `row ${l.row}`;
  const busLines = busSheet.lines.map((l): BusLine => {
    const plate = plateFrom(l.plate);
    const seats = seatsFrom(l.seats);
    const wrong =
      nameWrong(columns.buses.bus, l.bus, BUS_NAME_MAX) ??
      (plate === undefined ? why.tooLong(columns.buses.plate, PLATE_MAX)
      : l.seats !== "" && seats === null ? why.seats(l.seats)
      : null);
    return { ...l, plateRead: plate ?? null, seatsRead: seats, wrong };
  });
  const saysOfBus = (l: BusLine) => [l.plateRead ?? "", l.seatsRead ?? "", nameKey(l.driver), nameKey(l.marshal)].join("|");

  const byEmail = gather(here.staff.filter((p) => p.email !== null), (p) => p.email!.trim().toLowerCase());
  const byStaffName = gather(here.staff, (p) => nameKey(p.name));
  const staffLike = whoCanBe(here.staff);
  /** Whom a Driver or Marshal cell names, or why nobody; `may` is everyone it can mean, by the email in it or by the name, however that is written. */
  const personOf = (words: string, job: CrewJob): { id: string } | { wrong: string; may: string[] } => {
    // "Kavita Devi (kavita@school.test)", as the template's list writes her.
    const both = /^(.*?)\s*\(([^()]+@[^()]+)\)$/.exec(words);
    const name = both ? both[1]! : words;
    const mailed = byEmail.get((both ? both[2]! : words).trim().toLowerCase()) ?? [];
    const called = byStaffName.get(nameKey(name)) ?? [];
    const may = [...new Set([...mailed, ...staffLike(name)].map((p) => p.id))];
    const people = both || mailed.length ? mailed : called;
    if (people.length !== 1) return { wrong: people.length ? why.sameName(job, words) : why.noOne(job, words), may };
    const person = people[0]!;
    if (both && name !== "" && !canBeOnePerson(name, person.name)) return { wrong: why.otherEmail(job, words, person.name), may };
    return { id: person.id };
  };
  /** Every job written on the sheet, on the lines left out too, by row and by whom it can mean: a person on two of them gets neither. */
  const jobs = busSheet.lines.flatMap((l) => CREW_JOBS.flatMap((job) => (l[job] === "" ? [] : [{ row: l.row, bus: busOf(l), job, words: l[job], person: personOf(l[job], job) }])));
  const jobsOn = gather(jobs, (j) => String(j.row));
  const jobsOf = gather(jobs.flatMap((j) => ("id" in j.person ? [j.person.id] : j.person.may).map((id) => ({ ...j, id }))), (j) => j.id);

  const crewAsked: { row: number; bus: string; busName: string; job: CrewJob; words: string; staffId: string; twin: (typeof jobs)[number] | undefined }[] = [];
  for (const l of onlyOne(busLines, busOf, saysOfBus, leaveBus)) {
    const there = named(here.buses, l.bus);
    if (there === "many") {
      leaveBus(l.row, why.many(l.bus));
      continue;
    }
    const bus = there ? { ref: there.id, name: there.name } : { ref: `bus ${placeKey(l.bus)}`, name: nameFrom(l.bus, BUS_NAME_MAX)! };
    if (there) {
      const plateKey = (plate: string | null) => nameKey(plate ?? "");
      if ((l.seatsRead !== null && l.seatsRead !== there.seats) || (l.plateRead !== null && plateKey(l.plateRead) !== plateKey(there.numberPlate))) {
        leaveBus(l.row, why.busDiffers(there.name, there.seats, there.numberPlate));
      }
    } else if (l.seatsRead === null) {
      leaveBus(l.row, why.missing(columns.buses.seats));
      continue;
    } else {
      touch("buses", l.row);
      got.buses.push({ row: l.row, ...bus, plate: l.plateRead, seats: l.seatsRead });
    }
    for (const { job, words, person } of jobsOn.get(String(l.row)) ?? []) {
      if ("wrong" in person) {
        leaveBus(l.row, person.wrong);
        continue;
      }
      const others = jobsOf.get(person.id)!.filter((o) => o.bus !== busOf(l) || o.job !== job);
      crewAsked.push({ row: l.row, bus: bus.ref, busName: bus.name, job, words, staffId: person.id, twin: others.find((o) => "id" in o.person) ?? others[0] });
    }
  }
  const staffName = (id: string) => here.staff.find((p) => p.id === id)?.name ?? "";
  const hereBusName = (id: string | null) => here.buses.find((b) => b.id === id)?.name ?? null;
  for (const asked of crewAsked) {
    const { twin } = asked;
    const hasJob = here.turns.filter((t) => t.busId === asked.bus && t.job === asked.job);
    const hisOwn = here.turns.filter((t) => t.staffId === asked.staffId);
    const now = hasJob.find((t) => t.from <= today);
    if (twin) leaveBus(asked.row, "id" in twin.person ? why.twoJobs(asked.job, asked.words, twin.row) : why.maybeTwoJobs(asked.job, asked.words, twin.row));
    else if (now && now.staffId !== asked.staffId) leaveBus(asked.row, why.jobTaken(asked.job, asked.busName, staffName(now.staffId) || "someone"));
    // Nobody today and someone later, or the right one today and not for good: what is planned stays.
    else if (hasJob.length) {
      if (!now || hasJob.some((t) => t.to !== null)) leaveBus(asked.row, why.jobPlanned(asked.job, asked.busName));
    }
    else if (hisOwn.length) leaveBus(asked.row, why.elsewhere(asked.job, staffName(asked.staffId), hereBusName(hisOwn[0]!.busId) ?? "another bus"));
    else {
      touch("buses", asked.row);
      got.crew.push({ row: asked.row, bus: asked.bus, job: asked.job, staffId: asked.staffId });
    }
  }
  /** The bus a line of the Stops sheet names: one of the file's own, or one in Rahat. */
  const busNamed = (words: string) => {
    const mine = got.buses.find((b) => placeKey(b.name) === placeKey(words));
    if (mine) return { ref: mine.ref, name: mine.name, seats: mine.seats };
    const there = named(here.buses, words);
    return there && there !== "many" ? { ref: there.id, name: there.name, seats: there.seats } : null;
  };

  // ── the routes, their stops and times ──
  const leaveStop = leaveOn("stops");
  const timesOf = (l: (typeof stopSheet.lines)[number]): { times: StopTimes } | { wrong: string } => {
    const times: StopTimes = { to_school: null, to_home: null };
    for (const trip of TRIPS) {
      if (l[trip] === "") continue;
      const read = sheetTime(l[trip], trip);
      if (read === "none") return { wrong: why.time(columns.stops[trip], l[trip]) };
      if (read === "amOrPm") return { wrong: why.amOrPm(columns.stops[trip], l[trip]) };
      times[trip] = read.time;
    }
    if (times.to_school === null && times.to_home === null) return { wrong: why.noTime };
    if (times.to_school !== null && times.to_home !== null && times.to_home <= times.to_school) return { wrong: why.dropFirst };
    return { times };
  };
  const routeLines = stopSheet.lines.filter((l) => {
    const wrong = nameWrong(columns.stops.route, l.route, PLACE_NAME_MAX);
    if (wrong) leaveStop(l.row, wrong);
    return !wrong;
  });
  /** The routes new with this file: the bus of each, for its seats. */
  const newRoutes: { ref: string; name: string; bus: { name: string; seats: number } }[] = [];
  /** The routes Rahat has that the sheet gives another bus, with what is said of them: a child put on one would ride a bus the sheet does not mean. */
  const disputed = new Map<string, string>();
  for (const lines of gather(routeLines, (l) => placeKey(l.route)).values()) {
    const words = lines[0]!.route;
    const leaveAll = (reason: string) => lines.forEach((l) => leaveStop(l.row, reason));
    const there = named(here.routes.map((r) => ({ name: r.route.name, ...r })), words);
    if (there === "many") {
      leaveAll(why.many(words));
      continue;
    }
    const busWords = [...new Map(lines.filter((l) => l.bus !== "").map((l) => [placeKey(l.bus), l.bus])).values()];
    const dispute = (reason: string) => {
      leaveAll(reason);
      if (there) disputed.set(there.route.id, reason);
    };
    if (busWords.length > 1) {
      dispute(why.twoBuses(words));
      continue;
    }
    const bus = busWords[0] === undefined ? null : busNamed(busWords[0]);
    if (!there && !bus) {
      leaveAll(busWords[0] === undefined ? why.noBusNamed(words) : why.unknownBus(busWords[0]));
      continue;
    }
    if (there && busWords[0] !== undefined) {
      if (bus?.ref !== there.route.bus.now.value) {
        dispute(why.routeDiffers(there.name, hereBusName(there.route.bus.now.value)));
        continue;
      }
      if (there.route.bus.next.length) leaveStop(lines.find((l) => l.bus !== "")!.row, why.routePlanned(there.name));
    }
    const route = there ? { ref: there.route.id, name: there.name } : { ref: `route ${placeKey(words)}`, name: nameFrom(words, PLACE_NAME_MAX)! };
    const timed = lines.map((l) => {
      const read = timesOf(l);
      const wrong = nameWrong(columns.stops.stop, l.stop, PLACE_NAME_MAX) ?? ("wrong" in read ? read.wrong : null);
      return { row: l.row, stop: l.stop, times: "times" in read ? read.times : { to_school: null, to_home: null }, wrong };
    });
    const stops = onlyOne(timed, (l) => placeKey(l.stop) || `row ${l.row}`, (l) => `${l.times.to_school}|${l.times.to_home}`, leaveStop).flatMap((l) => {
      const mine = there ? named(there.stops, l.stop) : null;
      if (mine === "many") {
        leaveStop(l.row, why.many(l.stop));
        return [];
      }
      if (mine) {
        const now: StopTimes = { to_school: mine.times.to_school.now.value, to_home: mine.times.to_home.now.value };
        if (TRIPS.some((trip) => now[trip] !== l.times[trip])) leaveStop(l.row, why.stopDiffers(mine.name, now));
        else if (TRIPS.some((trip) => mine.times[trip].next.length > 0)) leaveStop(l.row, why.stopPlanned(mine.name));
        return [];
      }
      return [{ row: l.row, ref: `stop ${placeKey(l.stop)} of ${route.ref}`, route: route.ref, name: nameFrom(l.stop, PLACE_NAME_MAX)!, times: l.times }];
    });
    for (const s of stops) touch("stops", s.row);
    got.stops.push(...stops);
    // A route none of whose stops could be taken is not made.
    if (!there && bus && stops.length) {
      got.routes.push({ row: stops[0]!.row, ...route, bus: bus.ref });
      newRoutes.push({ ...route, bus });
    }
  }

  // ── the children, each with the stop they board and get off at ──
  const leaveChild = leaveOn("children");
  const byNumber = new Map(here.children.flatMap((c) => (c.admissionNo ? [[normalizeAdmissionNo(c.admissionNo), c] as const] : [])));
  const nameAndSection = (c: { name: string; section: string }) => `${nameKey(c.name)}|${sectionOf(c.section)}`;
  const byName = gather(here.children, nameAndSection);
  const childLike = whoCanBe(here.children);
  const sections = new Set(here.children.map((c) => sectionOf(c.section)));
  const childOf = (l: (typeof childSheet.lines)[number]): { id: string } | { wrong: string } => {
    if (l.admissionNo !== "") {
      // As the database tells two numbers apart: "12/3" and "1/23" are two children.
      const child = byNumber.get(normalizeAdmissionNo(l.admissionNo));
      if (!child) return { wrong: TOO_LONG.test(l.admissionNo) ? why.longNumber(l.admissionNo) : why.noChildNumber(l.admissionNo) };
      const same = (l.child === "" || canBeOnePerson(l.child, child.name)) && (l.section === "" || sectionOf(l.section) === sectionOf(child.section));
      return same ? child : { wrong: why.otherChild(l.admissionNo, child.name, child.section) };
    }
    if (l.child === "" || l.section === "") return { wrong: why.noNumber };
    const alike = byName.get(nameAndSection({ name: l.child, section: l.section })) ?? [];
    if (alike.length === 1) return alike[0]!;
    return { wrong: alike.length ? why.twoChildren(l.child, l.section) : why.noChildName(l.child, l.section) };
  };
  /**
   * Everyone a line whose child is not certain can be about: the child of its
   * number, and every child of its name, however it is written ("Diya S. Nair",
   * "Diya"), in the Section written beside it when Rahat has that one. The very
   * same name counts in any Section, since the Section may be the mistake.
   */
  const childrenLike = (l: (typeof childSheet.lines)[number]): string[] => {
    const numbered = l.admissionNo === "" ? undefined : byNumber.get(normalizeAdmissionNo(l.admissionNo));
    const section = sectionOf(l.section);
    const called = childLike(l.child).filter((c) => !sections.has(section) || sectionOf(c.section) === section || nameKey(c.name) === nameKey(l.child));
    return [...new Set([...(numbered ? [numbered] : []), ...called].map((c) => c.id))];
  };
  /** The stop a line names on its route, when the bus stops there on that journey on every day to come. */
  const stopOn = (route: { ref: string; name: string }, words: string, trip: Trip): { ref: string } | { wrong: string } => {
    const mine = got.stops.find((s) => s.route === route.ref && placeKey(s.name) === placeKey(words));
    if (mine) return mine.times[trip] !== null ? mine : { wrong: why.stopNotUsed(mine.name, trip) };
    const there = named(here.routes.find((r) => r.route.id === route.ref)?.stops ?? [], words);
    if (there === "many") return { wrong: why.many(words) };
    if (!there) return { wrong: why.unknownStop(words, route.name) };
    return [there.times[trip].now, ...there.times[trip].next].every((s) => s.value !== null) ? { ref: there.id } : { wrong: why.stopNotUsed(there.name, trip) };
  };

  const routeOf = (l: (typeof childSheet.lines)[number]): { ref: string; name: string } | { wrong: string } => {
    if (l.route === "") return { wrong: why.missing(columns.children.route) };
    const fresh = got.routes.find((r) => placeKey(r.name) === placeKey(l.route));
    const there = fresh ? null : named(here.routes.map((r) => r.route), l.route);
    if (there === "many") return { wrong: why.many(l.route) };
    const route = fresh ?? (there ? { ref: there.id, name: there.name } : null);
    if (!route) return { wrong: why.unknownRoute(l.route) };
    const dispute = disputed.get(route.ref);
    return dispute ? { wrong: dispute } : route;
  };

  /** A child's line as read: `who` is the child, or everyone it can be about when that is not certain; a stop Rahat could not read is null. */
  type ChildLine = { row: number; wrong: string | null; certain: boolean; who: string[]; route: string; stops: { trip: Trip; stop: string | null }[] };
  const noRoute = (l: (typeof childSheet.lines)[number]) => l.route === "" && l.to_school === "" && l.to_home === "";
  const childLines = childSheet.lines.filter((l) => !noRoute(l)).map((l): ChildLine => {
    const child = childOf(l);
    const route = routeOf(l);
    const asked = TRIPS.filter((trip) => l[trip] !== "");
    const read = asked.map((trip) => ({ trip, ...("wrong" in route ? route : stopOn(route, l[trip], trip)) }));
    const wrong =
      "wrong" in child ? child.wrong
      : "wrong" in route ? route.wrong
      : (read.flatMap((s) => ("wrong" in s ? [s.wrong] : []))[0] ?? (asked.length ? null : why.noStop));
    if (wrong) leaveChild(l.row, wrong);
    return {
      row: l.row,
      wrong,
      certain: "id" in child,
      who: "id" in child ? [child.id] : childrenLike(l),
      route: "ref" in route ? route.ref : "",
      // A route with no stop beside it speaks of both journeys.
      stops: asked.length ? read.map((s) => ({ trip: s.trip, stop: "ref" in s ? s.ref : null })) : TRIPS.map((trip) => ({ trip, stop: null })),
    };
  });

  // What every line says of each child's journeys, the lines with a mistake too. A child on two lines for one journey:
  // the first when both name the same stop, neither when they differ.
  const said = gather(childLines.flatMap((line) => line.who.flatMap((student) => line.stops.map((s) => ({ ...s, student, line })))), (s) => `${s.student} ${s.trip}`);
  const twin = (l: ChildLine): string | null => {
    const beside = l.stops.map((s) => ({ stop: s.stop, others: said.get(`${l.who[0]} ${s.trip}`)! }));
    for (const { stop, others } of beside) {
      const other = others.find((o) => o.line !== l && o.stop !== stop);
      if (other) return other.line.certain ? why.childTwice(other.line.row) : why.childMaybe(other.line.row);
    }
    const before = beside.flatMap(({ others }) => others.find((o) => o.line.wrong === null && o.line.row < l.row) ?? [])[0];
    return before ? why.childTwice(before.line.row) : null;
  };

  // The children with no route written, on that line or another, who have no place in Rahat either.
  // A line that can be about any of three children speaks for none of them here.
  const onALine = new Set(childLines.flatMap((l) => (l.who.length === 1 ? l.who : [])));
  const onABus = new Set(here.places.map((p) => p.studentId));
  const noBus = new Set<string>();
  for (const l of childSheet.lines.filter(noRoute)) {
    touch("children", l.row);
    const child = childOf(l);
    if ("wrong" in child) noBus.add(`row ${l.row}`);
    else if (!onALine.has(child.id) && !onABus.has(child.id)) noBus.add(child.id);
  }
  got.noBus = noBus.size;

  const stopName = (id: string) => here.routes.flatMap((r) => r.stops).find((s) => s.id === id)?.name ?? "";
  type Placing = { row: number; student: string; route: string; stops: { trip: Trip; stop: string }[] };
  const toPlace = childLines.flatMap((l): Placing[] => {
    if (l.wrong) return [];
    const again = twin(l);
    if (again) {
      leaveChild(l.row, again);
      return [];
    }
    const student = l.who[0]!;
    const now = stopsOf(here.places, student, today);
    const stops: Placing["stops"] = [];
    for (const { trip, stop } of l.stops) {
      const s = { trip, stop: stop! };
      const ride = now[s.trip];
      const other = ride.now.value !== null && ride.now.value !== s.stop;
      if (other || ride.next.length > 0) {
        leaveChild(l.row, other ? why.ridesAlready(s.trip, stopName(ride.now.value!)) : why.ridesPlanned(s.trip));
        return [];
      }
      if (ride.now.value === s.stop) continue;
      stops.push(s);
    }
    return stops.length ? [{ row: l.row, student, route: l.route, stops }] : [];
  });

  // Seats: a route with more children than its bus takes gets none of the sheet's, since which of them stays off is not Rahat's to choose.
  const seats = new Map(here.buses.map((b) => [b.id, b.seats]));
  for (const [ref, lines] of gather(toPlace, (l) => l.route)) {
    const fresh = newRoutes.find((r) => r.ref === ref);
    const there = here.routes.find((r) => r.route.id === ref);
    const wrong = TRIPS.flatMap((trip): string[] => {
      const n = lines.filter((l) => l.stops.some((s) => s.trip === trip)).length;
      if (n === 0) return [];
      if (fresh) return n > fresh.bus.seats ? [why.tooMany(fresh.name, trip, n, fresh.bus.name, fresh.bus.seats, false)] : [];
      const { route, stops } = there!;
      const riding = here.places.filter((p) => stops.some((s) => s.id === p.stopId));
      const left = seatsLeft(route.bus, seats, riding, trip, today);
      const spans = [left.now, ...left.next];
      if (spans.some((s) => s.value === null)) return [why.routeNoBus(route.name)];
      const tightest = spans.reduce((a, b) => (b.value! < a.value! ? b : a));
      if (n <= tightest.value!) return [];
      const bus = [route.bus.now, ...route.bus.next].find((s) => s.from <= tightest.from && (s.to === null || s.to >= tightest.from));
      return [why.tooMany(route.name, trip, n, hereBusName(bus?.value ?? null) ?? "the bus", tightest.value!, true)];
    });
    for (const l of lines) touch("children", l.row);
    if (wrong.length) got.left.push(...[...new Set(wrong)].map((words) => ({ sheet: "children" as const, row: null, words })));
    else {
      got.children.push(
        ...lines.map((l) => ({
          row: l.row,
          student: l.student,
          // One stop for both ways is one entry, so the log holds one line for it.
          places: [...gather(l.stops, (s) => s.stop)].map(([stop, of]) => ({ stop, trips: of.map((s) => s.trip) })),
        })),
      );
    }
  }
  got.children.sort((a, b) => a.row - b.row);

  got.already = [
    ...busSheet.lines.map((l) => `buses ${l.row}`),
    ...stopSheet.lines.map((l) => `stops ${l.row}`),
    ...childSheet.lines.map((l) => `children ${l.row}`),
  ].filter((line) => !touched.has(line)).length;
  return { ok: true, upload: { ...got, left: inSheetOrder(got.left) } };
}

/** What is left out in the order of the file, a whole route's children after the lines. */
export function inSheetOrder(left: readonly Left[]): Left[] {
  const place = (l: Left) => SHEETS.indexOf(l.sheet) * 1_000_000 + (l.row ?? 999_999);
  return [...left].sort((a, b) => place(a) - place(b));
}

/**
 * What of the upload may still be saved when the school is read again just
 * before that step. A large sheet takes a while to save, and a stop or a
 * driver a colleague sets on a page meanwhile stays: Rahat only adds. `places`
 * and `turns` are the ones of today or a day to come.
 */
export const stillFree = {
  children(children: BusUpload["children"], places: readonly Place[]): { free: BusUpload["children"]; left: Left[] } {
    const taken = new Set(places.map((p) => `${p.studentId} ${p.trip}`));
    const lost = (c: BusUpload["children"][number]) => c.places.some((p) => p.trips.some((trip) => taken.has(`${c.student} ${trip}`)));
    return {
      free: children.filter((c) => !lost(c)),
      left: children.filter(lost).map((c) => ({ sheet: "children", row: c.row, words: UPLOAD_WORDS.why.placedMeanwhile })),
    };
  },
  /** `idOf` gives a bus its id once it is made. */
  crew(crew: BusUpload["crew"], turns: readonly CrewTurn[], idOf: (bus: string) => string): { free: BusUpload["crew"]; left: Left[] } {
    const lost = (c: BusUpload["crew"][number]) => turns.some((t) => t.staffId === c.staffId || (t.busId === idOf(c.bus) && t.job === c.job));
    return {
      free: crew.filter((c) => !lost(c)),
      left: crew.filter(lost).map((c) => ({ sheet: "buses", row: c.row, words: UPLOAD_WORDS.why.namedMeanwhile(c.job) })),
    };
  },
};
