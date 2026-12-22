/**
 * The school's year planner, uploaded on School set-up's Calendar page and
 * read by Rahat (the school calendar flow, step 3; the owner's answer 1a of
 * 30 October 2026): where its pages are stored, the shape of Rahat's reading,
 * and the checks that turn that reading into days the admin reviews. Pure, so
 * the page and the server share it and it is tested directly; the model call
 * itself is in lib/calendar/planner-reader.ts.
 *
 * The reading is a proposal and is never trusted: every date is checked to be
 * a real day inside the session, every Class to be one of the school's, and
 * nothing reaches the calendar until the admin saves it.
 */

import { isValidISODate } from "@/lib/dates";
import { FILE_TYPES } from "@/lib/school/welcome-guide-rules";
import { DAY_KINDS, DAY_NAME_LIMIT, isDayKind, isSaturdays, type DayKind, type Saturdays } from "./days";

/** Up to this many days are taken from one reading: save_calendar_days takes 400 at a time. */
export const PLANNER_DAYS_LIMIT = 400;
/** The longest note Rahat leaves beside a day it was unsure of. */
export const PLANNER_NOTE_LIMIT = 200;

/** Where a page of a session's planner lives in the school-guides bucket (record_calendar_file reads this). */
export function plannerPath(schoolId: string, sessionId: string, fileId: string, n: number, type: keyof typeof FILE_TYPES): string {
  return `${schoolId}/calendars/${sessionId}/${fileId}-${n}.${FILE_TYPES[type]}`;
}

/** What Rahat's reading answers, in the fixed shape the model is held to. */
export type RawReading = {
  saturdays: Saturdays | "unclear";
  days: {
    kind: DayKind;
    name: string;
    starts_on: string;
    ends_on: string;
    whole_school: boolean;
    classes: string[];
    unsure: boolean;
    note: string | null;
  }[];
};

/** Why a proposed day wants a second look; each is put in words on the page. */
export type PlannerFlag =
  /** Rahat said it was unsure; its note says why. */
  | "unsure"
  /** A Class it named is not one of the school's. */
  | "classes"
  /** Its last day was missing or before its first: it is shown as one day. */
  | "oneDay"
  /** It ran past the session's first or last day: it is cut to the session. */
  | "cut";

/** A day Rahat read, checked, for the admin to tick, change or leave out. */
export type PlannerDay = {
  /** Stable within one reading, for the page's list. */
  key: string;
  kind: DayKind;
  name: string;
  startsOn: string;
  endsOn: string;
  wholeSchool: boolean;
  classLevelIds: string[];
  flags: PlannerFlag[];
  /** Rahat's own words on what it was unsure of, or null. */
  note: string | null;
  /** The calendar already has a day of this kind on these dates for these Classes: left unticked. */
  already: boolean;
  /** It names no Class Rahat could find: it can't be saved until Classes are chosen. */
  noClasses: boolean;
};

export type PlannerReading = {
  /** The school's Saturdays as the planner gives them, or null when it doesn't say clearly. */
  saturdays: Saturdays | null;
  days: PlannerDay[];
  /** Lines left out: outside the session, with no real date or no name, or repeated. */
  left: number;
};

/** "class  VI " and "VI" are the same Class to the reading. */
function classKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ").replace(/^class /, "");
}

/** A day as the calendar holds it, whole school or for chosen Classes. */
export type DayThere = { kind: DayKind; startsOn: string; endsOn: string; wholeSchool: boolean; classLevelIds: readonly string[] };

/**
 * Whether the calendar already has a day: days of its kind on exactly its
 * dates cover everyone it is for. Class VI's exam week does not make Class
 * VII's on the same dates "already there". Applying a school's plan asks the
 * same (lib/adapting/apply-calendar.ts).
 */
export function alreadyThere(existing: readonly DayThere[]): (day: DayThere) => boolean {
  const covered = new Map<string, { wholeSchool: boolean; classes: Set<string> }>();
  for (const d of existing) {
    const at = `${d.kind}|${d.startsOn}|${d.endsOn}`;
    const c = covered.get(at) ?? { wholeSchool: false, classes: new Set<string>() };
    c.wholeSchool ||= d.wholeSchool;
    for (const id of d.classLevelIds) c.classes.add(id);
    covered.set(at, c);
  }
  return ({ kind, startsOn, endsOn, wholeSchool, classLevelIds }) => {
    const c = covered.get(`${kind}|${startsOn}|${endsOn}`);
    if (!c) return false;
    if (c.wholeSchool) return true;
    return !wholeSchool && classLevelIds.length > 0 && classLevelIds.every((id) => c.classes.has(id));
  };
}

/** Checks Rahat's reading against the session, the school's Classes and the calendar as it is. */
export function checkReading(
  raw: RawReading,
  context: {
    session: { startsOn: string; endsOn: string };
    classes: readonly { id: string; name: string }[];
    existing: readonly DayThere[];
  },
): PlannerReading {
  const { session } = context;
  const byName = new Map(context.classes.map((c) => [classKey(c.name), c.id] as const));
  const order = new Map(context.classes.map((c, i) => [c.id, i] as const));
  const already = alreadyThere(context.existing);
  const seen = new Set<string>();
  const days: PlannerDay[] = [];
  let left = 0;

  for (const d of Array.isArray(raw?.days) ? raw.days : []) {
    const name = String(d?.name ?? "").trim().replace(/\s+/g, " ").slice(0, DAY_NAME_LIMIT).trim();
    if (!isDayKind(d?.kind) || !name || !isValidISODate(String(d?.starts_on ?? ""))) {
      left++;
      continue;
    }
    const flags: PlannerFlag[] = [];
    let startsOn = d.starts_on;
    let endsOn = String(d.ends_on ?? "");
    if (!isValidISODate(endsOn) || endsOn < startsOn) {
      endsOn = startsOn;
      flags.push("oneDay");
    }
    if (endsOn < session.startsOn || startsOn > session.endsOn) {
      left++;
      continue;
    }
    if (startsOn < session.startsOn || endsOn > session.endsOn) {
      startsOn = startsOn < session.startsOn ? session.startsOn : startsOn;
      endsOn = endsOn > session.endsOn ? session.endsOn : endsOn;
      flags.push("cut");
    }

    let wholeSchool = d.whole_school === true;
    let classLevelIds: string[] = [];
    if (!wholeSchool) {
      const named = Array.isArray(d.classes) ? d.classes.map((c) => String(c ?? "")) : [];
      const found = new Set<string>();
      for (const c of named) {
        const id = byName.get(classKey(c));
        if (id) found.add(id);
      }
      if (found.size < named.length || named.length === 0) flags.push("classes");
      classLevelIds = [...found].sort((a, b) => order.get(a)! - order.get(b)!);
      // Every one of the school's Classes is the whole school.
      if (context.classes.length > 0 && classLevelIds.length === context.classes.length) {
        wholeSchool = true;
        classLevelIds = [];
      }
    }

    const note = d.unsure ? String(d.note ?? "").trim().slice(0, PLANNER_NOTE_LIMIT) || null : null;
    if (d.unsure) flags.unshift("unsure");

    const same = `${d.kind}|${startsOn}|${endsOn}|${name.toLowerCase()}|${wholeSchool ? "" : classLevelIds.join(",")}`;
    if (seen.has(same)) {
      left++;
      continue;
    }
    seen.add(same);
    if (days.length >= PLANNER_DAYS_LIMIT) {
      left++;
      continue;
    }

    days.push({
      key: "",
      kind: d.kind,
      name,
      startsOn,
      endsOn,
      wholeSchool,
      classLevelIds,
      flags,
      note,
      already: already({ kind: d.kind, startsOn, endsOn, wholeSchool, classLevelIds }),
      noClasses: !wholeSchool && classLevelIds.length === 0,
    });
  }

  days.sort(
    (a, b) =>
      a.startsOn.localeCompare(b.startsOn) ||
      a.endsOn.localeCompare(b.endsOn) ||
      DAY_KINDS.indexOf(a.kind) - DAY_KINDS.indexOf(b.kind) ||
      a.name.localeCompare(b.name),
  );
  days.forEach((d, i) => (d.key = `read-${i + 1}`));

  return { saturdays: isSaturdays(raw?.saturdays) ? raw.saturdays : null, days, left };
}

/** Whether a proposed day starts ticked: new to the calendar and ready to save. */
export const tickedAtFirst = (d: PlannerDay) => !d.already && !d.noClasses;
