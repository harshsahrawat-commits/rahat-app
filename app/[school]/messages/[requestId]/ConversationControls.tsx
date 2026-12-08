"use client";

/**
 * What a side presses on an open conversation (R4; the owner's answers 20
 * and 21 of 9 November 2026): "Write again" ("Reply" for a side's first
 * answer, #765), which either side may do while it is open; Done, which closes it for both; and by side, "I'll do it" and
 * Decline with a reason for the recipient, "Take it back" for the asker.
 * Done and Take it back close the conversation for good, so each asks once,
 * in plain words, before anything happens; Decline asks for its reason.
 *
 * Each press is one server action (app/actions/requests.ts), which checks
 * the words first and says a refusal in words; the database holds every
 * rule. A message's key is made once per message, so a second press of Send,
 * or a retry after a dropped answer, writes it once. On success the page
 * loads afresh (a plain load: Next.js's router can stall, #252), except that
 * "I'll do it" on a cover request opens the register it is about
 * (`afterAccept`, R8).
 */

import { useRef, useState, useTransition } from "react";
import { acceptRequest, declineRequest, markRequestDone, replyToRequest, withdrawRequest } from "@/app/actions/requests";
import { DECLINE_REASONS, DECLINE_WORDS, REQUEST_LIMITS, REQUEST_WORDS, type DeclineReason } from "@/lib/requests/compose";
import { MESSAGES_WORDS, type ConversationActions } from "@/lib/requests/messages";
import { PrimaryButton, SecondaryButton } from "../../admin/ui/buttons";
import { ChoiceGroup, FormMessage, TextAreaField } from "../../admin/ui/fields";

const talk = MESSAGES_WORDS.conversation;

type Asking = null | "done" | "withdraw" | "decline";

export default function ConversationControls({
  school,
  requestId,
  actions,
  afterAccept = null,
  replyLabel = talk.reply,
  acceptLabel = talk.accept,
}: {
  school: string;
  requestId: string;
  actions: ConversationActions;
  afterAccept?: string | null;
  /** "Reply" for this side's first answer, "Write again" after (#765). */
  replyLabel?: string;
  /** The button that takes the request on: "Accept" on a request to take a register (#1263), "I'll do it" on any other. */
  acceptLabel?: string;
}) {
  const [pending, startTransition] = useTransition();
  const [body, setBody] = useState("");
  const [asking, setAsking] = useState<Asking>(null);
  const [reason, setReason] = useState<DeclineReason | "">("");
  const [declineWords, setDeclineWords] = useState("");
  const [error, setError] = useState<{ where: "reply" | "buttons"; words: string } | null>(null);
  const messageKey = useRef<string | null>(null);

  const reload = () => window.location.assign(`/${school}/messages/${encodeURIComponent(requestId)}`);

  function send() {
    messageKey.current ??= crypto.randomUUID();
    const key = messageKey.current;
    startTransition(async () => {
      const result = await replyToRequest(school, requestId, key, body);
      if (!result.ok) {
        setError({ where: "reply", words: result.error });
        return;
      }
      messageKey.current = null;
      reload();
    });
  }

  function press(step: () => Promise<{ ok: true } | { ok: false; error: string }>, then: string | null = null) {
    startTransition(async () => {
      const result = await step();
      if (!result.ok) {
        setError({ where: "buttons", words: result.error });
        return;
      }
      if (then) window.location.assign(then);
      else reload();
    });
  }

  function ask(what: Asking) {
    setError(null);
    setAsking(what);
  }

  return (
    <div className="mt-8 flex max-w-[860px] flex-col gap-6 border-t border-border pt-6">
      {actions.reply ? (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          <TextAreaField
            id="request-reply"
            label={replyLabel}
            hint={talk.replyHint}
            error={error?.where === "reply" ? error.words : null}
            value={body}
            onChange={(e) => {
              setBody(e.target.value);
              messageKey.current = null;
            }}
            rows={4}
            maxLength={REQUEST_LIMITS.body}
            readOnly={pending}
            width="w-full"
          />
          <div>
            <PrimaryButton type="submit" busy={pending}>
              {pending ? talk.sending : talk.send}
            </PrimaryButton>
          </div>
        </form>
      ) : null}

      {asking === null ? (
        <div className="flex flex-wrap items-center gap-3">
          {actions.accept ? (
            <PrimaryButton type="button" busy={pending} onClick={() => press(() => acceptRequest(school, requestId), afterAccept)} title={talk.acceptHint}>
              {acceptLabel}
            </PrimaryButton>
          ) : null}
          {actions.done ? (
            <SecondaryButton type="button" busy={pending} onClick={() => ask("done")}>
              {talk.done}
            </SecondaryButton>
          ) : null}
          {actions.decline ? (
            <SecondaryButton type="button" busy={pending} onClick={() => ask("decline")}>
              {talk.decline}
            </SecondaryButton>
          ) : null}
          {actions.withdraw ? (
            <SecondaryButton type="button" busy={pending} onClick={() => ask("withdraw")}>
              {talk.withdraw}
            </SecondaryButton>
          ) : null}
        </div>
      ) : asking === "decline" ? (
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!reason) {
              setError({ where: "buttons", words: REQUEST_WORDS.errors.declineReason });
              return;
            }
            press(() => declineRequest(school, requestId, reason, declineWords.trim() || null));
          }}
        >
          <ChoiceGroup
            name="decline-reason"
            legend={talk.declineLegend}
            layout="column"
            options={DECLINE_REASONS.map((r) => ({ value: r, label: DECLINE_WORDS[r] }))}
            value={reason}
            onChange={(v) => setReason(v as DeclineReason)}
            readOnly={pending}
          />
          <TextAreaField
            id="decline-words"
            label={
              <>
                {talk.declineWords}
                {reason !== "other" ? <span className="ml-2 font-normal text-muted">{talk.declineWordsOptional}</span> : null}
              </>
            }
            hint={talk.declineWordsHint}
            value={declineWords}
            onChange={(e) => setDeclineWords(e.target.value)}
            rows={3}
            maxLength={REQUEST_LIMITS.declineWords}
            readOnly={pending}
          />
          <div className="flex flex-wrap gap-3">
            <PrimaryButton type="submit" busy={pending}>
              {pending ? talk.working : talk.declineConfirm}
            </PrimaryButton>
            <SecondaryButton type="button" busy={pending} onClick={() => ask(null)}>
              {talk.goBack}
            </SecondaryButton>
          </div>
        </form>
      ) : (
        <div className="flex flex-col gap-3">
          <p className="text-[18px] leading-[1.5] text-text">{asking === "done" ? talk.doneAsk : talk.withdrawAsk}</p>
          <div className="flex flex-wrap gap-3">
            <PrimaryButton
              type="button"
              busy={pending}
              onClick={() => press(() => (asking === "done" ? markRequestDone(school, requestId) : withdrawRequest(school, requestId)))}
            >
              {pending ? talk.working : asking === "done" ? talk.doneConfirm : talk.withdrawConfirm}
            </PrimaryButton>
            <SecondaryButton type="button" busy={pending} onClick={() => ask(null)}>
              {talk.goBack}
            </SecondaryButton>
          </div>
        </div>
      )}
      <FormMessage error={error?.where === "buttons" ? error.words : null} />
    </div>
  );
}
