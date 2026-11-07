import { describe, expect, it } from "vitest";
import type { FoundReminder } from "@/lib/reminders/view";
import { nextReminderTime, reminderTimes, taskRuns } from "./times";

const at = (iso: string) => new Date(iso);
const india = (day: string, clock: string) => new Date(`${day}T${clock}:00+05:30`);

function reminder(over: Partial<FoundReminder>): FoundReminder {
  return { id: "r1", words: "Check Riya's medical form", firstAt: india("2026-11-02", "08:00").toISOString(), repeats: null, dueAt: null, doneAt: null, stoppedAt: null, ...over };
}

describe("a repeating reminder's next time, as rahat_reminder_next() counts it", () => {
  it("is the first time while that is still to come", () => {
    expect(nextReminderTime(india("2026-11-10", "08:00"), "daily", india("2026-11-09", "09:00"))).toEqual(india("2026-11-10", "08:00"));
  });

  it("steps by whole days and weeks from the first time", () => {
    expect(nextReminderTime(india("2026-11-02", "08:00"), "daily", india("2026-11-09", "08:30"))).toEqual(india("2026-11-10", "08:00"));
    expect(nextReminderTime(india("2026-11-02", "08:00"), "daily", india("2026-11-09", "07:00"))).toEqual(india("2026-11-09", "08:00"));
    // Exactly at a time, the next one: the moment itself has gone off.
    expect(nextReminderTime(india("2026-11-02", "08:00"), "daily", india("2026-11-09", "08:00"))).toEqual(india("2026-11-10", "08:00"));
    expect(nextReminderTime(india("2026-11-06", "16:00"), "weekly", india("2026-11-07", "09:00"))).toEqual(india("2026-11-13", "16:00"));
  });

  it("keeps a monthly one's date where the month has it, counted from the first time each month", () => {
    const first = india("2026-01-31", "08:00");
    expect(nextReminderTime(first, "monthly", india("2026-02-01", "00:00"))).toEqual(india("2026-02-28", "08:00"));
    expect(nextReminderTime(first, "monthly", india("2026-02-28", "08:00"))).toEqual(india("2026-03-31", "08:00"));
    expect(nextReminderTime(first, "monthly", india("2027-01-15", "00:00"))).toEqual(india("2027-01-31", "08:00"));
  });

  it("counts the month in India, not in UTC", () => {
    // 12:30 am on the 31st in India is still the 30th in UTC.
    const first = india("2026-10-31", "00:30");
    expect(first.toISOString()).toBe("2026-10-30T19:00:00.000Z");
    expect(nextReminderTime(first, "monthly", india("2026-11-01", "00:00"))).toEqual(india("2026-11-30", "00:30"));
    expect(nextReminderTime(first, "monthly", india("2026-11-30", "00:30"))).toEqual(india("2026-12-31", "00:30"));
  });
});

describe("the times a reminder goes off in the days shown", () => {
  const from = india("2026-11-09", "00:00");
  const to = india("2026-11-16", "00:00");
  const now = india("2026-11-12", "10:00");

  it("puts a set one-off at its time, showing once its time has come", () => {
    expect(reminderTimes(reminder({ dueAt: india("2026-11-13", "16:00").toISOString() }), from, to, now)).toEqual([{ at: india("2026-11-13", "16:00"), state: "set" }]);
    expect(reminderTimes(reminder({ dueAt: india("2026-11-12", "08:00").toISOString() }), from, to, now)).toEqual([{ at: india("2026-11-12", "08:00"), state: "due" }]);
  });

  it("puts a finished one-off at the time it was set for, as done, and a stopped one nowhere", () => {
    const done = reminder({ firstAt: india("2026-11-10", "08:00").toISOString(), doneAt: india("2026-11-10", "08:05").toISOString() });
    expect(reminderTimes(done, from, to, now)).toEqual([{ at: india("2026-11-10", "08:00"), state: "done" }]);
    expect(reminderTimes({ ...done, stoppedAt: india("2026-11-10", "09:00").toISOString() }, from, to, now)).toEqual([]);
    expect(reminderTimes(reminder({ dueAt: india("2026-11-12", "08:00").toISOString(), stoppedAt: now.toISOString() }), from, to, now)).toEqual([]);
  });

  it("puts a daily one at its next time and every later one in the week, never its past ones", () => {
    const daily = reminder({ repeats: "daily", dueAt: india("2026-11-12", "08:00").toISOString() });
    expect(reminderTimes(daily, from, to, now)).toEqual([
      { at: india("2026-11-12", "08:00"), state: "due" },
      { at: india("2026-11-13", "08:00"), state: "set" },
      { at: india("2026-11-14", "08:00"), state: "set" },
      { at: india("2026-11-15", "08:00"), state: "set" },
    ]);
  });

  it("leaves out the times a reminder left showing will skip, since Done moves it on from now", () => {
    const left = reminder({ repeats: "daily", dueAt: india("2026-11-09", "08:00").toISOString() });
    expect(reminderTimes(left, from, to, now)).toEqual([
      { at: india("2026-11-09", "08:00"), state: "due" },
      { at: india("2026-11-13", "08:00"), state: "set" },
      { at: india("2026-11-14", "08:00"), state: "set" },
      { at: india("2026-11-15", "08:00"), state: "set" },
    ]);
  });

  it("puts one put off by an hour at its new time, then back on its rule", () => {
    const later = reminder({ repeats: "daily", dueAt: india("2026-11-14", "09:00").toISOString() });
    expect(reminderTimes(later, from, to, now)).toEqual([
      { at: india("2026-11-14", "09:00"), state: "set" },
      { at: india("2026-11-15", "08:00"), state: "set" },
    ]);
  });

  it("counts a week ahead from its first day, and shows nothing for a week already past", () => {
    const daily = reminder({ repeats: "weekly", firstAt: india("2026-11-06", "16:00").toISOString(), dueAt: india("2026-11-13", "16:00").toISOString() });
    expect(reminderTimes(daily, india("2026-11-23", "00:00"), india("2026-11-30", "00:00"), now)).toEqual([{ at: india("2026-11-27", "16:00"), state: "set" }]);
    expect(reminderTimes(daily, india("2026-11-02", "00:00"), india("2026-11-09", "00:00"), now)).toEqual([]);
  });
});

describe("the runs of a scheduled task in the days shown", () => {
  const closedOnSundays = { closed: (d: string) => new Date(`${d}T00:00:00Z`).getUTCDay() === 0, quiet: null };
  const task = { weekdays: [1, 5], onDate: null, at: "13:00", stoppedAt: null, createdAt: at("2026-10-01T00:00:00Z").toISOString() };

  it("runs on each of its days when the school is open, at its time", () => {
    expect(taskRuns(task, india("2026-11-09", "00:00"), india("2026-11-16", "00:00"), closedOnSundays)).toEqual([india("2026-11-09", "13:00"), india("2026-11-13", "13:00")]);
  });

  it("skips a day the school is closed", () => {
    const diwali = { ...closedOnSundays, closed: (d: string) => d === "2026-11-09" || closedOnSundays.closed(d) };
    expect(taskRuns(task, india("2026-11-09", "00:00"), india("2026-11-16", "00:00"), diwali)).toEqual([india("2026-11-13", "13:00")]);
  });

  it("starts from when the task was made, and a stopped task runs nowhere", () => {
    const made = { ...task, createdAt: india("2026-11-09", "14:00").toISOString() };
    expect(taskRuns(made, india("2026-11-09", "00:00"), india("2026-11-16", "00:00"), closedOnSundays)).toEqual([india("2026-11-13", "13:00")]);
    expect(taskRuns({ ...task, stoppedAt: india("2026-11-01", "00:00").toISOString() }, india("2026-11-09", "00:00"), india("2026-11-16", "00:00"), closedOnSundays)).toEqual([]);
  });

  it("runs a one-date task once, on its date", () => {
    const once = { ...task, weekdays: [], onDate: "2026-11-12" };
    expect(taskRuns(once, india("2026-11-09", "00:00"), india("2026-11-16", "00:00"), closedOnSundays)).toEqual([india("2026-11-12", "13:00")]);
    expect(taskRuns(once, india("2026-11-16", "00:00"), india("2026-11-23", "00:00"), closedOnSundays)).toEqual([]);
  });

  it("runs at the end of the quiet hours when its time falls inside them", () => {
    const late = { ...task, weekdays: [3], at: "22:00" };
    const quiet = { ...closedOnSundays, quiet: { from: "21:00", to: "06:00" } };
    expect(taskRuns(late, india("2026-11-09", "00:00"), india("2026-11-16", "00:00"), quiet)).toEqual([india("2026-11-12", "06:00")]);
  });
});
