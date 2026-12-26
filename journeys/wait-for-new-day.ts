// The User journeys workflow runs this before it makes the test stack
// (.github/workflows/journeys.yml): near midnight in India it waits for the new
// day. Rahat's "today" comes from the real clock of its server and database,
// which the walk cannot set, and the sample school is made with the day's own
// dates, so a walk that began on one day and ended on the next found
// yesterday's attendance register "not taken", leave for "tomorrow" asked on
// the day itself, or last month's salaries a month behind (#1677).
// It imports nothing, so Node can run it before any package is installed.

/** Up to 11 minutes to set the stack up and 12 to walk one half of the check. */
export const MINUTES_A_WALK_NEEDS = 25;

const DAY_MS = 24 * 60 * 60_000;
/** India is 5 hours 30 minutes ahead of UTC all year. */
const INDIA_AHEAD_MS = 330 * 60_000;

/**
 * How long, in milliseconds, to wait so that midnight in India does not fall
 * inside a run: nothing while the day still holds `minutesNeeded`, otherwise
 * until just after midnight.
 */
export function waitForNewDay(now: Date, minutesNeeded: number): number {
  const left = DAY_MS - ((now.getTime() + INDIA_AHEAD_MS) % DAY_MS);
  return left < minutesNeeded * 60_000 ? left + 5_000 : 0;
}

// Only when Node runs this file itself, not when a test imports it.
if (process.argv[1]?.endsWith("wait-for-new-day.ts")) {
  const wait = waitForNewDay(new Date(), MINUTES_A_WALK_NEEDS);
  if (wait > 0) console.log(`Midnight in India is near: waiting ${Math.ceil(wait / 60_000)} minutes for the new day, so the walk does not cross it (#1677).`);
  setTimeout(() => {}, wait);
}
