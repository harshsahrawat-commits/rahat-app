/**
 * The server's half of "Arrange cover" from the Rahat bar (./arrange-cover.ts
 * holds the card's pure half): confirming exactly the covers on the card.
 *
 * It confirms through the Cover page's own action, confirmCovers() in
 * app/actions/cover.ts, under the person's own sign-in: confirm_cover() holds
 * every rule (the person arranges each lesson's Section, its teacher is away
 * then, whoever covers is on the staff, present and free in that period, the
 * period is not over), all or nothing. A second Approve confirms nothing
 * more: a cover already confirmed for the same person and kind is kept, and a card whose
 * covers all stand already says so and records nothing.
 *
 * confirm_cover() replaces a lesson's cover that stands with another, as the
 * page's Change does. The card was drawn for periods nobody covered (or
 * whose cover had left the school), so just before confirming it reads the
 * covers that stand: when a colleague has arranged one of its periods since,
 * nothing is confirmed and the person is told, rather than their choice
 * being replaced. A colleague confirming in the same instant could still be
 * replaced, as when two people press Confirm on the Cover page at once.
 *
 * A card confirms nothing once the first of its periods is over on its day
 * (`overAt`), as the page refuses a period that is over, and says so in the
 * bar's words rather than the page's.
 *
 * No Undo: each teacher sees their cover at once, and a cover is called off
 * on the Cover page (the card says so before the tap).
 *
 * The actions are handed in, so the tests run without a database.
 */

import { confirmCovers } from "@/app/actions/cover";
import { todayInIndia } from "@/lib/attendance/register";
import { readData } from "@/lib/supabase/read-guard";
import { clockInIndia } from "../schedule";
import type { ServerSupabase } from "../tools/context";
import { ArrangeCover, arrangeSummary } from "./arrange-cover";
import type { ChangeRuntime } from "./carry-out";

export type StandingCover = { staffId: string; kind: string };

export type ArrangeActions = {
  now(): Date;
  confirm: typeof confirmCovers;
  /** The covers that stand on the day for these lessons, by lesson. */
  standing(db: ServerSupabase, day: string, lessonIds: readonly string[]): Promise<Map<string, StandingCover>>;
};

export const REAL_ARRANGE_ACTIONS: ArrangeActions = {
  now: () => new Date(),
  confirm: confirmCovers,
  async standing(db, day, lessonIds) {
    const rows = readData(await db.from("substitutions").select("lesson_id, staff_id, kind").eq("on_date", day).is("cancelled_at", null).in("lesson_id", [...lessonIds])) ?? [];
    return new Map(rows.map((r) => [r.lesson_id, { staffId: r.staff_id, kind: r.kind }] as const));
  },
};

export const ARRANGE_RUN_WORDS = {
  notValid: "The substitutions on the card were not right.",
  since: (n: number) =>
    `${n === 1 ? "Someone arranged a substitute for one of these periods" : `Someone arranged substitutes for ${n} of these periods`} since Rahat proposed this, so nothing was confirmed. Ask Rahat again for the periods still needing a substitute.`,
  noUndo: "Each teacher already sees their substitution, so it can't be taken back here. You can call a substitution off on the Substitution page.",
  alreadyDone: "These substitutions were already confirmed, so nothing more was done.",
  over: "A period on this card is over now, so nothing was confirmed. Ask Rahat again for the periods that still need a substitute.",
} as const;

export function arrangeCoverRuntime(actions: ArrangeActions = REAL_ARRANGE_ACTIONS): ChangeRuntime {
  return {
    async carryOut(final, ctx) {
      const parsed = ArrangeCover.safeParse(final);
      if (!parsed.success) return { ok: false, reason: "not_valid", words: ARRANGE_RUN_WORDS.notValid };
      const a = parsed.data;
      const now = actions.now();
      if (a.overAt && a.day === todayInIndia(now) && clockInIndia(now) >= a.overAt) return { ok: false, reason: "over", words: ARRANGE_RUN_WORDS.over };
      const standing = await actions.standing(ctx.db, a.day, a.covers.map((c) => c.lessonId));
      // A cover that stands as the card has it is a second Approve's, and one by
      // a colleague who has left is the one the card replaces; any other was arranged since.
      const since = a.covers.filter((c) => {
        const s = standing.get(c.lessonId);
        return s !== undefined && !(s.staffId === c.staffId && s.kind === c.kind) && s.staffId !== c.was;
      });
      if (since.length > 0) return { ok: false, reason: "changed_since", words: ARRANGE_RUN_WORDS.since(since.length) };
      // Every cover on the card already stands as the card has it (a second Approve on an older card): nothing new is
      // confirmed, so none is recorded under "What Rahat did for you" (#884).
      if (a.covers.every((c) => standing.get(c.lessonId)?.staffId === c.staffId && standing.get(c.lessonId)?.kind === c.kind)) {
        return { ok: false, reason: "already_confirmed", words: ARRANGE_RUN_WORDS.alreadyDone };
      }
      const done = await actions.confirm(
        ctx.slug,
        a.covers.map((c) => ({ lessonId: c.lessonId, onDate: a.day, kind: c.kind, staffId: c.staffId })),
      );
      if (!done.ok) return { ok: false, reason: "refused", words: done.error };
      return {
        ok: true,
        summary: arrangeSummary(a),
        before: null,
        after: { day: a.day, covers: a.covers.map((c) => ({ lessonId: c.lessonId, staffId: c.staffId, kind: c.kind })) },
        undoWith: {},
      };
    },

    async undo() {
      return { ok: false, words: ARRANGE_RUN_WORDS.noUndo };
    },
  };
}
