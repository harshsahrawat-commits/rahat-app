"use client";

/**
 * One of a parent's own notes or preferences on My memory (the memory plan,
 * pull request 5), with what its writer may do to it: correct it (a new
 * version; the old wording stays, dated), mark it no longer true from today
 * or true again, and delete it for good, which asks first. Every change goes
 * through /api/parent/memory/[entryId] (parent-api.ts), the parent surface's
 * only data path; the endpoint's refusal arrives in its own words, and the
 * page reads the diary again once a change is made.
 */

import { useId, useState } from "react";
import { ConfirmRemove, PrimaryButton, TextButton } from "@/app/[school]/admin/ui/buttons";
import { FormMessage, TextAreaField } from "@/app/[school]/admin/ui/fields";
import { NOTES_COPY } from "@/components/memory/copy";
import { MEMORY_MAX } from "@/lib/memory/limits";
import { closeMemory, correctMemory, forgetMemory } from "./parent-api";
import type { ParentNote } from "./memory-view";
import type { Loaded } from "./parent-view";

const COPY = NOTES_COPY;

type Props = {
  note: ParentNote;
  /** "Only you": shown beside what it is about, as on the staff side. */
  readers: string;
  /** Today in India, as YYYY-MM-DD: the day "No longer true" starts. */
  today: string;
  /** Called once a change is made, so the page reads the diary again. */
  onChanged: () => Promise<void>;
};

export default function MemoryNote({ note, readers, today, onChanged }: Props) {
  const id = useId();
  const v = note.view;
  const [editing, setEditing] = useState(false);
  const [body, setBody] = useState(v.body);
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function run(action: () => Promise<Loaded<unknown>>, after?: () => void) {
    if (pending) return;
    setPending(true);
    setError(null);
    const result = await action();
    if (!result.ok) {
      setError(result.error);
      setPending(false);
      return;
    }
    after?.();
    await onChanged();
    setPending(false);
  }

  function saveCorrection() {
    const words = body.trim();
    if (words === "") {
      setError(COPY.empty);
      return;
    }
    void run(
      () => correctMemory(v.entryId, { key, body: words, aboutOn: v.aboutOn }),
      () => {
        setEditing(false);
        setKey(crypto.randomUUID());
      },
    );
  }

  return (
    <li className="px-5 py-4">
      <p className="text-[15px] leading-[1.5]">
        <span className="font-semibold text-text">{note.heading}</span>
        <span className="text-muted">{` · ${readers}`}</span>
      </p>
      {editing ? (
        <form
          className="mt-1 flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            saveCorrection();
          }}
        >
          <TextAreaField
            id={`${id}-correct`}
            label={COPY.correctLabel}
            value={body}
            maxLength={MEMORY_MAX}
            rows={3}
            width="w-full"
            readOnly={pending}
            error={error}
            onChange={(e) => setBody(e.target.value)}
            className="resize-y"
          />
          <div className="flex flex-wrap items-center gap-4">
            <PrimaryButton type="submit" busy={pending}>
              {pending ? COPY.saving : COPY.saveCorrection}
            </PrimaryButton>
            <TextButton
              type="button"
              onClick={() => {
                setEditing(false);
                setBody(v.body);
                setError(null);
              }}
            >
              {COPY.cancel}
            </TextButton>
          </div>
        </form>
      ) : (
        <p className={`mt-1 text-[18px] leading-[1.5] whitespace-pre-line ${v.closed ? "text-muted" : "text-text"}`}>{v.body}</p>
      )}
      <p className="mt-1 text-[15px] leading-[1.5] text-muted">{v.meta}</p>
      {!editing ? (
        <div className="-ml-1 mt-1 flex flex-wrap items-center gap-x-4">
          {!v.closed ? (
            <TextButton type="button" busy={pending} onClick={() => setEditing(true)}>
              {COPY.correct}
            </TextButton>
          ) : null}
          <TextButton type="button" busy={pending} onClick={() => void run(() => closeMemory(v.entryId, v.closed ? null : today))}>
            {v.closed ? COPY.reopen : COPY.close}
          </TextButton>
          <ConfirmRemove
            label={COPY.delete}
            ariaLabel={COPY.deleteAria}
            question={COPY.deleteQuestion}
            confirmLabel={COPY.deleteConfirm}
            pendingLabel={COPY.deleting}
            cancelLabel={COPY.cancel}
            pending={pending}
            onConfirm={() => void run(() => forgetMemory(v.entryId))}
          />
        </div>
      ) : null}
      {!editing ? <FormMessage error={error} /> : null}
    </li>
  );
}
