"use client";

/**
 * The note box for one part of a leaver's handover package, in her "Before
 * your last day" on the home page (plan check 1) and on her own package page,
 * while she still writes notes (up to the end of her last day).
 * Saving sends the note to writeHandoverNote(); an empty note clears it.
 */

import { useState, useTransition } from "react";
import { writeHandoverNote } from "@/app/actions/handover";
import { HANDOVER_WORDS as W, type PartKind } from "@/lib/leaving/handover-package";

export default function HandoverNote({ school, part, refId, note, title }: { school: string; part: PartKind; refId: string; note: string | null; title?: string }) {
  const [text, setText] = useState(note ?? "");
  const [said, setSaid] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const id = `note-${part}-${refId}`;
  return (
    <form
      className="mt-3"
      onSubmit={(e) => {
        e.preventDefault();
        setSaid(null);
        start(async () => {
          const r = await writeHandoverNote(school, { part, ref: refId, body: text });
          setSaid(r.ok ? W.saved : r.error);
        });
      }}
    >
      <label htmlFor={id} className="block text-[16px] font-medium text-text">
        {title ?? W.noteLabel}
      </label>
      <p className="mt-1 text-[15px] text-muted">{W.noteHint}</p>
      <textarea
        id={id}
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={2000}
        rows={4}
        placeholder={W.notePlaceholder}
        className="mt-2 w-full rounded-md border border-border bg-bg px-3 py-2 text-[17px] leading-[1.5] text-text focus:outline-none focus-visible:outline-2 focus-visible:outline-primary"
      />
      <div className="mt-2 flex items-center gap-4">
        <button
          type="submit"
          disabled={pending}
          className="inline-flex min-h-[44px] items-center rounded-md bg-primary px-4 text-[16px] font-medium text-on-primary disabled:opacity-60"
        >
          {W.save}
        </button>
        {said ? (
          <p role="status" className="text-[15px] text-muted">
            {said}
          </p>
        ) : null}
      </div>
    </form>
  );
}
