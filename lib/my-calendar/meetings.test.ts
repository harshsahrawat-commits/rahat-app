import { describe, expect, it } from "vitest";
import { dayCancelled, endClock, fallsOn, isoWeekday, joinWords, lastDay, lengthWords, linkService, meetingDays, meetingFromRow, repeatWords, seriesOver, timesWords, weekdaysWords, type MeetingSeries, type StaffMeetingRow } from "./meetings";

function series(over: Partial<MeetingSeries> = {}): MeetingSeries {
  return {
    id: "m1",
    title: "Olympiad Maths class",
    note: "",
    link: null,
    place: null,
    startsOn: "2026-11-14",
    startsAt: "16:00",
    minutes: 60,
    weekdays: [6],
    untilOn: "2026-12-12",
    organiserName: "Meera Sharma",
    mine: true,
    organiserLeftOn: null,
    invitedAt: "2026-11-07T10:00:00Z",
    changedAt: null,
    cancelledAt: null,
    daysOff: [],
    myCantCome: [],
    cantCome: [],
    invited: [],
    ...over,
  };
}

describe("the days a meeting falls on", () => {
  it("counts days of the week as Postgres's isodow does, Monday 1 to Sunday 7", () => {
    expect(["2026-11-09", "2026-11-14", "2026-11-15"].map(isoWeekday)).toEqual([1, 6, 7]);
  });

  it("holds a one-off on its day and a weekly one on its days between its first and last", () => {
    expect(fallsOn({ startsOn: "2026-11-12", weekdays: [], untilOn: null }, "2026-11-12")).toBe(true);
    expect(fallsOn({ startsOn: "2026-11-12", weekdays: [], untilOn: null }, "2026-11-19")).toBe(false);
    const m = series({ weekdays: [1, 6] });
    expect(meetingDays(m, "2026-11-01", "2026-11-30")).toEqual(["2026-11-14", "2026-11-16", "2026-11-21", "2026-11-23", "2026-11-28", "2026-11-30"]);
    expect(meetingDays(m, "2026-12-07", "2026-12-31")).toEqual(["2026-12-07", "2026-12-12"]);
  });

  it("stops after the organiser's last day at the school", () => {
    const m = series({ organiserLeftOn: "2026-11-25" });
    expect(lastDay(m)).toBe("2026-11-25");
    expect(meetingDays(m, "2026-11-01", "2026-12-31")).toEqual(["2026-11-14", "2026-11-21"]);
  });

  it("marks a day the organiser cancelled, and every day after the whole of it was cancelled", () => {
    const m = series({ daysOff: [{ on: "2026-11-21", at: "2026-11-15T05:00:00Z" }], cancelledAt: "2026-11-27T04:00:00Z" });
    expect(["2026-11-14", "2026-11-21", "2026-11-28"].map((d) => dayCancelled(m, d))).toEqual([null, "day", "all"]);
  });

  it("knows when the whole of it is over", () => {
    const m = series();
    expect(seriesOver(m, new Date("2026-12-12T11:29:00Z"))).toBe(false);
    expect(seriesOver(m, new Date("2026-12-12T11:30:00Z"))).toBe(true);
  });
});

describe("a meeting in words", () => {
  it("says its times, running past midnight when it does", () => {
    expect(timesWords("16:00", 60)).toBe("4 pm to 5 pm");
    expect(timesWords("23:30", 90)).toBe("11:30 pm to 1 am the next day");
    expect(endClock("09:15", 45)).toEqual({ at: "10:00", nextDay: false });
  });

  it("says how long it lasts", () => {
    expect([30, 45, 60, 90, 120, 135].map(lengthWords)).toEqual(["30 minutes", "45 minutes", "1 hour", "1½ hours", "2 hours", "2 hours 15 minutes"]);
  });

  it("says how often it is held", () => {
    expect(repeatWords({ startsOn: "2026-11-12", weekdays: [], untilOn: null })).toBe("Once, on Thursday, 12 November 2026");
    expect(repeatWords({ startsOn: "2026-11-14", weekdays: [6], untilOn: "2027-03-27" })).toBe("Every Saturday until Saturday, 27 March 2027");
    expect(weekdaysWords([5, 1, 3])).toBe("Monday, Wednesday and Friday");
  });

  it("names the joining link's service, and says only Join for any other", () => {
    expect(linkService("https://meet.google.com/xqp-rvzt-kmn")).toBe("Google Meet");
    expect(linkService("https://us02web.zoom.us/j/123")).toBe("Zoom");
    expect(linkService("https://teams.microsoft.com/l/meetup-join/abc")).toBe("Microsoft Teams");
    expect(linkService("https://meet.google.com.evil.example/x")).toBeNull();
    expect(linkService("https://notzoom.us/j/1")).toBeNull();
    expect(joinWords("https://meet.google.com/abc")).toBe("Join Meet");
    expect(joinWords("https://us02web.zoom.us/j/123")).toBe("Join Zoom");
    expect(joinWords("https://teams.microsoft.com/l/meetup-join/abc")).toBe("Join Teams");
    expect(joinWords("https://example.org/room")).toBe("Join");
  });
});

describe("a row of staff_meetings()", () => {
  it("takes the start time without seconds, and keeps whom the organiser invited only for their own", () => {
    const row: StaffMeetingRow = {
      meeting_id: "m1",
      title: "Staff meeting",
      note: "",
      link: null,
      place: "Staff room",
      starts_on: "2026-11-12",
      starts_at: "16:00:00",
      minutes: 60,
      weekdays: [],
      until_on: null,
      organiser_name: "Mr Rao",
      mine: false,
      organiser_left_on: null,
      invited_at: "2026-11-07T10:00:00Z",
      changed_at: "2026-11-07T10:00:00Z",
      cancelled_at: null,
      days_off: [{ on: "2026-11-12", at: "2026-11-08T10:00:00Z" }, { nonsense: true }],
      my_cant_come: [],
      invited: null,
    };
    expect(meetingFromRow(row)).toMatchObject({ startsAt: "16:00", daysOff: [{ on: "2026-11-12", at: "2026-11-08T10:00:00Z" }], invited: null, place: "Staff room" });
    const mine = meetingFromRow({ ...row, mine: true, invited: [{ audience: "staff", targets: [], label: "All staff" }] });
    expect(mine.invited).toEqual([{ audience: "staff", targets: [], label: "All staff" }]);
    expect(mine.cantCome).toEqual([]);
    const answered = meetingFromRow({
      ...row,
      mine: true,
      cant_come: [
        { on: "2026-11-14", name: "Aarav Sharma", family: true, at: "2026-11-09T10:00:00Z" },
        { on: "2026-11-14", name: " ", family: false, at: "2026-11-09T11:00:00Z" },
      ],
    });
    expect(answered.cantCome).toEqual([
      { on: "2026-11-14", name: "Aarav Sharma", family: true, at: "2026-11-09T10:00:00Z" },
      { on: "2026-11-14", name: "A colleague", family: false, at: "2026-11-09T11:00:00Z" },
    ]);
    expect(meetingFromRow({ ...row, cant_come: [{ on: "2026-11-14", name: "Aarav Sharma", family: true, at: "2026-11-09T10:00:00Z" }] }).cantCome).toEqual([]);
  });
});
