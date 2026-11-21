import { describe, expect, it } from "vitest";
import { schoolDayIn, type CalendarDay, type DatedCalendar } from "@/lib/calendar/days";
import type { FoundReminder } from "@/lib/reminders/view";
import type { WaitingItem } from "@/lib/waiting/items";
import { hasOwn, hourWords, monthDayWords, myCalendarDays, readOn, readView, shortWords, shownRange, weekHours, weekWords, type CalendarLeave, type MyCalendarFacts, type ShownDay } from "./build";
import type { TeachingSlot } from "@/lib/timetable/my-lessons";
import type { MeetingSeries } from "./meetings";

const india = (day: string, clock: string) => new Date(`${day}T${clock}:00+05:30`);

function calendarDay(over: Partial<CalendarDay> & Pick<CalendarDay, "id" | "kind" | "name" | "startsOn" | "endsOn">): CalendarDay {
  return { wholeSchool: true, classLevelIds: [], marksDueOn: null, createdAt: "2026-10-01T00:00:00Z", ...over };
}

const calendars: DatedCalendar[] = [
  {
    startsOn: "2026-04-01",
    endsOn: "2027-03-31",
    calendar: {
      saturdays: "second_fourth_off",
      classSaturdays: new Map(),
      days: [
        calendarDay({ id: "diwali", kind: "closed", name: "Diwali break", startsOn: "2026-11-09", endsOn: "2026-11-11" }),
        calendarDay({ id: "ut2", kind: "exam", name: "Unit Test 2", startsOn: "2026-11-12", endsOn: "2026-11-13", wholeSchool: false, classLevelIds: ["c9"], marksDueOn: "2026-11-20" }),
        calendarDay({ id: "kids", kind: "event", name: "Children's Day", startsOn: "2026-11-14", endsOn: "2026-11-14" }),
        calendarDay({ id: "trip", kind: "closed", name: "Class IX trip", startsOn: "2026-11-13", endsOn: "2026-11-13", wholeSchool: false, classLevelIds: ["c9"] }),
      ],
    },
  },
];

function reminder(over: Partial<FoundReminder>): FoundReminder {
  return { id: "r1", words: "Check Riya's medical form\nShe was ill in October", firstAt: india("2026-11-12", "08:00").toISOString(), repeats: null, dueAt: india("2026-11-12", "08:00").toISOString(), doneAt: null, stoppedAt: null, ...over };
}

function item(over: Partial<WaitingItem> & Pick<WaitingItem, "key" | "what">): WaitingItem {
  return { detail: null, dueOn: null, arrivedOn: "2026-11-01", arrived: null, urgent: false, href: "/dev-school", action: "Open", ...over };
}

function facts(over: Partial<MyCalendarFacts> = {}): MyCalendarFacts {
  return {
    today: "2026-11-12",
    now: india("2026-11-12", "10:00"),
    calendars,
    classWords: (ids) => (ids.length === 0 ? "Whole school" : ids.map((id) => (id === "c9" ? "Class IX" : id)).join(" and ")),
    reminders: [],
    tasks: [],
    rules: { closed: (d) => !schoolDayIn(calendars, d, null).open, quiet: null },
    waiting: [],
    meetings: [],
    ...over,
  };
}

function meeting(over: Partial<MeetingSeries> = {}): MeetingSeries {
  return {
    id: "m1",
    title: "Olympiad Maths class",
    note: "",
    link: "https://meet.google.com/xqp-rvzt-kmn",
    place: null,
    startsOn: "2026-11-07",
    startsAt: "16:00",
    minutes: 60,
    weekdays: [6],
    untilOn: "2027-03-27",
    organiserName: "Meera Sharma",
    mine: true,
    organiserLeftOn: null,
    invitedAt: "2026-11-06T10:00:00Z",
    changedAt: "2026-11-06T10:00:00Z",
    cancelledAt: null,
    daysOff: [],
    myCantCome: [],
    cantCome: [],
    invited: [{ audience: "group", targets: ["g1"], label: "Parents of Olympiad Maths" }],
    ...over,
  };
}

const week = shownRange("week", "2026-11-12");
const on = (days: ShownDay[], day: string) => days.find((d) => d.day === day)!;

describe("the days a view shows", () => {
  it("shows the week from Monday to Sunday, with arrows a week either side", () => {
    expect(week).toMatchObject({ from: "2026-11-09", to: "2026-11-15", label: "9 to 15 November 2026", previous: "2026-11-02", next: "2026-11-16", month: null });
    expect(week.days).toEqual(["2026-11-09", "2026-11-10", "2026-11-11", "2026-11-12", "2026-11-13", "2026-11-14", "2026-11-15"]);
    expect(shownRange("week", "2026-11-15").from).toBe("2026-11-09");
    expect(shownRange("week", "2026-11-16").from).toBe("2026-11-16");
  });

  it("shows a month as whole weeks, Monday before the 1st to Sunday after the last day", () => {
    const november = shownRange("month", "2026-11-12");
    expect(november).toMatchObject({ from: "2026-10-26", to: "2026-12-06", label: "November 2026", month: "2026-11", previous: "2026-10-01", next: "2026-12-01" });
    expect(november.days).toHaveLength(42);
    expect(shownRange("month", "2027-02-10")).toMatchObject({ from: "2027-02-01", to: "2027-02-28", previous: "2027-01-01", next: "2027-03-01" });
    expect(shownRange("month", "2026-12-31")).toMatchObject({ label: "December 2026", next: "2027-01-01" });
  });

  it("says a week across two months or two years in full", () => {
    expect(weekWords("2026-11-30", "2026-12-06")).toBe("30 November to 6 December 2026");
    expect(weekWords("2026-12-28", "2027-01-03")).toBe("28 December 2026 to 3 January 2027");
  });

  it("reads the view and the day from the address, a week of today when they are missing or wrong", () => {
    expect(readView("month")).toBe("month");
    expect(readView(undefined)).toBe("week");
    expect(readView(["month", "week"])).toBe("week");
    expect(readOn("2026-12-01", "2026-11-12")).toBe("2026-12-01");
    expect(readOn("2026-02-30", "2026-11-12")).toBe("2026-11-12");
    expect(readOn("next week", "2026-11-12")).toBe("2026-11-12");
    expect(readOn(undefined, "2026-11-12")).toBe("2026-11-12");
  });
});

describe("the school's days on My calendar", () => {
  const days = myCalendarDays(week, facts());

  it("shades a closed day and names why across the top, but not a plain Sunday", () => {
    expect(on(days, "2026-11-09")).toMatchObject({ closed: true });
    expect(on(days, "2026-11-09").allDay).toEqual([
      expect.objectContaining({ kind: "school", label: "School closed", what: "Diwali break", closed: true, detail: "Monday, 9 November 2026 to Wednesday, 11 November 2026 · Whole school" }),
    ]);
    expect(on(days, "2026-11-14")).toMatchObject({ closed: true });
    expect(on(days, "2026-11-14").allDay.map((e) => [e.label, e.what])).toEqual([
      ["School closed", "Second Saturday"],
      ["Event", "Children's Day"],
    ]);
    expect(on(days, "2026-11-15")).toMatchObject({ closed: true, allDay: [] });
    expect(on(days, "2026-11-12")).toMatchObject({ closed: false, today: true, inMonth: true });
  });

  it("lists an exam week with its marks date, and a day of only some Classes with them", () => {
    expect(on(days, "2026-11-13").allDay).toEqual([
      expect.objectContaining({ label: "Holiday or break", what: "Class IX trip", detail: "Friday, 13 November 2026 · Class IX", closed: false }),
      expect.objectContaining({ label: "Exam week", what: "Unit Test 2", marksDueOn: "2026-11-20", detail: "Thursday, 12 November 2026 to Friday, 13 November 2026 · Class IX" }),
    ]);
    expect(on(days, "2026-11-13").closed).toBe(false);
  });

  it("draws a month's days from the months beside it as not in the month", () => {
    const month = myCalendarDays(shownRange("month", "2026-11-12"), facts());
    expect(on(month, "2026-10-26").inMonth).toBe(false);
    expect(on(month, "2026-11-01").inMonth).toBe(true);
    expect(on(month, "2026-12-06").inMonth).toBe(false);
  });

  it("has nothing of the person's own when only the School calendar is there", () => {
    expect(hasOwn(days)).toBe(false);
  });
});

describe("the person's own things on My calendar", () => {
  it("puts each time a reminder goes off in the hours, in one line, due once its time has come", () => {
    const days = myCalendarDays(week, facts({ reminders: [reminder({ repeats: "daily" })] }));
    expect(on(days, "2026-11-12").timed).toEqual([
      expect.objectContaining({ kind: "reminder", at: "08:00", label: "8 am, reminder", what: "Check Riya's medical form", state: "due", when: "Thursday, 12 November 2026 at 8 am" }),
    ]);
    expect(on(days, "2026-11-15").timed).toEqual([expect.objectContaining({ state: "set" })]);
    expect(on(days, "2026-11-11").timed).toEqual([]);
    expect(hasOwn(days)).toBe(true);
  });

  it("marks a finished one-off as done", () => {
    const done = reminder({ firstAt: india("2026-11-10", "16:30").toISOString(), dueAt: null, doneAt: india("2026-11-10", "16:31").toISOString() });
    expect(on(myCalendarDays(week, facts({ reminders: [done] })), "2026-11-10").timed).toEqual([
      expect.objectContaining({ label: "4:30 pm, reminder, done", state: "done" }),
    ]);
  });

  it("puts the runs of a task Rahat runs for the person in the hours, never on a day the school is closed", () => {
    const task = { id: "t1", title: "Friday marks", weekdays: [1, 5], onDate: null, at: "13:00", stoppedAt: null, createdAt: "2026-10-01T00:00:00Z" };
    const days = myCalendarDays(week, facts({ tasks: [task] }));
    expect(on(days, "2026-11-13").timed).toEqual([
      expect.objectContaining({ kind: "task", at: "13:00", label: "1 pm, Rahat runs", what: "Friday marks", every: "Every Monday and Friday at 1 pm" }),
    ]);
    // Monday the 9th is in the Diwali break.
    expect(on(days, "2026-11-09").timed).toEqual([]);
  });

  it("puts promises and deadlines across the top of their day, urgent ones first, and leaves the rest of Waiting for you out", () => {
    const waiting = [
      item({ key: "promise:p1", what: "Send Unit Test 2 corrections to Kabir's father", dueOn: "2026-11-12", promise: "p1" }),
      item({ key: "notice:n1", what: "Sports Day volunteers", detail: "From the principal", dueOn: "2026-11-12", href: "/dev-school/notices/n1" }),
      item({ key: "notice:n2", what: "Fire drill forms", dueOn: "2026-11-12", urgent: true }),
      item({ key: "marks:t1", what: "Enter marks: Maths 4-A", dueOn: "2026-11-13", action: "Enter marks" }),
      item({ key: "register:s1:2026-11-12", what: "Your class: 4-A", dueOn: "2026-11-12" }),
      item({ key: "issue-request:x", what: "A document to issue", dueOn: "2026-11-12" }),
      item({ key: "notice:n3", what: "Next month's notice", dueOn: "2026-12-01" }),
      item({ key: "notice:n4", what: "No date", dueOn: null }),
    ];
    const days = myCalendarDays(week, facts({ waiting }));
    // Unit Test 2 (Class IX) is that day on the School calendar: it comes first.
    expect(on(days, "2026-11-12").allDay.map((e) => [e.kind, e.label, e.what])).toEqual([
      ["school", "Exam week", "Unit Test 2"],
      ["deadline", "Urgent, due", "Fire drill forms"],
      ["deadline", "Due", "Sports Day volunteers"],
      ["promise", "Promise", "Send Unit Test 2 corrections to Kabir's father"],
    ]);
    expect(on(days, "2026-11-12").allDay[2]).toMatchObject({ detail: "From the principal", href: "/dev-school/notices/n1", action: "Open" });
    expect(on(days, "2026-11-13").allDay.map((e) => e.what)).toContain("Enter marks: Maths 4-A");
  });

  it("leaves deadlines out when the owner's answer is that they stay off the calendar", () => {
    const waiting = [item({ key: "notice:n1", what: "Sports Day volunteers", dueOn: "2026-11-12" }), item({ key: "promise:p1", what: "Call Kabir's father", dueOn: "2026-11-12", promise: "p1" })];
    expect(on(myCalendarDays(week, facts({ waiting }), false), "2026-11-12").allDay.map((e) => e.kind)).toEqual(["school", "promise"]);
  });
});

describe("the week's hours", () => {
  it("runs from 7 am to 6 pm, and wider for anything outside them", () => {
    expect(weekHours(myCalendarDays(week, facts()))).toEqual([7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18]);
    const early = reminder({ dueAt: india("2026-11-13", "06:15").toISOString() });
    const late = reminder({ id: "r2", dueAt: india("2026-11-13", "21:00").toISOString() });
    const hours = weekHours(myCalendarDays(week, facts({ reminders: [early, late] })));
    expect(hours[0]).toBe(6);
    expect(hours.at(-1)).toBe(21);
  });

  it("names each hour as the rest of Rahat does", () => {
    expect([7, 12, 13, 0].map(hourWords)).toEqual(["7 am", "12 pm", "1 pm", "12 am"]);
  });
});

describe("an item in one line, for a day of the month", () => {
  it("leads with the time, or with what kind of item it is", () => {
    const days = myCalendarDays(
      week,
      facts({
        reminders: [reminder({})],
        waiting: [item({ key: "promise:p1", what: "Kabir's corrections", dueOn: "2026-11-12", promise: "p1" }), item({ key: "notice:n1", what: "UT 2 marks", dueOn: "2026-11-12", urgent: true })],
      }),
    );
    expect([...on(days, "2026-11-12").allDay, ...on(days, "2026-11-12").timed].map(shortWords)).toEqual([
      "Unit Test 2",
      "Urgent: UT 2 marks",
      "Promise: Kabir's corrections",
      "8 am Check Riya's medical form",
    ]);
    expect(on(days, "2026-11-09").allDay.map(shortWords)).toEqual(["Diwali break, closed"]);
  });
});

describe("meetings and classes on the calendar", () => {
  it("puts a weekly class on each of its days, in the hours, with Join named for its service", () => {
    const days = myCalendarDays(week, facts({ meetings: [meeting()] }));
    const sat = on(days, "2026-11-14").timed;
    expect(sat).toHaveLength(1);
    expect(sat[0]).toMatchObject({
      kind: "meeting",
      at: "16:00",
      label: "4 pm to 5 pm",
      what: "Olympiad Maths class",
      join: "Join on Google Meet",
      repeat: "Every Saturday until Saturday, 27 March 2027",
      invited: ["Parents of Olympiad Maths"],
      canChange: true,
      canCancelDay: true,
      cancelled: null,
    });
    expect(days.filter((d) => d.timed.length > 0).map((d) => d.day)).toEqual(["2026-11-14"]);
    expect(hasOwn(days)).toBe(true);
  });

  it("names a closed day beside a class held on it, since a holiday does not cancel it", () => {
    const days = myCalendarDays(week, facts({ meetings: [meeting({ weekdays: [2, 6] })] }));
    expect(on(days, "2026-11-10").timed[0]).toMatchObject({ kind: "meeting", closedWhy: "Diwali break" });
    expect(on(days, "2026-11-14").timed[0]).toMatchObject({ kind: "meeting", closedWhy: "Second Saturday" });
  });

  it("keeps a cancelled day on the calendar, marked, with nothing left to cancel", () => {
    const m = meeting({ daysOff: [{ on: "2026-11-14", at: "2026-11-12T04:00:00Z" }] });
    const e = on(myCalendarDays(week, facts({ meetings: [m] })), "2026-11-14").timed[0];
    expect(e).toMatchObject({ kind: "meeting", cancelled: "day", label: "4 pm, cancelled", canCancelDay: false });
    expect(shortWords(e)).toBe("Cancelled: Olympiad Maths class");
  });

  it("lets only the organiser change or cancel, and nothing once the day is over", () => {
    const theirs = on(myCalendarDays(week, facts({ meetings: [meeting({ mine: false, invited: null })] })), "2026-11-14").timed[0];
    expect(theirs).toMatchObject({ mine: false, canChange: false, canCancelDay: false, organiser: "Meera Sharma", invited: [] });
    const later = facts({ now: india("2026-11-14", "17:30"), meetings: [meeting()] });
    expect(on(myCalendarDays(week, later), "2026-11-14").timed[0]).toMatchObject({ over: true, canCancelDay: false, canChange: true });
  });

  it("gives someone invited I can't come for a day still on, and shows the organiser who can't come that day", () => {
    const theirs = meeting({ mine: false, invited: null, myCantCome: ["2026-11-14"] });
    const e = on(myCalendarDays(week, facts({ meetings: [theirs] })), "2026-11-14").timed[0];
    expect(e).toMatchObject({ iCantCome: true, canAnswer: true, cantCome: [] });
    const done = facts({ now: india("2026-11-14", "17:30"), meetings: [theirs] });
    expect(on(myCalendarDays(week, done), "2026-11-14").timed[0]).toMatchObject({ canAnswer: false });
    const own = meeting({
      cantCome: [
        { on: "2026-11-14", name: "Aarav Sharma", family: true, at: "2026-11-12T04:00:00Z" },
        { on: "2026-11-21", name: "Riya Verma", family: true, at: "2026-11-12T04:00:00Z" },
      ],
    });
    expect(on(myCalendarDays(week, facts({ meetings: [own] })), "2026-11-14").timed[0]).toMatchObject({ cantCome: ["Aarav Sharma"], iCantCome: false, canAnswer: false });
  });

  it("shows a one-off meeting on its day only", () => {
    const m = meeting({ weekdays: [], untilOn: null, startsOn: "2026-11-12", startsAt: "15:30", minutes: 45, link: null, place: "Room 12" });
    const days = myCalendarDays(week, facts({ meetings: [m] }));
    expect(on(days, "2026-11-12").timed[0]).toMatchObject({ label: "3:30 pm to 4:15 pm", join: null, place: "Room 12", repeat: "Once, on Thursday, 12 November 2026", weekly: false });
    expect(days.filter((d) => d.timed.length > 0)).toHaveLength(1);
  });
});

describe("the readability fixes of #642", () => {
  it("names the month of a day beside the month shown", () => {
    expect(monthDayWords("2026-10-26")).toBe("26 Oct");
    expect(monthDayWords("2026-12-01")).toBe("1 Dec");
  });

  it("says how often a repeating reminder comes back, and nothing for a one-off", () => {
    const daily = reminder({ repeats: "daily" });
    const days = myCalendarDays(week, facts({ reminders: [daily, reminder({ id: "r2" })] }));
    const [first, second] = on(days, "2026-11-12").timed;
    expect(first).toMatchObject({ kind: "reminder", every: "Every day at 8 am" });
    expect(second).toMatchObject({ kind: "reminder", every: null });
  });
});

describe("a teacher's lessons and covers on the calendar (docs/timetable.md, \"A teacher's own week\")", () => {
  function slot(over: Partial<TeachingSlot> & Pick<TeachingSlot, "key" | "day">): TeachingSlot {
    return {
      lessonId: "l1",
      period: "Period 2",
      startsAt: "08:40",
      endsAt: "09:20",
      what: "English, 3-A",
      room: "Room 12",
      role: "teach",
      coverKind: null,
      teacher: null,
      away: false,
      coveredBy: null,
      ...over,
    };
  }
  const teaching: TeachingSlot[] = [
    slot({ key: "lesson:l1:2026-11-12", day: "2026-11-12" }),
    slot({ key: "lesson:l1:2026-11-13", day: "2026-11-13", away: true, coveredBy: { name: "Ms Rao", kind: "substitute" } }),
    slot({ key: "cover:c1", day: "2026-11-13", lessonId: "l9", period: "Period 4", startsAt: "10:20", endsAt: "11:00", what: "Maths, 4-A", room: null, role: "cover", coverKind: "supervision", teacher: "Mr Mehta" }),
  ];

  it("puts each lesson in the week's hours at its bell time, with its period, times and room", () => {
    const days = myCalendarDays(week, facts({ teaching }));
    const thu = days.find((d) => d.day === "2026-11-12")!;
    expect(thu.timed).toEqual([
      expect.objectContaining({ kind: "lesson", at: "08:40", label: "8:40 am, Period 2", what: "English, 3-A", times: "8:40 am to 9:20 am", room: "Room 12", when: "Thursday, 12 November 2026, 8:40 am to 9:20 am" }),
    ]);
    const fri = days.find((d) => d.day === "2026-11-13")!;
    expect(fri.timed.map((e) => e.label)).toEqual(["8:40 am, Period 2, you're away", "10:20 am, Period 4, substitution"]);
    expect(hasOwn(days)).toBe(true);
  });

  it("keeps a cover and a lesson the person is away for in the month, and leaves the lessons they simply teach out", () => {
    const days = myCalendarDays(shownRange("month", "2026-11-12"), facts({ teaching }));
    expect(days.find((d) => d.day === "2026-11-12")!.timed).toEqual([]);
    expect(days.find((d) => d.day === "2026-11-13")!.timed.map(shortWords)).toEqual(["8:40 am Away: English, 3-A", "10:20 am Substitution: Maths, 4-A"]);
  });

  it("puts a lesson before a meeting at the same time, and leaves days outside the view out", () => {
    const at = slot({ key: "lesson:l1:2026-11-14", day: "2026-11-14", startsAt: "16:00", endsAt: "16:40" });
    const sat = myCalendarDays(week, facts({ teaching: [at, slot({ key: "lesson:l1:2026-11-30", day: "2026-11-30" })], meetings: [meeting()] })).find((d) => d.day === "2026-11-14")!;
    expect(sat.timed.map((e) => e.kind)).toEqual(["lesson", "meeting"]);
    expect(myCalendarDays(week, facts({ teaching: [slot({ key: "lesson:l1:2026-11-30", day: "2026-11-30" })] })).every((d) => d.timed.length === 0)).toBe(true);
  });
});

describe("the person's own approved leave", () => {
  const leave = (over: Partial<CalendarLeave> = {}): CalendarLeave => ({
    id: "lv1",
    typeName: "Casual leave",
    startsOn: "2026-11-09",
    endsOn: "2026-11-16",
    half: null,
    backOn: null,
    ...over,
  });
  const onLeave = (days: ShownDay[]) => days.flatMap((d) => d.allDay.filter((e) => e.kind === "leave").map((e) => [d.day, e.label, e.what]));

  it("marks each day the school is open as a day on leave, across the top, with its kind, and none the school is closed", () => {
    // 9 to 11 November is the Diwali break, 14 November the second Saturday, 15 November a Sunday.
    const days = myCalendarDays(week, facts({ leave: [leave()] }));
    expect(onLeave(days)).toEqual([
      ["2026-11-12", "On leave", "Casual leave"],
      ["2026-11-13", "On leave", "Casual leave"],
    ]);
    const thu = days.find((d) => d.day === "2026-11-12")!;
    // The School calendar's day comes first, then the leave.
    expect(thu.allDay.map((e) => e.kind)).toEqual(["school", "leave"]);
    expect(thu.allDay[1]).toEqual(expect.objectContaining({ key: "leave:lv1:2026-11-12", at: null, when: "Thursday, 12 November 2026", leaveId: "lv1", half: null }));
    expect(thu.timed).toEqual([]);
    expect(hasOwn(days)).toBe(true);
  });

  it("stops the day before they came back, when they did before its end", () => {
    expect(onLeave(myCalendarDays(week, facts({ leave: [leave({ backOn: "2026-11-13" })] })))).toEqual([["2026-11-12", "On leave", "Casual leave"]]);
    expect(onLeave(myCalendarDays(week, facts({ leave: [leave({ backOn: "2026-11-12" })] })))).toEqual([]);
  });

  it("says which half of a day, and reads in a line of the month", () => {
    const days = myCalendarDays(shownRange("month", "2026-11-12"), facts({ leave: [leave({ startsOn: "2026-11-13", endsOn: "2026-11-13", half: "first" }), leave({ id: "lv2", startsOn: "2026-11-16", endsOn: "2026-11-16", half: "periods" })] }));
    expect(onLeave(days)).toEqual([
      ["2026-11-13", "On leave, first half", "Casual leave"],
      ["2026-11-16", "On leave, some periods", "Casual leave"],
    ]);
    expect(days.find((d) => d.day === "2026-11-13")!.allDay.filter((e) => e.kind === "leave").map(shortWords)).toEqual(["On leave: Casual leave"]);
  });

  it("leaves out days outside the view", () => {
    expect(onLeave(myCalendarDays(week, facts({ leave: [leave({ startsOn: "2026-11-30", endsOn: "2026-12-04" })] })))).toEqual([]);
  });
});
