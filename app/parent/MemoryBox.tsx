"use client";

/**
 * A parent's box on My memory (the memory plan, pull request 5): a note,
 * about nothing in particular or one of their children at that school, or
 * (with `kind="preference"`) one line for "What I prefer". Only the parent
 * reads either; a parent's box has no "For the record" and no By date
 * (decision 5). Saved through POST /api/parent/memory (parent-api.ts); each
 * Save carries a fresh key, so a double press writes one entry, and the page
 * reads the diary again once it is saved.
 */

import { useEffect, useId, useState } from "react";
import { PrimaryButton, SecondaryButton } from "@/app/[school]/admin/ui/buttons";
import { FormMessage, SelectField, TextAreaField, TextField, WIDTH } from "@/app/[school]/admin/ui/fields";
import { NOTES_COPY } from "@/components/memory/copy";
import { MEMORY_MAX } from "@/lib/memory/limits";
import { PARENT_COPY } from "./copy";
import { saveMemory } from "./parent-api";

const COPY = PARENT_COPY.memory;

type Props = {
  schoolId: string;
  kind: "note" | "preference";
  /** The parent's children at this school, for "About" (notes only). */
  childOptions: readonly { id: string; fullName: string }[];
  /** Today in India, as YYYY-MM-DD: the day a note is about unless changed. */
  today: string;
  onSaved: () => Promise<void>;
};

export default function MemoryBox({ schoolId, kind, childOptions, today, onSaved }: Props) {
  const id = useId();
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [body, setBody] = useState("");
  const [about, setAbout] = useState("");
  const [aboutOn, setAboutOn] = useState(today);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => setDone(null), 4000);
    return () => clearTimeout(t);
  }, [done]);

  async function save() {
    if (pending) return;
    const words = body.trim();
    if (words === "") {
      setError(NOTES_COPY.empty);
      return;
    }
    setPending(true);
    setError(null);
    setDone(null);
    const result = await saveMemory({
      schoolId,
      key,
      kind,
      body: words,
      aboutOn: kind === "note" ? aboutOn || null : today,
      studentId: kind === "note" && about ? about : null,
    });
    if (!result.ok) {
      setError(result.error);
      setPending(false);
      return;
    }
    setBody("");
    setAbout("");
    setAboutOn(today);
    setKey(crypto.randomUUID());
    setDone(NOTES_COPY.saved);
    await onSaved();
    setPending(false);
  }

  if (kind === "preference") {
    return (
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <TextField
          id={`${id}-prefer`}
          label={COPY.addPreference}
          value={body}
          maxLength={MEMORY_MAX}
          width="w-full"
          readOnly={pending}
          error={error}
          onChange={(e) => setBody(e.target.value)}
        />
        <div className="flex flex-wrap items-center gap-4">
          <SecondaryButton type="submit" busy={pending}>
            {pending ? NOTES_COPY.saving : COPY.addPreferenceSave}
          </SecondaryButton>
          <FormMessage done={done} />
        </div>
      </form>
    );
  }

  return (
    <form
      className="flex flex-col gap-4 rounded-xl border border-border bg-surface p-5 sm:p-6"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <TextAreaField
        id={`${id}-note`}
        label={COPY.boxLabel}
        value={body}
        maxLength={MEMORY_MAX}
        rows={3}
        width="w-full"
        readOnly={pending}
        error={error}
        onChange={(e) => setBody(e.target.value)}
        className="resize-y"
      />
      <div className="flex flex-wrap items-start gap-x-6 gap-y-4">
        {childOptions.length > 0 ? (
          <SelectField
            id={`${id}-about-what`}
            label={COPY.about}
            value={about}
            width={WIDTH.name}
            aria-readonly={pending || undefined}
            onChange={(e) => {
              // Read-only while saving, as every field is (a disabled control drops the focus).
              if (!pending) setAbout(e.target.value);
            }}
          >
            <option value="">{COPY.aboutNothing}</option>
            {childOptions.map((c) => (
              <option key={c.id} value={c.id}>
                {c.fullName}
              </option>
            ))}
          </SelectField>
        ) : null}
        <TextField
          id={`${id}-about-on`}
          type="date"
          label={NOTES_COPY.aboutOn}
          value={aboutOn}
          readOnly={pending}
          width={WIDTH.date}
          onChange={(e) => setAboutOn(e.target.value)}
        />
      </div>
      <p className="text-[15px] leading-[1.5] text-muted">{COPY.privateHint}</p>
      <div className="flex flex-wrap items-center gap-4">
        <PrimaryButton type="submit" busy={pending}>
          {pending ? NOTES_COPY.saving : COPY.save}
        </PrimaryButton>
        <FormMessage done={done} />
      </div>
    </form>
  );
}
