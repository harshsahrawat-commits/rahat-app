/**
 * The Class teacher's part of the next parent-teacher meeting on Your Class
 * (audit F-286, later item b6): the slots match what each family reads.
 */

import { describe, expect, it } from "vitest";
import type { CalendarDay } from "@/lib/calendar/days";
import { childrenOnMeeting, meetingPart } from "./ptm";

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

  it("Riya moves from 3-A (roll number 3) to 3-B (roll number 20) on 1 November: 3-A's Class teacher doesn't list her for the 14 November meeting, 3-B's lists her by roll number 20", () => {
    const kabirIn3A = child("s3", "Kabir Rao", "4");
    const threeA = [place(child("s1", "Riya Sharma", "3"), "2026-04-01", "2026-10-31"), place(kabirIn3A, "2026-04-01", null)];
    const threeB = [place(child("s1", "Riya Sharma", "20"), "2026-11-01", null)];
    expect(childrenOnMeeting(threeA, ptm)).toEqual([kabirIn3A]);
    expect(childrenOnMeeting(threeB, ptm)).toEqual([child("s1", "Riya Sharma", "20")]);
  });

  it("A child who left the Section before the meeting isn't listed; one who leaves on the meeting day is", () => {
    const left = place(child("s6", "Isha Das", "5"), "2026-04-01", "2026-11-13");
    const leavesThatDay = place(child("s7", "Om Pal", "6"), "2026-04-01", "2026-11-14");
    expect(childrenOnMeeting([left, leavesThatDay], ptm)).toEqual([child("s7", "Om Pal", "6")]);
  });
});
