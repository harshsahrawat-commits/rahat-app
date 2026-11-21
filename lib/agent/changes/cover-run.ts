/**
 * The server's half of "I can't come" from the Rahat bar (./cover.ts holds
 * the card's pure half): sending exactly the absence on the card, and Undo.
 *
 * It sends through the home page's own action, reportMyAbsence() in
 * app/actions/cover.ts, under the person's own sign-in: report_absence()
 * holds every rule (today up to 14 days ahead, at most 31 days, some periods
 * of one day, not already away then), and who is away is the signed-in
 * person, never an id on the card. The card's id is the press's key, so a
 * second Approve sends nothing more.
 *
 * A card for some periods of a day sends nothing once the first of them is
 * over on that day (`overAt`): the database records an absence for a period
 * that has ended, and asks for cover it can no longer get.
 *
 * Undo is the home page's "I can come after all" (withdrawAbsence()), only
 * while the absence is as Rahat left it: one already taken back, or with a
 * cover of it arranged since, is left as it is and the person is told so.
 * (The database would let a teacher who arranges her own classes' cover take
 * it back anyway, calling that cover off; that stays a press of hers on the
 * Cover page, never an Undo.) A cover of their own that the absence called
 * off stays called off, as the card said.
 *
 * The actions are handed in, so the tests run without a database.
 */

import { reportMyAbsence, withdrawAbsence } from "@/app/actions/cover";
import { todayInIndia } from "@/lib/attendance/register";
import { readData } from "@/lib/supabase/read-guard";
import { clockInIndia } from "../schedule";
import type { ServerSupabase } from "../tools/context";
import type { ChangeRuntime } from "./carry-out";
import { absenceSummary, ReportAbsence } from "./cover";

export type AbsenceActions = {
  now(): Date;
  report: typeof reportMyAbsence;
  withdraw: typeof withdrawAbsence;
  /**
   * The absence as it is now: whether it was taken back, and whether a cover
   * of it on today or a later day stands; null when the person cannot read it.
   */
  read(db: ServerSupabase, absenceId: string): Promise<{ withdrawn: boolean; covered: boolean } | null>;
};

export const REAL_ABSENCE_ACTIONS: AbsenceActions = {
  now: () => new Date(),
  report: reportMyAbsence,
  withdraw: withdrawAbsence,
  async read(db, absenceId) {
    const [absence, covers] = await Promise.all([
      db.from("staff_absences").select("withdrawn_at").eq("id", absenceId).maybeSingle(),
      db.from("substitutions").select("id").eq("absence_id", absenceId).is("cancelled_at", null).gte("on_date", todayInIndia()).limit(1),
    ]);
    const row = readData(absence);
    if (!row) return null;
    return { withdrawn: row.withdrawn_at !== null, covered: (readData(covers) ?? []).length > 0 };
  },
};

/** What the person reads when the card can no longer be sent or undone. */
export const ABSENCE_REFUSED = {
  over: "A period on this card is over now, so nothing was sent. Ask Rahat again for the periods still to come.",
  notFound: "Rahat can't find the absence it sent.",
} as const;

const str = (v: unknown) => (typeof v === "string" ? v : null);

export function reportAbsenceRuntime(actions: AbsenceActions = REAL_ABSENCE_ACTIONS): ChangeRuntime {
  return {
    async carryOut(final, ctx) {
      const parsed = ReportAbsence.safeParse(final);
      if (!parsed.success) return { ok: false, reason: "not_valid", words: "The days or the periods were not right." };
      const a = parsed.data;
      const now = actions.now();
      if (a.overAt && a.startsOn === todayInIndia(now) && clockInIndia(now) >= a.overAt) return { ok: false, reason: "over", words: ABSENCE_REFUSED.over };
      const sent = await actions.report(ctx.slug, { startsOn: a.startsOn, endsOn: a.endsOn, periodIds: a.periodIds, reason: a.reason, note: a.note ?? null, key: ctx.cardId });
      if (!sent.ok) return { ok: false, reason: "refused", words: sent.error };
      return {
        ok: true,
        summary: absenceSummary(a),
        before: null,
        after: { absenceId: sent.absenceId, startsOn: a.startsOn, endsOn: a.endsOn, periodIds: a.periodIds, reason: a.reason },
        undoWith: { withdraw: sent.absenceId },
      };
    },

    async undo(change, ctx) {
      const id = str(change.undoWith?.withdraw);
      if (!id) return { ok: false, words: ABSENCE_REFUSED.notFound };
      const now = await actions.read(ctx.db, id);
      if (!now) return { ok: false, words: ABSENCE_REFUSED.notFound };
      // Taken back already, or cover arranged for it since: left as it is.
      if (now.withdrawn || now.covered) return { ok: true, outcome: "changed_since" };
      const back = await actions.withdraw(ctx.slug, id);
      return back.ok ? { ok: true, outcome: "undone" } : { ok: false, words: back.error };
    },
  };
}
