/**
 * The real reads, pass and run for Rahat's clock while people are away
 * (./away.ts holds the rule; POST /api/clock/tasks wires this).
 *
 * Who is due comes from the clock's own read with the service role
 * (rahat_away_due, migration 20261105200000), which checks the switch, the
 * live remembered sign-in and the staff row in the database. Everything
 * else for a person is read under their one-minute pass (./away-pass.ts),
 * renewed for each request that would otherwise find it under 15 seconds
 * from its end, so a run longer than a minute keeps speaking as them and no
 * pass ever lasts more than one minute. Their tasks then run by the rule of
 * an arrival (./due.ts, ./due-deps.ts), marked as prepared while they were
 * away and keeping the quiet hours.
 */

import { readData } from "@/lib/supabase/read-guard";
import type { createAdminClient } from "@/lib/supabase/admin";
import { awayAsker } from "./ask";
import { mintPass, type PassKey } from "./away-pass";
import type { AwayDeps, AwayDue } from "./away";
import { runDue } from "./due";
import { realDueDeps } from "./due-deps";

type Admin = ReturnType<typeof createAdminClient>;

/** The most due tasks one call reads; the rule takes three a person, and the next call takes the rest. */
const DUE_LIMIT = 20;

/** A pass with less than this left is renewed before a request uses it. */
const RENEW_MS = 15_000;

/** A client that speaks as one person, from a source of their passes (lib/supabase/away.ts in the route). */
export type AwayClientFor = (pass: () => Promise<string>) => Parameters<typeof awayAsker>[0];

export function realAwayDeps(o: { admin: Admin; key: PassKey; clientFor: AwayClientFor; now?: () => Date }): AwayDeps {
  const now = o.now ?? (() => new Date());
  return {
    async due(at) {
      const rows = readData(await o.admin.rpc("rahat_away_due", { p_now: at.toISOString(), p_limit: DUE_LIMIT })) ?? [];
      return rows.map((r): AwayDue => ({ taskId: r.task_id, schoolId: r.school_id, userId: r.user_id, nextRunAt: r.next_run_at }));
    },
    async runFor(who) {
      let pass = mintPass(o.key, who.userId, now());
      const db = o.clientFor(async () => {
        if (pass.expiresAt.getTime() - now().getTime() < RENEW_MS) pass = mintPass(o.key, who.userId, now());
        return pass.token;
      });
      const found = await awayAsker(db, who);
      if (!found.ok) {
        if (found.refusal === "not_staff") return "not_staff";
        throw new Error(`reading who is away failed (${found.refusal})`);
      }
      return runDue(realDueDeps(found, "while_away"), "while_away");
    },
    now,
  };
}
