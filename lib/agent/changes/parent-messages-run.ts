/**
 * The server's half of a parent's message card and reply card
 * (./parent-messages.ts holds the pure half): what the parent's own Send
 * does on Messages (POST /api/parent/requests and POST
 * /api/parent/requests/[requestId]), under the parent's own sign-in at the
 * one school their chat is at: the same checks first (a question, about
 * their own child, its words within the limit), then send_request() or
 * reply_to_request(), which hold every rule (whom a parent may write to,
 * that only a side writes on a request, that a closed one stays closed).
 * Both say the words were Rahat's, approved by the parent's tap
 * (`p_drafted`).
 *
 * The card's id is the request's or the message's key, so a second Approve
 * sends nothing more. What was sent can't be called back, so Undo says so.
 *
 * A parent's card is decided only through the parent card route, whose
 * runtime (./parent-diary-run.ts, parentChangeRuntime) knows the parent's
 * own changes alone, so a parent's card can never carry out a staff change.
 *
 * The database is the parent's own client, handed in by the card route.
 */

import { todayInIndia } from "@/lib/attendance/register";
import { checkBody, checkRequest, refusalFor, REQUEST_WORDS, sendArgs } from "@/lib/requests/compose";
import { titleFrom } from "@/lib/requests/family-messages";
import type { ChangeRuntime } from "./carry-out";
import { ParentMessage, parentMessageSummary, ParentReply, parentReplySummary } from "./parent-messages";

export const PARENT_MESSAGE_RUN_WORDS = {
  refused: (why: string) => `Rahat couldn't send it: ${why}`,
  noUndo: "A message that was sent can't be called back.",
} as const;

type DbError = { code?: string; hint?: string | null; message?: string };

/** The database's refusal in words, as the parent's own Send says it; one it never names is logged. */
function refusal(error: DbError, where: string): string {
  const said = refusalFor(error.hint);
  if (said) return said.error;
  if (error.code === "42501") return REQUEST_WORDS.errors.notParent;
  console.error(`[parent-messages] ${where} failed:`, error);
  return REQUEST_WORDS.errors.tryAgain;
}

export function parentMessageRuntime(schoolId: string): ChangeRuntime {
  return {
    async carryOut(final, ctx) {
      const parsed = ParentMessage.safeParse(final);
      if (!parsed.success) return { ok: false, reason: "not_valid", words: "The message or whom it is for was not right." };
      const m = parsed.data;
      const checked = checkRequest(
        { kind: "question", toKind: m.toKind, toStaffId: m.toStaffId, title: titleFrom(m.body), body: m.body, aboutStudentId: m.child.id },
        "parent",
        todayInIndia(),
      );
      if (!checked.ok) return { ok: false, reason: "not_valid", words: PARENT_MESSAGE_RUN_WORDS.refused(checked.error) };
      const { data, error } = await ctx.db.rpc("send_request", { ...sendArgs(schoolId, ctx.cardId, "parent", checked.request), p_drafted: true });
      if (error) return { ok: false, reason: "refused", words: PARENT_MESSAGE_RUN_WORDS.refused(refusal(error, "send_request")) };
      const sent = data?.[0];
      if (!sent) return { ok: false, reason: "refused", words: PARENT_MESSAGE_RUN_WORDS.refused(REQUEST_WORDS.errors.tryAgain) };
      return {
        ok: true,
        summary: parentMessageSummary(m),
        before: null,
        after: { requestId: sent.request_id, to: sent.recipient_name, title: checked.request.title },
        undoWith: { requestId: sent.request_id },
      };
    },

    async undo() {
      return { ok: false, words: PARENT_MESSAGE_RUN_WORDS.noUndo };
    },
  };
}

export function parentReplyRuntime(): ChangeRuntime {
  return {
    async carryOut(final, ctx) {
      const parsed = ParentReply.safeParse(final);
      if (!parsed.success) return { ok: false, reason: "not_valid", words: "The reply was not right." };
      const r = parsed.data;
      const body = checkBody(r.body);
      if (!body.ok) return { ok: false, reason: "not_valid", words: PARENT_MESSAGE_RUN_WORDS.refused(body.error) };
      const { error } = await ctx.db.rpc("reply_to_request", { p_request_id: r.requestId, p_message_key: ctx.cardId, p_body: body.body, p_drafted: true });
      if (error) return { ok: false, reason: "refused", words: PARENT_MESSAGE_RUN_WORDS.refused(refusal(error, "reply_to_request")) };
      return { ok: true, summary: parentReplySummary(r), before: null, after: { requestId: r.requestId, to: r.to, title: r.title }, undoWith: { requestId: r.requestId } };
    },

    async undo() {
      return { ok: false, words: PARENT_MESSAGE_RUN_WORDS.noUndo };
    },
  };
}
