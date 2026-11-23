// A meeting or class whose invited teaching group has closed: the note to its
// organiser (C4), and only while the meeting still has a day after it.
import { describe, expect, it } from "vitest";
import type { MeetingSeries } from "@/lib/my-calendar/meetings";
import { meetingReachNotes, type ClosedGroup } from "./reach-notes";

const TODAY = "2026-11-23";
const SAVED = "2026-11-20T06:00:00Z";

function meeting(over: Partial<MeetingSeries> = {}): MeetingSeries {
  return {
    id: "m1",
    title: "Olympiad Maths class",
    note: "",
    link: null,
    place: "Room 12",
    startsOn: "2026-11-07",
    startsAt: "16:00",
    minutes: 60,
    weekdays: [6],
    untilOn: "2027-03-27",
    organiserName: "Mrs Sharma",
    mine: true,
    organiserLeftOn: null,
    invitedAt: "2026-11-01T06:00:00Z",
    changedAt: null,
    cancelledAt: null,
    daysOff: [],
    myCantCome: [],
    invited: [
      { audience: "group", targets: ["g1"], label: "Parents of Maths Olympiad" },
      { audience: "colleague", targets: ["s9"], label: "Mr Rao" },
    ],
    cantCome: [],
    ...over,
  };
}

const closed = (over: Partial<ClosedGroup> = {}) => new Map([["g1", { id: "g1", name: "Maths Olympiad", closedOn: "2026-11-30", savedAt: SAVED, ...over }]]);

describe("a meeting whose invited teaching group has closed (C4)", () => {
  it("tells its organiser once, with the first day still to come after the group's last day", () => {
    expect(meetingReachNotes([meeting()], closed(), TODAY)).toEqual([
      { key: "recheck:reach:m1:g1", meetingId: "m1", title: "Olympiad Maths class", group: "Maths Olympiad", closedOn: "2026-11-30", next: "2026-12-05", arrivedAt: SAVED },
    ]);
  });

  it("names a whole Section's subject group by the invitation's words", () => {
    expect(meetingReachNotes([meeting({ invited: [{ audience: "group", targets: ["g1"], label: "Parents of Maths, 9-A" }] })], closed({ name: null }), TODAY)[0]?.group).toBe("Maths, 9-A");
  });

  it.each([
    ["someone else's meeting", meeting({ mine: false })],
    ["a meeting cancelled as a whole", meeting({ cancelledAt: "2026-11-21T06:00:00Z" })],
    ["a meeting that ends by the group's last day", meeting({ untilOn: "2026-11-28" })],
    ["a meeting whose days after it are each cancelled", meeting({ untilOn: "2026-12-12", daysOff: [{ on: "2026-12-05", at: SAVED }, { on: "2026-12-12", at: SAVED }] })],
    ["a meeting held after the organiser's last day", meeting({ organiserLeftOn: "2026-11-30" })],
    ["a meeting that invites no group", meeting({ invited: [{ audience: "section", targets: ["g1"], label: "Parents of 9-A" }] })],
  ])("says nothing for %s", (_name, m) => {
    expect(meetingReachNotes([m], closed(), TODAY)).toEqual([]);
  });

  it("dates the note from the group's closing, never later than its closing day", () => {
    expect(meetingReachNotes([meeting()], closed({ savedAt: "2027-01-15T06:00:00Z" }), TODAY)[0]?.arrivedAt).toBe("2026-12-01T00:00:00+05:30");
  });

  it("tells the organiser of a meeting set up or changed after the group closed too", () => {
    expect(meetingReachNotes([meeting({ invitedAt: "2026-11-21T06:00:00Z", changedAt: "2026-11-22T06:00:00Z" })], closed(), TODAY)).toHaveLength(1);
  });

  it("says nothing while the group is open", () => {
    expect(meetingReachNotes([meeting()], new Map(), TODAY)).toEqual([]);
  });
});
