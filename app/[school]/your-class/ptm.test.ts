/**
 * The Class teacher's part of the next parent-teacher meeting on Your Class
 * (audit F-286, later item b6): the slots match what each family reads.
 */

import { describe, expect, it } from "vitest";
import type { CalendarDay, DatedCalendar } from "@/lib/calendar/days";
import { childrenOnMeeting, meetingPart, nextSectionMeeting } from "./ptm";

const meeting: CalendarDay = {
  id: "d1",
  kind: "ptm",
  name: "PTM",
  startsOn: "2026-11-21",
  endsOn: "2026-11-21",
  wholeSchool: true,
  classLevelIds: [],
  marksDueOn: null,
  createdAt: "2026-10-01T00:00:00Z",
};
const times = { from: "09:00", per_slot: 15, minutes: 60 };
const child = (studentId: string, name: string, rollNo: string | null) => ({ studentId, name, rollNo });
const riya = child("s1", "Riya Sharma", "2");
const aarav = child("s2", "Aarav Sharma", "16");
const kabir = child("s3", "Kabir Rao", "12A");
const meera = child("s4", "Meera Iyer", null);
const dev = child("s5", "Dev Nair", "1");

describe("The Class teacher sees the next parent-teacher meeting on Your Class (F-286)", () => {
  it("Mrs Sharma (Class teacher of 8-B) sees 21 November with roll numbers 1 to 15 at 9 am and 16 to 30 at 10 am, the children in roll-number order", () => {
    const part = meetingPart(meeting, times, [aarav, riya, dev]);
    expect(part).toEqual({
      when: "21 November 2026",
      slots: [
        { words: "9 am to 10 am (roll numbers 1 to 15)", children: [dev, riya] },
        { words: "10 am to 11 am (roll numbers 16 to 30)", children: [aarav] },
      ],
      noTime: [],
    });
  });

  it("Kabir (roll number 12A) and Meera (no roll number) are listed apart, by name, so Mrs Sharma tells their families when to come", () => {
    const part = meetingPart(meeting, times, [kabir, riya, meera]);
    expect(part?.slots).toEqual([{ words: "9 am to 10 am (roll numbers 1 to 15)", children: [riya] }]);
    expect(part?.noTime).toEqual([kabir, meera]);
  });

  it("A school with no times by roll number shows the day alone", () => {
    expect(meetingPart(meeting, null, [riya, kabir])).toEqual({ when: "21 November 2026", slots: null, noTime: [] });
  });

  it("No parent-teacher meeting coming: no part", () => {
    expect(meetingPart(null, times, [riya])).toBeNull();
  });

  it("A meeting over two days shows both days", () => {
    expect(meetingPart({ ...meeting, endsOn: "2026-11-22" }, null, [])?.when).toBe("21 November to 22 November 2026");
  });
});

describe("The Class teacher lists the children in the Section on the meeting day, as their families read it (F-286)", () => {
  const ptm: CalendarDay = { ...meeting, startsOn: "2026-11-14", endsOn: "2026-11-14" };
  const place = (c: ReturnType<typeof child>, from: string, to: string | null) => ({ ...c, from, to });
  const year = { startsOn: "2026-04-01", endsOn: "2027-03-31" };

  it("Riya moves from 3-A (roll number 3) to 3-B (roll number 20) on 1 November: 3-A's Class teacher doesn't list her for the 14 November meeting, 3-B's lists her by roll number 20", () => {
    const kabirIn3A = child("s3", "Kabir Rao", "4");
    const threeA = [place(child("s1", "Riya Sharma", "3"), "2026-04-01", "2026-10-31"), place(kabirIn3A, "2026-04-01", null)];
    const threeB = [place(child("s1", "Riya Sharma", "20"), "2026-11-01", null)];
    expect(childrenOnMeeting(threeA, ptm, year)).toEqual([kabirIn3A]);
    expect(childrenOnMeeting(threeB, ptm, year)).toEqual([child("s1", "Riya Sharma", "20")]);
  });

  it("A child who left the Section before the meeting isn't listed; one who leaves on the meeting day is", () => {
    const left = place(child("s6", "Isha Das", "5"), "2026-04-01", "2026-11-13");
    const leavesThatDay = place(child("s7", "Om Pal", "6"), "2026-04-01", "2026-11-14");
    expect(childrenOnMeeting([left, leavesThatDay], ptm, year)).toEqual([child("s7", "Om Pal", "6")]);
  });

  it("Tara joins 8-B on the meeting day, 14 November, and is listed; Neel, who joins on 15 November, isn't", () => {
    const tara = place(child("s8", "Tara Sen", "31"), "2026-11-14", null);
    const neel = place(child("s9", "Neel Bose", "32"), "2026-11-15", null);
    expect(childrenOnMeeting([tara, neel], ptm, year)).toEqual([child("s8", "Tara Sen", "31")]);
  });

  it("A place with no last day ends with its school year, as on a family's calendar: it doesn't reach a meeting of next year", () => {
    const riyaIn8B = place(riya, "2026-04-01", null);
    expect(childrenOnMeeting([riyaIn8B], { startsOn: "2027-04-10", endsOn: "2027-04-10" }, year)).toEqual([]);
    expect(childrenOnMeeting([riyaIn8B], { startsOn: "2027-03-31", endsOn: "2027-03-31" }, year)).toEqual([riya]);
  });
});

describe("The Class teacher's next meeting comes from the Section's own school year (F-286)", () => {
  const day = (id: string, on: string, over: Partial<CalendarDay> = {}): CalendarDay => ({ ...meeting, id, startsOn: on, endsOn: on, ...over });
  const calendar = (startsOn: string, endsOn: string, days: CalendarDay[]): DatedCalendar => ({
    startsOn,
    endsOn,
    calendar: { saturdays: "all", classSaturdays: new Map(), days },
  });
  const year2026 = { startsOn: "2026-04-01", endsOn: "2027-03-31" };

  it("On 20 March 2027, Mrs Sharma (Class teacher of 8-B in 2026-27) sees no meeting when the next one, 10 April 2027, is on the 2027-28 calendar: that one is for next year's Sections", () => {
    const calendars = [calendar("2026-04-01", "2027-03-31", [day("nov", "2026-11-14")]), calendar("2027-04-01", "2028-03-31", [day("apr", "2027-04-10")])];
    expect(nextSectionMeeting(calendars, year2026, "class-8", "2027-03-20")).toBeNull();
  });

  it("A meeting on 27 March 2027 in 8-B's own year comes first, whatever next year's calendar holds", () => {
    const calendars = [calendar("2027-04-01", "2028-03-31", [day("apr", "2027-04-10")]), calendar("2026-04-01", "2027-03-31", [day("mar", "2027-03-27")])];
    expect(nextSectionMeeting(calendars, year2026, "class-8", "2027-03-20")?.id).toBe("mar");
  });

  it("A meeting for Class 9 alone isn't Class 8's, and a Section with no school year has no meeting", () => {
    const calendars = [calendar("2026-04-01", "2027-03-31", [day("nine", "2026-11-14", { wholeSchool: false, classLevelIds: ["class-9"] })])];
    expect(nextSectionMeeting(calendars, year2026, "class-8", "2026-11-01")).toBeNull();
    expect(nextSectionMeeting(calendars, null, "class-9", "2026-11-01")).toBeNull();
  });
});
