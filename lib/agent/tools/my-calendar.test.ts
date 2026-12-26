import { describe, expect, it, vi } from "vitest";
import { schoolDayIn, type CalendarDay, type DatedCalendar } from "@/lib/calendar/days";
import type { CalendarLeave, MyCalendarFacts } from "@/lib/my-calendar/build";
import type { MeetingSeries } from "@/lib/my-calendar/meetings";
import type { AudienceRow } from "@/lib/notices/compose";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import type { TeachingSlot } from "@/lib/timetable/my-lessons";
import { CARD_WAITING } from "../cards";
import { weekdaysFrom, type AddMeeting, type CancelMeeting } from "../changes/meetings";
import type { ServerSupabase, StaffToolContext } from "./context";
import { colleaguesNamed, meetingsNamed, myCalendarTools, noticedLines, REAL_MY_CALENDAR_READS, type MyCalendarReads } from "./my-calendar";

const india = (day: string, clock: string) => new Date(`${day}T${clock}:00+05:30`);

const SECTION_4A = "de000000-0000-4000-8000-000000000a41";
const OLYMPIAD = "de000000-0000-4000-8000-0000000000f1";
const CLASS_4 = "de000000-0000-4000-8000-0000000000b4";
const RAO = "de000000-0000-4000-8000-0000000000c2";
const VERMA = "de000000-0000-4000-8000-0000000000c3";
const AARAV = { id: "aaaaaaaa-0000-4000-8000-00000000aa01", name: "Aarav Sharma", admissionNo: "1023", place: "4-A" };

function ctx(codes: string[] = ["notices.send"]): StaffToolContext {
  return { db: {} as ServerSupabase, userId: "user-sharma", schoolId: "school-dev", slug: "dev-school", today: "2026-11-12", sections: async () => [], who: { admin: false, codes } };
}

function calendarDay(over: Partial<CalendarDay> & Pick<CalendarDay, "id" | "kind" | "name" | "startsOn" | "endsOn">): CalendarDay {
  return { wholeSchool: true, classLevelIds: [], marksDueOn: null, createdAt: "2026-10-01T00:00:00Z", ...over };
}

/** 2026-27, with the second and fourth Saturdays off: Saturday 14 November is one. */
const CALENDARS: DatedCalendar[] = [
  {
    startsOn: "2026-04-01",
    endsOn: "2027-03-31",
    calendar: {
      saturdays: "second_fourth_off",
      classSaturdays: new Map(),
      days: [calendarDay({ id: "kids", kind: "event", name: "Children's Day", startsOn: "2026-11-14", endsOn: "2026-11-14" })],
    },
  },
];

function meeting(over: Partial<MeetingSeries> = {}): MeetingSeries {
  return {
    id: "eeeeeeee-0000-4000-8000-0000000000e1",
    title: "Staff meeting",
    note: "",
    link: "https://meet.google.com/xqp-rvzt-kmn",
    place: null,
    startsOn: "2026-11-12",
    startsAt: "16:00",
    minutes: 60,
    weekdays: [],
    untilOn: null,
    organiserName: "Rakesh Rao",
    mine: false,
    organiserLeftOn: null,
    invitedAt: "2026-11-06T10:00:00Z",
    changedAt: null,
    cancelledAt: null,
    daysOff: [],
    myCantCome: [],
    cantCome: [],
    invited: null,
    ...over,
  };
}

const ROWS: AudienceRow[] = [
  { audience: "section", target_id: SECTION_4A, label: "4-A", sort_order: 1 },
  { audience: "group", target_id: OLYMPIAD, label: "Olympiad Maths", sort_order: 1 },
  { audience: "staff", target_id: null, label: "All staff", sort_order: 0 },
  { audience: "staff_classes", target_id: CLASS_4, label: "Class 4", sort_order: 4 },
];

function reads(o: { meetings?: MeetingSeries[]; leave?: CalendarLeave[]; reach?: { families: number; noSignIn: number; colleagues: number } | null; now?: Date; facts?: Partial<MyCalendarFacts>; teaching?: TeachingSlot[] } = {}) {
  return {
    now: () => o.now ?? india("2026-11-12", "10:00"),
    facts: vi.fn(async (): Promise<Omit<MyCalendarFacts, "meetings">> => ({
      today: "2026-11-12",
      now: o.now ?? india("2026-11-12", "10:00"),
      calendars: CALENDARS,
      classWords: () => "Whole school",
      reminders: [],
      tasks: [],
      rules: { closed: (d) => !schoolDayIn(CALENDARS, d, null).open, quiet: null },
      waiting: [],
      ...o.facts,
    })),
    meetings: vi.fn(async () => o.meetings ?? []),
    teaching: vi.fn(async () => o.teaching ?? []),
    leave: vi.fn(async () => o.leave ?? []),
    calendars: vi.fn(async () => CALENDARS),
    audiences: vi.fn(async () => ROWS),
    colleagues: vi.fn(async () => [
      { id: RAO, name: "Rakesh Rao" },
      { id: VERMA, name: "Sunita Verma" },
      { id: "de000000-0000-4000-8000-0000000000c4", name: "Sunil Verma" },
    ]),
    children: vi.fn(async (_c: StaffToolContext, search: string) => (search.toLowerCase().startsWith("aarav") ? [AARAV] : [])),
    reach: vi.fn(async () => (o.reach === undefined ? { families: 12, noSignIn: 2, colleagues: 1 } : o.reach)),
  } satisfies MyCalendarReads;
}

const tool = (name: string, r = reads(), c = ctx()) => myCalendarTools(c, r).find((t) => t.name === name)!;

const ADD = {
  title: "Olympiad Maths class",
  on: "2026-11-14",
  at: "4 pm",
  minutes: null as number | null,
  weekly: ["saturday"] as ("saturday" | "sunday")[] | null,
  until: null as string | null,
  link: "meet.google.com/abc-defg-hij" as string | null,
  place: null as string | null,
  note: null as string | null,
  invite: [{ who: "group" as const, names: ["Olympiad Maths"] }] as { who: string; names: string[] }[],
};

describe("my_calendar", () => {
  it("reads the person's days as My calendar draws them, leaving out days with nothing", async () => {
    const r = reads({ meetings: [meeting(), meeting({ id: "eeeeeeee-0000-4000-8000-0000000000e2", title: "Olympiad Maths class", mine: true, startsOn: "2026-11-07", weekdays: [6], untilOn: "2027-03-27", invited: [{ audience: "group", targets: [OLYMPIAD], label: "Parents of Olympiad Maths" }], cantCome: [{ on: "2026-11-14", name: "Aarav Sharma", family: true, at: "2026-11-10T10:00:00Z" }] })] });
    const out = await tool("my_calendar", r).run({ from: "2026-11-12", to: "2026-11-15" }, undefined);
    expect(out.output).toEqual({
      from: "Thursday, 12 November 2026",
      to: "Sunday, 15 November 2026",
      days: [
        { date: "Thursday, 12 November 2026", items: [{ meeting: "Staff meeting", times: "4 pm to 5 pm", setUpBy: "Rakesh Rao", repeats: "Once, on Thursday, 12 November 2026", join: "Join Meet" }] },
        {
          date: "Saturday, 14 November 2026",
          schoolClosed: "Second Saturday",
          items: [
            { schoolCalendar: "Event", what: "Children's Day", for: expect.any(String) },
            {
              meeting: "Olympiad Maths class",
              times: "4 pm to 5 pm",
              setUpBy: "this person",
              repeats: "Every Saturday until Saturday, 27 March 2027",
              join: "Join Meet",
              heldThoughSchoolIsClosed: "Second Saturday",
              invites: ["Parents of Olympiad Maths"],
              cantComeThisDay: ["Aarav Sharma"],
            },
          ],
        },
      ],
    });
    expect(out.line).toBe("3 on the calendar over 4 days");
    expect(out.links).toEqual([{ href: "/dev-school/calendar?on=2026-11-12", title: "Open My calendar" }]);
  });

  it("says when nothing is on, opens the month for a longer stretch, and refuses more than a month or dates the wrong way round", async () => {
    const quiet = await tool("my_calendar").run({ from: "2026-11-16", to: "2026-11-20" }, undefined);
    expect(quiet.output).toMatchObject({ days: [], nothing: expect.stringContaining("Nothing is on") });
    expect((await tool("my_calendar").run({ from: "2026-11-01", to: "2026-11-30" }, undefined)).links?.[0]?.href).toBe("/dev-school/calendar?view=month&on=2026-11-01");
    expect((await tool("my_calendar").run({ from: "2026-11-01", to: "2026-12-15" }, undefined)).line).toBe("Too many days");
    expect((await tool("my_calendar").run({ from: "2026-11-20", to: "2026-11-01" }, undefined)).line).toBe("Dates the wrong way round");
  });

  it("puts the person's own approved leave on its days, and reads none for the admin", async () => {
    const r = reads({ leave: [{ id: "lv1", typeName: "Casual leave", startsOn: "2026-11-16", endsOn: "2026-11-17", half: null, backOn: null }] });
    const out = await tool("my_calendar", r).run({ from: "2026-11-16", to: "2026-11-20" }, undefined);
    expect(r.leave).toHaveBeenCalledWith(expect.objectContaining({ userId: "user-sharma" }), "2026-11-16", "2026-11-20");
    expect(out.output).toMatchObject({
      days: [
        { date: "Monday, 16 November 2026", items: [{ onLeave: "Casual leave" }] },
        { date: "Tuesday, 17 November 2026", items: [{ onLeave: "Casual leave" }] },
      ],
    });
    const admin = reads();
    await tool("my_calendar", admin, { ...ctx(), who: { admin: true, codes: [] } }).run({ from: "2026-11-16", to: "2026-11-20" }, undefined);
    expect(admin.leave).not.toHaveBeenCalled();
  });
});

describe("my_calendar's lessons", () => {
  const lesson = (over: Partial<TeachingSlot>): TeachingSlot => ({
    key: `${over.day}:${over.period}`,
    day: "2026-11-12",
    lessonId: "l",
    period: "Period 1",
    startsAt: "08:00",
    endsAt: "08:40",
    what: "Mathematics, 4-A",
    room: "Room 4A",
    role: "teach",
    coverKind: null,
    teacher: null,
    away: false,
    coveredBy: null,
    ...over,
  });
  const WEEK = [
    lesson({}),
    lesson({ period: "Period 2", startsAt: "08:40", endsAt: "09:20", what: "Science, 4-A", away: true, coveredBy: { name: "Ms Rao", kind: "substitute" } }),
    lesson({ period: "Period 4", startsAt: "10:20", endsAt: "11:00", what: "Hindi, 5-A", room: null, role: "cover", coverKind: "supervision", teacher: "Mr Mehta" }),
  ];

  it("lists a teacher's lessons, one they are away for with who covers it, and a lesson they cover, reading the days asked", async () => {
    const r = reads({ teaching: WEEK });
    const out = await tool("my_calendar", r).run({ from: "2026-11-12", to: "2026-11-12" }, undefined);
    expect(r.teaching).toHaveBeenCalledWith(expect.objectContaining({ userId: "user-sharma" }), "2026-11-12", "2026-11-12");
    expect(out.output).toMatchObject({
      days: [
        {
          date: "Thursday, 12 November 2026",
          items: [
            { lesson: "Mathematics, 4-A", period: "Period 1", times: "8 am to 8:40 am", room: "Room 4A" },
            { lesson: "Science, 4-A", period: "Period 2", times: "8:40 am to 9:20 am", room: "Room 4A", away: true, takenBy: "Ms Rao", how: "substitute" },
            { lesson: "Hindi, 5-A", period: "Period 4", times: "10:20 am to 11 am", inPlaceOf: "Mr Mehta", how: "supervision" },
          ],
        },
      ],
    });
  });

  it("leaves out the lessons they simply teach over more than a week, as the month does, and keeps the rest", async () => {
    const out = await tool("my_calendar", reads({ teaching: WEEK })).run({ from: "2026-11-09", to: "2026-11-20" }, undefined);
    const items = (out.output as { days: { items?: { lesson?: string }[] }[] }).days.flatMap((d) => d.items ?? []).filter((i) => i.lesson);
    expect(items.map((i) => i.lesson)).toEqual(["Science, 4-A", "Hindi, 5-A"]);
    expect(out.links?.[0]?.href).toBe("/dev-school/calendar?view=month&on=2026-11-09");
  });
});

describe("my_calendar's lesson read", () => {
  it("reads nothing for the admin, and the person's own lessons by their own staff row otherwise", async () => {
    const admin = createMockSupabase({ user: { id: "u" }, responses: {} });
    expect(await REAL_MY_CALENDAR_READS.teaching({ ...ctx(), db: admin as never, who: { admin: true, codes: [] } }, "2026-11-12", "2026-11-12")).toEqual([]);
    expect(admin.calls).toHaveLength(0);
    const none = createMockSupabase({ user: { id: "u" }, responses: { "staff.select": { data: null }, "academic_sessions.select": { data: [] } } });
    expect(await REAL_MY_CALENDAR_READS.teaching({ ...ctx(), db: none as never }, "2026-11-12", "2026-11-12")).toEqual([]);
  });
});

describe("add_to_calendar", () => {
  it("proposes a weekly class for a teaching group until the session's last day, with the link's service and what it reaches", async () => {
    const r = reads();
    const out = await tool("add_to_calendar", r).run(ADD, undefined);
    expect(out.output).toEqual({ waiting: CARD_WAITING, reaches: "Reaches 12 families and 1 colleague." });
    expect(out.card).toMatchObject({ tool: "add_to_calendar", title: "Add to calendar", cannotUndo: true });
    const p = out.card!.proposal as AddMeeting;
    expect(p).toMatchObject({
      title: "Olympiad Maths class",
      startsOn: "2026-11-14",
      at: "4 pm",
      minutes: 60,
      untilOn: "2027-03-31",
      link: "https://meet.google.com/abc-defg-hij",
      invites: [{ audience: "group", targets: [OLYMPIAD], label: "Parents of Olympiad Maths" }],
      reaches: { families: 12, noSignIn: 2, colleagues: 1 },
    });
    expect(weekdaysFrom(p.days)).toEqual([6]);
    // Second and fourth Saturdays: the class still runs, and the card says so.
    expect(p.noticed?.lines[0]).toMatch(/^\d+ of its days fall when school is closed/);
    expect(r.reach).toHaveBeenCalledWith(expect.anything(), [{ audience: "group", targets: [OLYMPIAD] }]);
  });

  it("invites colleagues by name, honorifics aside, and staff groups, Sections and one child's parents", async () => {
    const out = await tool("add_to_calendar").run(
      {
        ...ADD,
        weekly: null,
        on: "2026-11-13",
        invite: [
          { who: "colleague", names: ["Mr Rao", "Sunita"] },
          { who: "staff_classes", names: ["class 4"] },
          { who: "section", names: ["4 a"] },
          { who: "child", names: ["Aarav"] },
        ],
      },
      undefined,
    );
    expect((out.card!.proposal as AddMeeting).invites).toEqual([
      { audience: "colleague", targets: [RAO], label: "Rakesh Rao" },
      { audience: "colleague", targets: [VERMA], label: "Sunita Verma" },
      { audience: "staff_classes", targets: [CLASS_4], label: "Teachers of Class 4" },
      { audience: "section", targets: [SECTION_4A], label: "Parents of 4-A" },
      { audience: "child", targets: [AARAV.id], label: "Aarav Sharma's parents" },
    ]);
    expect((out.card!.proposal as AddMeeting).days).toBeNull();
  });

  it("asks which when a name fits several or none, and names the groups the person may invite", async () => {
    const several = await tool("add_to_calendar").run({ ...ADD, invite: [{ who: "colleague", names: ["Verma"] }] }, undefined);
    expect(several.output).toMatchObject({ colleagues: ["Sunita Verma", "Sunil Verma"] });
    expect(several.card).toBeUndefined();
    const notMine = await tool("add_to_calendar").run({ ...ADD, invite: [{ who: "section", names: ["4-B"] }] }, undefined);
    expect(notMine.output).toEqual({ notProposed: "Not one this person may invite: 4-B.", choices: ["4-A"] });
    const noChild = await tool("add_to_calendar", reads(), ctx([])).run({ ...ADD, invite: [{ who: "child", names: ["Aarav"] }] }, undefined);
    expect(noChild.line).toBe("Not one of theirs");
    expect((noChild.output as { mayInvite: string[] }).mayInvite).not.toContain("child");
  });

  it("invites Aarav's parents for a teacher with no group of hers to invite and a child within her reach, named once among those she may invite", async () => {
    const oneChild = { ...reads(), audiences: vi.fn(async (): Promise<AudienceRow[]> => [{ audience: "child", target_id: null, label: "One child's parents", sort_order: 0 }]) };
    const card = await tool("add_to_calendar", oneChild).run({ ...ADD, invite: [{ who: "child", names: ["Aarav"] }] }, undefined);
    expect((card.card!.proposal as AddMeeting).invites).toEqual([expect.objectContaining({ audience: "child", targets: [AARAV.id] })]);
    const section = await tool("add_to_calendar", oneChild).run({ ...ADD, invite: [{ who: "section", names: ["4-A"] }] }, undefined);
    expect((section.output as { mayInvite: string[] }).mayInvite).toEqual(["child", "colleague"]);
    const oneGroup = { ...reads(), audiences: vi.fn(async (): Promise<AudienceRow[]> => [{ audience: "group", target_id: AARAV.id, label: "English, 3-A", sort_order: 1 }]) };
    const asBefore = await tool("add_to_calendar", oneGroup).run({ ...ADD, invite: [{ who: "section", names: ["4-A"] }] }, undefined);
    expect((asBefore.output as { mayInvite: string[] }).mayInvite).toEqual(["group", "child", "colleague"]);
  });

  it("refuses a day or a time that has passed, a link that is not one, and a group that reaches nobody", async () => {
    expect((await tool("add_to_calendar").run({ ...ADD, on: "2026-11-11" }, undefined)).line).toBe("A day that has passed");
    expect((await tool("add_to_calendar").run({ ...ADD, weekly: null, on: "2026-11-12", at: "9 am" }, undefined)).line).toBe("The time has passed");
    expect((await tool("add_to_calendar").run({ ...ADD, link: "my class link" }, undefined)).line).toBe("Not a joining link");
    expect((await tool("add_to_calendar").run({ ...ADD, at: "teatime" }, undefined)).line).toBe("Which time?");
    const nobody = await tool("add_to_calendar", reads({ reach: { families: 0, noSignIn: 0, colleagues: 0 } })).run(ADD, undefined);
    expect(nobody.card).toBeUndefined();
    expect(JSON.stringify(nobody.output)).toContain("an extra-lessons group with no children in it yet reaches no family");
    expect((await tool("add_to_calendar", reads({ reach: null })).run(ADD, undefined)).line).toBe("Out of reach");
  });

  it("says on the card when another of the person's meetings is at the same time, without refusing it", async () => {
    const out = await tool("add_to_calendar", reads({ meetings: [meeting()] })).run({ ...ADD, weekly: null, on: "2026-11-12", at: "4:30 pm", invite: [{ who: "staff", names: [] }] }, undefined);
    expect((out.card!.proposal as AddMeeting).noticed?.lines).toEqual(["You have Staff meeting at 4 pm that day."]);
  });
});

describe("cancel_meeting", () => {
  const olympiad = meeting({ id: "eeeeeeee-0000-4000-8000-0000000000e2", title: "Olympiad Maths class", mine: true, startsOn: "2026-11-07", weekdays: [6], untilOn: "2027-03-27", invited: [{ audience: "group", targets: [OLYMPIAD], label: "Parents of Olympiad Maths" }] });

  it("proposes cancelling one Saturday of the person's own weekly class, or all of it", async () => {
    const r = reads({ meetings: [olympiad, meeting()] });
    const one = await tool("cancel_meeting", r).run({ meeting: "olympiad class", on: "2026-11-14" }, undefined);
    expect(one.card).toMatchObject({ tool: "cancel_meeting", title: "Cancel a meeting", cannotUndo: true });
    expect(one.card!.proposal as CancelMeeting).toEqual({ meetingId: olympiad.id, title: "Olympiad Maths class", on: "2026-11-14", when: "Saturday, 14 November 2026, 4 pm to 5 pm" });
    expect(one.output).toEqual({ waiting: CARD_WAITING, invites: ["Parents of Olympiad Maths"] });
    const all = await tool("cancel_meeting", r).run({ meeting: "Olympiad Maths class", on: null }, undefined);
    expect((all.card!.proposal as CancelMeeting).on).toBeNull();
  });

  it("cancels one held once whole, and refuses a day it is not held, one cancelled, or one over", async () => {
    const own = meeting({ mine: true, title: "Meeting with Aarav's parents", startsOn: "2026-11-13" });
    const r = reads({ meetings: [own, { ...olympiad, daysOff: [{ on: "2026-11-21", at: "2026-11-12T04:00:00Z" }] }] });
    expect((await tool("cancel_meeting", r).run({ meeting: "Meeting with Aarav's parents", on: "2026-11-13" }, undefined)).card!.proposal).toMatchObject({ on: null });
    expect((await tool("cancel_meeting", r).run({ meeting: "Olympiad Maths class", on: "2026-11-15" }, undefined)).line).toBe("Not one of its days");
    expect((await tool("cancel_meeting", r).run({ meeting: "Olympiad Maths class", on: "2026-11-21" }, undefined)).line).toBe("Already cancelled");
    expect((await tool("cancel_meeting", reads({ meetings: [olympiad], now: india("2026-11-14", "17:30") })).run({ meeting: "Olympiad Maths class", on: "2026-11-14" }, undefined)).line).toBe("Over");
  });

  it("says a colleague's meeting is theirs to cancel, and names the person's own when none fits", async () => {
    const r = reads({ meetings: [olympiad, meeting()] });
    const theirs = await tool("cancel_meeting", r).run({ meeting: "staff meeting", on: null }, undefined);
    expect(theirs.line).toBe("Not theirs to cancel");
    expect(JSON.stringify(theirs.output)).toContain("set up by Rakesh Rao");
    // #664: Rahat said "she can say she can't make it on the meeting's card" without naming the button.
    expect((theirs.output as { notProposed: string }).notProposed).toContain('press "Can\'t come" on it in My calendar, and Rakesh Rao will see it.');
    expect(tool("cancel_meeting", r).description).toContain('presses "Can\'t come" on it in My calendar');
    const none = await tool("cancel_meeting", r).run({ meeting: "PTM", on: null }, undefined);
    expect(none.output).toEqual({ notProposed: 'No meeting or class of this person\'s still to come is called "PTM".', theirs: ["Olympiad Maths class"] });
  });
});

describe("matching names", () => {
  it("finds a colleague by any part of their name, and a meeting by its title or a part of it", () => {
    const people = [
      { id: "1", name: "Rakesh Rao" },
      { id: "2", name: "Raksha Mehta" },
    ];
    expect(colleaguesNamed(people, "Mrs. Rao").map((c) => c.id)).toEqual(["1"]);
    expect(colleaguesNamed(people, "Rak").map((c) => c.id)).toEqual(["1", "2"]);
    expect(colleaguesNamed(people, "Mr")).toEqual([]);
    expect(colleaguesNamed(people, "Raksha ma'am").map((c) => c.id)).toEqual(["2"]);
    expect(meetingsNamed([{ title: "Olympiad Maths class" }, { title: "Staff meeting" }], "olympiad maths").map((m) => m.title)).toEqual(["Olympiad Maths class"]);
  });

  it("notices a closed day of a meeting held once", () => {
    expect(noticedLines({ startsOn: "2026-11-14", startsAt: "16:00", minutes: 60, weekdays: [], untilOn: null }, CALENDARS, [], india("2026-11-12", "10:00"))).toEqual([
      "School is closed on Saturday, 14 November 2026 (Second Saturday). It is still held that day; you can cancel just that one later.",
    ]);
  });
});
