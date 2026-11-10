import { runAway, awayOutcome } from "@/lib/agent/away";
import { readPassKey } from "@/lib/agent/away-pass";
import { realAwayDeps } from "@/lib/agent/away-deps";
import { clockAnswer as answer, clockRefusal } from "@/lib/clock-bearer";
import { createAdminClient } from "@/lib/supabase/admin";
import { createAwayClient } from "@/lib/supabase/away";

/**
 * POST /api/clock/tasks: Rahat's clock for "Let Rahat work while I'm gone"
 * (the Rahat bar, step 17b; migration 20261105200000; docs/operations.md,
 * "Rahat's clock"). The database's five-minute job calls it only when a
 * member of staff with the switch on and a live remembered sign-in has a
 * scheduled task due, or, since migration 20261110200000, a question waiting
 * for their reply that Rahat has not prepared yet (capability 3, R12). It
 * runs those tasks and prepares those replies now, each person's under a
 * one-minute pass in their name (lib/agent/away.ts).
 *
 * The bearer token is the hourly clock's (lib/clock-bearer.ts): 503 without
 * RAHAT_CLOCK_SECRET, 401 to a wrong one. Without the signing key
 * (RAHAT_AWAY_SIGNING_KEY) it answers 503 and runs nothing, saying in the
 * log only what is wrong with the key, never what it holds. The answer and
 * the log carry counts only. A call is not a row in clock_runs: that is the
 * hourly clock's heartbeat, which a school's admin reads (clock_last_run),
 * and a five-minute call that went well must not hide an hourly one that did
 * not. Each task's run and each prepared reply's is kept in rahat_runs,
 * started "while_away".
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// The database waits four and a half minutes. No new person is started
// after two and a half, which leaves the last one's tasks and, beside them,
// their replies (three of each at most, each a question of under a minute)
// time to end and the call to answer.
export const maxDuration = 240;
const STOP_STARTING_MS = 150_000;

export async function POST(request: Request) {
  const started = Date.now();
  const refused = clockRefusal(request, "clock/tasks");
  if (refused) return refused;

  const key = readPassKey(process.env.RAHAT_AWAY_SIGNING_KEY);
  if (!key.ok) {
    console.error(`[clock/tasks] RAHAT_AWAY_SIGNING_KEY is ${key.problem}; nothing ran`);
    return answer({ ok: false, error: "unconfigured" }, 503);
  }

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch (e) {
    console.error("[clock/tasks] no service-role client:", e instanceof Error ? e.message : "unknown error");
    return answer({ ok: false, error: "unconfigured" }, 503);
  }

  let away;
  try {
    away = await runAway(realAwayDeps({ admin, key: key.key, clientFor: createAwayClient }), { stopBy: started + STOP_STARTING_MS });
  } catch (e) {
    console.error("[clock/tasks] reading who is due failed:", e instanceof Error ? e.message : "unknown error");
    away = null;
  }
  const outcome = away ? awayOutcome(away) : "failed";
  console.info(`[clock/tasks] ${outcome}`, JSON.stringify(away ?? { failed: 1 }));

  return answer({ ok: outcome !== "failed", outcome, away }, outcome === "failed" ? 500 : 200);
}
