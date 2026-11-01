"use client";

/**
 * "Add how you like to work" on My memory (the memory plan, "Taken without
 * asking": preferences are written on My memory under "How I like to work").
 * One line, saved as a preference in the person's own diary
 * (saveMemoryEntry), read by nobody else. Nothing in Rahat acts on them yet;
 * the Rahat bar will (step 6). Each Save carries a fresh key, so a double
 * press writes one line; a redraw stuck in Next.js 15.5 is nudged (#252).
 */

import { useEffect, useId, useState, useTransition } from "react";
import { saveMemoryEntry } from "@/app/actions/memory";
import { SecondaryButton } from "@/app/[school]/admin/ui/buttons";
import { FormMessage, TextField } from "@/app/[school]/admin/ui/fields";
import { useRedrawNudge } from "@/app/[school]/admin/ui/useRedrawNudge";
import { MEMORY_MAX } from "@/lib/memory/limits";
import { MY_MEMORY_COPY, NOTES_COPY } from "./copy";

export default function PreferenceBox({ slug, today }: { slug: string; today: string }) {
  const id = useId();
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [answered, setAnswered] = useState(false);
  useRedrawNudge(pending, answered);

  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => setDone(null), 4000);
    return () => clearTimeout(t);
  }, [done]);

  function save() {
    if (pending) return;
    const words = body.trim();
    if (words === "") {
      setError(NOTES_COPY.empty);
      return;
    }
    setError(null);
    setDone(null);
    setAnswered(false);
    startTransition(async () => {
      const result = await saveMemoryEntry(slug, {
        key,
        entryId: null,
        kind: "preference",
        body: words,
        aboutOn: today,
        dueOn: null,
        studentId: null,
        sectionId: null,
        applicationId: null,
        staffId: null,
        sourcePlace: "my memory",
      });
      setAnswered(true);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setBody("");
      setKey(crypto.randomUUID());
      setDone(NOTES_COPY.saved);
    });
  }

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <TextField
        id={`${id}-how`}
        label={MY_MEMORY_COPY.addHowIWork}
        value={body}
        maxLength={MEMORY_MAX}
        width="w-full"
        readOnly={pending}
        error={error}
        onChange={(e) => setBody(e.target.value)}
      />
      <div className="flex flex-wrap items-center gap-4">
        <SecondaryButton type="submit" busy={pending}>
          {pending ? NOTES_COPY.saving : MY_MEMORY_COPY.addHowIWorkSave}
        </SecondaryButton>
        <FormMessage done={done} />
      </div>
    </form>
  );
}
