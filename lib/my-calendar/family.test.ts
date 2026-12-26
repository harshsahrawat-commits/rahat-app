import { describe, expect, it } from "vitest";
import type { ChildPlace } from "@/lib/calendar/parent";
import type { CalendarDay, Saturdays } from "@/lib/calendar/days";
import type { FamilyNotice } from "@/lib/notices/parent-items";
import { familyMeetingInfoItems } from "@/lib/waiting/meeting-items";
import { shownRange } from "./build";
import { familyCalendarDays, familyHasOwn, familyMeetings, familyShortWords, type FamilyEntry, type ParentMeetingRow } from "./family";

const AARAV = "11111111-1111-4111-8111-111111111111";
const RIYA = "22222222-2222-4222-8222-222222222222";
const SCHOOL = "33333333-3333-4333-8333-333333333333";
const MEETING = "44444444-4444-4444-8444-444444444444";

const diwali: CalendarDay = {
  id: "day-diwali",
  kind: "closed",
  name: "Diwali break",
  startsOn: "2026-11-10",
  endsOn: "2026-11-11",
  wholeSchool: true,
  classLevelIds: [],
  marksDueOn: null,
  createdAt: "2026-10-01T00:00:00Z",
};
const ptm: CalendarDay = { ...diwali, id: "day-ptm", kind: "ptm", name: "PTM", startsOn: "2026-11-13", endsOn: "2026-11-13" };

function place(saturdays: Saturdays, days: CalendarDay[]): ChildPlace {
  return { from: "2026-04-01", to: "2027-03-31", sessionStarts: "2026-04-01", sessionEnds: "2027-03-31", calendar: { saturdays, classSaturdays: new Map(), days } };
}

function row(over: Partial<ParentMeetingRow> = {}): ParentMeetingRow {
  return {
    school_id: SCHOOL,
    student_id: AARAV,
    meeting_id: MEETING,
    title: "Olympiad Maths class",
    note: "",
    link: "https://meet.google.com/abc-defg-hij",
    place: null,
    starts_on: "2026-11-07",
    starts_at: "16:00:00",
    minutes: 60,
    weekdays: [6],
    until_on: "2027-03-27",
    organiser_name: "Mrs Sharma",
    organiser_left_on: null,
    invited_at: "2026-11-06T10:00:00Z",
    changed_at: null,
    cancelled_at: null,
    days_off: [],
    family_cant_come: [],
    ...over,
  };
}

const notice: FamilyNotice = {
  id: "notice-trip",
  schoolId: SCHOOL,
  title: "Trip form",
  body: "Sign and send it back.",
  senderName: "Mrs Sharma",
  audienceLabel: "Parents of 4-A",
  sentAt: "2026-11-05T05:00:00Z",
  dueOn: "2026-11-13",
  leadDays: null,
  level: "waiting",
  withdrawnAt: null,
  withdrawnByName: null,
  closedAt: null,
  closedByName: null,
  children: [{ id: AARAV, name: "Aarav Sharma" }],
  doneAt: null,
  asksReply: false,
  repliesCloseOn: null,
  reply: null,
  remindedAt: null,
};

const names = new Map([
  [AARAV, "Aarav Sharma"],
  [RIYA, "Riya Sharma"],
]);

const family = (meetings = familyMeetings([row()], names), notices: FamilyNotice[] = [notice]) => ({
  today: "2026-11-12",
  now: new Date("2026-11-12T06:00:00Z"),
  children: [
    { id: AARAV, fullName: "Aarav Sharma", places: [place("second_fourth_off", [diwali, ptm])] },
    { id: RIYA, fullName: "Riya Sharma", places: [place("all", [diwali])] },
  ],
  notices,
  meetings,
});

const on = (days: ReturnType<typeof familyCalendarDays>, day: string) => days.find((d) => d.day === day)!;
const kinds = (es: FamilyEntry[]) => es.map((e) => `${e.kind}:${e.what}:${e.whose ?? "-"}`);

describe("familyMeetings", () => {
  it("folds a meeting's rows for several children into one, in the family's order, from the earliest invitation", () => {
    const [m, ...rest] = familyMeetings(
      [row({ student_id: RIYA, invited_at: "2026-11-08T10:00:00Z", family_cant_come: ["2026-11-14"] }), row()],
      names,
    );
    expect(rest).toEqual([]);
    expect(m!.children.map((c) => c.name)).toEqual(["Aarav Sharma", "Riya Sharma"]);
    expect(m!.invitedAt).toBe("2026-11-06T10:00:00Z");
    expect(m!.startsAt).toBe("16:00");
    expect(m!.mine).toBe(false);
    expect(m!.children[1]!.cantCome).toEqual(["2026-11-14"]);
  });

  it("leaves out a row for a child the family list does not name", () => {
    expect(familyMeetings([row({ student_id: "55555555-5555-4555-8555-555555555555" })], names)).toEqual([]);
  });
});

describe("familyCalendarDays", () => {
  const days = familyCalendarDays(shownRange("week", "2026-11-12"), family());

  it("shades a day only when school is closed for every child, and names whose a day off is", () => {
    expect(on(days, "2026-11-10").closed).toBe(true);
    expect(kinds(on(days, "2026-11-10").allDay)).toEqual(["school:Diwali break:For Aarav Sharma and Riya Sharma"]);
    // Aarav's Class has the second Saturday off; Riya's opens every Saturday.
    expect(on(days, "2026-11-14").closed).toBe(false);
    expect(kinds(on(days, "2026-11-14").allDay)).toEqual(["school:Second Saturday:For Aarav Sharma"]);
    expect(on(days, "2026-11-15").closed).toBe(true);
  });

  it("puts a notice still waiting for the family on its deadline, after the day's school items", () => {
    expect(kinds(on(days, "2026-11-13").allDay)).toEqual(["school:PTM:For Aarav Sharma", "deadline:Trip form:For Aarav Sharma"]);
    const due = on(days, "2026-11-13").allDay[1] as Extract<FamilyEntry, { kind: "deadline" }>;
    expect(due.href).toBe("/parent/notices/notice-trip");
    expect(familyShortWords(due)).toBe("Due: Trip form");
  });

  it("gives each child their own time on a parent-teacher meeting day when the school gives times by roll number: Aarav Sharma (roll number 16) from 10 am, Riya Sharma with no roll number told to ask the Class teacher", () => {
    const times = { from: "09:00", per_slot: 15, minutes: 60 };
    const withTimes = familyCalendarDays(shownRange("week", "2026-11-12"), {
      ...family(undefined, []),
      children: [
        { id: AARAV, fullName: "Aarav Sharma", places: [{ ...place("second_fourth_off", [ptm]), ptm: { rollNo: "16", times } }] },
        { id: RIYA, fullName: "Riya Sharma", places: [{ ...place("all", [ptm]), ptm: { rollNo: null, times } }] },
      ],
    });
    const items = on(withTimes, "2026-11-13").allDay as Extract<FamilyEntry, { kind: "school" }>[];
    expect(items.map((e) => [e.what, e.whose, e.detail])).toEqual([
      ["PTM", "For Aarav Sharma", "10 am to 11 am (roll numbers 16 to 30)"],
      ["PTM", "For Riya Sharma", "No time by roll number. Ask the Class teacher."],
    ]);
  });

  it("reads a holiday such as the Diwali break, and an event such as Sports day, exactly as when the school gives no times: one item for both children, its dates, no time", () => {
    const times = { from: "09:00", per_slot: 15, minutes: 60 };
    const sports: CalendarDay = { ...diwali, id: "day-sports", kind: "event", name: "Sports day", startsOn: "2026-11-12", endsOn: "2026-11-12" };
    const kids = (ptmOf: (roll: string | null) => { rollNo: string | null; times: typeof times } | undefined) => ({
      ...family(undefined, []),
      children: [
        { id: AARAV, fullName: "Aarav Sharma", places: [{ ...place("second_fourth_off", [diwali, sports, ptm]), ptm: ptmOf("16") }] },
        { id: RIYA, fullName: "Riya Sharma", places: [{ ...place("all", [diwali, sports, ptm]), ptm: ptmOf(null) }] },
      ],
    });
    const withTimes = familyCalendarDays(shownRange("week", "2026-11-10"), kids((rollNo) => ({ rollNo, times })));
    const without = familyCalendarDays(shownRange("week", "2026-11-10"), kids(() => undefined));
    for (const d of [diwali, sports]) expect(on(withTimes, d.startsOn).allDay, d.name).toEqual(on(without, d.startsOn).allDay);
    expect(on(withTimes, diwali.startsOn).allDay.map((e) => [e.what, e.whose])).toEqual([["Diwali break", "For Aarav Sharma and Riya Sharma"]]);
    expect(on(withTimes, sports.startsOn).allDay.map((e) => [e.what, e.whose])).toEqual([["Sports day", "For Aarav Sharma and Riya Sharma"]]);
  });

  it("names each child's own PTM in the month, so a family of two can tell the items apart: 10 am PTM, Aarav Sharma and PTM, Riya Sharma; a family of one reads 10 am PTM", () => {
    const times = { from: "09:00", per_slot: 15, minutes: 60 };
    const two = familyCalendarDays(shownRange("month", "2026-11-12"), {
      ...family(undefined, []),
      children: [
        { id: AARAV, fullName: "Aarav Sharma", places: [{ ...place("second_fourth_off", [ptm]), ptm: { rollNo: "16", times } }] },
        { id: RIYA, fullName: "Riya Sharma", places: [{ ...place("all", [ptm]), ptm: { rollNo: null, times } }] },
      ],
    });
    expect(on(two, "2026-11-13").allDay.map(familyShortWords)).toEqual(["10 am PTM, Aarav Sharma", "PTM, Riya Sharma"]);
    const one = familyCalendarDays(shownRange("month", "2026-11-12"), {
      ...family(undefined, []),
      children: [{ id: AARAV, fullName: "Aarav Sharma", places: [{ ...place("second_fourth_off", [ptm]), ptm: { rollNo: "16", times } }] }],
    });
    expect(on(one, "2026-11-13").allDay.map(familyShortWords)).toEqual(["10 am PTM"]);
  });

  it("leaves a notice off once a parent pressed Done", () => {
    const done = familyCalendarDays(shownRange("week", "2026-11-12"), family(undefined, [{ ...notice, doneAt: "2026-11-11T05:00:00Z" }]));
    expect(on(done, "2026-11-13").allDay.map((e) => e.kind)).toEqual(["school"]);
  });

  it("draws a meeting at its time, naming the child, with the closed day's reason and Can't come open", () => {
    const [m] = on(days, "2026-11-14").timed as Extract<FamilyEntry, { kind: "meeting" }>[];
    expect(m).toMatchObject({
      at: "16:00",
      label: "4 pm to 5 pm",
      whose: "For Aarav Sharma",
      join: "Join Meet",
      organiser: "Mrs Sharma",
      repeat: "Every Saturday until Saturday, 27 March 2027",
      cancelled: null,
      over: false,
      closedWhy: "Second Saturday",
      canAnswer: true,
    });
    expect(m!.children).toEqual([{ studentId: AARAV, name: "Aarav Sharma", cantCome: false }]);
    expect(familyHasOwn(days)).toBe(true);
  });

  it("keeps a cancelled day, struck, with nothing to answer, and marks the family's Can't come per day", () => {
    const meetings = familyMeetings([row({ days_off: [{ on: "2026-11-14", at: "2026-11-11T05:00:00Z" }] }), row({ student_id: RIYA, family_cant_come: ["2026-11-21"] })], names);
    const two = familyCalendarDays(shownRange("month", "2026-11-12"), family(meetings));
    const off = on(two, "2026-11-14").timed[0] as Extract<FamilyEntry, { kind: "meeting" }>;
    expect(off).toMatchObject({ cancelled: "day", canAnswer: false, label: "4 pm, cancelled", whose: "For Aarav Sharma and Riya Sharma" });
    expect(familyShortWords(off)).toBe("Cancelled: Olympiad Maths class");
    const next = on(two, "2026-11-21").timed[0] as Extract<FamilyEntry, { kind: "meeting" }>;
    expect(next.children.map((c) => c.cantCome)).toEqual([false, true]);
    // Riya's school is open on Saturdays, so the class is not on a day closed for both.
    expect(next.closedWhy).toBeNull();
  });

  it("says nothing of the family's own when only school days are shown", () => {
    const none = familyCalendarDays(shownRange("week", "2026-11-12"), family([], []));
    expect(familyHasOwn(none)).toBe(false);
  });
});

describe("familyMeetingInfoItems", () => {
  it("tells the family once that a child is invited, opening their calendar on the next day it is held", () => {
    const items = familyMeetingInfoItems(familyMeetings([row(), row({ student_id: RIYA })], names), "2026-11-12");
    expect(items).toEqual([
      {
        key: `meeting-invite:${MEETING}`,
        what: "Mrs Sharma invited Aarav Sharma and Riya Sharma: Olympiad Maths class, every Saturday at 4 pm",
        detail: "For Aarav Sharma and Riya Sharma",
        href: "/parent/calendar?on=2026-11-14",
        action: "See it on your calendar",
        arrivedAt: "2026-11-06T10:00:00Z",
        studentId: AARAV,
        studentIds: [AARAV, RIYA],
        schoolId: SCHOOL,
      },
    ]);
  });

  it("tells them of a change, a cancelled day and the whole of it cancelled", () => {
    const items = familyMeetingInfoItems(
      familyMeetings(
        [
          row({
            changed_at: "2026-11-09T10:00:00Z",
            days_off: [{ on: "2026-11-21", at: "2026-11-10T10:00:00Z" }],
          }),
        ],
        names,
      ),
      "2026-11-12",
    );
    expect(items.map((i) => i.what)).toEqual([
      "Mrs Sharma invited Aarav Sharma: Olympiad Maths class, every Saturday at 4 pm",
      "Mrs Sharma changed Olympiad Maths class: now every Saturday at 4 pm",
      "Olympiad Maths class on Saturday, 21 November 2026 is cancelled",
    ]);
    const cancelled = familyMeetingInfoItems(familyMeetings([row({ cancelled_at: "2026-11-11T10:00:00Z" })], names), "2026-11-12");
    expect(cancelled.map((i) => [i.what, i.href])).toEqual([
      ["Mrs Sharma invited Aarav Sharma: Olympiad Maths class, every Saturday at 4 pm", "/parent/calendar?on=2026-11-12"],
      ["Mrs Sharma cancelled Olympiad Maths class", "/parent/calendar"],
    ]);
  });
});
