import { describe, expect, it } from "vitest";
import { dueDayHeading, handedInLine, homeworkByDay, type HomeworkItem, setLine } from "./by-day";

const TODAY = "2027-01-05"; // a Tuesday

const piece = (id: string, title: string, dueOn: string): HomeworkItem => ({
  id,
  title,
  body: "Write page 12 again",
  dueOn,
  setBy: "Mrs Rao",
  setAt: "2027-01-04T05:30:00Z",
  changedAt: null,
  files: [],
});

describe("homework under the day it is due", () => {
  it("shows what is due today and later first, the soonest first, and the days gone by after, the newest first", () => {
    const { ahead, past } = homeworkByDay(
      [
        piece("late", "Maths", "2027-01-11"),
        piece("old", "Hindi", "2026-12-18"),
        piece("today", "English", TODAY),
        piece("newer", "Hindi", "2027-01-04"),
        piece("soon", "Hindi", "2027-01-07"),
      ],
      TODAY,
    );
    expect(ahead.map((d) => d.items.map((i) => i.id))).toEqual([["today"], ["soon"], ["late"]]);
    expect(past.map((d) => d.items.map((i) => i.id))).toEqual([["newer"], ["old"]]);
  });

  it("keeps two subjects due the same day under one heading, in the order given", () => {
    const { ahead } = homeworkByDay([piece("h", "Hindi", "2027-01-07"), piece("m", "Maths", "2027-01-07")], TODAY);
    expect(ahead).toHaveLength(1);
    expect(ahead[0]!.heading).toBe("Thursday 7 January");
    expect(ahead[0]!.items.map((i) => i.title)).toEqual(["Hindi", "Maths"]);
  });

  it("names today and tomorrow", () => {
    expect(dueDayHeading("2027-01-05", TODAY)).toBe("Today, Tuesday 5 January");
    expect(dueDayHeading("2027-01-06", TODAY)).toBe("Tomorrow, Wednesday 6 January");
    expect(dueDayHeading("2027-01-07", TODAY)).toBe("Thursday 7 January");
  });
});

describe("who set it and when", () => {
  it("names the teacher and the day in India, and the day it was changed", () => {
    // 20:00 UTC on the 4th is 1:30 am on the 5th in India.
    expect(setLine({ setBy: "Mrs Rao", setAt: "2027-01-04T20:00:00Z", changedAt: null })).toBe("Set by Mrs Rao on 5 January");
    expect(setLine({ setBy: "Mrs Rao", setAt: "2027-01-04T05:00:00Z", changedAt: "2027-01-06T05:00:00Z" })).toBe(
      "Set by Mrs Rao on 4 January · Changed on 6 January",
    );
  });

  it("says you to the teacher who set it", () => {
    expect(setLine({ setBy: null, setAt: "2027-01-04T05:00:00Z", changedAt: null })).toBe("Set by you on 4 January");
  });
});

describe("what a family handed in", () => {
  it("says the day in India, and the day other files were put in their place", () => {
    // 9 pm on Wednesday 6 January in India.
    expect(handedInLine({ at: "2027-01-06T15:30:00Z", changedAt: null })).toBe("Handed in on 6 January");
    expect(handedInLine({ at: "2027-01-06T15:30:00Z", changedAt: "2027-01-07T02:00:00Z" })).toBe("Handed in on 6 January · Changed on 7 January");
  });
});
