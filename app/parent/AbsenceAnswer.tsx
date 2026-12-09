"use client";

import { useEffect, useRef, useState } from "react";
import { PrimaryButton, SecondaryButton } from "@/app/[school]/admin/ui/buttons";
import { FormMessage, TextAreaField } from "@/app/[school]/admin/ui/fields";
import { ABSENCE_REASONS, ABSENCE_WORDS, ABSENCE_WORDS_MAX, absenceRecipient, dayName, firstNameOf, type AbsenceAnswer as Answer } from "@/lib/requests/absence";
import { conversationHref } from "@/lib/requests/family-messages";
import { fetchRequestPeople, tellAbsence } from "./parent-api";
import { useParentLists } from "./ParentLists";

const words = ABSENCE_WORDS.parent;

/** How long "Sent to Ritu Sharma" stays before the item goes and the lists are read again. */
const SENT_FOR_MS = 4000;

/** Whom each child's absence notes go to, asked once a page, by child. */
const recipients = new Map<string, Promise<string | null>>();

function recipientOf(childId: string): Promise<string | null> {
  let found = recipients.get(childId);
  if (!found) {
    found = fetchRequestPeople(childId).then((read) => (read.ok ? (absenceRecipient(read.value)?.name ?? null) : null));
    recipients.set(childId, found);
  }
  return found;
}

/**
 * "Tell Ritu Sharma why" under a child's absence on the parent's lists
 * (capability 3, R7; the owner's answer 17 of 9 November 2026): Unwell,
 * Family matter, Travelling, or Other with the parent's own words, each one
 * tap that tells the child's Class teacher (else the office) and asks
 * nothing; and "Was present", which asks the Class teacher to check
 * the register (lib/requests/absence.ts; POST /api/parent/requests/absence).
 *
 * Today's absence shows the reasons at once. An earlier one, under "For your
 * information" while its register can change, shows one quiet "Tell Ritu
 * Sharma why" that opens them (`compact`). Once sent it says to whom and
 * tells the card (`onSent`), which then drops its "I know"; a few seconds
 * later today's absence leaves "Waiting for you" here, without waiting for
 * the lists to be read again, and the lists are read again so the rest
 * catches up and the day offers no second note (#764). Each press has its
 * own key, so a retry after a dropped answer sends once.
 */
export default function AbsenceAnswer({
  item,
  compact = false,
  onSent,
}: {
  item: { schoolId: string; key: string; studentId: string; absence?: { day: string; childName: string } };
  compact?: boolean;
  /** Called once a note has gone, so the card can stop offering "I know". */
  onSent?: () => void;
}) {
  const { lists, reread, drop } = useParentLists();
  const { schoolId, key } = item;
  const day = item.absence?.day ?? "";
  const first = firstNameOf(item.absence?.childName ?? "");
  const [to, setTo] = useState<string | null>(null);
  const [open, setOpen] = useState(!compact);
  const [mode, setMode] = useState<"choose" | "other" | "present">("choose");
  const [said, setSaid] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<{ id: string; to: string; quiet: string | null } | null>(null);
  const keys = useRef(new Map<string, string>());

  useEffect(() => {
    let live = true;
    void recipientOf(item.studentId).then((name) => {
      if (live) setTo(name);
    });
    return () => {
      live = false;
    };
  }, [item.studentId]);

  useEffect(() => {
    if (!sent) return;
    const timer = window.setTimeout(() => {
      // Today's absence goes from "Waiting for you" now, however long the
      // second read takes (#764). An earlier one stays under "For your
      // information", where the second read takes its "Tell ... why" away.
      if (!compact) drop({ schoolId, key });
      reread();
    }, SENT_FOR_MS);
    return () => window.clearTimeout(timer);
  }, [sent, reread, drop, compact, schoolId, key]);

  if (!item.absence) return null;
  const today = lists?.ok ? lists.value.today : day;
  const tell = words.tell;

  /** One key per kind of note, kept across retries of the same press. */
  function keyFor(answer: Answer): string {
    let key = keys.current.get(answer);
    if (!key) {
      key = crypto.randomUUID();
      keys.current.set(answer, key);
    }
    return key;
  }

  async function send(answer: Answer) {
    if (pending) return;
    if (answer === "other" && !said.trim()) return setError(ABSENCE_WORDS.refusals.otherWords);
    setPending(true);
    setError(null);
    const result = await tellAbsence({
      requestKey: keyFor(answer),
      childId: item.studentId,
      day,
      answer,
      ...(answer === "other" || answer === "present" ? { words: said } : {}),
    });
    setPending(false);
    if (!result.ok) return setError(result.error);
    setSent({ id: result.value.id, to: result.value.recipientName || to || words.theSchool, quiet: result.value.quiet });
    onSent?.();
  }

  if (sent) {
    return (
      <div role="status" className="text-[15px] leading-[1.5] text-text">
        <p>
          {words.sent(sent.to)}{" "}
          <a href={conversationHref(sent.id)} className="font-medium text-primary underline underline-offset-4 decoration-primary/40 hover:text-primary-hover">
            {words.seeIt}
          </a>
        </p>
        {sent.quiet ? <p className="mt-1 text-muted">{sent.quiet}</p> : null}
      </div>
    );
  }

  if (!open) {
    return (
      <button
        type="button"
        aria-label={words.tellAria(to ?? words.theSchool, first)}
        onClick={() => setOpen(true)}
        className="inline-flex min-h-[44px] items-center text-[15px] font-medium text-text underline underline-offset-4 decoration-muted/50 hover:decoration-text cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
      >
        {tell}
      </button>
    );
  }

  if (mode === "other" || mode === "present") {
    const other = mode === "other";
    return (
      <div className="flex max-w-[640px] flex-col gap-3">
        {other ? null : <p className="text-[15px] leading-[1.5] text-text">{words.atSchoolAsk(to ?? words.theSchool, first, dayName(day, today))}</p>}
        <TextAreaField
          id={`absence-${item.studentId}-${day}`}
          label={other ? words.otherLabel : `${words.atSchoolWords} (${words.optional.toLowerCase()})`}
          hint={other ? words.otherHint(to ?? "The school") : undefined}
          value={said}
          onChange={(e) => setSaid(e.target.value)}
          maxLength={ABSENCE_WORDS_MAX}
          rows={3}
          readOnly={pending}
          width="w-full"
        />
        <FormMessage error={error} />
        <div className="flex flex-wrap gap-3">
          <PrimaryButton type="button" busy={pending} onClick={() => void send(mode)}>
            {pending ? words.sending : words.send}
          </PrimaryButton>
          <SecondaryButton
            type="button"
            busy={pending}
            onClick={() => {
              setMode("choose");
              setError(null);
            }}
          >
            {words.goBack}
          </SecondaryButton>
        </div>
      </div>
    );
  }

  return (
    <fieldset className="min-w-0">
      <legend className="text-[15px] font-medium text-text">{tell}</legend>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {ABSENCE_REASONS.map((reason) => (
          <SecondaryButton
            key={reason}
            type="button"
            busy={pending}
            onClick={() => {
              if (reason === "other") {
                setSaid("");
                setError(null);
                setMode("other");
              } else void send(reason);
            }}
          >
            {words.reasons[reason]}
          </SecondaryButton>
        ))}
        <button
          type="button"
          disabled={pending}
          aria-label={words.atSchoolAria(first)}
          onClick={() => {
            setSaid("");
            setError(null);
            setMode("present");
          }}
          className="inline-flex min-h-[44px] items-center px-2 text-[15px] font-medium text-muted underline underline-offset-4 decoration-muted/40 hover:text-text cursor-pointer disabled:cursor-wait focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
        >
          {words.atSchool}
        </button>
      </div>
      {pending ? (
        <p role="status" className="mt-2 text-[15px] text-muted">
          {words.sending}
        </p>
      ) : null}
      <FormMessage error={error} />
    </fieldset>
  );
}
