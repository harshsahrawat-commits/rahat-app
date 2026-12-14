/**
 * The server's half of the "Tell the parents?" card for a pattern line
 * (./tell-parents-pattern.ts holds the pure half): the Class teacher's
 * Approve sends exactly the approved words to the child's parents through
 * send_pattern_telling() (migration 20261214070000), under her own sign-in,
 * so the database decides: only the Class teacher asked, while the question
 * still waits, the line still holds, every test behind a marks line is still
 * shared with families and she is still the child's Class teacher. A second
 * Approve finds the telling already sent and sends nothing more.
 *
 * What was sent can't be called back (the card says so before the tap), so
 * Undo says so. A Decline needs nothing here: the database drops the telling
 * when the card is declined.
 */

import { sendPatternTelling, type PatternTellingRefusal } from "@/lib/memory/pattern-tellings";
import type { ChangeRuntime } from "./carry-out";
import { TellParentsPattern, tellParentsPatternSummary } from "./tell-parents-pattern";

export const TELL_PARENTS_PATTERN_RUN_WORDS = {
  refused: (why: string) => `Rahat couldn't tell the parents: ${why}`,
  why: {
    decided: "this was already sent, declined or withdrawn.",
    ended: "the numbers changed since, so the line no longer holds.",
    not_shared: "a test behind it is no longer shared with families.",
    out_of_reach: "you are no longer this child's Class teacher.",
    not_yours: "only the child's Class teacher can send it.",
    words: "the words are empty or too long.",
    other: "something went wrong. Try again.",
  },
  noUndo: "What the parents were told can't be called back.",
} as const;

/** The database's refusal, in the Class teacher's words. */
export function tellParentsPatternRefusal(refusal: PatternTellingRefusal): string {
  const why = TELL_PARENTS_PATTERN_RUN_WORDS.why;
  switch (refusal) {
    case "decided":
      return why.decided;
    case "ended":
      return why.ended;
    case "not_shared":
      return why.not_shared;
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

export type TellParentsPatternActions = { send: typeof sendPatternTelling };

const REAL: TellParentsPatternActions = { send: sendPatternTelling };

export function tellParentsPatternRuntime(actions: TellParentsPatternActions = REAL): ChangeRuntime {
  return {
    async carryOut(final, ctx) {
      const parsed = TellParentsPattern.safeParse(final);
      if (!parsed.success) {
        return { ok: false, reason: "not_valid", words: TELL_PARENTS_PATTERN_RUN_WORDS.refused(TELL_PARENTS_PATTERN_RUN_WORDS.why.words) };
      }
      const p = parsed.data;
      const sent = await actions.send(ctx.db, p.telling, p.words);
      if (!sent.ok) return { ok: false, reason: sent.refusal, words: TELL_PARENTS_PATTERN_RUN_WORDS.refused(tellParentsPatternRefusal(sent.refusal)) };
      return {
        ok: true,
        summary: tellParentsPatternSummary(p),
        before: null,
        after: { telling: p.telling, words: p.words },
        undoWith: { telling: p.telling },
      };
    },

    async undo() {
      return { ok: false, words: TELL_PARENTS_PATTERN_RUN_WORDS.noUndo };
    },
  };
}
