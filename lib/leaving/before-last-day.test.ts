import { describe, expect, it } from "vitest";
import type { WaitingItem } from "@/lib/waiting/items";
import type { CalendarDay } from "@/lib/calendar/days";
import { BEFORE_WORDS as W, beforeLastDay, type BeforeInput } from "./before-last-day";

/**
 * "Before your last day" on a leaving teacher's home page (L15 of
 * docs/leaving-plan.md, Part 5; the owner's answer 5 (a) of 29 November
 * 2026; check 5): "From then on her home page shows 'Before your last day',
 * with only the things she alone can finish." Mrs Gupta teaches Hindi to
 * 6-A and 8-A and is Class teacher of 6-B; her last day is Thursday 31
 * December 2026, and today is Monday 14 December.
 */

const item = (key: string, what: string, href = `/ngps/${key}`): WaitingItem => ({
  key,
  what,
  detail: null,
  dueOn: null,
  arrivedOn: "2026-12-10",
  arrived: null,
  urgent: false,
  href,
  action: "Open",
});

const WAITING: WaitingItem[] = [
  item("register:s6b", "Your class: 6-B"),
  item("marks:t7", "Enter marks: Unit test 2, Hindi, 6-A"),
  item("signing:sg1:sign", "Sign: Character certificate, Riya"),
  item("signing:sg2:complete", "Complete: Bonafide certificate, Kabir"),
  item("signing:sg3:passed", "A signer has left: Bonafide certificate, Meera"),
  item("report-cards:s6b:term1:sent-back", "6-B: 2 report cards came back to you"),
  item("report-cards:s6b:term1", "6-B: 35 report cards to issue"),
  item("notice:n9", "Staff meeting on Friday"),
  item("cover:2026-12-14", "Substitutions needed today"),
  item("leave:l1", "Mr Verma's leave to decide"),
];

const ptm = (id: string, on: string, classLevelIds: string[]): CalendarDay => ({
  id,
  kind: "ptm",
  name: "PTM",
  startsOn: on,
  endsOn: on,
  wholeSchool: classLevelIds.length === 0,
  classLevelIds,
  marksDueOn: null,
  createdAt: "2026-11-01T00:00:00Z",
});

const notice = (id: string, over: Partial<BeforeInput["notices"][number]> = {}): BeforeInput["notices"][number] => ({
  noticeId: id,
  title: `Notice ${id}`,
  audienceLabel: "6-A's parents",
  sentAt: "2026-12-10T05:00:00Z",
  dueOn: "2026-12-17",
  asksReply: true,
  withdrawn: false,
  replyCount: 4,
  doneCount: 0,
  recipientCount: 30,
  noSignInCount: 0,
  ...over,
});

const INPUT: BeforeInput = {
  slug: "ngps",
  today: "2026-12-14",
  leftOn: "2026-12-31",
  waiting: WAITING,
  remarkGroups: [
    { groupId: "g6a", label: "Hindi, 6-A", classLevelIds: ["c6"], without: 12, children: 35 },
    { groupId: "g8a", label: "Hindi, 8-A", classLevelIds: ["c8"], without: 30, children: 30 },
    { groupId: "s6b", kind: "section", label: "6-B, your Class", classLevelIds: ["c6"], without: 35, children: 35 },
  ],
  calendarDays: [ptm("p6", "2026-12-19", ["c6"]), ptm("p8", "2027-01-09", ["c8"])],
  notices: [
    notice("open"),
    notice("closed", { dueOn: "2026-12-11" }),
    notice("answered", { replyCount: 30 }),
    notice("withdrawn", { withdrawn: true }),
    notice("no-day", { dueOn: null }),
    notice("done", { asksReply: false, replyCount: 0, doneCount: 10, dueOn: "2026-12-21" }),
  ],
};

describe("Mrs Gupta's home page shows 'Before your last day' once her last day is saved, with only the things she alone can finish (check 5)", () => {
  it("lists her marks to enter, her remarks before the PTM, the certificate she has to sign and her notices still collecting answers", () => {
    const view = beforeLastDay(INPUT)!;
    expect(view.heading).toBe(W.heading);
    expect(view.intro).toBe(W.intro("Thursday, 31 December 2026"));
    expect(view.lines.map((l) => l.key)).toEqual([
      "marks:t7",
      "remarks:g6a",
      "remarks:g8a",
      "remarks:s6b",
      "signing:sg1:sign",
      "notice-answers:open",
      "notice-answers:done",
    ]);
  });

  it("leaves out what someone else can do once she has gone: her attendance register, report cards to issue or that came back to her (both pass to 6-B's next Class teacher), documents she only completes as issuer, notices sent to her, substitutions and leave to decide", () => {
    const keys = beforeLastDay(INPUT)!.lines.map((l) => l.key);
    for (const other of ["register:s6b", "report-cards:s6b:term1", "report-cards:s6b:term1:sent-back", "signing:sg2:complete", "signing:sg3:passed", "notice:n9", "cover:2026-12-14", "leave:l1"]) {
      expect(keys).not.toContain(other);
    }
  });

  it("asks for her remarks on 6-A, whose PTM is on Saturday 19 December, and on 8-A too, whose PTM on Saturday 9 January comes after her last day (Harsh, 2 December 2026: she works up to her last day)", () => {
    const remarks = beforeLastDay(INPUT)!.lines.find((l) => l.key === "remarks:g6a")!;
    expect(remarks.what).toBe(W.remarks("Hindi, 6-A"));
    expect(remarks.detail).toBe(W.remarksDetail(12, 35, "Saturday, 19 December 2026"));
    expect(remarks.href).toBe("/ngps/remarks/groups/g6a");
    const later = beforeLastDay(INPUT)!.lines.find((l) => l.key === "remarks:g8a")!;
    expect(later.detail).toBe(W.remarksDetail(30, 30, "Saturday, 9 January 2027"));
  });

  it("as Class teacher of 6-B, whose PTM is on Saturday 19 December, asks for her own remarks on the 35 children of 6-B, none of whom has one yet", () => {
    const remarks = beforeLastDay(INPUT)!.lines.find((l) => l.key === "remarks:s6b")!;
    expect(remarks.what).toBe(W.remarks("6-B, your Class"));
    expect(remarks.detail).toBe(W.remarksDetail(35, 35, "Saturday, 19 December 2026"));
    expect(remarks.href).toBe("/ngps/remarks/sections/s6b");
  });

  it("on Saturday 19 December, the day of 6-A's PTM, still asks for her remarks on the 12 children of 6-A without one, as the meeting is still under way; on Sunday 20 December, after it, no longer", () => {
    const onTheDay = beforeLastDay({ ...INPUT, today: "2026-12-19" })!.lines.find((l) => l.key === "remarks:g6a")!;
    expect(onTheDay.detail).toBe(W.remarksDetail(12, 35, "Saturday, 19 December 2026"));
    expect(beforeLastDay({ ...INPUT, today: "2026-12-20" })!.lines.some((l) => l.key === "remarks:g6a")).toBe(false);
  });

  it("a PTM held over two days, Saturday 19 and Monday 21 December, still asks for her remarks on its second day", () => {
    const twoDays = { ...INPUT, today: "2026-12-21", calendarDays: [{ ...ptm("p6", "2026-12-19", ["c6"]), endsOn: "2026-12-21" }] };
    expect(beforeLastDay(twoDays)!.lines.some((l) => l.key === "remarks:g6a")).toBe(true);
  });

  it("asks for no remarks on a class whose every child already has hers", () => {
    const done = { ...INPUT, remarkGroups: [{ groupId: "g6a", label: "Hindi, 6-A", classLevelIds: ["c6"], without: 0, children: 35 }, { groupId: "s6b", kind: "section" as const, label: "6-B, your Class", classLevelIds: ["c6"], without: 0, children: 35 }] };
    expect(beforeLastDay(done)!.lines.some((l) => l.key.startsWith("remarks:"))).toBe(false);
  });

  it("a PTM for the whole school counts for every class she teaches", () => {
    const whole = { ...INPUT, calendarDays: [ptm("all", "2026-12-24", [])] };
    expect(beforeLastDay(whole)!.lines.filter((l) => l.key.startsWith("remarks:")).map((l) => l.key)).toEqual(["remarks:g6a", "remarks:g8a", "remarks:s6b"]);
  });

  it("lists her notices still collecting answers until their day to answer by, and not one whose day has passed, that has no such day, that every family answered or that she withdrew", () => {
    const lines = beforeLastDay(INPUT)!.lines.filter((l) => l.key.startsWith("notice-answers:"));
    expect(lines.map((l) => [l.what, l.detail, l.href])).toEqual([
      [W.answers("Notice open"), W.answersDetail(4, 30, "Thursday, 17 December 2026"), "/ngps/notices/open"],
      [W.answers("Notice done"), W.answersDetail(10, 30, "Monday, 21 December 2026"), "/ngps/notices/done"],
    ]);
  });

  it("drops a notice once every family that can answer has, even when 2 of its 30 families have no parent on Rahat", () => {
    const view = beforeLastDay({ ...INPUT, notices: [notice("open", { replyCount: 28, noSignInCount: 2 })] })!;
    expect(view.lines.some((l) => l.key.startsWith("notice-answers:"))).toBe(false);
  });

  it("says so when nothing only she can finish is left", () => {
    const view = beforeLastDay({ ...INPUT, waiting: [], remarkGroups: [], notices: [] })!;
    expect(view.lines).toEqual([]);
    expect(view.none).toBe(W.none);
  });

  it("shows nothing for a member of staff with no last day saved", () => {
    expect(beforeLastDay({ ...INPUT, leftOn: null })).toBeNull();
  });

  it("still shows on her last day itself, Thursday 31 December, and no longer on Friday 1 January", () => {
    expect(beforeLastDay({ ...INPUT, today: "2026-12-31" })).not.toBeNull();
    expect(beforeLastDay({ ...INPUT, today: "2027-01-01" })).toBeNull();
  });
  it("check 1 (L16): below the lines come her handover note boxes, and no line about them", () => {
    const notes = [{ key: "class_teacher:s6b", part: "class_teacher" as const, ref: "s6b", title: "Class teacher of 6-B", note: "Unit Test 2 answer sheets are in the staff room cupboard" }];
    const view = beforeLastDay({ ...INPUT, notes })!;
    expect(view.notes).toEqual(notes);
    expect(view.lines.some((l) => l.key === "handover-notes")).toBe(false);
  });

  it("does not say nothing is waiting when her only work left is her handover notes: Mrs Gupta, with every remark and notice done, still sees her note box for Hindi 6-A", () => {
    const notes = [{ key: "group:g6a", part: "group" as const, ref: "g6a", title: "Hindi, 6-A", note: null }];
    const view = beforeLastDay({ ...INPUT, waiting: [], remarkGroups: [], notices: [], notes })!;
    expect(view.lines).toEqual([]);
    expect(view.none).toBeNull();
    expect(view.notes).toEqual(notes);
  });

  // #988 item 1 (Harsh, 18 December 2026): "if a leaver has a far-off last day and he or she still has some things
  // to take care of, Rahat should remind them", in short, simple, direct words.
  describe("reminds her to settle what waits on her now while her last day is far off (#988 item 1)", () => {
    const request = (key: string, what: string, passesOn?: boolean): WaitingItem => ({ ...item(key, what), arrived: "Asked", ...(passesOn === undefined ? {} : { passesOn }) });
    const waiting = [
      ...WAITING,
      request("request:r1", "Mr Kapoor asked: Lab keys for Friday", true),
      // One of her own, whose answer came back.
      { ...item("request:r2", "The office replied: Bus pass for Riya"), arrived: "Sent" as const },
      // A Finance message nobody is handling yet: it waits for every member of Finance.
      request("request:r4", "A family asked Finance: Fee receipt", false),
      // One Finance member Mrs Gupta is handling.
      request("request:r5", "A family asked Finance: Refund for the trip", true),
      // Late work that reached her only as the person above.
      item("late:r3", "Late: Exam duty list"),
      item("request:r1:moved:2026-12-12", "Your request moved to Mrs Rao"),
    ];

    it("on Monday 14 December, 17 days before her last day of Thursday 31 December, reminds her of Mr Verma's leave to decide, Mr Kapoor's request and the Finance refund she is handling", () => {
      const view = beforeLastDay({ ...INPUT, waiting })!;
      expect(view.settleLine).toBe("Your last day is coming. Please settle these before you leave.");
      expect(view.settle.map((l) => l.key)).toEqual(["leave:l1", "request:r1", "request:r5"]);
      expect(view.settle[0]).toEqual({ key: "leave:l1", what: "Mr Verma's leave to decide", detail: null, href: "/ngps/leave:l1", action: "Open" });
    });

    it("leaves out a request of her own whose answer came back, a Finance message nobody is handling, and late work that reached her as the person above, and keeps the reminder out of the lines only she can finish", () => {
      const view = beforeLastDay({ ...INPUT, waiting })!;
      expect(view.settle.some((l) => ["request:r2", "request:r4", "late:r3"].includes(l.key))).toBe(false);
      expect(view.lines.some((l) => l.key.startsWith("leave:") || l.key.startsWith("request:") || l.key.startsWith("late:"))).toBe(false);
    });

    it("stops reminding a week before: on Thursday 24 December, 7 days before her last day, the reminder is gone", () => {
      expect(beforeLastDay({ ...INPUT, waiting, today: "2026-12-23" })!.settle.length).toBe(3);
      const view = beforeLastDay({ ...INPUT, waiting, today: "2026-12-24" })!;
      expect(view.settle).toEqual([]);
      expect(view.settleLine).toBeNull();
    });

    it("shows no reminder line when nothing waits on her to settle", () => {
      const view = beforeLastDay({ ...INPUT, waiting: WAITING.filter((i) => !i.key.startsWith("leave:")) })!;
      expect(view.settle).toEqual([]);
      expect(view.settleLine).toBeNull();
    });

    it("does not say nothing is waiting when only the reminder is left", () => {
      const view = beforeLastDay({ ...INPUT, waiting: [item("leave:l1", "Mr Verma's leave to decide")], remarkGroups: [], notices: [] })!;
      expect(view.lines).toEqual([]);
      expect(view.none).toBeNull();
      expect(view.settle.map((l) => l.key)).toEqual(["leave:l1"]);
    });
  });
});
