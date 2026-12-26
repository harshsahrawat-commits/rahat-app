import { describe, expect, it } from "vitest";
import { awayToday, childLeaveItems, type LeaveNews } from "./child-leave-item";

/**
 * A child's leave in the Class teacher's "For your information" and "Away
 * today" on Your Class (docs/children-leave.md).
 */

const SINCE = "2026-10-21T00:00:00+05:30";

const leave = (over: Partial<LeaveNews> = {}): LeaveNews => ({
  id: "l1",
  studentId: "c1",
  childName: "Aarav Mehta",
  startsOn: "2026-11-20",
  endsOn: "2026-11-22",
  endsOnWas: null,
  reason: "family",
  note: "A wedding in Jaipur",
  reasonGivenAt: null,
  reasonGivenSource: null,
  reasonGivenByName: null,
  reasonNote: null,
  reasonGivenByMe: false,
  source: "family",
  toldByName: "Sunita Mehta",
  toldByMe: false,
  toldAt: "2026-11-19T13:00:00Z",
  withdrawnAt: null,
  shortenedAt: null,
  takenBackSource: null,
  takenBackByName: null,
  takenBackByMe: false,
  ...over,
});

describe("the Class teacher's news of a child's leave", () => {
  it("says a parent told the school, with the reason and their words, opening the leave on the child's page", () => {
    expect(childLeaveItems("sunrise", [leave()], SINCE)).toEqual([
      {
        key: "child-leave:l1:told",
        what: "Sunita Mehta says Aarav will be away 20 to 22 November",
        detail: "Family matter: A wedding in Jaipur",
        arrivedAt: "2026-11-19T13:00:00Z",
        href: "/sunrise/students/c1#leave",
        action: "See leave",
      },
    ]);
  });

  it("says a colleague recorded it, and is silent about one the Class teacher recorded herself", () => {
    const recorded = leave({ source: "school", toldByName: "Meena Clerk", note: null, reason: "unwell" });
    expect(childLeaveItems("sunrise", [recorded], SINCE)[0]).toMatchObject({
      what: "Meena Clerk recorded that Aarav will be away 20 to 22 November",
      detail: "Unwell",
    });
    expect(childLeaveItems("sunrise", [{ ...recorded, toldByMe: true }], SINCE)).toEqual([]);
  });

  it("adds a leave taken back, by whoever took it back but herself", () => {
    const gone = leave({ withdrawnAt: "2026-11-19T15:00:00Z", takenBackSource: "family", takenBackByName: "Sunita Mehta" });
    const items = childLeaveItems("sunrise", [gone], SINCE);
    expect(items.map((i) => [i.key, i.what, i.arrivedAt])).toEqual([
      ["child-leave:l1:told", "Sunita Mehta says Aarav will be away 20 to 22 November", "2026-11-19T13:00:00Z"],
      ["child-leave:l1:withdrawn", "Sunita Mehta took back Aarav's leave of 20 to 22 November", "2026-11-19T15:00:00Z"],
    ]);
    const mine = { ...gone, takenBackSource: "school" as const, takenBackByName: "Ritu Sharma", takenBackByMe: true };
    expect(childLeaveItems("sunrise", [mine], SINCE).map((i) => i.key)).toEqual(["child-leave:l1:told"]);
    // A colleague of the same name is somebody else: it goes by the sign-in, never the name.
    const namesake = { ...mine, takenBackByMe: false };
    expect(childLeaveItems("sunrise", [namesake], SINCE).map((i) => i.what)).toEqual([
      "Sunita Mehta says Aarav will be away 20 to 22 November",
      "Ritu Sharma took back Aarav's leave of 20 to 22 November",
    ]);
  });

  it("adds a child back sooner, keeping the days as first told in the first item", () => {
    const early = leave({ endsOn: "2026-11-20", endsOnWas: "2026-11-22", shortenedAt: "2026-11-21T03:00:00Z", takenBackSource: "family", takenBackByName: "Sunita Mehta" });
    const items = childLeaveItems("sunrise", [early], SINCE);
    expect(items[0]!.what).toBe("Sunita Mehta says Aarav will be away 20 to 22 November");
    expect(items[1]).toMatchObject({
      key: "child-leave:l1:back:2026-11-21",
      what: "Sunita Mehta says Aarav is back from 21 November",
      detail: "Was to be away 20 to 22 November",
      arrivedAt: "2026-11-21T03:00:00Z",
    });
  });

  it("says the reason will follow for a leave told on its first day without one, then who gave it", () => {
    const today = leave({ startsOn: "2026-11-19", endsOn: "2026-11-19", reason: null, note: null, toldAt: "2026-11-19T02:00:00Z" });
    expect(childLeaveItems("sunrise", [today], SINCE)).toMatchObject([
      { key: "child-leave:l1:told", what: "Sunita Mehta says Aarav will be away 19 November", detail: "The reason will follow" },
    ]);
    const given = { ...today, reason: "unwell" as const, reasonGivenAt: "2026-11-19T06:00:00Z", reasonGivenSource: "family" as const, reasonGivenByName: "Sunita Mehta", reasonNote: "Fever since last night" };
    expect(childLeaveItems("sunrise", [given], SINCE)).toEqual([
      expect.objectContaining({ key: "child-leave:l1:told", detail: "The reason will follow" }),
      {
        key: "child-leave:l1:reason",
        what: "Sunita Mehta gave the reason for Aarav's leave of 19 November",
        detail: "Unwell: Fever since last night",
        arrivedAt: "2026-11-19T06:00:00Z",
        href: "/sunrise/students/c1#leave",
        action: "See leave",
      },
    ]);
    // What she did herself is no news to her.
    expect(childLeaveItems("sunrise", [{ ...given, reasonGivenByMe: true }], SINCE).map((i) => i.key)).toEqual(["child-leave:l1:told"]);
  });

  it("opens the register when the child is marked absent on a day of the leave: the teacher changes today's mark there", () => {
    const today = "2026-11-20";
    const absent = new Map([["c1", "sec-4a"]]);
    expect(childLeaveItems("sunrise", [leave()], SINCE, { today, absent })[0]).toMatchObject({
      // A key of its own for the day, so a teacher who cleared the telling's news still sees it.
      key: "child-leave:l1:absent:2026-11-20",
      what: "Sunita Mehta says Aarav will be away 20 to 22 November",
      href: "/sunrise/sections/sec-4a/attendance",
      action: "Change today's mark to Approved leave",
    });
    // Told weeks ago, it is today's news: the mark waits for her today (#972).
    const old = childLeaveItems("sunrise", [leave({ toldAt: "2026-11-01T06:00:00Z" })], "2026-10-01T00:00:00Z", { today, absent })[0]!;
    expect(Date.parse(old.arrivedAt)).toBe(Date.parse("2026-11-20T00:00:00+05:30"));
    // Told later today, after she last looked: it is new to her, not earlier than her visit.
    const later = childLeaveItems("sunrise", [leave({ toldAt: "2026-11-20T05:30:00Z" })], "2026-11-20T04:30:00Z", { today, absent })[0]!;
    expect(later.arrivedAt).toBe("2026-11-20T05:30:00Z");
    // Marked by hand at 9:00 after she looked at 7:30: it is new from the mark, not from midnight, and a mark with no time falls back to the start of today.
    const markedAt = new Map<string, string | null>([["c1", "2026-11-20T03:30:00Z"]]);
    const marked = childLeaveItems("sunrise", [leave({ toldAt: "2026-11-01T06:00:00Z" })], "2026-10-01T00:00:00Z", { today, absent, markedAt })[0]!;
    expect(marked.arrivedAt).toBe("2026-11-20T03:30:00Z");
    const unmarked = childLeaveItems("sunrise", [leave({ toldAt: "2026-11-01T06:00:00Z" })], "2026-10-01T00:00:00Z", { today, absent, markedAt: new Map([["c1", null]]) })[0]!;
    expect(Date.parse(unmarked.arrivedAt)).toBe(Date.parse("2026-11-20T00:00:00+05:30"));
    // Not marked absent, a day before the leave, or a leave taken back: the item opens the leave as before.
    const plain = { href: "/sunrise/students/c1#leave", action: "See leave" };
    expect(childLeaveItems("sunrise", [leave()], SINCE, { today, absent: new Map() })[0]).toMatchObject({ ...plain, key: "child-leave:l1:told" });
    expect(childLeaveItems("sunrise", [leave()], SINCE, { today: "2026-11-19", absent })[0]).toMatchObject(plain);
    const gone = leave({ withdrawnAt: "2026-11-20T04:00:00Z", takenBackSource: "family", takenBackByName: "Sunita Mehta" });
    expect(childLeaveItems("sunrise", [gone], SINCE, { today, absent }).map((i) => i.action)).toEqual(["See leave", "See leave"]);
    // Told long before the 30 days began, the absence on a leave day still asks for the change.
    const early = leave({ toldAt: "2026-09-01T10:00:00Z" });
    expect(childLeaveItems("sunrise", [early], SINCE, { today, absent: new Map() })).toEqual([]);
    expect(childLeaveItems("sunrise", [early], SINCE, { today, absent }).map((i) => [i.key, i.action])).toEqual([
      ["child-leave:l1:absent:2026-11-20", "Change today's mark to Approved leave"],
    ]);
  });

  it("shows her own recording only while the register still marks the child absent today: the mark waits for her", () => {
    const mine = leave({ source: "school", toldByName: "Ritu Sharma", toldByMe: true, note: "Mother phoned" });
    expect(childLeaveItems("sunrise", [mine], SINCE, { today: "2026-11-20", absent: new Map() })).toEqual([]);
    expect(childLeaveItems("sunrise", [mine], SINCE, { today: "2026-11-20", absent: new Map([["c1", "sec-4a"]]) })).toEqual([
      {
        key: "child-leave:l1:absent:2026-11-20",
        what: "You recorded that Aarav will be away 20 to 22 November",
        detail: "Aarav is marked absent today.",
        arrivedAt: "2026-11-20T00:00:00+05:30",
        href: "/sunrise/sections/sec-4a/attendance",
        action: "Change today's mark to Approved leave",
        keptByClearAll: true,
      },
    ]);
  });

  it("leaves out what happened before the 30 days began", () => {
    const old = leave({ toldAt: "2026-10-01T05:00:00Z" });
    expect(childLeaveItems("sunrise", [old], SINCE)).toEqual([]);
  });
});

describe("Away today on Your Class", () => {
  const children = [
    { studentId: "c1", name: "Aarav Mehta" },
    { studentId: "c2", name: "Riya Sharma" },
    { studentId: "c3", name: "Kabir Khan" },
  ];

  it("names the Section's children a leave keeps away on the day, with the reason, in the Section's order", () => {
    const leaves = [
      leave({ id: "b", studentId: "c2", reason: "unwell", startsOn: "2026-11-21", endsOn: "2026-11-21" }),
      leave(),
      leave({ id: "other", studentId: "elsewhere" }),
    ];
    expect(awayToday(leaves, children, "2026-11-21")).toEqual([
      { studentId: "c1", name: "Aarav", reason: "family matter" },
      { studentId: "c2", name: "Riya", reason: "unwell" },
    ]);
  });

  it("says 'reason not given yet' for a leave still waiting for it", () => {
    expect(awayToday([leave({ reason: null })], children, "2026-11-21")).toEqual([{ studentId: "c1", name: "Aarav", reason: "reason not given yet" }]);
  });

  it("leaves out a leave taken back, one not begun and one over", () => {
    expect(awayToday([leave({ withdrawnAt: "2026-11-19T15:00:00Z" })], children, "2026-11-21")).toEqual([]);
    expect(awayToday([leave()], children, "2026-11-19")).toEqual([]);
    expect(awayToday([leave()], children, "2026-11-23")).toEqual([]);
  });
});
