/**
 * The server's half of the "Tell the parent?" card (./tell-parent.ts holds
 * the pure half): the writer's Approve sends exactly the approved words to
 * the child's parents through send_note_telling() (migration
 * 20261111040000), under the writer's own sign-in, so the database decides:
 * only the note's writer, while the question still waits, the note is still
 * current and they still reach the child. A second Approve finds the telling
 * already sent and sends nothing more.
 *
 * What was sent can't be called back (the card says so before the tap), so
 * Undo says so. A Decline needs nothing here: the database drops the telling
 * when the card is declined.
 */

import { sendTelling, type TellingRefusal } from "@/lib/memory/tellings";
import type { ChangeRuntime } from "./carry-out";
import { TellParent, tellParentSummary } from "./tell-parent";

export const TELL_PARENT_RUN_WORDS = {
  refused: (why: string) => `Rahat couldn't tell the parents: ${why}`,
  why: {
    decided: "this was already sent, declined or replaced by a newer version of the note.",
    note_gone: "the note was removed or corrected since.",
    out_of_reach: "you no longer teach or look after this child.",
    not_yours: "only the note's writer can send it.",
    words: "the words are empty or too long.",
    other: "something went wrong. Try again.",
  },
  noUndo: "What the parents were told can't be called back.",
} as const;

/** The database's refusal, in the writer's words. */
export function tellParentRefusal(refusal: TellingRefusal): string {
  const why = TELL_PARENT_RUN_WORDS.why;
  switch (refusal) {
    case "decided":
      return why.decided;
    case "note_gone":
      return why.note_gone;
    case "out_of_reach":
      return why.out_of_reach;
    case "not_yours":
      return why.not_yours;
    case "words":
      return why.words;
    default:
      return why.other;
  }
}

export type TellParentActions = { send: typeof sendTelling };

const REAL: TellParentActions = { send: sendTelling };

export function tellParentRuntime(actions: TellParentActions = REAL): ChangeRuntime {
  return {
    async carryOut(final, ctx) {
      const parsed = TellParent.safeParse(final);
      if (!parsed.success) return { ok: false, reason: "not_valid", words: TELL_PARENT_RUN_WORDS.refused(TELL_PARENT_RUN_WORDS.why.words) };
      const p = parsed.data;
      const sent = await actions.send(ctx.db, p.telling, p.words);
      if (!sent.ok) return { ok: false, reason: sent.refusal, words: TELL_PARENT_RUN_WORDS.refused(tellParentRefusal(sent.refusal)) };
      return {
        ok: true,
        summary: tellParentSummary(p),
        before: null,
        after: { telling: p.telling, words: p.words },
        undoWith: { telling: p.telling },
      };
    },

    async undo() {
      return { ok: false, words: TELL_PARENT_RUN_WORDS.noUndo };
    },
  };
}
