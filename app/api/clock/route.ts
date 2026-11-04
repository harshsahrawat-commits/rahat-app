import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { rahatOutcome, runRahatClock } from "@/lib/agent/clock";
import { documentsOutcome, runDocumentsClock } from "@/lib/documents/clock";
import { habitsOutcome, runHabitsClock } from "@/lib/habits/clock";
import { memoryOutcome, runMemoryClock } from "@/lib/memory/clock";
import { memoryCopy } from "@/lib/memory/operations";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Rahat's clock (migration 20261031200000; docs/operations.md, "Rahat's
 * clock"). Once an hour the database's pg_cron job calls this address, and it
 * does the work nobody's visit would: memory's (lib/memory/clock.ts), then
 * habits' nightly summary (lib/habits/clock.ts), then the Workspace's
 * Deleted list and unused uploads after 30 days (lib/documents/clock.ts),
 * then Rahat's chats after 30 days and its cards after 7
 * (lib/agent/clock.ts), each reported on its own.
 * Each run is one row in clock_runs, started before the work and finished
 * after it, so an admin can see that the clock is running.
 *
 * The bearer token is the whole of its security: the address is public by
 * nature, and RAHAT_CLOCK_SECRET is the same value Vault gives the database.
 * Without one of at least 32 characters it answers 503 and does nothing; a
 * wrong one answers 401. The answer carries counts only, and is never cached.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Memory stops starting new work after a minute and a half (RUN_BUDGET_MS),
// habits after 45 seconds more (HABITS_BUDGET_MS) and never later than
// STOP_STARTING_MS into the run, which leaves half a minute of the three for
// the last call to finish and the run to be recorded; the Workspace's few
// calls start only before that moment too. The database waits four.
export const maxDuration = 180;
const STOP_STARTING_MS = 150_000;

const MIN_SECRET_LENGTH = 32;

/** Compared as hashes, so neither the time taken nor a length gives the secret away. */
function sameSecret(offered: string, secret: string): boolean {
  const a = createHash("sha256").update(offered).digest();
  const b = createHash("sha256").update(secret).digest();
  return timingSafeEqual(a, b);
}

function answer(body: Record<string, unknown>, status: number) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });
}

export async function POST(request: Request) {
  const runStarted = Date.now();
  const secret = process.env.RAHAT_CLOCK_SECRET?.trim() ?? "";
  if (secret.length < MIN_SECRET_LENGTH) {
    console.error("[clock] RAHAT_CLOCK_SECRET is not set, or is shorter than 32 characters; nothing ran");
    return answer({ ok: false, error: "unconfigured" }, 503);
  }
  const header = request.headers.get("authorization") ?? "";
  const offered = header.startsWith("Bearer ") ? header.slice("Bearer ".length).trim() : "";
  if (!offered || !sameSecret(offered, secret)) {
    return answer({ ok: false, error: "unauthorized" }, 401);
  }

  let db: ReturnType<typeof createAdminClient>;
  try {
    db = createAdminClient();
  } catch (e) {
    console.error("[clock] no service-role client:", e instanceof Error ? e.message : "unknown error");
    return answer({ ok: false, error: "unconfigured" }, 503);
  }

  // The heartbeat first: a run that dies half-way still shows it started.
  const started = await db.from("clock_runs").insert({ summary: {} }).select("id").single();
  if (started.error) {
    console.error("[clock] recording the run's start failed:", started.error.code, started.error.message);
  }

  const memory = await runMemoryClock(db, memoryCopy());
  // Habits' night, beside memory's work and not inside it: each keeps its
  // own counts in the run's summary.
  const habits = await runHabitsClock(db, { stopBy: runStarted + STOP_STARTING_MS });
  // The Workspace's 30 days: a few capped calls, after habits'.
  const documents = await runDocumentsClock(db, { stopBy: runStarted + STOP_STARTING_MS });
  // Rahat's own records: one call, whatever the time left, since it is the
  // database's own work and quick.
  const rahat = await runRahatClock(db);
  const outcome = runOutcome(memoryOutcome(memory), habitsOutcome(habits), documentsOutcome(documents), rahatOutcome(rahat));

  if (started.data) {
    const finished = await db
      .from("clock_runs")
      .update({ finished_at: new Date().toISOString(), outcome, summary: { memory, habits, documents, rahat } })
      .eq("id", started.data.id);
    if (finished.error) {
      console.error("[clock] recording the run's end failed:", finished.error.code, finished.error.message);
    }
  }

  return answer({ ok: outcome !== "failed", outcome, memory, habits, documents, rahat }, outcome === "failed" ? 500 : 200);
}

type Outcome = "ok" | "partial" | "failed";

/** One word for the run: failed only when every part failed, ok only when every part was. Not exported: a route file may export only what Next.js reads. */
function runOutcome(...parts: Outcome[]): Outcome {
  if (parts.every((p) => p === "failed")) return "failed";
  return parts.every((p) => p === "ok") ? "ok" : "partial";
}
