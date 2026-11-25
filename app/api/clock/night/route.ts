import { clockAnswer as answer, clockRefusal } from "@/lib/clock-bearer";
import { runNightClock } from "@/lib/adapting/night-run";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * POST /api/clock/night: capability 6's nightly run (docs/adapting-plan.md,
 * sections 5.3 and 7; lib/adapting/night-run.ts). The database's rahat-night
 * job calls it every quarter of an hour from 8 PM to 9 AM in India while any
 * school has a case (migration 20261125120000). Each call sends the cases
 * with something new, reads the batches sent, saves what came back and asks
 * directly what did not.
 *
 * The bearer token is the hourly clock's (lib/clock-bearer.ts): 503 without
 * RAHAT_CLOCK_SECRET, 401 to a wrong one. The answer and the log carry
 * counts only, never a school's words. A call is not a row in clock_runs,
 * the hourly clock's heartbeat; each night is a row of case_night_runs.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// The database waits five and a half minutes. No direct call is started after
// the first minute, which leaves a long night's answer about four to come
// back and be saved; one cut off is asked again in a later call, twice at most.
export const maxDuration = 300;
const STOP_STARTING_MS = 60_000;

export async function POST(request: Request) {
  const started = Date.now();
  const refused = clockRefusal(request, "clock/night");
  if (refused) return refused;

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch (e) {
    console.error("[clock/night] no service-role client:", e instanceof Error ? e.message : "unknown error");
    return answer({ ok: false, error: "unconfigured" }, 503);
  }

  const night = await runNightClock(admin, new Date(), started + STOP_STARTING_MS);
  console.info("[clock/night]", JSON.stringify(night));
  return answer({ ok: night.errors === 0, night }, night.errors === 0 ? 200 : 500);
}
