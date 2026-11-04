/**
 * The server's half of a notice card (./notices.ts holds the pure half):
 * sending exactly the approved notice by the notices page's own action,
 * sendNotice(), under the person's own sign-in in the school of the
 * address, so the database decides exactly as for Send on "Write a notice"
 * (who may write to whom, who it reaches today, the limits).
 *
 * The card's id is the notice's request key, so a second Approve, or a retry
 * after a dropped answer, returns the notice the first one sent and never
 * sends it twice. A sent notice cannot be called back (the card says so
 * before the tap), so Undo answers that it can't, and points to withdrawing
 * it under Notices.
 *
 * The action is handed in, so the tests run without a database.
 */

import { sendNotice } from "@/app/actions/notices";
import type { ChangeRuntime } from "./carry-out";
import { NoticeDraft, noticeSummary } from "./notices";

export type NoticeActions = { send: typeof sendNotice };

const REAL: NoticeActions = { send: sendNotice };

export const NOTICE_WORDS = {
  refused: (why: string) => `Rahat couldn't send the notice: ${why}`,
  noUndo: "A notice that was sent can't be called back. To take it back, withdraw it on its page under Notices.",
} as const;

export function noticeRuntime(actions: NoticeActions = REAL): ChangeRuntime {
  return {
    async carryOut(final, ctx) {
      const parsed = NoticeDraft.safeParse(final);
      if (!parsed.success) return { ok: false, reason: "not_valid", words: "The notice or who it is for was not right." };
      const n = parsed.data;
      const sent = await actions.send(ctx.slug, ctx.cardId, {
        audience: n.audience,
        targets: n.targets,
        title: n.title,
        body: n.body,
        dueOn: n.dueOn ?? "",
        leadDays: "",
        urgent: n.urgent,
        asksReply: n.asksReply,
      });
      if (!sent.ok) return { ok: false, reason: "refused", words: NOTICE_WORDS.refused(sent.error) };
      return {
        ok: true,
        summary: noticeSummary(n, sent.recipients),
        before: null,
        after: { noticeId: sent.id, to: n.to, title: n.title, recipients: sent.recipients, noSignIn: sent.noSignIn },
        undoWith: { noticeId: sent.id },
      };
    },

    async undo() {
      return { ok: false, words: NOTICE_WORDS.noUndo };
    },
  };
}
