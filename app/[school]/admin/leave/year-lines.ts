/**
 * What School set-up > Leave says about the leave year (D-4, audit F-278
 * part 1): the line for the leave year today, one line for each change
 * waiting (and one more when that change starts with a short year), and the
 * month the form shows, which is the one Mrs Rao (admin) saved last. Kept out
 * of the page so a test can read the words the page picks.
 */

import type { LeaveSetupCopy } from "./copy";
import type { LeaveYear } from "./read";

export type LeaveYearLines = {
  /** The leave year today: the session, a month, the session dates, April to March, or a short year. */
  yearLine: string;
  /** One or two lines for each change waiting, soonest first. */
  waitingLines: string[];
  /** The month the form starts on: the last change waiting, or the rule today (null: Academic session). */
  formMonth: number | null;
};

export function leaveYearLines(year: LeaveYear, copy: LeaveSetupCopy, inWords: (day: string) => string): LeaveYearLines {
  const c = copy.year;
  const monthName = (m: number) => c.months[m - 1];
  const from = inWords(year.startsOn);
  const to = inWords(year.endsOn);
  const yearLine = year.short
    ? c.short(year.month === null ? null : monthName(year.month), from, to)
    : year.month !== null
      ? c.month(monthName(year.month), from, to)
      : year.session
        ? c.session(year.session, from, to)
        : year.hasSessions
          ? c.undated(from, to)
          : c.aprilToMarch(from, to);
  const waitingLines = year.waiting.flatMap((w) => {
    const begins = inWords(w.fromDay);
    return [
      w.month === null ? c.nextSession(begins) : c.nextMonth(begins, monthName(w.month)),
      ...(w.share < 1 ? [c.nextShort(begins, inWords(w.endsOn))] : []),
    ];
  });
  const last = year.waiting[year.waiting.length - 1];
  return { yearLine, waitingLines, formMonth: last ? last.month : year.month };
}
