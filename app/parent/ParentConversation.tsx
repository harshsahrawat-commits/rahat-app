"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { PrimaryButton, SecondaryButton } from "@/app/[school]/admin/ui/buttons";
import { ChoiceGroup, FormMessage, TextAreaField } from "@/app/[school]/admin/ui/fields";
import { sentInWords } from "@/lib/notices/compose";
import { PAGE_GUTTER } from "@/lib/page-frame";
import { REQUEST_LIMITS, REQUEST_WORDS } from "@/lib/requests/compose";
import {
  FAMILY_DECLINE_REASONS,
  FAMILY_MESSAGES_PATH,
  FAMILY_MESSAGES_WORDS,
  familyActions,
  familyAuthor,
  familyDeclineWords,
  familyWithWhom,
  quickReplies,
  requestChild,
  sentTo,
  type FamilyMessage,
  type QuickReply,
} from "@/lib/requests/family-messages";
import { toldLine } from "@/lib/requests/absence";
import { lateWorkLine } from "@/lib/requests/late";
import { acceptedLine, closingLine, MESSAGES_WORDS } from "@/lib/requests/messages";
import type { RequestSummary } from "@/lib/requests/read";
import { dayInWords } from "@/lib/school/dates";
import { PARENT_COPY } from "./copy";
import { useFamily } from "./FamilyGate";
import { fetchConversation, stepOnRequest, type FamilyConversation, type FamilyStep } from "./parent-api";
import { useParentLists } from "./ParentLists";
import { failedHeading, type Loaded } from "./parent-view";

const words = FAMILY_MESSAGES_WORDS;
const talk = FAMILY_MESSAGES_WORDS.conversation;

/**
 * One of the family's conversations with the school (requests, capability 3,
 * R5; the owner's answers 20 and 21 of 9 November 2026), opened from
 * Messages, from "Waiting for you" or "For your information", or from the
 * bell: what it is and with whom, which child it is about, every message in
 * order with Rahat's own lines among them, and, while it is open, what the
 * family may press.
 *
 * BUTTONS FIRST (lib/requests/family-messages.ts): the school's question is
 * answered with one tap, "Yes", "No" or "Thank you", and "Reply"
 * opens a box for anything else; once the school has answered the family's
 * own question, "Thanks & close" thanks them and closes it. Something
 * to do takes "I'll do it", then Done, or "Decline" with a reason. Done
 * and "Take back" close it for good, so each asks once first. A closed
 * conversation says how it closed.
 *
 * Just after sending (?sent=1) the page says whom it went to and, inside the
 * school's quiet hours, when they are likely to see it. Everything goes
 * through /api/parent/requests/[requestId], which checks every step again in
 * the database; an id that isn't the family's is answered in the endpoint's
 * own words. Each step takes the conversation's item off the family's lists
 * and the bell at once (ParentLists.tsx), and reads the conversation again.
 */
export default function ParentConversation({ requestId, justSent }: { requestId: string; justSent: boolean }) {
  const family = useFamily();
  const { drop } = useParentLists();
  const [conversation, setConversation] = useState<Loaded<FamilyConversation> | null>(null);
  const firstRead = useRef(true);

  const read = useCallback(async () => {
    // The quiet line belongs to the first read just after sending; later reads speak of now no more.
    const result = await fetchConversation(requestId, justSent && firstRead.current);
    firstRead.current = false;
    setConversation((before) => {
      if (!result.ok || !before?.ok || before.value.quiet === null) return result;
      return { ok: true, value: { ...result.value, quiet: before.value.quiet } };
    });
  }, [requestId, justSent]);

  useEffect(() => {
    void read();
  }, [read]);

  const stepped = useCallback(
    async (r: RequestSummary) => {
      drop({ schoolId: r.schoolId, key: `request:${r.id}` });
      await read();
    },
    [drop, read],
  );

  return (
    <section data-page-school={conversation?.ok ? conversation.value.request.schoolId : undefined} className={`${PAGE_GUTTER} py-10 sm:py-14`}>
      <a href={FAMILY_MESSAGES_PATH} className="text-[15px] text-muted hover:text-text underline underline-offset-4 decoration-muted/40">
        {talk.back}
      </a>

      {conversation === null ? (
        <p role="status" aria-live="polite" className="mt-6 text-muted text-[18px]">
          {PARENT_COPY.loading}
        </p>
      ) : !conversation.ok ? (
        <div className="mt-6 max-w-[720px]">
          <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{failedHeading(conversation)}</h1>
          {/* The endpoint's own words, unrewritten. */}
          <p className="mt-4 text-muted text-[18px] leading-[1.6]">{conversation.error}</p>
        </div>
      ) : (
        <Conversation
          conversation={conversation.value}
          justSent={justSent}
          childName={family.children.find((c) => c.id === requestChild(conversation.value.request))?.fullName ?? null}
          onStep={stepped}
        />
      )}
    </section>
  );
}

function Conversation({
  conversation,
  justSent,
  childName,
  onStep,
}: {
  conversation: FamilyConversation;
  justSent: boolean;
  childName: string | null;
  onStep: (r: RequestSummary) => Promise<void>;
}) {
  const r = conversation.request;
  // A reason for an absence closes as it is sent (R7): the family told, nothing waits.
  const closing = toldLine(r) ?? closingLine(r);
  const accepted = acceptedLine(r);
  const details = [
    MESSAGES_WORDS.kinds[r.kind],
    familyWithWhom(r),
    childName ? words.about(childName) : null,
    r.neededBy ? MESSAGES_WORDS.neededBy(dayInWords(r.neededBy) ?? r.neededBy) : null,
  ].filter(Boolean);
  const showSent = justSent && r.side === "asker" && r.state === "open";

  return (
    <>
      {showSent ? (
        <div role="status" className="mt-4 max-w-[860px] rounded-md border border-border bg-primary-tint px-5 py-3 text-[18px] leading-[1.5] text-text">
          <p>{talk.sent(sentTo(r))}</p>
          {conversation.quiet ? <p className="mt-1 text-[15px] text-muted">{conversation.quiet}</p> : null}
        </div>
      ) : null}

      <h1 className="mt-4 font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight [overflow-wrap:anywhere]">{r.title}</h1>
      <p className="mt-2 text-muted text-[15px] leading-[1.5]">{details.join(" · ")}</p>
      {r.state === "open" ? <p className="mt-1 text-muted text-[15px] leading-[1.5]">{lateWorkLine(r) ?? talk.closes(dayInWords(r.expiresOn) ?? r.expiresOn)}</p> : null}

      <ol className="mt-8 flex max-w-[860px] flex-col gap-4">
        {conversation.messages.map((m) => (
          <Message key={m.id} m={m} r={r} />
        ))}
      </ol>

      {accepted && r.state === "open" ? <p className="mt-4 max-w-[860px] text-[15px] font-medium text-text">{accepted}</p> : null}
      {r.state !== "open" ? (
        <div className="mt-6 max-w-[860px] border-t border-border pt-4 text-[18px] leading-[1.5] text-text">
          {closing ? <p>{closing}</p> : null}
          {r.closedAt ? <p className="mt-1 text-[15px] text-muted">{MESSAGES_WORDS.conversation.closedOn(sentInWords(r.closedAt))}</p> : null}
        </div>
      ) : (
        // Keyed by the last message, so the controls start afresh after each step.
        <Controls key={`${r.lastMessageAt}:${r.recipient?.accepted ? "a" : ""}`} r={r} onStep={onStep} />
      )}
    </>
  );
}

/** One message: the parent's own on the right in the wine tint, the school's on the left, Rahat's lines in grey between. */
function Message({ m, r }: { m: FamilyMessage; r: RequestSummary }) {
  const who = familyAuthor(m, r);
  const when = sentInWords(m.sentAt);
  if (m.side === "rahat") {
    return (
      <li className="self-center text-center text-[15px] leading-[1.5] text-muted">
        <p>{m.body}</p>
        <p className="mt-0.5">{when}</p>
      </li>
    );
  }
  // The family's side, whichever parent wrote it, sits on the right.
  const ours = m.side === r.side;
  return (
    <li className={`flex max-w-[680px] flex-col gap-1 ${ours ? "self-end items-end" : "self-start items-start"}`}>
      <p className="text-[15px] leading-[1.5] text-muted">
        <span className="font-medium text-text">{who}</span> · {when}
      </p>
      <p
        className={`whitespace-pre-wrap rounded-xl border px-4 py-3 text-[18px] leading-[1.55] text-text [overflow-wrap:anywhere] ${
          ours ? "border-transparent bg-primary-tint" : "border-border bg-surface"
        }`}
      >
        {m.body}
      </p>
    </li>
  );
}

type Asking = null | "done" | "withdraw" | "decline";
type FamilyReason = (typeof FAMILY_DECLINE_REASONS)[number];

/**
 * What the family presses on an open conversation: the one-tap answers
 * first, then "Reply" (or the box itself when there is no button to
 * offer), and by side "I'll do it", Done, "Decline" and "Take back".
 * A message's key is made once per message, so a second press, or a retry
 * after a dropped answer, writes it once.
 */
function Controls({ r, onStep }: { r: RequestSummary; onStep: (r: RequestSummary) => Promise<void> }) {
  const quick = quickReplies(r);
  const actions = familyActions(r);
  const [pending, setPending] = useState(false);
  const [writing, setWriting] = useState(quick.length === 0);
  const [body, setBody] = useState("");
  const [asking, setAsking] = useState<Asking>(null);
  const [reason, setReason] = useState<FamilyReason | "">("");
  const [declineWords, setDeclineWords] = useState("");
  const [error, setError] = useState<{ where: "reply" | "buttons"; words: string } | null>(null);
  const keys = useRef(new Map<string, string>());

  /** The key for one message: the same one until it is written. */
  const keyFor = (what: string) => {
    const known = keys.current.get(what);
    if (known) return known;
    const made = crypto.randomUUID();
    keys.current.set(what, made);
    return made;
  };

  async function run(where: "reply" | "buttons", steps: FamilyStep[], written?: string) {
    setPending(true);
    setError(null);
    for (const step of steps) {
      const result = await stepOnRequest(r.id, step);
      if (!result.ok) {
        setError({ where, words: result.error });
        setPending(false);
        // A reply that went before a refused step is still written; read the conversation again to show it.
        if (step !== steps[0]) await onStep(r);
        return;
      }
      if (step === steps[0] && written) keys.current.delete(written);
    }
    await onStep(r);
  }

  function send() {
    const words = body.trim();
    if (!words) {
      setError({ where: "reply", words: REQUEST_WORDS.errors.body });
      return;
    }
    void run("reply", [{ action: "reply", messageKey: keyFor("reply"), body: words }], "reply");
  }

  function tap(q: QuickReply) {
    const what = `quick:${q.code}`;
    const steps: FamilyStep[] = [{ action: "reply", messageKey: keyFor(what), body: q.body, choice: q.code }];
    if (q.closes) steps.push({ action: "done" });
    void run("buttons", steps, what);
  }

  function ask(what: Asking) {
    setError(null);
    setAsking(what);
  }

  return (
    <div className="mt-8 flex max-w-[860px] flex-col gap-6 border-t border-border pt-6">
      {quick.length > 0 ? (
        <fieldset className="min-w-0">
          <legend className="text-[15px] font-medium text-text">{talk.quickLegend}</legend>
          <div className="mt-3 flex flex-wrap gap-3">
            {quick.map((q) => (
              <PrimaryButton key={q.code} type="button" busy={pending} onClick={() => tap(q)}>
                {q.label}
              </PrimaryButton>
            ))}
            {!writing ? (
              <SecondaryButton type="button" busy={pending} onClick={() => setWriting(true)}>
                {talk.writeReply}
              </SecondaryButton>
            ) : null}
          </div>
        </fieldset>
      ) : null}

      {writing && actions.reply ? (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          <TextAreaField
            id="family-reply"
            label={r.side === "asker" ? talk.writeAgain : talk.replyLabel}
            hint={talk.replyHint}
            error={error?.where === "reply" ? error.words : null}
            value={body}
            onChange={(e) => {
              setBody(e.target.value);
              keys.current.delete("reply");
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
            <PrimaryButton type="button" busy={pending} title={talk.acceptHint} onClick={() => void run("buttons", [{ action: "accept" }])}>
              {talk.accept}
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
            void run("buttons", [{ action: "decline", reason, words: declineWords.trim() || null }]);
          }}
        >
          <ChoiceGroup
            name="decline-reason"
            legend={talk.declineLegend}
            layout="column"
            options={FAMILY_DECLINE_REASONS.map((value) => ({ value, label: familyDeclineWords(value) }))}
            value={reason}
            onChange={(v) => setReason(v as FamilyReason)}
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
            <PrimaryButton type="button" busy={pending} onClick={() => void run("buttons", [{ action: asking === "done" ? "done" : "withdraw" }])}>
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
