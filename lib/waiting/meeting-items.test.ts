import { describe, expect, it } from "vitest";
import type { MeetingSeries } from "@/lib/my-calendar/meetings";
import { meetingInfoItems } from "./meeting-items";

function series(over: Partial<MeetingSeries> = {}): MeetingSeries {
  return {
    id: "m1",
    title: "Staff meeting",
    note: "",
    link: "https://meet.google.com/abc",
    place: null,
    startsOn: "2026-11-19",
    startsAt: "16:00",
    minutes: 60,
    weekdays: [],
    untilOn: null,
    organiserName: "Mr Rao",
    mine: false,
    organiserLeftOn: null,
    invitedAt: "2026-11-10T06:00:00Z",
    changedAt: "2026-11-10T06:00:00Z",
    cancelledAt: null,
    daysOff: [],
    myCantCome: [],
    cantCome: [],
    invited: null,
    ...over,
  };
}

const today = "2026-11-12";

describe("a colleague's meeting in For your information", () => {
  it("says who invited the person, to what and when, and opens the calendar on its day", () => {
    expect(meetingInfoItems("dev-school", [series()], today)).toEqual([
      {
        key: "meeting-invite:m1",
        what: "Mr Rao invited you: Staff meeting, Thursday, 19 November 2026, 4 pm",
        detail: "Your calendar",
        arrivedAt: "2026-11-10T06:00:00Z",
        href: "/dev-school/calendar?on=2026-11-19",
        action: "See it on your calendar",
      },
    ]);
  });

  it("says a weekly class's days, and a change made after the invitation", () => {
    const m = series({ title: "Olympiad Maths class", startsOn: "2026-11-14", weekdays: [6], untilOn: "2027-03-27", changedAt: "2026-11-11T09:00:00Z" });
    expect(meetingInfoItems("s", [m], today).map((i) => i.what)).toEqual([
      "Mr Rao invited you: Olympiad Maths class, every Saturday at 4 pm",
      "Mr Rao changed Olympiad Maths class: now every Saturday at 4 pm",
    ]);
  });

  it("tells of a cancelled meeting and of one cancelled day", () => {
    const whole = series({ cancelledAt: "2026-11-11T09:00:00Z" });
    expect(meetingInfoItems("s", [whole], today).map((i) => i.key)).toEqual(["meeting-invite:m1", "meeting-cancelled:m1"]);
    const day = series({ startsOn: "2026-11-14", weekdays: [6], untilOn: "2027-03-27", daysOff: [{ on: "2026-11-21", at: "2026-11-11T09:00:00Z" }] });
    expect(meetingInfoItems("s", [day], today).find((i) => i.key === "meeting-day-off:m1:2026-11-21")).toMatchObject({
      what: "Staff meeting on Saturday, 21 November 2026 is cancelled",
      href: "/s/calendar?on=2026-11-21",
    });
  });

  it("makes nothing for the person's own meetings, one already over, or news older than 30 days", () => {
    expect(meetingInfoItems("s", [series({ mine: true })], today)).toEqual([]);
    expect(meetingInfoItems("s", [series({ startsOn: "2026-11-11" })], today)).toEqual([]);
    expect(meetingInfoItems("s", [series({ invitedAt: "2026-10-01T06:00:00Z", changedAt: "2026-10-01T06:00:00Z", startsOn: "2026-12-01" })], today)).toEqual([]);
  });
});

describe("who can't come, for the organiser alone", () => {
  const own = (cantCome: MeetingSeries["cantCome"], over: Partial<MeetingSeries> = {}) =>
    series({ mine: true, title: "Olympiad Maths class", startsOn: "2026-11-14", weekdays: [6], untilOn: "2027-03-27", cantCome, ...over });

  it("tells them once a day, naming who, newest answer first, opening the calendar on that day", () => {
    const items = meetingInfoItems(
      "s",
      [
        own([
          { on: "2026-11-14", name: "Aarav Sharma", family: true, at: "2026-11-11T09:00:00Z" },
          { on: "2026-11-14", name: "Sunita Rao", family: false, at: "2026-11-11T10:00:00Z" },
          { on: "2026-11-21", name: "Riya Verma", family: true, at: "2026-11-11T08:00:00Z" },
        ]),
      ],
      today,
    );
    expect(items).toEqual([
      {
        key: "meeting-cant:m1:2026-11-14:2026-11-11T10:00:00Z",
        what: "2 can't come to Olympiad Maths class on Saturday, 14 November 2026: Aarav Sharma and Sunita Rao",
        detail: "Your calendar",
        href: "/s/calendar?on=2026-11-14",
        action: "See it on your calendar",
        arrivedAt: "2026-11-11T10:00:00Z",
      },
      {
        key: "meeting-cant:m1:2026-11-21:2026-11-11T08:00:00Z",
        what: "Riya Verma can't come to Olympiad Maths class on Saturday, 21 November 2026",
        detail: "Your calendar",
        href: "/s/calendar?on=2026-11-21",
        action: "See it on your calendar",
        arrivedAt: "2026-11-11T08:00:00Z",
      },
    ]);
  });

  it("says nothing of a day gone by or cancelled, nor to anyone the meeting invites", () => {
    const answers = [
      { on: "2026-11-07", name: "Aarav Sharma", family: true, at: "2026-11-06T09:00:00Z" },
      { on: "2026-11-21", name: "Riya Verma", family: true, at: "2026-11-11T08:00:00Z" },
    ];
    expect(meetingInfoItems("s", [own(answers, { daysOff: [{ on: "2026-11-21", at: "2026-11-11T09:30:00Z" }] })], today)).toEqual([]);
    expect(meetingInfoItems("s", [own(answers, { mine: false })], today).some((i) => i.key.startsWith("meeting-cant:"))).toBe(false);
  });
});
