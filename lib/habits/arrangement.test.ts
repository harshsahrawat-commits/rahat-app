import { describe, expect, it } from "vitest";
import {
  changeTarget,
  changeWords,
  exitInForce,
  habitWords,
  HABITS_PAGE_COPY,
  hourWords,
  MONTH_DAYS,
  stillLearning,
  type ChangeRow,
} from "./arrangement";
import { becauseLine } from "./quick-links";

// "How Rahat arranges your screens": the rules the page draws by and its
// words (docs/habits-plan.md, decisions 10, 14 and 16).

const SECTION = "0A0B0C0D-0000-4000-8000-000000000007";

const row = (value: unknown): ChangeRow => ({
  id: "c-1",
  key: "link",
  value,
  because: null,
  started_at: "2026-11-01T03:00:00Z",
});

describe("exitInForce", () => {
  it("holds no exit until the person turns one on", () => {
    expect(exitInForce([])).toBeNull();
  });

  it("names the exit in force, and \"Forget everything\" over the other it also holds", () => {
    expect(exitInForce(["stop_changing"])).toBe("stop_changing");
    expect(exitInForce(["forget_everything"])).toBe("forget_everything");
    expect(exitInForce(["stop_changing", "forget_everything"])).toBe("forget_everything");
  });
});

describe("stillLearning", () => {
  it("is the person's first month: no summary yet, or fewer than 20 days in it", () => {
    expect(stillLearning(null)).toBe(true);
    expect(stillLearning({ school_days: MONTH_DAYS - 1 })).toBe(true);
    expect(stillLearning({ school_days: MONTH_DAYS })).toBe(false);
    expect(stillLearning({ school_days: MONTH_DAYS + 5 })).toBe(false);
  });
});

describe("changeTarget", () => {
  it("reads the class chooser's and the list's order changes by their slot", () => {
    expect(changeTarget({ ...row({ slot: "prefill", night: "2026-10-31" }), key: "prefill" })).toEqual({ slot: "prefill" });
    expect(changeTarget({ ...row({ slot: "order", night: "2026-10-31" }), key: "order" })).toEqual({ slot: "order" });
  });

  it("reads a suggested Quick link to a page about nothing in particular", () => {
    expect(changeTarget(row({ slot: "link", screen: "/calendar", hour: 9, weekday: null }))).toEqual({
      slot: "link",
      screen: "/calendar",
      subjectKind: null,
      subjectId: null,
      hour: 9,
      weekday: null,
    });
  });

  it("reads a suggested Quick link about one record, its id in lower case", () => {
    expect(
      changeTarget(
        row({ slot: "link", screen: "/attendance/[sectionId]", subject_kind: "section", subject_id: SECTION, hour: 8, weekday: 2 }),
      ),
    ).toEqual({
      slot: "link",
      screen: "/attendance/[sectionId]",
      subjectKind: "section",
      subjectId: SECTION.toLowerCase(),
      hour: 8,
      weekday: 2,
    });
  });

  it("keeps an hour or weekday that is not a number out", () => {
    expect(changeTarget(row({ slot: "link", screen: "/calendar", hour: "8", weekday: "2" }))).toMatchObject({ hour: null, weekday: null });
  });

  it("draws nothing for a row it cannot read", () => {
    for (const value of [
      null,
      [],
      "link",
      {},
      { slot: "lead" },
      { slot: "link" },
      { slot: "link", screen: "calendar" },
      { slot: "link", screen: `/students/${SECTION}` },
      { slot: "link", screen: "/attendance/[sectionId]", subject_kind: "section" },
      { slot: "link", screen: "/attendance/[sectionId]", subject_id: SECTION },
      { slot: "link", screen: "/attendance/[sectionId]", subject_kind: "teacher", subject_id: SECTION },
      { slot: "link", screen: "/attendance/[sectionId]", subject_kind: "section", subject_id: "8-B" },
    ]) {
      expect(changeTarget(row(value)), JSON.stringify(value)).toBeNull();
    }
  });
});

describe("hourWords", () => {
  it("says the hour as a person in India says it", () => {
    expect(hourWords(0)).toBe("12 am");
    expect(hourWords(8)).toBe("8 am");
    expect(hourWords(11)).toBe("11 am");
    expect(hourWords(12)).toBe("12 pm");
    expect(hourWords(13)).toBe("1 pm");
    expect(hourWords(23)).toBe("11 pm");
  });
});

describe("habitWords", () => {
  it("says a habit of most days", () => {
    expect(habitWords({ hour: 8, weekday: null }, "8-B register")).toBe("Most days around 8 am, you open 8-B register");
  });

  it("says a habit of one weekday", () => {
    expect(habitWords({ hour: 14, weekday: 2 }, "the school calendar")).toBe(
      "Most Tuesdays around 2 pm, you open the school calendar",
    );
    expect(habitWords({ hour: 9, weekday: 7 }, "Notices")).toBe("Most Sundays around 9 am, you open Notices");
  });

  it("says a page Rahat cannot name for the person now in the past, without its name", () => {
    expect(habitWords({ hour: 8, weekday: null }, null)).toBe("Most days around 8 am, you opened a page you can no longer open");
  });

  it("says most days for a weekday it does not know", () => {
    expect(habitWords({ hour: 9, weekday: 0 }, "Notices")).toBe("Most days around 9 am, you open Notices");
    expect(habitWords({ hour: 9, weekday: 8 }, "Notices")).toBe("Most days around 9 am, you open Notices");
  });
});

describe("changeWords", () => {
  it("says a suggested Quick link with the same line the side menu shows under it", () => {
    const target = { slot: "link", screen: "/calendar", subjectKind: null, subjectId: null, hour: 15, weekday: null } as const;
    expect(changeWords(target, "School calendar")).toEqual({
      what: "School calendar in your Quick links",
      why: becauseLine(15, null),
    });
    expect(changeWords({ ...target, weekday: 3 }, "School calendar").why).toBe("You open it most Wednesdays");
  });

  it("says a suggested page the person cannot open now without naming it", () => {
    const target = { slot: "link", screen: "/attendance/[sectionId]", subjectKind: "section", subjectId: "x", hour: 8, weekday: null } as const;
    expect(changeWords(target, null).what).toBe(HABITS_PAGE_COPY.unnamedLink);
  });

  it("says the class chooser's and the list's changes in plain words", () => {
    expect(changeWords({ slot: "prefill" }, null).what).toMatch(/Take attendance for another class/);
    expect(changeWords({ slot: "order" }, null).what).toMatch(/Waiting for you/);
    for (const slot of ["prefill", "order"] as const) {
      expect(changeWords({ slot }, null).why.length).toBeGreaterThan(0);
    }
  });
});

describe("HABITS_PAGE_COPY", () => {
  it("keeps the two exits worded apart, and Put it back apart from Forget this", () => {
    const { changes, habits, exits } = HABITS_PAGE_COPY;
    expect(new Set([exits.stop, exits.forget, exits.again, changes.putBack, habits.forget]).size).toBe(5);
    expect(exits.forgetConfirm).toMatch(/can't be undone/);
  });
});
