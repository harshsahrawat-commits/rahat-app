"use client";

/**
 * "Add a note", on a school's case file (docs/adapting-plan.md, section 5.3:
 * "the owner's own notes as the first answers"): what a member of the Rahat
 * team learned on a visit or a call, typed as they would tell it, with who
 * told them and the day. A note's words are kept whole and never change once
 * saved; one saved by mistake is removed and written again.
 *
 * Typed only for now: speaking a note waits for a small database change,
 * because Rahat's voice only listens to a school's staff and parents (#1010).
 */

import { useState } from "react";
import { addCaseNote } from "@/app/actions/case-file";
import { PrimaryButton } from "@/app/[school]/admin/ui/buttons";
import { SelectField, TextAreaField, TextField, WIDTH } from "@/app/[school]/admin/ui/fields";
import { NOTE_FROM_OWNER, NOTE_FROM_SOMEONE, NOTE_MAX, SOURCE_TITLE_MAX } from "@/lib/adapting/case-entry";
import { CASE_COPY } from "./case-view";
import { useCaseAction } from "./useCaseAction";
import { useCaseDay } from "./useCaseDay";

const words = CASE_COPY.note;

export default function AddNote({ slug, people, today: serverToday, drawnAt }: { slug: string; people: readonly { id: string; name: string }[]; today: string; drawnAt: number }) {
  const [text, setText] = useState("");
  const [heading, setHeading] = useState("");
  const [from, setFrom] = useState<string>(NOTE_FROM_OWNER);
  const { day, today, earliest, setDay, dayToSend } = useCaseDay(serverToday, drawnAt);
  const { pending, at, rest, done, run, clear } = useCaseAction();
  // Someone chosen a moment ago and since taken off the list is no longer
  // offered. The box asks for a fresh choice rather than falling back to
  // another source, because a note's source never changes once saved; a save
  // sent anyway is refused by the server in the same words.
  const gone = from !== NOTE_FROM_OWNER && from !== NOTE_FROM_SOMEONE && !people.some((p) => p.id === from);

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (pending) return;
        const on = dayToSend();
        run(() => addCaseNote(slug, { words: text, heading, from, day: on }), {
          doneMessage: words.saved,
          onDone: () => {
            setText("");
            setHeading("");
          },
        });
      }}
      className="flex flex-col gap-4"
    >
      <TextAreaField
        id="note-words"
        label={words.words}
        hint={words.wordsHint}
        rows={7}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          if (done) clear();
        }}
        error={at("words")}
        maxLength={NOTE_MAX}
        readOnly={pending}
        width="w-full"
      />
      <div className="grid gap-x-6 gap-y-4 sm:grid-cols-[minmax(0,1fr)_11.5rem]">
        <SelectField
          id="note-from"
          label={words.from}
          value={gone ? "" : from}
          onChange={(e) => {
            setFrom(e.target.value);
            // A fresh choice answers "choose again".
            if (at("from")) clear();
          }}
          error={at("from") ?? (gone ? words.errors.person : null)}
          width="w-full"
        >
          {gone ? (
            <option value="" disabled>
              {words.fromAgain}
            </option>
          ) : null}
          <option value={NOTE_FROM_OWNER}>{words.fromOwner}</option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
          <option value={NOTE_FROM_SOMEONE}>{words.fromSomeone}</option>
        </SelectField>
        <TextField id="note-day" label={words.day} type="date" min={earliest} max={today} value={day} onChange={(e) => setDay(e.target.value)} error={at("day")} readOnly={pending} width={WIDTH.date} />
      </div>
      <TextField
        id="note-heading"
        label={words.heading}
        optional={words.optional}
        value={heading}
        onChange={(e) => setHeading(e.target.value)}
        error={at("heading")}
        maxLength={SOURCE_TITLE_MAX}
        readOnly={pending}
        autoComplete="off"
        width="w-full"
      />
      <div className="flex flex-wrap items-center gap-3">
        <PrimaryButton type="submit" busy={pending}>
          {pending ? words.saving : words.save}
        </PrimaryButton>
        {done ? (
          <p role="status" className="text-[15px] text-muted">
            {done}
          </p>
        ) : null}
      </div>
      {rest ? (
        <p role="alert" className="text-[15px] text-primary-hover">
          {rest}
        </p>
      ) : null}
    </form>
  );
}
