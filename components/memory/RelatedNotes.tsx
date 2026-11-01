"use client";

/**
 * "Related" under one of the person's own entries on My memory (the memory
 * plan, pull request 8): pressing it asks Rahat for up to three entries alike
 * (app/actions/memory.ts, relatedNotes), each read again through the reader's
 * own rules, so a colleague's note on record shows only while the reader may
 * read it. They are asked for once, on the first press; pressing again hides
 * or shows them. Nothing found, or Supermemory unable to say, reads quietly
 * "Nothing related found."
 *
 * The button shows only while Rahat has its Supermemory key (the page
 * decides), so a school without one sees no button that never answers.
 */

import { useId, useState } from "react";
import { relatedNotes } from "@/app/actions/memory";
import { TextButton } from "@/app/[school]/admin/ui/buttons";
import { FormMessage } from "@/app/[school]/admin/ui/fields";
import { NOTES_COPY } from "./copy";
import type { NoteView } from "./note-views";

const COPY = NOTES_COPY;

export default function RelatedNotes({ slug, entryId, onRecord }: { slug: string; entryId: string; onRecord: boolean }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [notes, setNotes] = useState<NoteView[] | null>(null);
  const [looking, setLooking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function press() {
    if (looking) return;
    if (notes !== null) {
      setOpen((o) => !o);
      return;
    }
    setOpen(true);
    setLooking(true);
    setError(null);
    const result = await relatedNotes(slug, entryId, onRecord);
    setLooking(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setNotes(result.notes);
  }

  return (
    <>
      <TextButton type="button" busy={looking} aria-expanded={open} aria-controls={`${id}-related`} aria-label={open ? COPY.relatedHide : COPY.relatedAria} onClick={() => void press()}>
        {looking ? COPY.relatedLooking : open ? COPY.relatedHide : COPY.related}
      </TextButton>
      <div id={`${id}-related`} className="basis-full" hidden={!open || looking}>
        {notes === null ? (
          <FormMessage error={error} />
        ) : notes.length === 0 ? (
          <p className="mt-1 text-[15px] leading-[1.5] text-muted">{COPY.relatedNone}</p>
        ) : (
          <div className="mt-1 border-l-2 border-border pl-4">
            <p className="text-[15px] leading-[1.5] text-muted">{COPY.relatedLead}</p>
            <ul className="mt-2 flex flex-col gap-3">
              {notes.map((n) => (
                <li key={n.entryId}>
                  {n.promise ? <p className="text-[15px] font-medium text-text">{n.promise}</p> : null}
                  <p className="whitespace-pre-line text-[15px] leading-[1.55] text-text">{n.body}</p>
                  <p className="mt-0.5 text-[15px] leading-[1.5] text-muted">{n.meta}</p>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </>
  );
}
