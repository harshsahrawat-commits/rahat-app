// The words School set-up > Leave picks for the leave year (D-4, audit
// F-278 part 1), read from leaveYearLines() with the page's own copy and
// dates in words, so a wrong choice of line fails here and not only on screen.

import { describe, expect, it } from "vitest";
import { dayInWords } from "@/lib/school/dates";
import { leaveSetupCopy } from "./copy";
import type { LeaveYear } from "./read";
import { leaveYearLines } from "./year-lines";

const copy = leaveSetupCopy();
const words = (d: string) => dayInWords(d) ?? d;
const SESSION: LeaveYear = { startsOn: "2026-04-01", endsOn: "2027-03-31", session: "2026-27", hasSessions: true, short: false, month: null, waiting: [] };

describe("what School set-up > Leave says about the leave year", () => {
  it("a school that sets nothing: the leave year is its academic session, by name, and the form shows Academic session", () => {
    expect(leaveYearLines(SESSION, copy, words)).toEqual({
      yearLine:
        "A leave year begins with your academic session and runs until the next one begins. This one is 2026-27, from 1 April 2026 to 31 March 2027. Each person's days start again with the next session.",
      waitingLines: [],
      formMonth: null,
    });
  });

  it("a year with no session dated yet follows the school's session dates, never April to March", () => {
    expect(leaveYearLines({ ...SESSION, session: null, startsOn: "2028-06-14", endsOn: "2029-06-13" }, copy, words).yearLine).toBe(
      "No academic session is dated for this leave year yet, so it follows your sessions' dates: from 14 June 2028 to 13 June 2029.",
    );
  });

  it("a school with no academic session at all counts April to March", () => {
    expect(leaveYearLines({ ...SESSION, session: null, hasSessions: false }, copy, words).yearLine).toBe(
      "With no academic session yet, a leave year runs from April to March: this one from 1 April 2026 to 31 March 2027.",
    );
  });

  it("once January holds in a full year, the page says a leave year begins on 1 January and the form shows January", () => {
    const year: LeaveYear = { startsOn: "2028-01-01", endsOn: "2028-12-31", session: null, hasSessions: true, short: false, month: 1, waiting: [] };
    expect(leaveYearLines(year, copy, words)).toEqual({
      yearLine: "A leave year begins on 1 January: this one runs from 1 January 2028 to 31 December 2028. Each person's days start again on 1 January.",
      waitingLines: [],
      formMonth: 1,
    });
  });

  it("in the short year 1 April to 31 December 2027, the page says January holds and the year is short, its days in proportion", () => {
    const year: LeaveYear = { startsOn: "2027-04-01", endsOn: "2027-12-31", session: null, hasSessions: true, short: true, month: 1, waiting: [] };
    expect(leaveYearLines(year, copy, words).yearLine).toBe(
      "This is a short leave year, from 1 April 2027 to 31 December 2027, while your leave years move to begin on 1 January. Each kind's days a year are in proportion to the year's length, rounded to the half day.",
    );
  });

  it("once Mrs Rao (admin) sets January after leave was counted, the page says January begins on 1 April 2027 with a short year to 31 December 2027, and the form shows January", () => {
    const year: LeaveYear = { ...SESSION, waiting: [{ fromDay: "2027-04-01", month: 1, endsOn: "2027-12-31", share: 0.75 }] };
    expect(leaveYearLines(year, copy, words)).toEqual({
      yearLine: leaveYearLines(SESSION, copy, words).yearLine,
      waitingLines: [
        "From 1 April 2027, a leave year begins on 1 January.",
        "Leave already counted stays in this leave year, so 1 April 2027 to 31 December 2027 is one short leave year in between. Each kind's days a year are in proportion to its length, rounded to the half day: nine months of a 12-day kind are 9 days.",
      ],
      formMonth: 1,
    });
  });

  it("a change waiting that begins with a full year says only when it begins", () => {
    const year: LeaveYear = { ...SESSION, waiting: [{ fromDay: "2027-04-01", month: 4, endsOn: "2028-03-31", share: 1 }] };
    expect(leaveYearLines(year, copy, words).waitingLines).toEqual(["From 1 April 2027, a leave year begins on 1 April."]);
  });

  it("with January kept for 1 April 2027 and Academic session saved after it for 1 January 2028, the page says both, and the form shows Academic session, Mrs Rao's last save", () => {
    const year: LeaveYear = {
      ...SESSION,
      waiting: [
        { fromDay: "2027-04-01", month: 1, endsOn: "2027-12-31", share: 0.75 },
        { fromDay: "2028-01-01", month: null, endsOn: "2028-03-31", share: 0.25 },
      ],
    };
    const lines = leaveYearLines(year, copy, words);
    expect(lines.waitingLines[0]).toBe("From 1 April 2027, a leave year begins on 1 January.");
    expect(lines.waitingLines).toContain("From 1 January 2028, a leave year is your academic session again.");
    expect(lines.waitingLines).toHaveLength(4);
    expect(lines.formMonth).toBeNull();
  });
});
