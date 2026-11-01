import { describe, expect, it } from "vitest";
import type { DatedCalendar } from "@/lib/calendar/days";
import { BELL_COPY, bellCount, inBell, inOrder, inSchoolDays, standing, startBy, whenWords, type WaitingItem } from "./items";

// A Tuesday.
const TODAY = "2026-11-10";

function item(over: Partial<WaitingItem> = {}): WaitingItem {
  return {
    key: "k",
    what: "Something",
    detail: null,
    dueOn: null,
    arrivedOn: TODAY,
    arrived: null,
    urgent: false,
    href: "/dev-school",
    action: "Open",
    ...over,
  };
}

describe("the bell's window: today plus the next two days", () => {
  it("counts an item due on Thursday from Tuesday, and not on Monday", () => {
    const thursday = item({ dueOn: "2026-11-12" });
    expect(startBy(thursday)).toBe("2026-11-10");
    expect(inBell(thursday, "2026-11-10")).toBe(true);
    expect(inBell(thursday, "2026-11-09")).toBe(false);
  });

  it("counts a bigger job from its own lead: 30 days before for the next session (the owner, 29 October 2026)", () => {
    const sessionEnd = item({ dueOn: "2027-03-31", startsBefore: 30 });
    expect(startBy(sessionEnd)).toBe("2027-03-01");
    expect(inBell(sessionEnd, "2027-03-01")).toBe(true);
    expect(inBell(sessionEnd, "2027-02-28")).toBe(false);
    expect(standing(sessionEnd, "2027-02-28")).toBe("later");
  });

  it("counts an item due today, and one past its deadline", () => {
    expect(inBell(item({ dueOn: TODAY }), TODAY)).toBe(true);
    expect(inBell(item({ dueOn: "2026-11-01" }), TODAY)).toBe(true);
  });

  it("counts an undated item a person sent from the day it arrived", () => {
    expect(inBell(item({ arrived: "Asked", arrivedOn: "2026-11-07" }), TODAY)).toBe(true);
    expect(inBell(item({ arrived: "Asked", arrivedOn: TODAY }), TODAY)).toBe(true);
  });

  it("leaves out an undated item nobody sent", () => {
    expect(inBell(item({ arrived: null }), TODAY)).toBe(false);
  });

  it("always counts an urgent item, whatever its date", () => {
    expect(inBell(item({ urgent: true, dueOn: "2026-12-31" }), TODAY)).toBe(true);
  });

  it("counts only what is in the bell", () => {
    const items = [item({ dueOn: TODAY }), item({ dueOn: "2026-11-20" }), item({ arrived: "Sent" }), item()];
    expect(bellCount(items, TODAY)).toBe(2);
  });
});

describe("the order: Urgent, Due soon, then the rest, each by date", () => {
  it("pins urgent first, then what is due soonest, then the rest", () => {
    const later = item({ key: "later", dueOn: "2026-11-25" });
    const soon = item({ key: "soon", dueOn: "2026-11-11" });
    const today = item({ key: "today", dueOn: TODAY });
    const urgent = item({ key: "urgent", urgent: true, dueOn: "2026-11-30" });
    const asked = item({ key: "asked", arrived: "Asked", arrivedOn: "2026-11-08" });
    expect(inOrder([later, soon, today, urgent, asked], TODAY).map((i) => i.key)).toEqual([
      "urgent",
      "asked",
      "today",
      "soon",
      "later",
    ]);
  });

  it("puts two registers due today in the order of their Sections", () => {
    const b = item({ key: "b", what: "Your class: 8-B", dueOn: TODAY });
    const a = item({ key: "a", what: "Your class: 10-A", dueOn: TODAY });
    const c = item({ key: "c", what: "Your class: 8-A", dueOn: TODAY });
    expect(inOrder([b, a, c], TODAY).map((i) => i.key)).toEqual(["c", "b", "a"]);
  });

  it("names each item's place", () => {
    expect(standing(item({ urgent: true }), TODAY)).toBe("urgent");
    expect(standing(item({ dueOn: TODAY }), TODAY)).toBe("soon");
    expect(standing(item({ dueOn: "2026-11-20" }), TODAY)).toBe("later");
  });

  it("breaks a tie by habit only when given one, before the words and never across a standing or a day", () => {
    const marks = item({ key: "marks", what: "Enter marks: Science", dueOn: TODAY, href: "/s/marks/t1" });
    const register = item({ key: "register", what: "Your class: 8-B", dueOn: TODAY, href: "/s/sections/a/attendance" });
    const notice = item({ key: "notice", what: "A notice", dueOn: TODAY, href: "/s/notices/n1" });
    const tomorrow = item({ key: "tomorrow", what: "Your class: 8-B", dueOn: "2026-11-11", href: "/s/sections/a/attendance" });
    const urgent = item({ key: "urgent", what: "Zebra", urgent: true, dueOn: "2026-11-30", href: "/s/z" });
    const hours: Record<string, number> = { "/s/sections/a/attendance": 8, "/s/marks/t1": 14, "/s/z": 23 };
    const rank = (i: WaitingItem) => hours[i.href] ?? null;
    const all = [tomorrow, notice, marks, register, urgent];
    // Without one: the words decide.
    expect(inOrder(all, TODAY).map((i) => i.key)).toEqual(["urgent", "notice", "marks", "register", "tomorrow"]);
    // With one: the register at 8 before the marks at 2 in the afternoon,
    // both before the notice the person has no habit for; the urgent item and
    // tomorrow's stay where their standing and day put them.
    expect(inOrder(all, TODAY, rank).map((i) => i.key)).toEqual(["urgent", "register", "marks", "notice", "tomorrow"]);
  });

  it("leaves the list it was given as it was", () => {
    const items = [item({ key: "x", dueOn: "2026-11-20" }), item({ key: "y", dueOn: TODAY })];
    inOrder(items, TODAY);
    expect(items.map((i) => i.key)).toEqual(["x", "y"]);
  });
});

describe("when, in words", () => {
  it("says how far off the deadline is", () => {
    expect(whenWords(item({ dueOn: TODAY }), TODAY)).toBe("Due today");
    expect(whenWords(item({ dueOn: "2026-11-11" }), TODAY)).toBe("Due tomorrow");
    expect(whenWords(item({ dueOn: "2026-11-12" }), TODAY)).toBe("Due in 2 days");
    expect(whenWords(item({ dueOn: "2026-11-14" }), TODAY)).toBe("Due 14 Nov 2026");
    expect(whenWords(item({ dueOn: "2026-11-08" }), TODAY)).toBe("Overdue: due 8 Nov 2026");
  });

  it("says how long an undated item a person sent has waited, never Due today", () => {
    expect(whenWords(item({ arrived: "Asked", arrivedOn: "2026-11-07" }), TODAY)).toBe("Asked 3 days ago");
    expect(whenWords(item({ arrived: "Applied", arrivedOn: "2026-11-09" }), TODAY)).toBe("Applied yesterday");
    expect(whenWords(item({ arrived: "Sent", arrivedOn: TODAY }), TODAY)).toBe("Sent today");
  });

  it("says nothing for an undated item nobody sent", () => {
    expect(whenWords(item(), TODAY)).toBeNull();
  });
});

describe("the bell's words", () => {
  it("puts the count before the tab title only when there is one", () => {
    expect(BELL_COPY.title(2, "Rahat")).toBe("(2) Rahat");
    expect(BELL_COPY.title(0, "Rahat")).toBe("Rahat");
  });

  it("names the count for a screen reader", () => {
    expect(BELL_COPY.label(0)).toBe("Waiting for you: nothing today");
    expect(BELL_COPY.label(3)).toBe("Waiting for you: 3");
  });
});

describe("the bell's window in school days, once the session has a calendar", () => {
  const SESSION = { startsOn: "2026-04-01", endsOn: "2027-03-31" };
  // Second and fourth Saturdays off.
  const calendar = (saturdays: "second_fourth_off" | null): DatedCalendar[] => [
    { ...SESSION, calendar: { saturdays, classSaturdays: new Map(), days: [] } },
  ];

  it("counts an item due on Monday from the Thursday before when Saturday is off", () => {
    const [monday] = inSchoolDays([item({ dueOn: "2026-11-16" })], calendar("second_fourth_off"));
    expect(startBy(monday!)).toBe("2026-11-12");
    expect(inBell(monday!, "2026-11-12")).toBe(true);
    expect(inBell(monday!, "2026-11-11")).toBe(false);
  });

  it("keeps ordinary days with no calendar, for an undated item, and for a bigger job's own lead", () => {
    expect(startBy(inSchoolDays([item({ dueOn: "2026-11-16" })], calendar(null))[0]!)).toBe("2026-11-14");
    expect(startBy(inSchoolDays([item({ dueOn: "2026-11-16" })], [])[0]!)).toBe("2026-11-14");
    expect(inSchoolDays([item()], calendar("second_fourth_off"))[0]!.startsOn).toBeUndefined();
    expect(startBy(inSchoolDays([item({ dueOn: "2027-03-31", startsBefore: 30 })], calendar("second_fourth_off"))[0]!)).toBe("2027-03-01");
  });
});
