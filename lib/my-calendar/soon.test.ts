import { describe, expect, it } from "vitest";
import type { FamilyMeeting } from "./family";
import type { MeetingSeries } from "./meetings";
import { familySlots, slotItem, slotState, slotWords, staffSlots } from "./soon";

function series(over: Partial<MeetingSeries> = {}): MeetingSeries {
  return {
    id: "m1",
    title: "Olympiad Maths class",
    note: "",
    link: "https://meet.google.com/abc-defg-hij",
    place: null,
    startsOn: "2026-11-07",
    startsAt: "16:00",
    minutes: 60,
    weekdays: [6],
    untilOn: "2027-03-27",
    organiserName: "Mrs Sharma",
    mine: false,
    organiserLeftOn: null,
    invitedAt: "2026-11-06T10:00:00Z",
    changedAt: null,
    cancelledAt: null,
    daysOff: [],
    myCantCome: [],
    invited: null,
    cantCome: [],
    ...over,
  };
}

// Saturday 14 November 2026, 3:52 pm in India.
const today = "2026-11-14";
const at = (clock: string) => new Date(`${today}T${clock}:00+05:30`);

describe("today's slots", () => {
  it("lists today's meeting still to end, with its times, Join and when it ends", () => {
    const [slot, ...rest] = staffSlots([series()], today, at("15:52"));
    expect(rest).toEqual([]);
    expect(slot).toMatchObject({
      key: "meeting-today:m1:2026-11-14",
      times: "4 pm to 5 pm",
      until: "5 pm",
      join: "Join on Google Meet",
      startsAt: "2026-11-14T10:30:00.000Z",
      endsAt: "2026-11-14T11:30:00.000Z",
      whose: null,
    });
  });

  it("leaves out a day cancelled, one over, one on another day, and one the person can't come to", () => {
    expect(staffSlots([series({ daysOff: [{ on: today, at: "2026-11-12T04:00:00Z" }] })], today, at("15:52"))).toEqual([]);
    expect(staffSlots([series()], today, at("17:00"))).toEqual([]);
    expect(staffSlots([series({ weekdays: [5] })], today, at("15:52"))).toEqual([]);
    expect(staffSlots([series({ myCantCome: [today] })], today, at("15:52"))).toEqual([]);
  });

  it("puts the earliest first", () => {
    const slots = staffSlots([series(), series({ id: "m2", title: "Staff meeting", startsAt: "09:00", weekdays: [], untilOn: null, startsOn: today })], today, at("08:00"));
    expect(slots.map((s) => s.title)).toEqual(["Staff meeting", "Olympiad Maths class"]);
  });

  it("for a family, names the children still coming, and drops it when none is", () => {
    const family = (cant: [string[], string[]]): FamilyMeeting => ({
      ...series(),
      schoolId: "s1",
      children: [
        { studentId: "a", name: "Aarav Sharma", invitedAt: "2026-11-06T10:00:00Z", cantCome: cant[0] },
        { studentId: "r", name: "Riya Sharma", invitedAt: "2026-11-06T10:00:00Z", cantCome: cant[1] },
      ],
    });
    expect(familySlots([family([[], []])], today, at("15:52"))[0]!.whose).toBe("For Aarav Sharma and Riya Sharma");
    expect(familySlots([family([[today], []])], today, at("15:52"))[0]).toMatchObject({ whose: "For Riya Sharma", schoolId: "s1", studentId: "r", studentIds: ["r"] });
    expect(familySlots([family([[today], [today]])], today, at("15:52"))).toEqual([]);
  });
});

describe("the bar's words", () => {
  const slot = staffSlots([series()], today, at("09:00"))[0]!;

  it("shows a slot from ten minutes before until it ends", () => {
    expect(slotState(slot, at("15:49").getTime())).toBe("later");
    expect(slotState(slot, at("15:50").getTime())).toBe("soon");
    expect(slotState(slot, at("16:30").getTime())).toBe("on");
    expect(slotState(slot, at("17:00").getTime())).toBe("over");
  });

  it("counts the minutes up, then says it has started and until when", () => {
    expect(slotWords(slot, at("15:52").getTime())).toBe("Olympiad Maths class starts in 8 minutes");
    expect(slotWords(slot, at("15:59").getTime() + 30_000)).toBe("Olympiad Maths class starts in 1 minute");
    expect(slotWords(slot, at("16:05").getTime())).toBe("Olympiad Maths class has started, until 5 pm");
  });

  it("sits in Waiting for you as due today, opening the calendar on the day", () => {
    expect(slotItem({ ...slot, place: "Room 12", whose: "For Aarav Sharma" }, "/parent/calendar?on=2026-11-14")).toMatchObject({
      key: "meeting-today:m1:2026-11-14",
      what: "Olympiad Maths class",
      detail: "Today, 4 pm to 5 pm, in Room 12 · For Aarav Sharma",
      dueOn: today,
      startsBefore: 0,
      arrived: null,
      href: "/parent/calendar?on=2026-11-14",
      action: "See it on your calendar",
    });
  });
});
