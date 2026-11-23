"use client";

/**
 * The letter to a child's family about an attendance rule, as Rahat drafted
 * it, for the Class teacher (or the principal or the admin) to edit and send
 * with one press; and, for a family told another way, a few words that keep
 * the warning (docs/attendance-rules.md; the owner's answer 2a).
 */

import Link from "next/link";
import { useState } from "react";
import { recordToldAnotherWay, sendAttendanceLetter, type WarningResult } from "@/app/actions/attendance-warning";
import { PrimaryButton, SecondaryButton } from "@/app/[school]/admin/ui/buttons";
import { FormMessage, TextAreaField, TextField } from "@/app/[school]/admin/ui/fields";
import { TOLD_WORDS_MOST } from "@/lib/attendance-rules/staff";

export const LETTER_FORM_WORDS = {
  title: "Subject",
  body: "Letter",
  bodyHint: "Rahat drafted it from the register. Change anything before it goes: it reaches the family in Messages, and Rahat keeps it as the school's record of the warning.",
  send: "Send to the family",
  sending: "Sending…",
  sent: (first: string) => `Sent to ${first}'s family, and kept as the school's record of the warning.`,
  open: "Open the conversation",
  another: "Told the family another way?",
  anotherLabel: "How the family was told",
  anotherHint: `A phone call, a meeting or a letter by post, in a few words: who, when and how. Up to ${TOLD_WORDS_MOST} letters.`,
  keep: "Keep it as the warning",
  keeping: "Keeping…",
  kept: "Kept as the school's record of the warning.",
  unreachable: "Couldn't reach Rahat just now. Press Send again: the letter won't go twice.",
  unreachableKeep: "Couldn't reach Rahat just now. Try again.",
};

const W = LETTER_FORM_WORDS;

export default function LetterForm({
  school,
  ruleId,
  studentId,
  band,
  first,
  draft,
}: {
  school: string;
  ruleId: string;
  studentId: string;
  band: "close" | "below";
  first: string;
  draft: { title: string; body: string };
}) {
  const [title, setTitle] = useState(draft.title);
  const [body, setBody] = useState(draft.body);
  const [said, setSaid] = useState("");
  const [busy, setBusy] = useState<"send" | "keep" | null>(null);
  const [answer, setAnswer] = useState<{ which: "send" | "keep"; result: WarningResult } | null>(null);
  // One key for the letter, kept across edits: a second press after a dropped answer, or after
  // "sent but not kept", returns the letter already sent (send_request()) rather than sending another.
  const [key] = useState(() => crypto.randomUUID());

  const done = answer?.result.ok ? answer : null;
  const refusal = answer && !answer.result.ok ? { which: answer.which, ...answer.result } : null;
  const at = (which: "send" | "keep", field: string) => (refusal?.which === which && refusal.field === field ? refusal.error : null);

  async function send(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || done) return;
    setBusy("send");
    const result = await sendAttendanceLetter(school, {
      requestKey: key,
      ruleId,
      studentId,
      band,
      title,
      body,
      drafted: title === draft.title && body === draft.body,
    }).catch((): WarningResult => ({ ok: false, error: W.unreachable }));
    setBusy(null);
    setAnswer({ which: "send", result });
  }

  async function keep(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || done) return;
    setBusy("keep");
    const result = await recordToldAnotherWay(school, { ruleId, studentId, band, words: said }).catch(
      (): WarningResult => ({ ok: false, error: W.unreachableKeep }),
    );
    setBusy(null);
    setAnswer({ which: "keep", result });
  }

  if (done) {
    return (
      <div className="mt-6 max-w-[60rem]">
        <p role="status" className="text-[18px] text-text">
          {done.which === "send" ? W.sent(first) : W.kept}
        </p>
        {done.result.ok && done.result.requestId ? (
          <Link
            href={`/${school}/messages/${done.result.requestId}`}
            className="mt-3 inline-flex min-h-[44px] items-center text-[18px] font-medium text-text underline decoration-muted/40 underline-offset-4 hover:decoration-muted"
          >
            {W.open}
          </Link>
        ) : null}
      </div>
    );
  }

  return (
    <div className="mt-6 flex max-w-[60rem] flex-col gap-10">
      <form noValidate onSubmit={(e) => void send(e)} className="flex flex-col gap-5 rounded-md border border-edge bg-bg p-5">
        <TextField
          id="letter-title"
          label={W.title}
          value={title}
          error={at("send", "title")}
          readOnly={busy !== null}
          onChange={(e) => setTitle(e.target.value)}
        />
        <TextAreaField
          id="letter-body"
          label={W.body}
          hint={W.bodyHint}
          value={body}
          rows={14}
          error={at("send", "body")}
          readOnly={busy !== null}
          onChange={(e) => setBody(e.target.value)}
        />
        <FormMessage error={refusal?.which === "send" && refusal.field !== "title" && refusal.field !== "body" ? refusal.error : null} />
        {refusal?.which === "send" && refusal.requestId ? (
          <Link
            href={`/${school}/messages/${refusal.requestId}`}
            className="inline-flex min-h-[44px] items-center text-[18px] font-medium text-text underline decoration-muted/40 underline-offset-4 hover:decoration-muted"
          >
            {W.open}
          </Link>
        ) : null}
        <div>
          <PrimaryButton type="submit" busy={busy === "send"}>
            {busy === "send" ? W.sending : W.send}
          </PrimaryButton>
        </div>
      </form>

      <form noValidate onSubmit={(e) => void keep(e)} className="flex flex-col gap-4">
        <h2 className="font-heading text-[22px] font-semibold text-text">{W.another}</h2>
        <TextAreaField
          id="letter-another"
          label={W.anotherLabel}
          hint={W.anotherHint}
          value={said}
          rows={3}
          maxLength={TOLD_WORDS_MOST}
          error={at("keep", "words")}
          readOnly={busy !== null}
          onChange={(e) => setSaid(e.target.value)}
        />
        <FormMessage error={refusal?.which === "keep" && refusal.field !== "words" ? refusal.error : null} />
        <div>
          <SecondaryButton type="submit" busy={busy === "keep"}>
            {busy === "keep" ? W.keeping : W.keep}
          </SecondaryButton>
        </div>
      </form>
    </div>
  );
}
