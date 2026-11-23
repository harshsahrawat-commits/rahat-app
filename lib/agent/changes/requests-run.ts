/**
 * The server's half of a message card and a reply card (./requests.ts holds
 * the pure half): sending exactly the approved words by Messages' own
 * actions, sendRequest() and replyToRequest() (app/actions/requests.ts),
 * under the person's own sign-in in the school of the address, so the
 * database decides exactly as for Send on New message or on the
 * conversation (who may write to whom, that only a side writes on a
 * request, that a closed one stays closed). Both say the words were
 * Rahat's, approved by the person's tap (`drafted`).
 *
 * The card's id is the request's or the message's key, so a second
 * Approve, or a retry after a dropped answer, answers with what the first
 * one sent and never sends it twice. What was sent can't be called back
 * (the card says so before the tap), so Undo says so and points to taking
 * a request back in Messages.
 *
 * The actions are handed in, so the tests run without a database.
 */

import { replyToRequest, sendRequest } from "@/app/actions/requests";
import type { ChangeRuntime } from "./carry-out";
import { blanksIn, MessageDraft, messageSummary, ReplyDraft, replySummary, REPLY_WORDS } from "./requests";

export type MessageActions = { send: typeof sendRequest; reply: typeof replyToRequest };

const REAL: MessageActions = { send: sendRequest, reply: replyToRequest };

export const MESSAGE_RUN_WORDS = {
  refused: (why: string) => `Rahat couldn't send it: ${why}`,
  noUndo: "A message that was sent can't be called back. While a conversation you started is open, you can take it back in Messages.",
} as const;

export function messageRuntime(actions: MessageActions = REAL): ChangeRuntime {
  return {
    async carryOut(final, ctx) {
      const parsed = MessageDraft.safeParse(final);
      if (!parsed.success) return { ok: false, reason: "not_valid", words: "The message or whom it is for was not right." };
      const m = parsed.data;
      const sent = await actions.send(
        ctx.slug,
        ctx.cardId,
        { kind: m.kind, toKind: m.toKind, toStaffId: m.toStaffId, toDepartmentId: m.toDepartmentId ?? null, title: m.title, body: m.body, aboutStudentId: m.aboutStudentId, neededBy: m.neededBy },
        true,
      );
      if (!sent.ok) return { ok: false, reason: "refused", words: MESSAGE_RUN_WORDS.refused(sent.error) };
      return {
        ok: true,
        summary: messageSummary(m),
        before: null,
        after: { requestId: sent.id, to: sent.recipientName, title: m.title, ...(sent.warning ? { warning: sent.warning } : {}) },
        undoWith: { requestId: sent.id },
      };
    },

    async undo() {
      return { ok: false, words: MESSAGE_RUN_WORDS.noUndo };
    },
  };
}

export function replyRuntime(actions: MessageActions = REAL): ChangeRuntime {
  return {
    async carryOut(final, ctx) {
      const parsed = ReplyDraft.safeParse(final);
      if (!parsed.success) return { ok: false, reason: "not_valid", words: "The reply was not right." };
      const r = parsed.data;
      // A blank Rahat left for the person is never sent as it is (#727).
      const blanks = blanksIn(r.body);
      if (blanks.length > 0) return { ok: false, reason: "not_valid", words: REPLY_WORDS.fillIn(blanks) };
      const sent = await actions.reply(ctx.slug, r.requestId, ctx.cardId, r.body, null, true);
      if (!sent.ok) return { ok: false, reason: "refused", words: MESSAGE_RUN_WORDS.refused(sent.error) };
      return {
        ok: true,
        summary: replySummary(r),
        before: null,
        after: { requestId: r.requestId, to: r.to, title: r.title },
        undoWith: { requestId: r.requestId },
      };
    },

    async undo() {
      return { ok: false, words: MESSAGE_RUN_WORDS.noUndo };
    },
  };
}
