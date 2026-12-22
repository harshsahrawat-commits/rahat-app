// The pure rule behind the kit's family pace (journeys/kit.ts), kept apart so
// `npm test` can check it without a browser (family-pace.test.ts).
//
// Every family page reads the parent's list of children and their waiting
// confirmations when it opens (/api/parent/children and /api/parent/pending),
// and the server lets one sign-in make at most 30 of each a minute
// (app/api/parent/children/route.ts, app/api/parent/pending/route.ts). One
// opening of /parent makes up to six of them. A family never opens pages that
// fast; a script does: in #1518's checks, journeys 19 and 20 opened Pooja's
// pages in the same minute, the server answered "Too many at once. Wait a
// moment." and her home showed "Couldn't load" instead of Aarav's page
// (#1524). So before a person opens an address, the kit waits until their
// last minute holds fewer than PACE_BUDGET of either read, which leaves room
// for the page they are opening and what they then press on it.

/** The paths the server limits to 30 a minute for each sign-in, read by every family page. */
export const PACED_PATHS = ["/api/parent/children", "/api/parent/pending"] as const;

/** The server's window for those limits. */
export const PACE_WINDOW_MS = 60_000;

/** Fewer than this many reads of one path in the last minute before the next address opens (the server allows 30). */
export const PACE_BUDGET = 20;

/**
 * How long to wait, in milliseconds, before a person opens the next address,
 * given when each of their earlier reads of one paced path was made: zero
 * while their last minute holds fewer than `budget`, otherwise until enough of
 * the oldest have left the window.
 */
export function paceWait(times: readonly number[], now: number, budget = PACE_BUDGET, windowMs = PACE_WINDOW_MS): number {
  const recent = times.filter((t) => now - t < windowMs).sort((a, b) => a - b);
  if (recent.length < budget) return 0;
  // The read that must leave the window for only budget - 1 to remain.
  const leaving = recent[recent.length - budget];
  return leaving + windowMs - now;
}
