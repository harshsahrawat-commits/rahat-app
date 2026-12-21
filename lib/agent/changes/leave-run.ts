/**
 * The server's half of "Apply for leave" from the Rahat bar (./leave.ts
 * holds the card's pure half): applying for exactly the leave on the card,
 * and Undo.
 *
 * It applies through the Leave page's own action, applyLeave() in
 * app/actions/leave.ts, under the person's own sign-in and by their own
 * staff row: apply_leave() holds every rule (today up to a year ahead, at
 * most a year long, half a day for one day only, no day of theirs counted
 * twice). The card's id is the press's key, so a second Approve applies for
 * nothing more.
 *
 * Undo is the Leave page's own button, only while the leave is as Rahat
 * left it: "Take back" while nobody has decided it (withdrawLeave()), and
 * "Cancel" for the principal's own leave that was approved as they applied,
 * with nobody to approve it, while it has not begun (cancelLeave()). A leave
 * decided or begun since is left as it is and the person is told so:
 * cancelling an approved leave is theirs to press on the Leave page, and
 * ending one that has begun is "Back today" there, never an Undo.
 *
 * The actions are handed in, so the tests run without a database.
 */

import { applyLeave, cancelLeave, withdrawLeave } from "@/app/actions/leave";
import { todayInIndia } from "@/lib/attendance/register";
import { readData } from "@/lib/supabase/read-guard";
import type { ServerSupabase } from "../tools/context";
import type { ChangeRuntime } from "./carry-out";
import { ApplyForLeave, leaveSummary } from "./leave";

export type LeaveActions = {
  now(): Date;
  apply: typeof applyLeave;
  withdraw: typeof withdrawLeave;
  cancel: typeof cancelLeave;
  /**
   * The leave as it is now (its own row, which the person may read), or null
   * when they cannot read it. `ownApproval` is true when it was approved by
   * the person themselves: the principal's own, approved as they applied.
   */
  read(db: ServerSupabase, leaveId: string): Promise<{ state: string; startsOn: string; endsOn: string; ownApproval: boolean } | null>;
};

export const REAL_LEAVE_ACTIONS: LeaveActions = {
  now: () => new Date(),
  apply: applyLeave,
  withdraw: withdrawLeave,
  cancel: cancelLeave,
  async read(db, leaveId) {
    const row = readData(await db.from("staff_leaves").select("state, starts_on, ends_on, staff_id, decided_by").eq("id", leaveId).maybeSingle());
    return row ? { state: row.state, startsOn: row.starts_on, endsOn: row.ends_on, ownApproval: row.decided_by !== null && row.decided_by === row.staff_id } : null;
  },
};

/** What the person reads when the card can no longer be sent or undone. */
export const LEAVE_REFUSED = {
  passed: "The first day on this card has passed, so nothing was sent. Ask Rahat again for the days still to come.",
  notFound: "Rahat can't find the leave it applied for.",
  // Undo cancels only a leave that has not begun; one that starts today is ended from the Leave page (#913).
  begun: "This leave has already begun, so Undo can't cancel it. To end it, open Leave and press \"Back today\".",
} as const;

const str = (v: unknown) => (typeof v === "string" ? v : null);

export function applyLeaveRuntime(actions: LeaveActions = REAL_LEAVE_ACTIONS): ChangeRuntime {
  return {
    async carryOut(final, ctx) {
      const parsed = ApplyForLeave.safeParse(final);
      if (!parsed.success) return { ok: false, reason: "not_valid", words: "The kind, the days or the note were not right." };
      const p = parsed.data;
      // A card left until its first day has passed: apply_leave() would refuse it in its own words; this says why.
      if (p.startsOn < todayInIndia(actions.now())) return { ok: false, reason: "passed", words: LEAVE_REFUSED.passed };
      const sent = await actions.apply(ctx.slug, {
        staffId: null,
        typeId: p.typeId,
        startsOn: p.startsOn,
        endsOn: p.endsOn,
        half: p.half,
        note: p.note,
        ...(p.training ? { training: true } : {}),
        key: ctx.cardId,
      });
      if (!sent.ok) return { ok: false, reason: "refused", words: sent.error };
      return {
        ok: true,
        summary: leaveSummary(p, sent.approved),
        before: null,
        after: {
          leaveId: sent.leaveId ?? null,
          typeName: p.typeName,
          startsOn: p.startsOn,
          endsOn: p.endsOn,
          half: p.half,
          // Left out when where it stands could not be read back (applyLeave()).
          ...(sent.approved !== undefined ? { approved: sent.approved } : {}),
        },
        undoWith: sent.leaveId ? { leave: sent.leaveId } : {},
      };
    },

    async undo(change, ctx) {
      const id = str(change.undoWith?.leave);
      if (!id) return { ok: false, words: LEAVE_REFUSED.notFound };
      const now = await actions.read(ctx.db, id);
      if (!now) return { ok: false, words: LEAVE_REFUSED.notFound };
      if (now.state === "applied") {
        const back = await actions.withdraw(ctx.slug, id);
        return back.ok ? { ok: true, outcome: "undone" } : { ok: false, words: back.error };
      }
      // Approved by themselves as they applied (the principal's own), and not begun: Cancel. Approved by
      // someone since is theirs to cancel on the Leave page. Read from the row, since where it stood when
      // it was applied for may not have been read back (applyLeave()).
      if (now.state === "approved" && now.ownApproval && now.startsOn > todayInIndia(actions.now())) {
        const off = await actions.cancel(ctx.slug, id);
        return off.ok ? { ok: true, outcome: "undone" } : { ok: false, words: off.error };
      }
      // Approved and begun (it starts today, or began since), by themselves or by whoever approves their leave: not changed by anyone, so say what to do.
      if (now.state === "approved" && now.startsOn <= todayInIndia(actions.now()) && now.endsOn >= todayInIndia(actions.now())) {
        return { ok: true, outcome: "changed_since", words: LEAVE_REFUSED.begun };
      }
      // Declined, taken back, cancelled, or over since: left as it is.
      return { ok: true, outcome: "changed_since" };
    },
  };
}
