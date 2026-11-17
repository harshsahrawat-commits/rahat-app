/**
 * The server's half of "Arrange cover" from the Rahat bar (./arrange-cover.ts
 * holds the card's pure half): confirming exactly the covers on the card.
 *
 * It confirms through the Cover page's own action, confirmCovers() in
 * app/actions/cover.ts, under the person's own sign-in: confirm_cover() holds
 * every rule (the person arranges each lesson's Section, its teacher is away
 * then, whoever covers is on the staff, present and free in that period, the
 * period is not over), all or nothing. A second Approve confirms nothing
 * more: a cover already confirmed for the same person and kind is kept.
 *
 * confirm_cover() replaces a lesson's cover that stands with another, as the
 * page's Change does. The card was drawn for periods nobody covered, so when
 * a colleague has arranged one of them since, nothing is confirmed and the
 * person is told, rather than their choice being silently replaced.
 *
 * No Undo: each teacher sees their cover at once, and a cover is called off
 * on the Cover page (the card says so before the tap).
 *
 * The actions are handed in, so the tests run without a database.
 */

import { confirmCovers } from "@/app/actions/cover";
import { readData } from "@/lib/supabase/read-guard";
import type { ServerSupabase } from "../tools/context";
import { ArrangeCover, arrangeSummary } from "./arrange-cover";
import type { ChangeRuntime } from "./carry-out";

export type StandingCover = { staffId: string; kind: string };

export type ArrangeActions = {
  confirm: typeof confirmCovers;
  /** The covers that stand on the day for these lessons, by lesson. */
  standing(db: ServerSupabase, day: string, lessonIds: readonly string[]): Promise<Map<string, StandingCover>>;
};

export const REAL_ARRANGE_ACTIONS: ArrangeActions = {
  confirm: confirmCovers,
  async standing(db, day, lessonIds) {
    const rows = readData(await db.from("substitutions").select("lesson_id, staff_id, kind").eq("on_date", day).is("cancelled_at", null).in("lesson_id", [...lessonIds])) ?? [];
    return new Map(rows.map((r) => [r.lesson_id, { staffId: r.staff_id, kind: r.kind }] as const));
  },
};

export const ARRANGE_RUN_WORDS = {
  notValid: "The covers on the card were not right.",
  since: (n: number) =>
    `${n === 1 ? "Someone arranged cover for one of these periods" : `Someone arranged cover for ${n} of these periods`} since Rahat proposed this, so nothing was confirmed. Ask Rahat again for the periods still needing cover.`,
  noUndo: "Each teacher already sees their cover, so it can't be taken back here. You can call a cover off on the Cover page.",
} as const;

export function arrangeCoverRuntime(actions: ArrangeActions = REAL_ARRANGE_ACTIONS): ChangeRuntime {
  return {
    async carryOut(final, ctx) {
      const parsed = ArrangeCover.safeParse(final);
      if (!parsed.success) return { ok: false, reason: "not_valid", words: ARRANGE_RUN_WORDS.notValid };
      const a = parsed.data;
      const standing = await actions.standing(ctx.db, a.day, a.covers.map((c) => c.lessonId));
      // A cover that stands as the card has it is a second Approve's; any other was arranged since.
      const since = a.covers.filter((c) => {
        const s = standing.get(c.lessonId);
        return s !== undefined && (s.staffId !== c.staffId || s.kind !== c.kind);
      });
      if (since.length > 0) return { ok: false, reason: "changed_since", words: ARRANGE_RUN_WORDS.since(since.length) };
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
