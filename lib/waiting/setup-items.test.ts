import { describe, expect, it } from "vitest";
import { DEFAULT_TERMS, termsFor } from "@/lib/terms";
import { bellCount, inBell, standing } from "./items";
import { namesInWords, NEXT_SESSION_DAYS, setupCopy, setupItems, type SetupFacts } from "./setup-items";

const TODAY = "2026-10-29";

function facts(over: Partial<SetupFacts> = {}): SetupFacts {
  return {
    current: { name: "2026-27", endsOn: "2027-03-31" },
    nextSetUp: true,
    noClassTeacher: [],
    untaught: [],
    leaving: [],
    noCalendar: [],
    alone: [],
    clubPlaces: null,
    ...over,
  };
}

const items = (over: Partial<SetupFacts> = {}, today = TODAY) => setupItems("dev-school", facts(over), today, DEFAULT_TERMS);

describe("the admin's set-up gaps (the owner, 29 October 2026: a safeguard)", () => {
  it("says nothing when the set-up has no gap", () => {
    expect(items()).toEqual([]);
  });

  it("makes no current session Urgent, opening Session and terms", () => {
    const [item] = items({ current: null });
    expect(item).toMatchObject({ what: "No current session", urgent: true, href: "/dev-school/admin/session" });
    expect(standing(item!, TODAY)).toBe("urgent");
  });

  it("makes a current session that has ended Urgent too, and asks nothing of the next one", () => {
    const list = items({ current: { name: "2025-26", endsOn: "2026-03-31" }, nextSetUp: false });
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ what: "The current session has ended", urgent: true });
    expect(list[0]!.detail).toBe("2025-26 ended on 31 Mar 2026. Make the next one current.");
  });

  it("asks for nothing else while no session is running", () => {
    const gaps = { noClassTeacher: ["6-A"], untaught: ["Hindi in 6-A"] };
    expect(items({ current: null, ...gaps }).map((i) => i.key)).toEqual(["setup:no-session"]);
    expect(items({ current: { name: "2025-26", endsOn: "2026-03-31" }, ...gaps }).map((i) => i.key)).toEqual([
      "setup:session-ended:2026-03-31",
    ]);
  });

  it("asks for the next session on the current one's last day, in the bell from 30 days before", () => {
    const [item] = items({ nextSetUp: false });
    expect(item).toMatchObject({
      what: "The next session isn't set up",
      detail: "2026-27 ends on 31 Mar 2027",
      dueOn: "2027-03-31",
      startsBefore: NEXT_SESSION_DAYS,
    });
    expect(inBell(item!, TODAY)).toBe(false);
    expect(inBell(item!, "2027-03-01")).toBe(true);
    expect(inBell(item!, "2027-02-28")).toBe(false);
  });

  it("lists the Sections with no Class teacher on one card, due today, in the school's words", () => {
    const [item] = items({ noClassTeacher: ["6-A", "7-C", "8-B"] });
    expect(item).toMatchObject({
      what: "3 Sections have no Class teacher",
      detail: "6-A, 7-C and 8-B. Nobody is reminded to take their register.",
      dueOn: TODAY,
      href: "/dev-school/admin/staff/class-teachers",
      action: "Open Staff",
    });
    const divisions = termsFor({ termForClass: "Standard", termForSection: "Division" });
    expect(setupItems("dev-school", facts({ noClassTeacher: ["6-A", "7-C"] }), TODAY, divisions)[0]!.what).toBe(
      "2 Divisions have no Class teacher",
    );
    expect(items({ noClassTeacher: ["8-B"] })[0]).toMatchObject({
      what: "8-B has no Class teacher",
      detail: "Nobody is reminded to take its register.",
    });
  });

  it("lists the subjects nobody teaches on one card, due today", () => {
    expect(items({ untaught: ["Mathematics in 6-A"] })[0]).toMatchObject({
      what: "Nobody teaches Mathematics in 6-A",
      detail: null,
      dueOn: TODAY,
      href: "/dev-school/admin/teaching",
      action: "Open",
    });
    expect(items({ untaught: ["Mathematics in 6-A", "Hindi in 7-C"] })[0]).toMatchObject({
      what: "2 subjects have nobody teaching them",
      detail: "Mathematics in 6-A and Hindi in 7-C",
    });
  });

  it("gives each teacher leaving with nobody after a card of their own, due their last day", () => {
    const list = items({
      leaving: [
        { id: "a1", name: "Mrs Kapoor", kind: "class_teacher", where: "8-B", lastDay: "2026-10-31" },
        { id: "a2", name: "Mr Rao", kind: "subject", where: "Mathematics in 6-A", lastDay: "2026-11-20" },
      ],
    });
    expect(list.map((i) => [i.key, i.what, i.dueOn])).toEqual([
      ["setup:leaving:a1", "Mrs Kapoor is Class teacher of 8-B until 31 Oct 2026", "2026-10-31"],
      ["setup:leaving:a2", "Mr Rao teaches Mathematics in 6-A until 20 Nov 2026", "2026-11-20"],
    ]);
    expect(list[0]!.detail).toBe("Nobody takes over the day after.");
    // Class teachers are given on the Staff page; subjects on Who teaches what.
    expect(list.map((i) => [i.href, i.action])).toEqual([
      ["/dev-school/admin/staff/class-teachers", "Open Staff"],
      ["/dev-school/admin/teaching", "Open"],
    ]);
    // The bell's own window: the 31st enters on the 29th; the 20th waits.
    expect(bellCount(list, TODAY)).toBe(1);
  });
});

describe("the calendar's set-up (the school calendar flow)", () => {
  it("asks for the current session's calendar today, opening Calendar", () => {
    const [item] = items({ noCalendar: [{ name: "2026-27", startsOn: "2026-04-01", current: true }] });
    expect(item).toMatchObject({
      key: "setup:no-calendar:2026-04-01",
      what: "Set up the calendar for 2026-27",
      detail: "Which Saturdays you open, your holidays and breaks, and your exam weeks.",
      dueOn: TODAY,
      href: "/dev-school/admin/calendar",
      action: "Open Calendar",
    });
    expect(inBell(item!, TODAY)).toBe(true);
  });

  it("asks for the next session's calendar by its first day, in the bell from 30 days before", () => {
    const [item] = items({ noCalendar: [{ name: "2027-28", startsOn: "2027-04-01", current: false }] });
    expect(item).toMatchObject({ what: "Set up the calendar for 2027-28", dueOn: "2027-04-01", startsBefore: NEXT_SESSION_DAYS });
    expect(item!.detail).toBe("It starts on 1 Apr 2027. Which Saturdays you open, your holidays and breaks, and your exam weeks.");
    expect(inBell(item!, "2027-03-01")).toBe(false);
    expect(inBell(item!, "2027-03-02")).toBe(true);
  });

  it("asks for nothing about calendars while no session is running", () => {
    expect(items({ current: null, noCalendar: [{ name: "2026-27", startsOn: "2026-04-01", current: true }] })).toHaveLength(1);
  });
});

describe("a department down to one person (docs/departments.md)", () => {
  it("gives each switched-on department with one person in it today a card, with no deadline, opening that department", () => {
    const list = items({
      alone: [
        { id: "d-office", department: "Office", name: "Mrs Rao" },
        { id: "d-finance", department: "Finance", name: "Ms Kapoor" },
      ],
    });
    expect(list).toEqual([
      expect.objectContaining({
        key: "setup:alone:d-office",
        what: "Mrs Rao is the only one in the Office who can sign in",
        detail: "If they are away, its work waits. Put in a second person who can sign in.",
        dueOn: null,
        href: "/dev-school/admin/departments#department-d-office",
        action: "Open Departments",
      }),
      expect.objectContaining({ key: "setup:alone:d-finance", what: "Ms Kapoor is the only one in Finance who can sign in" }),
    ]);
    // A heads-up, not trouble: it waits in the list without ringing the bell.
    expect(inBell(list[0]!, TODAY)).toBe(false);
    expect(standing(list[0]!, TODAY)).toBe("later");
  });

  it("waits, like the year's other gaps, while no session is running", () => {
    expect(items({ current: null, alone: [{ id: "d-finance", department: "Finance", name: "Ms Kapoor" }] })).toHaveLength(1);
  });
});

describe("names on a card", () => {
  it("lists up to five, then says how many more", () => {
    expect(namesInWords([])).toBe("");
    expect(namesInWords(["6-A"])).toBe("6-A");
    expect(namesInWords(["6-A", "7-C"])).toBe("6-A and 7-C");
    expect(namesInWords(["1-A", "2-A", "3-A", "4-A", "5-A"])).toBe("1-A, 2-A, 3-A, 4-A and 5-A");
    expect(namesInWords(["1-A", "2-A", "3-A", "4-A", "5-A", "6-A", "7-A"])).toBe("1-A, 2-A, 3-A, 4-A, 5-A and 2 more");
  });
});

// #1387: the words arrive as data, so the screen-words check never sees them.
describe("the buttons on Anita's set-up cards in Waiting for you", () => {
  it("are one or two words each, as every button is (the owner, 8 December 2026)", () => {
    const copy = setupCopy(DEFAULT_TERMS);
    const buttons = [copy.openSession, copy.openCalendar, copy.openTeaching, copy.openStaff, copy.openDepartments];
    for (const words of buttons) expect(words.split(/\s+/).length, words).toBeLessThanOrEqual(2);
    expect(copy.openSession).toBe("Open");
    expect(copy.openTeaching).toBe("Open");
  });
});

describe("the places of the clubs families chose (the owner, 22 December 2026)", () => {
  it("once families have chosen their clubs, asks for the places until they are given, in the bell from that day, opening the list of who gets which club", () => {
    const [item, ...rest] = items({ clubPlaces: { round: "r1", lastDay: "2026-10-28" } });
    expect(rest).toEqual([]);
    expect(item).toEqual({
      key: "setup:club-places:r1",
      what: "Give the clubs their places",
      detail: "Families chose until 28 Oct 2026. They read their child's club once you give the places.",
      dueOn: TODAY,
      arrivedOn: TODAY,
      arrived: null,
      urgent: false,
      href: "/dev-school/admin/clubs/choices/places",
      action: "Give places",
    });
    expect(inBell(item!, TODAY)).toBe(true);
  });
});
