import { describe, expect, it } from "vitest";
import { checkReading, plannerPath, tickedAtFirst, type RawReading } from "./planner";

/**
 * Rahat's reading of a year planner, checked before the admin sees it: real
 * days inside the session, the school's own Classes, nothing already in the
 * calendar ticked again, and anything doubtful said.
 */

const SESSION = { startsOn: "2026-04-01", endsOn: "2027-03-31" };
const CLASSES = [
  { id: "nur", name: "Nursery" },
  { id: "c6", name: "Class VI" },
  { id: "c7", name: "Class VII" },
  { id: "c8", name: "Class VIII" },
];

type RawDay = RawReading["days"][number];
const day = (over: Partial<RawDay>): RawDay => ({
  kind: "closed",
  name: "Diwali break",
  starts_on: "2026-11-06",
  ends_on: "2026-11-10",
  whole_school: true,
  classes: [],
  unsure: false,
  note: null,
  ...over,
});
const read = (days: RawDay[], saturdays: RawReading["saturdays"] = "second_fourth_off", existing: Parameters<typeof checkReading>[1]["existing"] = []) =>
  checkReading({ saturdays, days }, { session: SESSION, classes: CLASSES, existing });

describe("where a planner's pages are stored", () => {
  it("files each page under the school, the session and the upload, as record_calendar_file expects", () => {
    expect(plannerPath("s1", "sess", "f1", 2, "image/jpeg")).toBe("s1/calendars/sess/f1-2.jpg");
    expect(plannerPath("s1", "sess", "f1", 1, "application/pdf")).toBe("s1/calendars/sess/f1-1.pdf");
  });
});

describe("checking a reading", () => {
  it("keeps a clear holiday as read, ticked, with the school's Saturdays", () => {
    const r = read([day({})]);
    expect(r.saturdays).toBe("second_fourth_off");
    expect(r.left).toBe(0);
    expect(r.days).toEqual([
      {
        key: "read-1",
        kind: "closed",
        name: "Diwali break",
        startsOn: "2026-11-06",
        endsOn: "2026-11-10",
        wholeSchool: true,
        classLevelIds: [],
        flags: [],
        note: null,
        already: false,
        noClasses: false,
      },
    ]);
    expect(tickedAtFirst(r.days[0]!)).toBe(true);
  });

  it("gives no Saturdays when the planner doesn't say clearly", () => {
    expect(read([], "unclear").saturdays).toBeNull();
  });

  it("matches the school's Classes by name, in the school's order, and says when one doesn't match", () => {
    const r = read([
      day({ kind: "exam", name: "Half-Yearly", whole_school: false, classes: ["class viii", " Class VI "] }),
      day({ kind: "exam", name: "Unit Test", whole_school: false, classes: ["VI", "Class IX"] }),
    ]);
    const [half, unit] = [r.days.find((d) => d.name === "Half-Yearly")!, r.days.find((d) => d.name === "Unit Test")!];
    expect(half.classLevelIds).toEqual(["c6", "c8"]);
    expect(half.flags).toEqual([]);
    expect(unit.classLevelIds).toEqual(["c6"]);
    expect(unit.flags).toEqual(["classes"]);
    expect(unit.noClasses).toBe(false);
  });

  it("leaves unticked a day for Classes Rahat couldn't match at all", () => {
    const r = read([day({ whole_school: false, classes: ["Balvatika"] })]);
    expect(r.days[0]).toMatchObject({ wholeSchool: false, classLevelIds: [], noClasses: true, flags: ["classes"] });
    expect(tickedAtFirst(r.days[0]!)).toBe(false);
  });

  it("calls every one of the school's Classes the whole school", () => {
    const r = read([day({ whole_school: false, classes: ["Nursery", "Class VI", "Class VII", "Class VIII"] })]);
    expect(r.days[0]).toMatchObject({ wholeSchool: true, classLevelIds: [] });
  });

  it("carries Rahat's doubt and its note, kept short", () => {
    const r = read([day({ unsure: true, note: `  The date is smudged. ${"x".repeat(300)}` })]);
    expect(r.days[0]!.flags).toEqual(["unsure"]);
    expect(r.days[0]!.note!.startsWith("The date is smudged.")).toBe(true);
    expect(r.days[0]!.note!.length).toBe(200);
    expect(read([day({ unsure: false, note: "ignored" })]).days[0]!.note).toBeNull();
  });

  it("shows a day with no readable last day, or one before its first, as one day", () => {
    const r = read([day({ ends_on: "2026-11-31" }), day({ name: "Holi", starts_on: "2027-03-04", ends_on: "2027-03-01" })]);
    expect(r.days.map((d) => [d.startsOn, d.endsOn, d.flags])).toEqual([
      ["2026-11-06", "2026-11-06", ["oneDay"]],
      ["2027-03-04", "2027-03-04", ["oneDay"]],
    ]);
  });

  it("cuts a break that runs past the session, and leaves out one wholly outside it", () => {
    const r = read([
      day({ name: "Summer vacation", starts_on: "2026-03-20", ends_on: "2026-04-05" }),
      day({ name: "Next year's camp", starts_on: "2027-05-01", ends_on: "2027-05-03" }),
    ]);
    expect(r.days).toHaveLength(1);
    expect(r.days[0]).toMatchObject({ name: "Summer vacation", startsOn: "2026-04-01", endsOn: "2026-04-05", flags: ["cut"] });
    expect(r.left).toBe(1);
  });

  it("leaves out lines with no real date, no name or an unknown kind, and repeats", () => {
    const r = read([
      day({ starts_on: "6 Nov" }),
      day({ name: "   " }),
      day({ kind: "picnic" as RawDay["kind"] }),
      day({}),
      day({ name: "DIWALI   BREAK" }),
    ]);
    expect(r.days).toHaveLength(1);
    expect(r.left).toBe(4);
  });

  it("marks what the calendar already has, left unticked", () => {
    const diwali = { kind: "closed" as const, startsOn: "2026-11-06", endsOn: "2026-11-10", wholeSchool: true, classLevelIds: [] };
    const r = read([day({ name: "Deepawali" })], "all", [diwali]);
    expect(r.days[0]!.already).toBe(true);
    expect(tickedAtFirst(r.days[0]!)).toBe(false);
    expect(read([day({ kind: "event" })], "all", [diwali]).days[0]!.already).toBe(false);
  });

  it("counts a day as already there only for the Classes the calendar has it for", () => {
    const exams = { kind: "exam" as const, name: "Half-yearly", starts_on: "2026-09-14", ends_on: "2026-09-19", whole_school: false };
    const forVI = { kind: "exam" as const, startsOn: "2026-09-14", endsOn: "2026-09-19", wholeSchool: false, classLevelIds: ["c6"] };
    const forVII = { ...forVI, classLevelIds: ["c7"] };
    const already = (classes: string[], existing: Parameters<typeof checkReading>[1]["existing"]) =>
      read([day({ ...exams, classes })], "all", existing).days[0]!.already;
    // Class VI's exam week does not cover Class VII's on the same dates.
    expect(already(["Class VII"], [forVI])).toBe(false);
    expect(already(["Class VI", "Class VII"], [forVI])).toBe(false);
    expect(already(["Class VI"], [forVI])).toBe(true);
    // Two days that together cover the Classes, or one for the whole school, do.
    expect(already(["Class VI", "Class VII"], [forVI, forVII])).toBe(true);
    expect(already(["Class VII"], [{ ...forVI, wholeSchool: true, classLevelIds: [] }])).toBe(true);
    // A whole-school line is not covered by a day for some Classes.
    expect(read([day({ ...exams, whole_school: true })], "all", [forVI]).days[0]!.already).toBe(false);
  });

  it("tidies and shortens names, and lists the days in date order", () => {
    const r = read([
      day({ name: "PTM", kind: "ptm", starts_on: "2026-07-11", ends_on: "2026-07-11" }),
      day({ name: `  Annual   ${"Sports ".repeat(20)}`, kind: "event", starts_on: "2026-12-02", ends_on: "2026-12-02" }),
      day({ name: "Summer vacation", starts_on: "2026-05-18", ends_on: "2026-06-30" }),
    ]);
    expect(r.days.map((d) => d.name.slice(0, 15))).toEqual(["Summer vacation", "PTM", "Annual Sports S"]);
    expect(r.days[2]!.name.length).toBeLessThanOrEqual(80);
    expect(r.days.map((d) => d.key)).toEqual(["read-1", "read-2", "read-3"]);
  });

  it("survives an answer of the wrong shape", () => {
    expect(checkReading({} as RawReading, { session: SESSION, classes: CLASSES, existing: [] })).toEqual({ saturdays: null, days: [], left: 0 });
  });
});
