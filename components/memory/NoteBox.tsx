"use client";

/**
 * Memory's note box (the memory plan, "Taken without asking"): one text box
 * on a child's page or an application, "Only I see this" by default or "For
 * the record", an optional By date that makes a private note a promise, and
 * the day it is about (today unless changed).
 *
 * "Only I see this" goes to the person's own diary (saveMemoryEntry), "For
 * the record" to the shared file on the child or the application
 * (saveNoteOnRecord); the database decides whether the person may write
 * either, and its refusal arrives in words. Each Save carries a fresh key, so
 * a double press writes one note. The page shows the new note once the
 * action has saved it (the action revalidates the school's pages); a redraw
 * stuck in Next.js 15.5 is nudged (#252).
 *
 * On My memory (pull request 5) the box is about nothing in particular
 * unless the person picks, under "About", one of the children or Sections
 * the page offers; "For the record" needs a child, so it appears once one is
 * picked.
 */

import { useEffect, useId, useState, useTransition } from "react";
import { useRedrawNudge } from "@/app/[school]/admin/ui/useRedrawNudge";
import { saveMemoryEntry, saveNoteOnRecord } from "@/app/actions/memory";
import { PrimaryButton } from "@/app/[school]/admin/ui/buttons";
import { ChoiceGroup, FormMessage, SelectField, TextAreaField, TextField, WIDTH } from "@/app/[school]/admin/ui/fields";
import { MEMORY_MAX } from "@/lib/memory/limits";
import { NOTES_COPY } from "./copy";

const COPY = NOTES_COPY;

/** A child or a Section a note on My memory can be about. */
export type AboutChoice = { value: string; label: string; kind: "student" | "section"; name: string };

/** The choices under "About", in groups (a Section, then its children). */
export type AboutChoices = {
  groups: { label: string; choices: AboutChoice[] }[];
  /** The words under the choice, or null. */
  hint: string | null;
};

type Props = {
  slug: string;
  /** Exactly one: the child or the application the note is about. */
  studentId: string | null;
  applicationId: string | null;
  label: string;
  /** The words under "For the record": who reads it. */
  recordHint: string;
  /** Where it was written from, kept with the note ("child page"). */
  sourcePlace: string;
  /** Today in India, as YYYY-MM-DD: the day a note is about unless changed. */
  today: string;
  /** On My memory: what the note may be about, chosen in the box. */
  about?: AboutChoices;
};

export default function NoteBox({ slug, studentId, applicationId, label, recordHint, sourcePlace, today, about }: Props) {
  const id = useId();
  const [aboutValue, setAboutValue] = useState("");
  const chosen = about?.groups.flatMap((g) => g.choices).find((c) => c.value === aboutValue) ?? null;
  const child = chosen?.kind === "student" ? chosen.value : studentId;
  const sectionId = chosen?.kind === "section" ? chosen.value : null;
  // A note for the record is about a child or an application.
  const recordAllowed = child !== null || applicationId !== null;
  const hintForRecord = chosen?.kind === "student" ? COPY.recordHintChild(chosen.name.trim().split(/\s+/)[0] || chosen.name) : recordHint;
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [body, setBody] = useState("");
  const [who, setWho] = useState<"private" | "record">("private");
  const [by, setBy] = useState("");
  const [aboutOn, setAboutOn] = useState(today);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [answered, setAnswered] = useState(false);
  useRedrawNudge(pending, answered);

  // "Saved" is quiet and goes after a few seconds (docs/product-look.md).
  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => setDone(null), 4000);
    return () => clearTimeout(t);
  }, [done]);

  function save() {
    if (pending) return;
    const words = body.trim();
    if (words === "") {
      setError(COPY.empty);
      return;
    }
    setError(null);
    setDone(null);
    setAnswered(false);
    const toRecord = who === "record" && recordAllowed;
    startTransition(async () => {
      const day = aboutOn || null;
      const result = toRecord
        ? await saveNoteOnRecord(slug, { key, noteId: null, body: words, aboutOn: day, studentId: child, applicationId, sourcePlace })
        : await saveMemoryEntry(slug, {
            key,
            entryId: null,
            kind: by ? "commitment" : "note",
            body: words,
            aboutOn: day,
            dueOn: by || null,
            studentId: child,
            sectionId,
            applicationId,
            staffId: null,
            sourcePlace,
          });
      setAnswered(true);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setBody("");
      setBy("");
      setAboutOn(today);
      setAboutValue("");
      setWho("private");
      setKey(crypto.randomUUID());
      setDone(COPY.saved);
    });
  }

  return (
    <form
      className="flex flex-col gap-4 rounded-xl border border-border bg-surface p-5 sm:p-6"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <TextAreaField
        id={`${id}-note`}
        label={label}
        value={body}
        maxLength={MEMORY_MAX}
        rows={3}
        width="w-full"
        readOnly={pending}
        error={error}
        onChange={(e) => setBody(e.target.value)}
        className="resize-y"
      />
      {about ? (
        <SelectField
          id={`${id}-about-what`}
          label={COPY.aboutWhat}
          hint={about.hint ?? undefined}
          value={aboutValue}
          width={WIDTH.name}
          aria-readonly={pending || undefined}
          onChange={(e) => {
            // Read-only while saving, as every field is (a disabled control drops the focus).
            if (pending) return;
            setAboutValue(e.target.value);
            const next = about.groups.flatMap((g) => g.choices).find((c) => c.value === e.target.value);
            if (next?.kind !== "student" && studentId === null && applicationId === null) setWho("private");
          }}
        >
          <option value="">{COPY.aboutNothing}</option>
          {about.groups.map((g) => (
            <optgroup key={g.label} label={g.label}>
              {g.choices.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </optgroup>
          ))}
        </SelectField>
      ) : null}
      <div className="flex flex-wrap items-start gap-x-6 gap-y-4">
        {recordAllowed ? (
          <ChoiceGroup
            name={`${id}-who`}
            legend={COPY.who}
            options={[
              { value: "private", label: COPY.private },
              { value: "record", label: COPY.record },
            ]}
            value={who}
            readOnly={pending}
            onChange={(v) => setWho(v === "record" ? "record" : "private")}
          />
        ) : null}
        {who === "private" || !recordAllowed ? (
          <TextField
            id={`${id}-by`}
            type="date"
            label={COPY.by}
            hint={COPY.byHint}
            value={by}
            min={today}
            readOnly={pending}
            width={WIDTH.date}
            onChange={(e) => setBy(e.target.value)}
          />
        ) : null}
        <TextField
          id={`${id}-about`}
          type="date"
          label={COPY.aboutOn}
          value={aboutOn}
          readOnly={pending}
          width={WIDTH.date}
          onChange={(e) => setAboutOn(e.target.value)}
        />
      </div>
      <p className="text-[15px] leading-[1.5] text-muted">
        {who === "record" && recordAllowed ? `${hintForRecord} ${COPY.byOnRecord}` : recordAllowed ? COPY.privateHint : `${COPY.privateHint} ${COPY.recordNeedsChild}`}
      </p>
      <div className="flex flex-wrap items-center gap-4">
        <PrimaryButton type="submit" busy={pending}>
          {pending ? COPY.saving : COPY.save}
        </PrimaryButton>
        <FormMessage done={done} />
      </div>
    </form>
  );
}
