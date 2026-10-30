/**
 * The checks a calendar day passes before it is sent (the school calendar
 * flow; migration 20261030140000), in the Calendar page's words. Pure, so the
 * actions in app/actions/setup-calendar.ts and the page's review of a read
 * planner check a day the same way; the database checks it again and has the
 * last word.
 */

import { DAY_NAME_LIMIT, MARKS_DUE_WITHIN, addDays, isDayKind } from "@/lib/calendar/days";
import { rangeInWords } from "@/lib/school/dates";
import { isUuid } from "@/lib/school/sessions";
import type { SetupField } from "@/lib/school/setup-result";
import { checkDay, checkRange, cleanName } from "@/lib/school/validate";
import type { CalendarCopy } from "./copy";

/** A day as a form or a read planner gives it. */
export type DayFields = {
  kind: string;
  name: string;
  startsOn: string;
  endsOn: string;
  wholeSchool: boolean;
  classLevelIds: readonly string[];
  /** An exam week's, or empty. */
  marksDueOn: string;
};

export type DayRefusal = { ok: false; error: string; field?: SetupField };

/** The day's own checks: the field at fault, in words; or the name tidied and the marks date to send. */
export function checkDayFields(input: DayFields, words: CalendarCopy): DayRefusal | { ok: true; name: string; marksDueOn: string | null } {
  const e = words.errors;
  if (!isDayKind(input.kind)) return { ok: false, error: e.kind, field: "kind" };
  const name = cleanName(input.name);
  if (!name) return { ok: false, error: e.nameRequired, field: "name" };
  if (name.length > DAY_NAME_LIMIT) return { ok: false, error: e.nameTooLong, field: "name" };
  const range = checkRange(input.startsOn, input.endsOn, { allowSameDay: true });
  if (!range.ok) {
    return {
      ok: false,
      field: "dates",
      error: range.reason === "missing" ? e.datesRequired : range.reason === "not_a_date" ? e.notADate : e.endsBeforeStarts,
    };
  }
  const classes = Array.isArray(input.classLevelIds) ? input.classLevelIds : [];
  if (input.wholeSchool ? classes.length > 0 : classes.length === 0 || !classes.every(isUuid)) {
    return { ok: false, error: e.classes, field: "classes" };
  }
  let marksDueOn: string | null = null;
  if (input.kind === "exam" && String(input.marksDueOn ?? "").trim() !== "") {
    const due = checkDay(input.marksDueOn);
    if (!due.ok) return { ok: false, error: e.marksDueNotADate, field: "marksDue" };
    if (due.day < input.endsOn || due.day > addDays(input.endsOn, MARKS_DUE_WITHIN)) {
      return { ok: false, error: e.marksDue, field: "marksDue" };
    }
    marksDueOn = due.day;
  }
  return { ok: true, name, marksDueOn };
}

/** A day that falls outside its session, refused with the session's dates in words; null when it fits. */
export function outsideSession(
  day: { startsOn: string; endsOn: string },
  session: { name: string; startsOn: string; endsOn: string },
  words: CalendarCopy,
): DayRefusal | null {
  if (day.startsOn >= session.startsOn && day.endsOn <= session.endsOn) return null;
  return {
    ok: false,
    error: words.errors.outsideSession(session.name, rangeInWords(session.startsOn, session.endsOn)),
    field: "dates",
  };
}
