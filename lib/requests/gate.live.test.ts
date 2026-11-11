import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { localDatabaseUrl } from "@/lib/agent/planted";
import type { Database } from "@/lib/supabase/database.types";
import { readRequestCounters } from "./clock";
import { gatePassed, gateReport, newFailures } from "./gate";
import { preparationCheck } from "./gate-preparation";
import { runRequestsGate } from "./gate-run";

/**
 * The requests gate on a whole school (./gate.ts says what it measures):
 * `npm run gate:requests`, on the Mac, with a local stack running.
 *
 *   - NextGen's full school: from NextGen's app worktree, whose .env.local
 *     points at NextGen's own stack (docs/operations.md, "NextGen's own local
 *     stack"), with GATE_SCHOOL=nextgen.
 *   - The everyday stack's seeded dev school: from the main checkout, as it
 *     is (GATE_SCHOOL defaults to dev-school).
 *
 * The database is the one beside the stack's API (NEXT_PUBLIC_SUPABASE_URL,
 * or GATE_API_URL; GATE_DB_URL names it outright), and anything not on this
 * machine is refused. Every row runs inside one transaction that is rolled
 * back, so the school is left as it was: nothing here writes for good, and
 * no model is asked, so nothing is spent. The counters are then read as
 * Rahat's clock reads them, through the stack's API with its secret key from
 * .env.local (never printed).
 *
 * The report goes to GATE_DIR (default ~/Desktop/Rahat race) as
 * requests-gate-<school>-<day>.md. The run fails when a check fails that is
 * not a known finding (KNOWN_FINDINGS in ./gate.ts), after writing it.
 *
 * SKIPPED BY DEFAULT: SKIP_REQUESTS_GATE=0 runs it, as the npm script does.
 */

vi.mock("server-only", () => ({}));

const KEYS = ["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SECRET_KEY"] as const;
try {
  const text = readFileSync(".env.local", "utf8");
  for (const key of KEYS) {
    if (process.env[key]) continue;
    const match = text.match(new RegExp(`^${key}=(.+)$`, "m"));
    if (match) process.env[key] = match[1]!.trim().replace(/^["']|["']$/g, "");
  }
} catch {
  // No .env.local: nothing to load.
}

const SKIP = process.env.SKIP_REQUESTS_GATE !== "0";
const SCHOOL = process.env.GATE_SCHOOL?.trim() || "dev-school";
const DIR = resolve(process.env.GATE_DIR ?? join(homedir(), "Desktop", "Rahat race"));
const LOCAL = new Set(["127.0.0.1", "localhost"]);

const say = (what: string) => console.log(`[requests gate ${new Date().toISOString().slice(11, 19)}] ${what}`);

describe.skipIf(SKIP)("the requests gate on a local stack", () => {
  it("runs every row that needs no model, reads the counters and writes the report", { timeout: 60 * 60_000 }, async () => {
    const api = process.env.GATE_API_URL?.trim() || process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (!api) throw new Error("NEXT_PUBLIC_SUPABASE_URL is not in .env.local and GATE_API_URL is not set");
    const apiUrl = new URL(api);
    if (!LOCAL.has(apiUrl.hostname)) throw new Error(`the requests gate runs only on a local stack, not ${apiUrl.host}`);
    const { Client } = await import("pg");
    const db = new Client({ connectionString: localDatabaseUrl(apiUrl.origin, process.env.GATE_DB_URL) });
    await db.connect();
    say(`${SCHOOL}, on the stack at ${apiUrl.host}`);
    try {
      const run = await runRequestsGate(db, { school: SCHOOL, extraChecks: [preparationCheck()], say });

      // The counters, as the clock reads them (lib/requests/clock.ts): over the school's own requests, since the run's were rolled back.
      try {
        if (!process.env.SUPABASE_SECRET_KEY) throw new Error("SUPABASE_SECRET_KEY is not in .env.local");
        const admin = createClient<Database>(apiUrl.origin, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
        const counters = await readRequestCounters(admin, new Date());
        run.figures.counters = counters;
        run.checks.push({ row: "counters", id: "counters", what: "The clock's counters read through Rahat's server", passed: true, saw: `${Object.keys(counters).length} counters read: ${counters.sent} requests sent in the last 30 days` });
      } catch (e) {
        run.checks.push({ row: "counters", id: "counters", what: "The clock's counters read through Rahat's server", passed: false, saw: `not read: ${(e as Error).message}` });
      }

      mkdirSync(DIR, { recursive: true });
      const file = join(DIR, `requests-gate-${SCHOOL}-${run.today}.md`);
      writeFileSync(file, gateReport(run));
      say(`${gatePassed(run) ? "passed" : "not passed"}: ${run.checks.filter((c) => c.passed).length} of ${run.checks.length} checks, ${run.misroutes.length} misroutes; report at ${file}`);
      expect(newFailures(run.checks).map((c) => `${c.id}: ${c.saw}`)).toEqual([]);
      expect(run.misroutes.length).toBe(0);
    } finally {
      await db.end();
    }
  });
});
