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
 *
 * When the person came here by pressing Feedback in the side menu, the box
 * shows the picture of the page they were on (Harsh, 22 December 2026, option
 * A; components/app/screen-picture.ts). They look at it first, and Remove
 * leaves it out. It goes after the words, by the same key, so the words are
 * sent whatever happens to the picture.
 */

import { useEffect, useId, useState } from "react";
import { PrimaryButton, TextButton } from "@/app/[school]/admin/ui/buttons";
import { FormMessage, TextAreaField } from "@/app/[school]/admin/ui/fields";
import { checkFeedbackWords } from "@/lib/feedback/rules";
import { FEEDBACK_PICTURE_DAYS } from "@/lib/feedback/picture";
import { FEEDBACK_MAX, FEEDBACK_PICTURE_WORDS as PICTURE, FEEDBACK_WORDS as WORDS } from "@/lib/feedback/words";
import { dropScreenPicture, heldScreenPicture, sendScreenPicture, whenPictureSent, type FeedbackSide } from "./screen-picture";

export type SendFeedback = (input: { words: string; key: string }) => Promise<{ ok: true } | { ok: false; error: string }>;

export default function FeedbackForm({
  side,
  school,
  send,
  onSent,
}: {
  side: FeedbackSide;
  /** Whose box this is, as FeedbackLink names it on that side: a picture of another school's page is not offered here. */
  school: string;
  send: SendFeedback;
  onSent?: (withPicture: boolean) => void | Promise<void>;
}) {
  const id = useId();
  const [picture, setPicture] = useState(() => heldScreenPicture(side, school));
  const [withPicture, setWithPicture] = useState(true);
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [words, setWords] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  // Sent from the box of a parent's other school, the picture is no longer offered here.
  useEffect(() => whenPictureSent(() => setPicture(null)), []);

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
    }
    if (!result.ok) {
      setPending(false);
      setError(result.error);
      return;
    }
    // The words are saved from here on: whatever happens to the picture, they are not asked for again.
    const pictureSent = picture !== null && withPicture ? await sendScreenPicture(key, picture) : null;
    setPending(false);
    setWords("");
    setKey(crypto.randomUUID());
    setPicture(null);
    dropScreenPicture();
    setDone(pictureSent === false ? PICTURE.notSent : WORDS.thanks);
    await onSent?.(pictureSent === true);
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
      {picture ? <PictureToSend picture={picture} going={withPicture} busy={pending} onChange={setWithPicture} /> : null}
      <div>
        <PrimaryButton type="submit" busy={pending}>
          {pending ? WORDS.sending : WORDS.send}
        </PrimaryButton>
      </div>
      <FormMessage done={done} />
    </form>
  );
}

/** The picture that will go with the words, and the one button that leaves it out or puts it back. */
function PictureToSend({ picture, going, busy, onChange }: { picture: Blob; going: boolean; busy: boolean; onChange: (going: boolean) => void }) {
  const titleId = useId();
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    const url = URL.createObjectURL(picture);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [picture]);

  return (
    <div role="group" aria-labelledby={titleId} className="rounded-xl border border-border bg-surface p-5">
      <p id={titleId} className="text-[16px] font-medium text-text">
        {PICTURE.title}
      </p>
      <p role="status" className="mt-1 max-w-[640px] text-[15px] leading-[1.5] text-muted">
        {going ? PICTURE.lead(FEEDBACK_PICTURE_DAYS) : PICTURE.removed}
      </p>
      {going && src ? (
        <a href={src} target="_blank" rel="noopener noreferrer" className="mt-4 block w-fit rounded-md">
          {/* eslint-disable-next-line @next/next/no-img-element -- a picture held in this tab's memory, not one the image optimiser can fetch */}
          <img src={src} alt={PICTURE.alt} className="max-h-[360px] w-auto max-w-full rounded-md border border-edge" />
        </a>
      ) : null}
      {/* One button for both, so the keyboard stays on it. */}
      {/* delete-confirm-allow: leaves the picture out of this Send, with Put back in its place; nothing is saved yet. */}
      <TextButton type="button" busy={busy} onClick={() => onChange(!going)} className="mt-2">
        {going ? PICTURE.remove : PICTURE.putBack}
      </TextButton>
    </div>
  );
}
