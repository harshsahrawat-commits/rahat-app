// The admin's line about Rahat's clock on School set-up (should-have a13):
// which state it shows for the times clock_last_run() answers. The clock runs
// at seven minutes past every hour; three hours without a run is stopped, and
// a day without a run that finished all its work is behind (lib/school/clock-heartbeat.ts).
import { describe, expect, it } from "vitest";
import { CLOCK_BEHIND_HOURS, CLOCK_LATE_HOURS, clockLine, clockState, clockTimes } from "./clock-heartbeat";

// 22 December 2026, 3:30 pm in India.
const NOW = new Date("2026-12-22T10:00:00Z");
/** A moment `minutes` before NOW, as the database writes it. */
const ago = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000).toISOString();

describe("Rahat's clock on the admin's School set-up page", () => {
  it("waits three hours without a run before saying it stopped, so one slow hour alarms nobody", () => {
    expect(CLOCK_LATE_HOURS).toBe(3);
    expect(clockState({ lastRunAt: ago(2 * 60 + 59), lastOkAt: ago(2 * 60 + 57) }, NOW).kind).toBe("running");
  });

  it("says Running when the clock ran at 3:07 pm and finished its work", () => {
    const state = clockState({ lastRunAt: ago(23), lastOkAt: ago(21) }, NOW);
    expect(state.kind).toBe("running");
    expect(clockLine(state, NOW)).toBe("Running. Last ran today at 3:07 pm.");
  });

  it("still says Running while a large school's nightly checks take several hours of runs, each leaving the rest for the next", () => {
    // Runs from 12:07 am to 3:07 pm each stopped part-way; the last one to finish everything was at 11:09 pm.
    expect(CLOCK_BEHIND_HOURS).toBe(24);
    expect(clockState({ lastRunAt: ago(23), lastOkAt: ago(16 * 60 + 21) }, NOW).kind).toBe("running");
  });

  it("says Behind when the clock runs every hour but no run has ever finished all its work, since it ran long before the school joined", () => {
    // Five days of hourly runs, each failed or stopped part-way: clock_last_run() names no finished run at all.
    const state = clockState({ lastRunAt: ago(23), lastOkAt: null }, NOW);
    expect(state.kind).toBe("behind");
    expect(clockLine(state, NOW)).toBe("Behind. It last ran today at 3:07 pm, but no run has finished all its work yet.");
  });

  it("says Behind when runs still start but none has finished all its work in over a day", () => {
    const state = clockState({ lastRunAt: ago(23), lastOkAt: "2026-12-21T05:37:00Z" }, NOW);
    expect(state.kind).toBe("behind");
    expect(clockLine(state, NOW)).toBe("Behind. It last ran today at 3:07 pm, but last finished all its work yesterday at 11:07 am.");
  });

  it("says Stopped when no run has started for over three hours, with the day it last ran", () => {
    const state = clockState({ lastRunAt: "2026-12-21T10:37:00Z", lastOkAt: "2026-12-21T10:39:00Z" }, NOW);
    expect(state.kind).toBe("stopped");
    expect(clockLine(state, NOW)).toBe("Stopped. It last ran yesterday at 4:07 pm.");
  });

  it("says Not started yet when the clock has never run", () => {
    const state = clockState({ lastRunAt: null, lastOkAt: null }, NOW);
    expect(state).toEqual({ kind: "never" });
    expect(clockLine(state, NOW)).toBe("Not started yet.");
  });

  it("reads clock_last_run's one row for the admin, and no times from no row", () => {
    expect(clockTimes([{ last_ok_at: ago(21), last_run_at: ago(23) }])).toEqual({ lastOkAt: ago(21), lastRunAt: ago(23) });
    expect(clockTimes([])).toEqual({ lastOkAt: null, lastRunAt: null });
  });
});
