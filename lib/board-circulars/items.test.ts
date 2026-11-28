import { describe, expect, it } from "vitest";
import { circularItems, CIRCULAR_COPY, couldntCheckToday, stillReading } from "./items";
import { circularMatches, type BoardCircular, type CircularReading } from "./read";

const TODAY = "2026-11-28";
const reading = (o: Partial<CircularReading> = {}): CircularReading => ({
  summary: "CBSE splits theory and internal marks.\nSchools upload both by 30 November.",
  action: "info",
  actBy: null,
  stages: [],
  everyClass: false,
  aboutAssessment: false,
  ...o,
});
const circular = (id: string, o: Partial<BoardCircular> = {}): BoardCircular => ({
  id,
  board: "cbse",
  title: `Circular ${id}`,
  publishedOn: "2026-11-20",
  foundAt: "2026-11-20T00:10:00Z",
  hasCopy: true,
  reading: reading(),
  ...o,
});

describe("the board's circulars as the person's items", () => {
  it("puts one to act on by a day still to come under Waiting for you, due that day, with Done", () => {
    const { waiting, information } = circularItems(
      "dev-school",
      [circular("a", { reading: reading({ action: "by_date", actBy: "2026-11-30", stages: ["secondary", "senior_secondary"], aboutAssessment: true }) })],
      TODAY,
    );
    expect(information).toEqual([]);
    expect(waiting).toEqual([
      {
        key: "circular:a:act-by",
        what: "CBSE: CBSE splits theory and internal marks.",
        detail: "Schools upload both by 30 November. · Classes 9 to 12 · This may change your report card layout.",
        dueOn: "2026-11-30",
        arrivedOn: "2026-11-20",
        arrived: null,
        urgent: false,
        href: "/dev-school/circulars#circular-a",
        action: CIRCULAR_COPY.done,
        clears: true,
      },
    ]);
  });

  it("puts the rest, and one whose day has passed, under For your information for 30 days", () => {
    const { waiting, information } = circularItems(
      "dev-school",
      [
        circular("info", { reading: reading({ everyClass: true }) }),
        circular("passed", { reading: reading({ action: "by_date", actBy: "2026-11-27" }) }),
        circular("old", { foundAt: "2026-10-01T00:10:00Z" }),
        circular("old-but-due", { foundAt: "2026-09-01T00:10:00Z", reading: reading({ action: "by_date", actBy: "2027-03-10" }) }),
      ],
      TODAY,
    );
    expect(information.map((i) => i.key)).toEqual(["circular:info", "circular:passed"]);
    expect(information[0]).toMatchObject({ detail: "Schools upload both by 30 November. · Every Class", action: CIRCULAR_COPY.open, arrivedAt: "2026-11-20T00:10:00Z" });
    expect(waiting.map((w) => w.key)).toEqual(["circular:old-but-due:act-by"]);
  });

  it("waits for a reading while Rahat is still reading, then shows one it could not read, or has no copy of, by its title", () => {
    const fresh = circular("fresh", { foundAt: "2026-11-28T00:10:00Z", reading: null });
    const yesterday = circular("y", { foundAt: "2026-11-27T00:10:00Z", reading: null });
    const unread = circular("u", { foundAt: "2026-11-26T00:10:00Z", reading: null });
    const noCopy = circular("n", { foundAt: "2026-11-28T00:10:00Z", reading: null, hasCopy: false });
    expect([fresh, yesterday, unread, noCopy].map((c) => stillReading(c, TODAY))).toEqual([true, true, false, false]);
    const { information } = circularItems("dev-school", [fresh, yesterday, unread, noCopy], TODAY);
    expect(information).toEqual([
      expect.objectContaining({ key: "circular:u", what: "CBSE: Circular u", detail: CIRCULAR_COPY.unread }),
      expect.objectContaining({ key: "circular:n", what: "CBSE: Circular n", detail: CIRCULAR_COPY.noCopy }),
    ]);
  });
});

describe("Rahat couldn't check CBSE today", () => {
  it("says so only when the last check failed, and was today's in India", () => {
    expect(couldntCheckToday({ checkedAt: "2026-11-27T23:40:00Z", failed: true }, TODAY)).toBe(true); // 05:10 on the 28th in India
    expect(couldntCheckToday({ checkedAt: "2026-11-27T00:10:00Z", failed: true }, TODAY)).toBe(false);
    expect(couldntCheckToday({ checkedAt: "2026-11-27T23:40:00Z", failed: false }, TODAY)).toBe(false);
    expect(couldntCheckToday(null, TODAY)).toBe(false);
  });
});

describe("the page's search", () => {
  it("finds every word in the title or the lines, case aside", () => {
    const c = circular("a", { title: "LOC correction 2026-27" });
    expect(circularMatches(c, "loc")).toBe(true);
    expect(circularMatches(c, "Internal  MARKS")).toBe(true);
    expect(circularMatches(c, "loc practical")).toBe(false);
    expect(circularMatches({ ...c, reading: null }, "marks")).toBe(false);
  });
});
