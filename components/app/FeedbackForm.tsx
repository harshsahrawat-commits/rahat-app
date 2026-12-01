"use client";

/**
 * The box on Feedback and ideas, staff side and parent side alike
 * (docs/adapting-plan.md, section 5.8, pull request F1): the person's own
 * words, sent to the Rahat team with one press. Each Send carries a key, new
 * whenever the words change, so a double press writes one piece; after it is sent the box empties, says
 * thank you, and the page reads what the person has sent again (onSent).
 *
 * How it is sent is the side's own (`send`): a server action on the staff
 * side (app/actions/feedback.ts), the parent endpoint on the parent side
 * (POST /api/parent/feedback), because the parent surface reads and writes
 * only through its endpoints.
 */

import { useId, useState } from "react";
import { PrimaryButton } from "@/app/[school]/admin/ui/buttons";
import { FormMessage, TextAreaField } from "@/app/[school]/admin/ui/fields";
import { checkFeedbackWords } from "@/lib/feedback/rules";
import { FEEDBACK_MAX, FEEDBACK_WORDS as WORDS } from "@/lib/feedback/words";

export type SendFeedback = (input: { words: string; key: string }) => Promise<{ ok: true } | { ok: false; error: string }>;

export default function FeedbackForm({ send, onSent }: { send: SendFeedback; onSent?: () => void | Promise<void> }) {
  const id = useId();
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [words, setWords] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit() {
    if (pending) return;
    const checked = checkFeedbackWords(words);
    if (!checked.ok) {
      setError(checked.error);
      setDone(null);
      return;
    }
    setPending(true);
    setError(null);
    setDone(null);
    let result: Awaited<ReturnType<SendFeedback>>;
    try {
      result = await send({ words: checked.words, key });
    } catch (e) {
      // A server action whose request never came back throws: the box must
      // not stay on "Sending…" with nothing said.
      console.error("[feedback] send failed:", e);
      result = { ok: false, error: WORDS.errors.failed };
    } finally {
      setPending(false);
    }
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setWords("");
    setKey(crypto.randomUUID());
    setDone(WORDS.thanks);
    await onSent?.();
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <TextAreaField
        id={`${id}-words`}
        label={WORDS.label}
        hint={WORDS.hint}
        error={error}
        rows={6}
        maxLength={FEEDBACK_MAX}
        // Fixed while it is sent: a Send that goes through empties the box, so anything typed meanwhile would be lost unsent.
        readOnly={pending}
        value={words}
        onChange={(e) => {
          setWords(e.target.value);
          // Changed words are a new piece: a Send that was saved but whose
          // answer was lost must not swallow the edited words as a repeat.
          setKey(crypto.randomUUID());
          if (error) setError(null);
        }}
      />
      <div>
        <PrimaryButton type="submit" busy={pending}>
          {pending ? WORDS.sending : WORDS.send}
        </PrimaryButton>
      </div>
      <FormMessage done={done} />
    </form>
  );
}
