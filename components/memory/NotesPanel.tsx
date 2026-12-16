/**
 * The notes part of a child's page or an application (the memory plan, pull
 * request 6): the note box for whoever may write here, then "For the record"
 * (the shared file, read by the staff the rule reaches) and "Your notes"
 * (the reader's own diary entries about it, read by nobody else). What is no
 * longer true waits under a closed line in each list, so the lists hold what
 * holds today.
 *
 * The rows come from the database's own reads (memory_about,
 * application_notes), which answer only what this reader may see.
 */

import NoteBox from "./NoteBox";
import NoteItem from "./NoteItem";
import { NOTES_COPY } from "./copy";
import { splitNotes, type NoteRow, type NoteTold, type NoteView } from "./note-views";

const COPY = NOTES_COPY;

type Props = {
  slug: string;
  rows: readonly NoteRow[];
  /** Exactly one: the child or the application. */
  studentId: string | null;
  applicationId: string | null;
  /** The note box's label: "A note about Priya". */
  boxLabel: string;
  recordHint: string;
  recordLead: string;
  sourcePlace: string;
  /** Whether this reader may write here (the database checks again). */
  canWrite: boolean;
  isAdmin: boolean;
  today: string;
  /** On a child's page: what the family was told about each note on record, by the note's id (lib/memory/tellings.ts, readToldAboutChild). */
  told?: ReadonlyMap<string, NoteTold>;
  /** On a child's page: whether this reader may mark what Rahat told the family as "shouldn't have gone" (may_mark_telling_wrong(): the child's Class teacher or the admin). */
  marksWrong: boolean;
};

const NONE: ReadonlyMap<string, NoteTold> = new Map();

function List({
  slug,
  notes,
  closed,
  isAdmin,
  today,
  empty,
  told = NONE,
  marksWrong,
}: {
  slug: string;
  notes: NoteView[];
  closed: NoteView[];
  isAdmin: boolean;
  today: string;
  empty: string;
  told?: ReadonlyMap<string, NoteTold>;
  marksWrong: boolean;
}) {
  return (
    <div className="mt-3">
      {notes.length > 0 ? (
        <ul className="divide-y divide-border rounded-xl border border-border">
          {notes.map((n) => (
            <NoteItem key={n.entryId} slug={slug} note={n} isAdmin={isAdmin} today={today} told={told.get(n.entryId)} marksWrong={marksWrong} />
          ))}
        </ul>
      ) : (
        <p className="text-[15px] text-muted">{empty}</p>
      )}
      {closed.length > 0 ? (
        <details className="mt-3">
          <summary className="inline-flex min-h-[44px] cursor-pointer items-center text-[15px] font-medium text-primary hover:text-primary-hover">
            {COPY.showClosed(closed.length)}
          </summary>
          <ul className="mt-2 divide-y divide-border rounded-xl border border-border">
            {closed.map((n) => (
              <NoteItem key={n.entryId} slug={slug} note={n} isAdmin={isAdmin} today={today} told={told.get(n.entryId)} marksWrong={marksWrong} />
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}

export default function NotesPanel({ slug, rows, studentId, applicationId, boxLabel, recordHint, recordLead, sourcePlace, canWrite, isAdmin, today, told, marksWrong }: Props) {
  const notes = splitNotes(rows);
  const hasYours = notes.yours.length + notes.yoursClosed.length > 0;
  return (
    // id="notes": where a child's card on My memory leads
    // (components/memory/my-memory.ts, memoryCards), and "Read the note" in
    // "For your information" (lib/waiting/note-item.ts).
    <section id="notes" aria-labelledby="notes-heading" className="min-w-0 scroll-mt-8">
      <h2 id="notes-heading" className="font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight">
        {COPY.heading}
      </h2>
      {canWrite ? (
        <div className="mt-4">
          <NoteBox slug={slug} studentId={studentId} applicationId={applicationId} label={boxLabel} recordHint={recordHint} sourcePlace={sourcePlace} today={today} />
        </div>
      ) : null}

      <h3 className="mt-8 text-[22px] font-semibold leading-[1.25] text-text">{COPY.onRecordHeading}</h3>
      <p className="mt-1 text-[15px] leading-[1.5] text-muted">{recordLead}</p>
      <List slug={slug} notes={notes.onRecord} closed={notes.onRecordClosed} isAdmin={isAdmin} today={today} empty={COPY.noneOnRecord} told={told} marksWrong={marksWrong} />

      {canWrite || hasYours ? (
        <>
          <h3 className="mt-8 text-[22px] font-semibold leading-[1.25] text-text">{COPY.yoursHeading}</h3>
          <p className="mt-1 text-[15px] leading-[1.5] text-muted">{COPY.yoursLead}</p>
          <List slug={slug} notes={notes.yours} closed={notes.yoursClosed} isAdmin={isAdmin} today={today} empty={COPY.noneYours} marksWrong={false} />
        </>
      ) : null}
    </section>
  );
}
