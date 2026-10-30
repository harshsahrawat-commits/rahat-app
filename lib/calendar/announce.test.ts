import { describe, expect, it } from "vitest";
import { asksToTell, inTellWindow, shortDay, tellSentence, TELL_LIMIT, type TellDay } from "./announce";

// Thursday 29 October 2026.
const TODAY = "2026-10-29";
const rain: TellDay = { kind: "closed", name: "Heavy rain", startsOn: "2026-11-03", endsOn: "2026-11-03", classes: null };

describe("when Rahat asks to tell staff and families", () => {
  it("asks for a day from today to seven days on, and not before or after", () => {
    expect(inTellWindow({ startsOn: TODAY, endsOn: TODAY }, TODAY)).toBe(true);
    expect(inTellWindow({ startsOn: "2026-11-05", endsOn: "2026-11-05" }, TODAY)).toBe(true);
    expect(inTellWindow({ startsOn: "2026-11-06", endsOn: "2026-11-10" }, TODAY)).toBe(false);
    expect(inTellWindow({ startsOn: "2026-10-28", endsOn: "2026-10-28" }, TODAY)).toBe(false);
    // A break that started yesterday and runs on is still in the window.
    expect(inTellWindow({ startsOn: "2026-10-20", endsOn: "2026-10-30" }, TODAY)).toBe(true);
  });

  it("asks for a change when the day, or what it was before, falls in the window", () => {
    const later = { ...rain, startsOn: "2026-11-20", endsOn: "2026-11-20" };
    expect(asksToTell({ change: "added", day: rain }, TODAY)).toBe(true);
    expect(asksToTell({ change: "added", day: later }, TODAY)).toBe(false);
    // A PTM moved from next week to later in November: the families expecting it next week need to know.
    expect(asksToTell({ change: "changed", day: later, before: rain }, TODAY)).toBe(true);
    expect(asksToTell({ change: "removed", day: rain }, TODAY)).toBe(true);
  });
});

describe("the sentence Rahat would send", () => {
  it("writes a day with its weekday, as a short notice reads", () => {
    expect(shortDay("2026-11-03")).toBe("Tue, 3 Nov 2026");
  });

  it("says a closure, an opening and the other kinds of day plainly, with their Classes", () => {
    expect(tellSentence({ change: "added", day: rain })).toBe("School is closed on Tue, 3 Nov 2026: Heavy rain");
    expect(
      tellSentence({
        change: "added",
        day: { kind: "closed", name: "Diwali break", startsOn: "2026-11-06", endsOn: "2026-11-10", classes: "Class VII" },
      }),
    ).toBe("School is closed for Class VII from Fri, 6 Nov 2026 to Tue, 10 Nov 2026: Diwali break");
    expect(
      tellSentence({ change: "added", day: { kind: "open", name: "Working Saturday", startsOn: "2026-10-31", endsOn: "2026-10-31", classes: null } }),
    ).toBe("School is open on Sat, 31 Oct 2026: Working Saturday");
    expect(
      tellSentence({ change: "added", day: { kind: "ptm", name: "PTM", startsOn: "2026-10-31", endsOn: "2026-10-31", classes: "Class I to Class V" } }),
    ).toBe("PTM for Class I to Class V on Sat, 31 Oct 2026");
  });

  it("says what changed, with the old dates when they moved, and what was taken off", () => {
    const ptm: TellDay = { kind: "ptm", name: "PTM", startsOn: "2026-10-31", endsOn: "2026-10-31", classes: null };
    expect(tellSentence({ change: "changed", day: { ...ptm, startsOn: "2026-11-07", endsOn: "2026-11-07" }, before: ptm })).toBe(
      "Changed: PTM on Sat, 7 Nov 2026 (was Sat, 31 Oct 2026)",
    );
    expect(tellSentence({ change: "changed", day: { ...ptm, name: "Parent-teacher meeting" }, before: ptm })).toBe(
      "Changed: Parent-teacher meeting on Sat, 31 Oct 2026",
    );
    expect(tellSentence({ change: "removed", day: { ...ptm, classes: "Class X" } })).toBe("Taken off the calendar: PTM for Class X, Sat, 31 Oct 2026");
  });

  it("keeps to the 200 characters an announcement holds", () => {
    const text = tellSentence({ change: "added", day: { ...rain, name: "R".repeat(80), classes: "Class ".repeat(30).trim() } });
    expect(text.length).toBe(TELL_LIMIT);
    expect(text.endsWith("…")).toBe(true);
  });
});
