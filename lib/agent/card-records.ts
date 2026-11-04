/**
 * Rahat's own record of what came of a card (./card-decide.ts): the change
 * step and the card's outcome, written with the service role under the
 * column grants and guards of migration 20261104120000 (a card's outcome is
 * recorded once; an Undo is recorded once). The person's own tap, the
 * decision itself, went through rahat_decide_card() under their sign-in
 * before any of this.
 */

import { createAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/database.types";
import type { CardStore } from "./card-decide";
import { STEP_STOP } from "./loop";

type Admin = ReturnType<typeof createAdminClient>;

/** The unique violation Postgres raises, as PostgREST passes it on. */
const UNIQUE = "23505";

/** The most steps a question keeps (rahat_steps_n_check: twice the step stop). */
const MAX_STEP = 50;

function fail(what: string, error: { message: string } | null): never {
  throw new Error(`${what}: ${error?.message ?? "no row"}`);
}

export function supabaseCardStore(db: Admin = createAdminClient()): CardStore {
  return {
    async addChange(step) {
      // The next place in the card's question, after the places its own
      // steps can take (1 to the step stop), so an Approve pressed while
      // Rahat is still answering never takes a place the answer's next step
      // needs. Two changes of one question racing for the same place meet
      // the unique (run_id, n), and the later one takes the next.
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const last = await db.from("rahat_steps").select("n").eq("run_id", step.runId).order("n", { ascending: false }).limit(1).maybeSingle();
        if (last.error) fail("read last step", last.error);
        const n = Math.max(last.data?.n ?? 0, STEP_STOP) + 1;
        if (n > MAX_STEP) throw new Error("add change: the question has no room for another step");
        const added = await db
          .from("rahat_steps")
          .insert({
            school_id: step.schoolId,
            run_id: step.runId,
            n,
            tool: step.tool,
            does: "change",
            input: step.input as NonNullable<Json>,
            result: "Done",
            summary: step.summary,
            card_id: step.cardId,
            before_state: step.before as Json,
            after_state: step.after as NonNullable<Json>,
            undo_with: step.undoWith as NonNullable<Json>,
            cannot_undo: step.cannotUndo,
            done_at: step.doneAt.toISOString(),
          })
          .select("id")
          .single();
        if (!added.error && added.data) return added.data.id;
        if (added.error?.code !== UNIQUE) fail("add change", added.error);
      }
      throw new Error("add change: the question kept moving");
    },

    async outcome(cardId, outcome, at) {
      const done = await db
        .from("rahat_cards")
        .update({ outcome: outcome.done ? "done" : "failed", outcome_reason: outcome.done ? null : outcome.reason, done_at: at.toISOString() })
        .eq("id", cardId)
        .is("outcome", null);
      if (done.error) fail("record card outcome", done.error);
    },

    async undone(stepId, outcome, at) {
      const done = await db
        .from("rahat_steps")
        .update({ undo_at: at.toISOString(), undo_outcome: outcome })
        .eq("id", stepId)
        .is("undo_at", null)
        .select("id");
      if (done.error) fail("record undo", done.error);
      return (done.data ?? []).length === 1;
    },
  };
}
