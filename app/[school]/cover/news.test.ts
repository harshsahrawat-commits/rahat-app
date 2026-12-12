// Telling people about each cover (docs/timetable.md, "Telling people").
// Tuesday 17 November 2026, 8:00 am: Mrs Sharma (Class teacher of 3-A) is
// away; Ms Rao covers her English with 3-A in Period 2; Mr Mehta confirmed it.

import { describe, expect, it } from "vitest";
import { DEFAULT_TERMS } from "@/lib/terms";
import { inBell } from "@/lib/waiting/items";
import { coverNews, type CoverNewsFacts, type CoverNewsRow } from "./news";

const TODAY = "2026-11-17";

function row(over: Partial<CoverNewsRow> = {}): CoverNewsRow {
  return {
    id: "c1",
    lessonId: "eng-tue",
    onDate: TODAY,
    kind: "substitute",
    staffId: "rao",
    confirmedAt: "2026-11-17T01:45:00Z",
    confirmedBy: "mehta",
    cancelledAt: null,
    cancelledBy: null,
    cancelledWhy: null,
    teacherId: "sharma",
    period: "Period 2",
    startsAt: "08:40",
    endsAt: "09:20",
    lesson: "English, 3-A",
    sections: [{ id: "3a", label: "3-A" }],
    room: "Room 12",
    substitute: "Ms Rao",
    teacher: "Mrs Sharma",
    taught: true,
    dayClosed: false,
    teacherLeft: false,
    ...over,
  };
}

function facts(over: Partial<CoverNewsFacts> = {}): CoverNewsFacts {
  return { me: "rao", today: TODAY, now: "08:00", classSections: new Set(), registers: new Set(), ...over };
}

const news = (rows: CoverNewsRow[], over: Partial<CoverNewsFacts> = {}) => coverNews("dev-school", rows, facts(over), DEFAULT_TERMS);

describe("whoever covers", () => {
  it("is told on the day in Waiting for you, in the bell, opening My calendar on the day", () => {
    const { waiting, information } = news([row()]);
    expect(waiting).toEqual([
      expect.objectContaining({
        key: "cover-today:c1",
        what: "Substitution: Period 2, English, 3-A",
        detail: "Today, 8:40 am to 9:20 am, in Room 12 · Substitute for Mrs Sharma",
        dueOn: TODAY,
        href: "/dev-school/calendar?on=2026-11-17",
        action: "See it on your calendar",
      }),
    ]);
    expect(inBell(waiting[0]!, TODAY)).toBe(true);
    expect(information).toEqual([]);
  });

  it("is no longer told once the period is over, or once the cover is called off", () => {
    expect(news([row()], { now: "09:20" }).waiting).toEqual([]);
    expect(news([row({ cancelledAt: "2026-11-17T02:00:00Z", cancelledBy: "mehta", cancelledWhy: "changed" })]).waiting).toEqual([]);
  });

  it("is taken to the register by the earliest cover in a Section whose register their cover opens", () => {
    const first = row({ id: "c1", period: "Period 1", startsAt: "08:00", endsAt: "08:40" });
    const later = row({ id: "c2", period: "Period 3", startsAt: "09:20", endsAt: "10:00" });
    const { waiting } = news([later, first], { now: "07:50", registers: new Set(["3a"]) });
    expect(waiting.map((i) => [i.key, i.href, i.action])).toEqual([
      ["cover-today:c1", "/dev-school/sections/3a/attendance", "Take attendance"],
      ["cover-today:c2", "/dev-school/calendar?on=2026-11-17", "See it on your calendar"],
    ]);
  });

  it("is told before the day in For your information, from when it was confirmed, and not about one they confirmed themselves", () => {
    const thursday = row({ onDate: "2026-11-19", kind: "supervision", room: null });
    const { waiting, information } = news([thursday]);
    expect(waiting).toEqual([]);
    expect(information).toEqual([
      {
        key: "cover-yours:c1",
        what: "Your substitution: Period 2, English, 3-A on Thursday 19 November",
        detail: "8:40 am to 9:20 am · Supervision for Mrs Sharma",
        arrivedAt: "2026-11-17T01:45:00Z",
        href: "/dev-school/calendar?on=2026-11-19",
        action: "See it on your calendar",
      },
    ]);
    expect(news([row({ onDate: "2026-11-19", confirmedBy: "rao" })]).information).toEqual([]);
  });

  it("is told when it is called off, with why, unless they called it off, and not once the day has passed", () => {
    const off = row({ onDate: "2026-11-18", cancelledAt: "2026-11-17T03:00:00Z", cancelledBy: "mehta", cancelledWhy: "absence_withdrawn" });
    expect(news([off]).information).toEqual([
      expect.objectContaining({ key: "cover-off:c1", what: "Your substitution for Period 2, English, 3-A tomorrow is called off", detail: "Mrs Sharma is back.", arrivedAt: "2026-11-17T03:00:00Z" }),
    ]);
    expect(news([{ ...off, cancelledBy: "rao", cancelledWhy: "substitute_away" }]).information).toEqual([]);
    expect(news([off], { today: "2026-11-19" }).information).toEqual([]);
  });

  it("Mr Arun is told his substitution is called off when Mrs Sharma cancels her own absence herself (F-177)", () => {
    const off = row({ staffId: "arun", substitute: "Mr Arun", onDate: "2026-11-18", cancelledAt: "2026-11-17T03:00:00Z", cancelledBy: "sharma", cancelledWhy: "absence_withdrawn" });
    expect(news([off], { me: "arun" }).information).toEqual([
      expect.objectContaining({ key: "cover-off:c1", what: "Your substitution for Period 2, English, 3-A tomorrow is called off", detail: "Mrs Sharma is back." }),
    ]);
    // She pressed it herself, so it is no news to her.
    expect(news([off], { me: "sharma" }).information).toEqual([]);
  });

  it("is not told a cover was called off once it was given back to them", () => {
    const off = row({ id: "c1", onDate: "2026-11-18", cancelledAt: "2026-11-17T03:00:00Z", cancelledBy: "mehta", cancelledWhy: "cancelled" });
    const again = row({ id: "c2", onDate: "2026-11-18", confirmedAt: "2026-11-17T03:05:00Z" });
    expect(news([off, again]).information.map((i) => i.key)).toEqual(["cover-yours:c2"]);
    expect(news([off, again], { me: "sharma" }).information.map((i) => i.key)).toEqual(["cover-for-you:c2"]);
  });

  it("is told only of the latest when a cover changed for them is then called off (#871)", () => {
    const changed = row({ id: "c1", onDate: "2026-11-18", cancelledAt: "2026-11-17T03:00:00Z", cancelledBy: "mehta", cancelledWhy: "changed" });
    const then = row({ id: "c2", onDate: "2026-11-18", kind: "supervision", confirmedAt: "2026-11-17T03:00:00Z", cancelledAt: "2026-11-17T04:00:00Z", cancelledBy: "mehta", cancelledWhy: "cancelled" });
    expect(news([changed, then]).information.map((i) => [i.key, i.detail])).toEqual([["cover-off:c2", "Whoever arranges substitutions called it off."]]);
    expect(news([changed, then], { me: "sharma" }).information.map((i) => i.key)).toEqual(["cover-for-you-off:c2"]);
    // Its group closed from today after the period began: the newer cover stands, untaught, and nothing says it was called off.
    const kept = row({ id: "c2", kind: "supervision", confirmedAt: "2026-11-17T02:00:00Z", taught: false });
    const today = row({ id: "c1", cancelledAt: "2026-11-17T02:00:00Z", cancelledBy: "mehta", cancelledWhy: "changed" });
    expect(news([today, kept], { now: "10:00" })).toEqual({ waiting: [], information: [] });
  });
});

describe("the teacher who is away", () => {
  it("is told who covers her lesson, today or later, and not by a cover she confirmed herself", () => {
    const { waiting, information } = news([row()], { me: "sharma" });
    expect(waiting).toEqual([]);
    expect(information).toEqual([
      expect.objectContaining({
        key: "cover-for-you:c1",
        what: "Ms Rao takes your Period 2, English, 3-A today",
        detail: "Substitute · 8:40 am to 9:20 am, in Room 12",
        href: "/dev-school/calendar?on=2026-11-17",
      }),
    ]);
    expect(news([row({ confirmedBy: "sharma" })], { me: "sharma" }).information).toEqual([]);
  });

  it("is told it no longer stands when the one covering is away too or it was called off, but not when it changed hands or she came back", () => {
    const off = (why: CoverNewsRow["cancelledWhy"]) => row({ cancelledAt: "2026-11-17T02:30:00Z", cancelledBy: "mehta", cancelledWhy: why });
    expect(news([off("substitute_away")], { me: "sharma" }).information.map((i) => [i.key, i.what, i.detail])).toEqual([
      ["cover-for-you-off:c1", "Ms Rao no longer takes your Period 2, English, 3-A today", "Ms Rao is away then too. Whoever arranges substitutions for this Class can choose someone else."],
    ]);
    expect(news([off("cancelled")], { me: "sharma" }).information.map((i) => i.detail)).toEqual(["Whoever arranges substitutions for this Class called it off."]);
    expect(news([off("changed"), off("absence_withdrawn"), off("lesson_ended")], { me: "sharma" }).information).toEqual([]);
  });
});

describe("whoever arranged it", () => {
  // Mr Mehta (Substitution in Charge for Classes 1 to 5) confirmed Ms Rao for Mrs Sharma's English; Mrs Sharma then cancels her absence herself.
  const back = row({ onDate: "2026-11-18", cancelledAt: "2026-11-17T03:00:00Z", cancelledBy: "sharma", cancelledWhy: "absence_withdrawn" });

  it("Mr Mehta reads that Mrs Sharma is back and that the substitution he arranged is called off, opening the Substitution page on that day (F-281, F-177)", () => {
    expect(news([back], { me: "mehta" }).information).toEqual([
      {
        key: "cover-arranged-off:c1",
        what: "Mrs Sharma is back tomorrow",
        detail: "Ms Rao's substitution for Period 2, English, 3-A is called off.",
        arrivedAt: "2026-11-17T03:00:00Z",
        href: "/dev-school/cover?on=2026-11-18",
        action: "Open Substitution",
      },
    ]);
  });

  it("reads one line for her whole day back, the earliest period first, however many substitutions it called off", () => {
    const p1 = row({ id: "c9", lessonId: "eng-p1", onDate: "2026-11-18", period: "Period 1", startsAt: "08:00", staffId: "iyer", substitute: "Mr Iyer", cancelledAt: "2026-11-17T03:00:00Z", cancelledBy: "sharma", cancelledWhy: "absence_withdrawn" });
    expect(news([back, p1], { me: "mehta" }).information).toEqual([
      expect.objectContaining({
        key: "cover-arranged-off:c1",
        what: "Mrs Sharma is back tomorrow",
        detail: "2 substitutions are called off: Mr Iyer for Period 1, English, 3-A; Ms Rao for Period 2, English, 3-A.",
      }),
    ]);
  });

  it("is not told what they did themselves, nor anything but her being back, nor of a day that has passed", () => {
    expect(news([{ ...back, cancelledBy: "mehta" }], { me: "mehta" }).information).toEqual([]);
    expect(news([{ ...back, cancelledBy: "rao", cancelledWhy: "substitute_away" }], { me: "mehta" }).information).toEqual([]);
    expect(news([back], { me: "mehta", today: "2026-11-19" }).information).toEqual([]);
    // Marked away again since, with a substitute confirmed again: the newer substitution speaks for it.
    const again = row({ id: "c2", onDate: "2026-11-18", staffId: "iyer", substitute: "Mr Iyer", confirmedAt: "2026-11-17T04:00:00Z" });
    expect(news([back, again], { me: "mehta" }).information.map((i) => i.key)).toEqual([]);
    // Someone who arranged their own substitute (they are the substitute too) reads the substitute's line only.
    expect(news([{ ...back, confirmedBy: "rao" }], { me: "rao" }).information.map((i) => i.key)).toEqual(["cover-off:c1"]);
  });
});

describe("the Class teacher", () => {
  it("is told of a cover in her Section, opening Your Class, and of nothing once it is called off", () => {
    const maths = row({ teacherId: "iyer", teacher: "Mr Iyer", lesson: "Maths, 3-A" });
    expect(news([maths], { me: "sharma", classSections: new Set(["3a"]) }).information).toEqual([
      expect.objectContaining({
        key: "cover-class:c1",
        what: "Ms Rao takes Period 2 in 3-A today",
        detail: "Maths, 3-A · Mr Iyer is away · 8:40 am to 9:20 am, in Room 12",
        href: "/dev-school/your-class?section=3a",
        action: "Open Your Class",
      }),
    ]);
    expect(news([{ ...maths, cancelledAt: "2026-11-17T02:30:00Z", cancelledBy: "mehta", cancelledWhy: "cancelled" }], { me: "sharma", classSections: new Set(["3a"]) }).information).toEqual([]);
  });

  it("is told Mr Iyer has left the school, not that he is away, when the substitute takes a lesson of his after his last day", () => {
    const maths = row({ teacherId: "iyer", teacher: "Mr Iyer", lesson: "Maths, 3-A", teacherLeft: true });
    expect(news([maths], { me: "sharma", classSections: new Set(["3a"]) }).information).toEqual([
      expect.objectContaining({ key: "cover-class:c1", detail: "Maths, 3-A · Mr Iyer has left the school · 8:40 am to 9:20 am, in Room 12" }),
    ]);
  });

  it("tells nobody else, and tells a Class teacher who covers it or whose lesson it is only once", () => {
    expect(news([row()], { me: "kapoor" })).toEqual({ waiting: [], information: [] });
    expect(news([row({ onDate: "2026-11-18" })], { me: "rao", classSections: new Set(["3a"]) }).information.map((i) => i.key)).toEqual(["cover-yours:c1"]);
    expect(news([row()], { me: "sharma", classSections: new Set(["3a"]) }).information.map((i) => i.key)).toEqual(["cover-for-you:c1"]);
  });
});

describe("a lesson the school does not teach that day", () => {
  it("makes no item for a cover still standing, as on a day made a holiday after it was confirmed (#868)", () => {
    const later = row({ onDate: "2026-11-18", taught: false, dayClosed: true });
    expect(news([later])).toEqual({ waiting: [], information: [] });
    expect(news([later], { me: "sharma" })).toEqual({ waiting: [], information: [] });
    expect(news([later], { me: "sharma", classSections: new Set(["3a"]) })).toEqual({ waiting: [], information: [] });
    expect(news([row({ taught: false, dayClosed: true })])).toEqual({ waiting: [], information: [] });
  });

  it("still tells whoever covered it that a cover called off because its group closed is off, and why", () => {
    const ended = row({ onDate: "2026-11-19", taught: false, cancelledAt: "2026-11-17T04:00:00Z", cancelledBy: "admin", cancelledWhy: "lesson_ended" });
    expect(news([ended]).information.map((i) => [i.key, i.what, i.detail])).toEqual([
      ["cover-off:c1", "Your substitution for Period 2, English, 3-A on Thursday 19 November is called off", "The lesson's group has closed."],
    ]);
  });

  it("tells nobody a cover was called off on a day the calendar closed, as when the one covering is then away or it changed", () => {
    const away = row({ onDate: "2026-11-19", taught: false, dayClosed: true, cancelledAt: "2026-11-17T04:00:00Z", cancelledBy: "rao", cancelledWhy: "substitute_away" });
    expect(news([away], { me: "sharma" })).toEqual({ waiting: [], information: [] });
    const changed = row({ id: "c1", onDate: "2026-11-19", taught: false, dayClosed: true, cancelledAt: "2026-11-17T04:00:00Z", cancelledBy: "mehta", cancelledWhy: "changed" });
    const again = row({ id: "c2", onDate: "2026-11-19", taught: false, dayClosed: true, kind: "supervision", confirmedAt: "2026-11-17T04:00:00Z" });
    expect(news([changed, again])).toEqual({ waiting: [], information: [] });
    expect(news([changed, again], { me: "sharma" })).toEqual({ waiting: [], information: [] });
  });

  it("tells the substitute a class came back to its own teacher, also when they are the one who said she was back", () => {
    const ended = row({ onDate: "2026-11-19", cancelledAt: "2026-11-17T04:00:00Z", cancelledBy: "rao", cancelledWhy: "plan_ended" });
    expect(news([ended]).information.map((i) => [i.key, i.what, i.detail])).toEqual([
      ["cover-off:c1", "Your substitution for Period 2, English, 3-A on Thursday 19 November is called off", "Its own teacher teaches it again: their leave ends earlier than planned."],
    ]);
    // Any other reason: whoever called it off is not told what they did.
    expect(news([{ ...ended, cancelledWhy: "cancelled" }])).toEqual({ waiting: [], information: [] });
  });

  it("tells the substitute the timetable changed for that day when a leaving teacher's class is handed over, also when they pressed Apply", () => {
    const handed = row({ onDate: "2026-11-19", cancelledAt: "2026-11-17T04:00:00Z", cancelledBy: "rao", cancelledWhy: "notice_plan" });
    expect(news([handed]).information.map((i) => [i.key, i.what, i.detail])).toEqual([
      ["cover-off:c1", "Your substitution for Period 2, English, 3-A on Thursday 19 November is called off", "The timetable changed for that day, so this substitution is no longer needed."],
    ]);
  });

  it("tells the substitute the new timetable no longer has the lesson when the admin's upload took it off (audit F-157)", () => {
    const replaced = row({ onDate: "2026-11-19", cancelledAt: "2026-11-17T04:00:00Z", cancelledBy: "admin", cancelledWhy: "timetable_replaced" });
    expect(news([replaced]).information.map((i) => [i.key, i.what, i.detail])).toEqual([
      ["cover-off:c1", "Your substitution for Period 2, English, 3-A on Thursday 19 November is called off", "The new timetable no longer has this lesson."],
    ]);
    // The admin who uploaded the file knows what it did.
    expect(news([replaced], { me: "admin" }).information).toEqual([]);
  });

  it("tells both when whoever arranges cover called it off because the calendar now closes the day (docs/recheck.md)", () => {
    const closed = row({ onDate: "2026-11-19", taught: false, dayClosed: true, cancelledAt: "2026-11-17T04:00:00Z", cancelledBy: "mehta", cancelledWhy: "school_closed" });
    expect(news([closed]).information.map((i) => [i.key, i.what, i.detail])).toEqual([
      ["cover-off:c1", "Your substitution for Period 2, English, 3-A on Thursday 19 November is called off", "The school is closed that day now."],
    ]);
    expect(news([closed], { me: "sharma" }).information.map((i) => [i.key, i.what, i.detail])).toEqual([
      ["cover-for-you-off:c1", "Ms Rao no longer takes your Period 2, English, 3-A on Thursday 19 November", "The school is closed that day now."],
    ]);
    // Whoever called it off is not told what they did.
    expect(news([closed], { me: "mehta" }).information).toEqual([]);
    // The closure taken back and the cover left off: neither is told the school is closed.
    const reopened = { ...closed, dayClosed: false, taught: false };
    const said = "It was called off when the school closed that day. That day is a school day again.";
    expect(news([reopened]).information.map((i) => [i.key, i.detail])).toEqual([["cover-off:c1", said]]);
    expect(news([reopened], { me: "sharma" }).information.map((i) => [i.key, i.detail])).toEqual([["cover-for-you-off:c1", said]]);
  });

  it("still tells both that a cover is off when it was called off before a timetable change ended its lesson", () => {
    // The lesson must stand uncovered before it can end, so the cover is called off first; its day is still a school day.
    const moved = row({ onDate: "2026-11-19", taught: false, cancelledAt: "2026-11-17T04:00:00Z", cancelledBy: "mehta", cancelledWhy: "cancelled" });
    expect(news([moved]).information.map((i) => i.key)).toEqual(["cover-off:c1"]);
    expect(news([moved], { me: "sharma" }).information.map((i) => [i.key, i.detail])).toEqual([["cover-for-you-off:c1", "Whoever arranges substitutions for this Class called it off."]]);
  });
});
