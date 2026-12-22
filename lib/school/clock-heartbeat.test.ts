// The admin's line about Rahat's clock on School set-up (should-have a13):
// which state it shows for the times clock_last_run() answers. The clock runs
// at seven minutes past every hour; three hours without a run, or without a
// finished one, is the line between running and not (lib/school/clock-heartbeat.ts).
import { describe, expect, it } from "vitest";
import { CLOCK_LATE_HOURS, clockLine, clockState, clockTimes } from "./clock-heartbeat";

// 22 December 2026, 3:30 pm in India.
const NOW = new Date("2026-12-22T10:00:00Z");
/** A moment `minutes` before NOW, as the database writes it. */
const ago = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000).toISOString();

describe("Rahat's clock on the admin's School set-up page", () => {
  it("waits three hours before saying anything is wrong, so one slow hour alarms nobody", () => {
    expect(CLOCK_LATE_HOURS).toBe(3);
  });

  it("says Running when the clock ran at 3:07 pm and finished its work", () => {
    const state = clockState({ lastRunAt: ago(23), lastOkAt: ago(21) }, NOW);
    expect(state.kind).toBe("running");
    expect(clockLine(state, NOW)).toBe("Running. Last ran today at 3:07 pm.");
  });

  it("still says Running when the last run stopped part-way but one finished two hours ago", () => {
    expect(clockState({ lastRunAt: ago(23), lastOkAt: ago(120) }, NOW).kind).toBe("running");
  });

  it("says Behind when runs still start but none has finished its work in over three hours", () => {
    const state = clockState({ lastRunAt: ago(23), lastOkAt: ago(4 * 60 + 23) }, NOW);
    expect(state.kind).toBe("behind");
    expect(clockLine(state, NOW)).toBe("Behind. It last ran today at 3:07 pm, but last finished its work today at 11:07 am.");
  });

  it("says Behind when runs start but none has ever finished its work", () => {
    const state = clockState({ lastRunAt: ago(23), lastOkAt: null }, NOW);
    expect(state.kind).toBe("behind");
    expect(clockLine(state, NOW)).toBe("Behind. It last ran today at 3:07 pm, but no run has finished its work yet.");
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
