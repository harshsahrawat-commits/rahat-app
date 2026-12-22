"use client";

/**
 * One note on a child's page or an application, with what its reader may do
 * to it (the memory plan, "Correct, close, delete"):
 *
 * - its writer corrects it (a new version; the old wording stays, dated),
 *   marks it no longer true from today or true again, and marks a promise
 *   done or not done;
 * - a private note's owner deletes it for good;
 * - the school's admin removes a note on record (decision 3); its writer
 *   only closes it, because colleagues relied on it;
 * - a note the child's family was told about says who told them and when
 *   (memory's idea B), and the child's Class teacher or the admin can mark
 *   what Rahat told the family on its own as "shouldn't have gone", which
 *   stops Rahat telling any family at the school without the writer.
 *
 * On My memory a note can also show the notes related to it ("Related",
 * ./RelatedNotes.tsx).
 *
 * The database checks each of these again; a refusal arrives in words. The
 * page shows the change once the action has made it (the action revalidates
 * the school's pages); a redraw stuck in Next.js 15.5 is nudged (#252).
 */

import { useId, useState, useTransition } from "react";
import { useRedrawNudge } from "@/app/[school]/admin/ui/useRedrawNudge";
import {
  closeMemoryEntry,
  closeNoteOnRecord,
  forgetMemoryEntry,
  markCommitmentDone,
  markToldShouldNotHaveGone,
  removeNoteOnRecord,
  saveMemoryEntry,
  saveNoteOnRecord,
} from "@/app/actions/memory";
import { ConfirmRemove, PrimaryButton, TextButton } from "@/app/[school]/admin/ui/buttons";
import { FormMessage, TextAreaField } from "@/app/[school]/admin/ui/fields";
import { MEMORY_MAX } from "@/lib/memory/limits";
import { showsShouldntHaveGone } from "@/lib/memory/shouldnt-have-gone";
import { NOTES_COPY } from "./copy";
import { toldLine, wrongLine, type NoteTold, type NoteView } from "./note-views";
import RelatedNotes from "./RelatedNotes";

const COPY = NOTES_COPY;

type Props = {
  slug: string;
  note: NoteView;
  /** On My memory: what the note is about ("Priya Singh") and who reads it ("Only you"); a card's own list gives only who reads it. */
  heading?: string;
  readers?: string;
  /** The school's admin, who removes notes on record. */
  isAdmin: boolean;
  /** Today in India, as YYYY-MM-DD: the day "Mark outdated" makes a note no longer true from. */
  today: string;
  /** On My memory, while Rahat has its Supermemory key: a "Related" button under the note (./RelatedNotes.tsx). */
  related?: boolean;
  /** On a child's page: what the family was told about this note, if anything. */
  told?: NoteTold;
  /** Whether this reader may mark what Rahat told the family as "shouldn't have gone": the child's Class teacher or the admin (Harsh, 16 December 2026). */
  marksWrong: boolean;
};

type Done = { ok: true } | { ok: false; error: string };

export default function NoteItem({ slug, note, isAdmin, today, heading, readers, related = false, told, marksWrong }: Props) {
  const id = useId();
  const [editing, setEditing] = useState(false);
  const [body, setBody] = useState(note.body);
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [answered, setAnswered] = useState(false);
  useRedrawNudge(pending, answered);

  function run(action: () => Promise<Done | { ok: true; id: string }>, after?: () => void) {
    if (pending) return;
    setError(null);
    setAnswered(false);
    startTransition(async () => {
      const result = await action();
      setAnswered(true);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      after?.();
    });
  }

  function saveCorrection() {
    const words = body.trim();
    if (words === "") {
      setError(COPY.empty);
      return;
    }
    run(
      () =>
        note.onRecord
          ? saveNoteOnRecord(slug, { key, noteId: note.entryId, body: words, aboutOn: note.aboutOn, studentId: null, applicationId: null, sourcePlace: null })
          : saveMemoryEntry(slug, {
              key,
              entryId: note.entryId,
              kind: note.kind === "commitment" ? "commitment" : note.kind === "preference" ? "preference" : "note",
              body: words,
              aboutOn: note.aboutOn,
              dueOn: note.dueOn,
              studentId: null,
              sectionId: null,
              applicationId: null,
              staffId: null,
              sourcePlace: null,
            }),
      () => {
        setEditing(false);
        setKey(crypto.randomUUID());
      },
    );
  }

  const close = (until: string | null) =>
    run(() => (note.onRecord ? closeNoteOnRecord(slug, note.entryId, until) : closeMemoryEntry(slug, note.entryId, until)));

  return (
    <li className="px-5 py-4">
      {heading || readers ? (
        <p className="text-[15px] leading-[1.5]">
          {heading ? <span className="font-semibold text-text">{heading}</span> : null}
          {readers ? <span className="text-muted">{heading ? ` · ${readers}` : readers}</span> : null}
        </p>
      ) : null}
      {note.promise ? <p className={`${heading || readers ? "mt-1 " : ""}text-[15px] font-medium text-text`}>{note.promise}</p> : null}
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
                setBody(note.body);
                setError(null);
              }}
            >
              {COPY.cancel}
            </TextButton>
          </div>
        </form>
      ) : (
        <p className={`text-[18px] leading-[1.5] whitespace-pre-line ${note.closed ? "text-muted" : "text-text"}`}>{note.body}</p>
      )}
      <p className="mt-1 text-[15px] leading-[1.5] text-muted">{note.meta}</p>
      {told ? (
        <p className="mt-1 text-[15px] leading-[1.5] text-muted">
          {toldLine(told)}
          {told.wrongAt ? ` ${wrongLine(told)}` : null}
        </p>
      ) : null}

      {!editing ? (
        <div className="-ml-1 mt-1 flex flex-wrap items-center gap-x-4">
          {note.mine && note.kind === "commitment" && !note.closed ? (
            <TextButton type="button" busy={pending} onClick={() => run(() => markCommitmentDone(slug, note.entryId, !note.done))}>
              {note.done ? COPY.notDone : COPY.markDone}
            </TextButton>
          ) : null}
          {note.mine && !note.closed ? (
            <TextButton type="button" busy={pending} onClick={() => setEditing(true)}>
              {COPY.correct}
            </TextButton>
          ) : null}
          {note.mine ? (
            <TextButton type="button" busy={pending} onClick={() => close(note.closed ? null : today)}>
              {note.closed ? COPY.reopen : COPY.close}
            </TextButton>
          ) : null}
          {note.mine && !note.onRecord ? (
            <ConfirmRemove
              label={COPY.delete}
              ariaLabel={COPY.deleteAria}
              question={COPY.deleteQuestion}
              confirmLabel={COPY.deleteConfirm}
              pendingLabel={COPY.deleting}
              cancelLabel={COPY.cancel}
              pending={pending}
              onConfirm={() => run(() => forgetMemoryEntry(slug, note.entryId))}
            />
          ) : null}
          {isAdmin && note.onRecord ? (
            <ConfirmRemove
              label={COPY.remove}
              ariaLabel={COPY.removeAria}
              question={COPY.removeQuestion}
              confirmLabel={COPY.removeConfirm}
              pendingLabel={COPY.removing}
              cancelLabel={COPY.cancel}
              pending={pending}
              onConfirm={() => run(() => removeNoteOnRecord(slug, note.entryId))}
            />
          ) : null}
          {told && showsShouldntHaveGone(told, marksWrong) ? (
            <ConfirmRemove
              label={COPY.wrong}
              ariaLabel={COPY.wrongAria}
              question={COPY.wrongQuestion}
              confirmLabel={COPY.wrongConfirm}
              pendingLabel={COPY.wronging}
              cancelLabel={COPY.cancel}
              pending={pending}
              onConfirm={() => run(() => markToldShouldNotHaveGone(slug, told.tellingId))}
            />
          ) : null}
          {related && note.mine && !note.closed ? <RelatedNotes slug={slug} entryId={note.entryId} onRecord={note.onRecord} /> : null}
        </div>
      ) : null}
      {!editing ? <FormMessage error={error} /> : null}
    </li>
  );
}
