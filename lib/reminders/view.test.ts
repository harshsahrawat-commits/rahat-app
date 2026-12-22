import { describe, expect, it } from "vitest";
import { bellCount, inBell, inSchoolDays, startBy } from "@/lib/waiting/items";
import { dueReminder, dueWords, reminderItem, reminderWhen, remindersHref, shownReminder, LATER_MS, REMINDER_WORDS, type FoundReminder } from "./view";

const ID = "aaaaaaaa-0000-4000-8000-0000000000a1";
// 4 pm on Friday, 6 November 2026, in India.
const FRIDAY_4PM = "2026-11-06T10:30:00.000Z";

const reminder = (over: Partial<FoundReminder> = {}): FoundReminder => ({
  id: ID,
  words: "Call Aarav's mother",
  firstAt: FRIDAY_4PM,
  repeats: null,
  dueAt: FRIDAY_4PM,
  doneAt: null,
  stoppedAt: null,
  ...over,
});

describe("when a reminder goes off, in words", () => {
  it("names the one time, or how it repeats, in Indian time", () => {
    expect(reminderWhen(reminder())).toBe("Friday, 6 November 2026 at 4 pm");
    expect(reminderWhen(reminder({ repeats: "daily", firstAt: "2026-11-06T02:30:00Z" }))).toBe("Every day at 8 am");
    expect(reminderWhen(reminder({ repeats: "weekly" }))).toBe("Every Friday at 4 pm");
    expect(reminderWhen(reminder({ repeats: "monthly", firstAt: "2026-11-13T02:30:00Z" }))).toBe("Every month on the 13th at 8 am");
  });

  it("takes the day in India, not in UTC", () => {
    // 7 pm on Thursday in UTC is half past midnight on Friday in India.
    expect(reminderWhen(reminder({ repeats: "weekly", firstAt: "2026-11-05T19:00:00Z" }))).toBe("Every Friday at 12:30 am");
  });

  it("writes the date of a monthly one the way it is said", () => {
    const on = (day: string) => reminderWhen(reminder({ repeats: "monthly", firstAt: `2026-12-${day}T02:30:00Z` }));
    expect([on("01"), on("02"), on("03"), on("04"), on("11"), on("12"), on("13"), on("21"), on("22"), on("23"), on("31")]).toEqual([
      "Every month on the 1st at 8 am",
      "Every month on the 2nd at 8 am",
      "Every month on the 3rd at 8 am",
      "Every month on the 4th at 8 am",
      "Every month on the 11th at 8 am",
      "Every month on the 12th at 8 am",
      "Every month on the 13th at 8 am",
      "Every month on the 21st at 8 am",
      "Every month on the 22nd at 8 am",
      "Every month on the 23rd at 8 am",
      "Every month on the 31st at 8 am",
    ]);
  });
});

describe("when a due reminder was for", () => {
  it("says today, yesterday, or the day", () => {
    expect(dueWords(FRIDAY_4PM, "2026-11-06")).toBe("4 pm today");
    expect(dueWords(FRIDAY_4PM, "2026-11-07")).toBe("4 pm yesterday");
    expect(dueWords("2026-11-03T02:30:00Z", "2026-11-06")).toBe("8 am on Tuesday, 3 November 2026");
  });

  it("gives the bar the first line of the words, cut at 120 characters", () => {
    expect(dueReminder({ ...reminder(), dueAt: FRIDAY_4PM }, "2026-11-06")).toEqual({ id: ID, words: "Call Aarav's mother", at: "4 pm today" });
    const long = dueReminder({ ...reminder({ words: `${"a".repeat(130)}\nsecond line` }), dueAt: FRIDAY_4PM }, "2026-11-06");
    expect(long.words).toHaveLength(120);
    expect(long.words.endsWith("…")).toBe(true);
  });
});

describe("a reminder on the Reminders list", () => {
  const before = new Date("2026-11-06T09:00:00Z");
  const after = new Date("2026-11-06T11:00:00Z");

  it("says when it shows next while it is set, and that it is showing once its time has come", () => {
    expect(shownReminder(reminder(), before)).toEqual({
      id: ID,
      words: "Call Aarav's mother",
      when: "Friday, 6 November 2026 at 4 pm",
      next: "Friday, 6 November 2026 at 4 pm",
      due: false,
      doneOn: null,
      stoppedOn: null,
    });
    expect(shownReminder(reminder(), after).due).toBe(true);
  });

  it("says the day a one-off was done, and the day one was stopped", () => {
    const done = shownReminder(reminder({ dueAt: null, doneAt: "2026-11-06T11:00:00Z" }), after);
    expect([done.next, done.due, done.doneOn, done.stoppedOn]).toEqual([null, false, "Friday, 6 November 2026", null]);
    // A repeating one that was done once and then stopped says only that it stopped.
    const stopped = shownReminder(reminder({ repeats: "daily", dueAt: null, doneAt: "2026-11-05T11:00:00Z", stoppedAt: "2026-11-06T11:00:00Z" }), after);
    expect([stopped.next, stopped.due, stopped.doneOn, stopped.stoppedOn]).toEqual([null, false, null, "Friday, 6 November 2026"]);
  });
});

describe("a due reminder in Waiting for you and the bell", () => {
  const item = reminderItem("dev-school", { ...reminder(), dueAt: FRIDAY_4PM }, "2026-11-06");

  it("is the person's own, with Done in place of a link, and opens the Reminders list", () => {
    expect(item).toEqual({
      key: `reminder:${ID}`,
      what: "Call Aarav's mother",
      detail: "Your reminder, for 4 pm today",
      dueOn: "2026-11-06",
      arrivedOn: "2026-11-06",
      arrived: null,
      urgent: false,
      startsBefore: 0,
      href: "/dev-school/chats?view=reminders",
      action: REMINDER_WORDS.done,
      reminder: ID,
    });
    expect(remindersHref("dev-school")).toBe(item.href);
  });

  it("counts in the bell from its own day, never two school days early, also once the calendar counts school days", () => {
    expect(startBy(item)).toBe("2026-11-06");
    expect(inBell(item, "2026-11-06")).toBe(true);
    expect(inBell(item, "2026-11-05")).toBe(false);
    expect(bellCount([item], "2026-11-06")).toBe(1);
    const calendar = { startsOn: "2026-04-01", endsOn: "2027-03-31", calendar: { saturdays: "all" } } as never;
    expect(inSchoolDays([item], [calendar])).toEqual([item]);
  });
});

// Harsh's rule of 8 December 2026: a button is one or two words; a number is not a word, as "(3)" is not.
describe("the button that puts a due reminder off", () => {
  it("reads In 1 hour, puts it off by exactly one hour, and a screen reader hears what it does and to which reminder", () => {
    expect(REMINDER_WORDS.later).toBe("In 1 hour");
    expect(LATER_MS).toBe(60 * 60 * 1000);
    expect(REMINDER_WORDS.laterLabel("Call Aarav's mother")).toBe("Remind me again in 1 hour: Call Aarav's mother");
    expect(REMINDER_WORDS.laterLabel("x").toLowerCase()).toContain(REMINDER_WORDS.later.toLowerCase());
  });
});
