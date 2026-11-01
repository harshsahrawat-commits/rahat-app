import { describe, expect, it } from "vitest";
import type { WaitingItem } from "@/lib/waiting/items";
import {
  GUESS_COPY,
  inHabitOrder,
  isoWeekday,
  NO_GUESSES,
  parseHabits,
  pathOf,
  prefillSection,
  REGISTER_SCREEN,
  usualHours,
  type Guesses,
  type SummaryHabit,
} from "./guesses";

// The pre-fill by habit and the tie-break, as a page applies them once the
// night has switched them on (habits_switch_guesses(); the switching and the
// scores are lib/habits/nightly.integration.test.ts's).

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
// 10 November 2026 is a Tuesday (ISO 2).
const TUESDAY = "2026-11-10";
const THURSDAY = "2026-11-12";

function habit(over: Partial<SummaryHabit> = {}): SummaryHabit {
  return { key: "k", screen: REGISTER_SCREEN, subjectKind: null, subjectId: null, weekday: null, hour: 8, days: 20, ...over };
}

function item(over: Partial<WaitingItem> = {}): WaitingItem {
  return {
    key: "k",
    what: "Something",
    detail: null,
    dueOn: TUESDAY,
    arrivedOn: TUESDAY,
    arrived: null,
    urgent: false,
    href: "/sunrise",
    action: "Open",
    ...over,
  };
}

describe("parseHabits: a summary's habits as the night writes them", () => {
  it("reads every-day and weekday habits, and leaves out anything else", () => {
    const habits = parseHabits([
      { key: "a", screen: REGISTER_SCREEN, subject_kind: "section", subject_id: id(1).toUpperCase(), hour: 8, days: 18, of: 20, since: "2026-10-01" },
      { key: "b", screen: "/your-class", weekday: 2, hour: 14, days: 4, of: 4 },
      { key: "c", screen: "/students/1f0c2a4e-5b6d-4e7f-8a9b-0c1d2e3f4a5b", hour: 9, days: 3 },
      { key: "d", screen: "/your-class", weekday: 9, hour: 9, days: 3 },
      { key: "e", screen: "/your-class", hour: 24, days: 3 },
      { key: "f", screen: REGISTER_SCREEN, subject_id: "not-an-id", hour: 8, days: 3 },
      { key: "g", screen: REGISTER_SCREEN, subject_kind: "pupil", subject_id: id(1), hour: 8, days: 3 },
      "not a habit",
    ]);
    expect(habits).toEqual([
      { key: "a", screen: REGISTER_SCREEN, subjectKind: "section", subjectId: id(1), weekday: null, hour: 8, days: 18 },
      { key: "b", screen: "/your-class", subjectKind: null, subjectId: null, weekday: 2, hour: 14, days: 4 },
    ]);
    expect(parseHabits(null)).toEqual([]);
    expect(parseHabits({})).toEqual([]);
  });
});

describe("isoWeekday", () => {
  it("numbers Monday 1 to Sunday 7", () => {
    expect(isoWeekday("2026-11-09")).toBe(1);
    expect(isoWeekday(TUESDAY)).toBe(2);
    expect(isoWeekday("2026-11-15")).toBe(7);
  });
});

describe("the pre-fill by habit: the Section taken on this weekday", () => {
  const own = habit({ subjectId: id(1) });
  const tuesdays = habit({ subjectId: id(2), weekday: 2, hour: 9, days: 5 });
  const thursdays = habit({ subjectId: id(3), weekday: 4, hour: 10, days: 5 });

  it("chooses Tuesday's Section on a Tuesday and Thursday's on a Thursday", () => {
    expect(prefillSection([own, tuesdays, thursdays], TUESDAY)).toBe(id(2));
    expect(prefillSection([own, tuesdays, thursdays], THURSDAY)).toBe(id(3));
  });

  it("chooses nothing on a day with no weekday habit", () => {
    expect(prefillSection([own, tuesdays, thursdays], "2026-11-11")).toBeNull();
  });

  it("never chooses the person's own Section, which waits for them every day", () => {
    const ownOnTuesdays = habit({ subjectId: id(1), weekday: 2, days: 9 });
    expect(prefillSection([own, ownOnTuesdays], TUESDAY)).toBeNull();
    expect(prefillSection([own, ownOnTuesdays, tuesdays], TUESDAY)).toBe(id(2));
  });

  it("prefers the most days, then the earlier hour, then the Section's id, as the night does", () => {
    const fewer = habit({ subjectId: id(4), weekday: 2, hour: 7, days: 4 });
    const later = habit({ subjectId: id(5), weekday: 2, hour: 11, days: 5 });
    expect(prefillSection([fewer, later, tuesdays], TUESDAY)).toBe(id(2));
    const sameHour = habit({ subjectId: id(6), weekday: 2, hour: 9, days: 5 });
    expect(prefillSection([sameHour, tuesdays], TUESDAY)).toBe(id(2));
  });

  it("guesses only a Section's register", () => {
    expect(prefillSection([habit({ screen: "/sections/[sectionId]", subjectId: id(2), weekday: 2 })], TUESDAY)).toBeNull();
  });

  it("says in one line what it chose and why, never the hour", () => {
    expect(GUESS_COPY.prefill("7-C", 2)).toBe("Rahat chose 7-C because you take its register most Tuesdays.");
  });
});

describe("the tie-break: the pages the person usually opens, at their earliest hour", () => {
  it("keeps every-day habits and today's weekday's, by address", () => {
    const hours = usualHours(
      [
        habit({ subjectId: id(1), hour: 8 }),
        habit({ subjectId: id(1), weekday: 2, hour: 7 }),
        habit({ screen: "/your-class", hour: 14 }),
        habit({ screen: "/marks", weekday: 4, hour: 9 }),
        habit({ screen: "/students/[studentId]", hour: 9 }),
      ],
      "sunrise",
      TUESDAY,
    );
    expect([...hours]).toEqual([
      [`/sunrise/sections/${id(1)}/attendance`, 7],
      ["/sunrise/your-class", 14],
    ]);
  });

  it("matches an item by its address alone", () => {
    expect(pathOf("/sunrise/admissions?status=submitted")).toBe("/sunrise/admissions");
    expect(pathOf("/sunrise/notices/x#top")).toBe("/sunrise/notices/x");
  });

  const register = item({ key: "register", what: "Your class: 8-B", href: `/sunrise/sections/${id(1)}/attendance` });
  const marks = item({ key: "marks", what: "Enter marks: Science", href: "/sunrise/marks/groups/g1" });
  const applications = item({ key: "applications", what: "Applications to look at", href: "/sunrise/admissions?status=submitted" });
  const on = (habits: SummaryHabit[]): Guesses => ({ order: id(90), prefill: null, habits });

  it("puts the usual work first and names its change only when that moved something", () => {
    const guesses = on([habit({ subjectId: id(1), hour: 8 }), habit({ screen: "/admissions", hour: 10 })]);
    const out = inHabitOrder([marks, applications, register], TUESDAY, "sunrise", guesses);
    expect(out.items.map((i) => i.key)).toEqual(["register", "applications", "marks"]);
    expect(out.order).toBe(id(90));
  });

  it("names no change when the usual order is the plain one", () => {
    const guesses = on([habit({ screen: "/admissions", hour: 8 }), habit({ screen: "/marks/groups/[groupId]", hour: 9 })]);
    const out = inHabitOrder([register, applications], TUESDAY, "sunrise", guesses);
    expect(out.items.map((i) => i.key)).toEqual(["applications", "register"]);
    expect(out.order).toBeNull();
  });

  it("keeps the plain order while the tie-break is off", () => {
    const out = inHabitOrder([marks, applications, register], TUESDAY, "sunrise", {
      ...NO_GUESSES,
      habits: [habit({ subjectId: id(1), hour: 8 })],
    });
    expect(out.items.map((i) => i.key)).toEqual(["applications", "marks", "register"]);
    expect(out.order).toBeNull();
  });
});
