"use client";

/**
 * What the office does about one thing on Board registration (the plan's
 * check 7; Harsh, 22 December 2026): "Ask family" for a name or a birth date,
 * which only the family changes, with a note already written from what looks
 * wrong; and "Add" for an APAAR ID, which the office types, started from the
 * number the family wrote on the admission form if it wrote one. Both use the
 * child's record's own actions, so the database decides again who may.
 *
 * Each answer loads the page afresh, not a refresh: Next.js 15.5 can keep a
 * page's old content after a server action's refresh (#252).
 */

import { useState } from "react";
import { saveChildId } from "@/app/actions/child-ids";
import { askFamilyToCheck } from "@/app/actions/family-confirm";
import { CHILD_ID_WORDS as W } from "@/lib/admissions/child-ids";
import { NOTE_LONGEST } from "@/lib/parent/confirmation";
import { PrimaryButton, SecondaryButton, TextButton } from "../../admin/ui/buttons";
import { FormMessage, TextAreaField, TextField, WIDTH } from "../../admin/ui/fields";
import type { BoardCopy } from "./copy";
import type { AskField } from "./rows";

const FORM = "mt-2 flex flex-col gap-3 rounded-md border border-edge bg-bg p-4";

type Child = { school: string; studentId: string };

/** Sends one save, says why it was refused, and loads the page afresh when it was kept. */
function useSave(tryAgain: string) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function save(action: () => Promise<{ ok: true } | { ok: false; error: string }>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    const done = await action().catch(() => null);
    if (done?.ok) {
      window.location.reload();
      return;
    }
    setBusy(false);
    setError(done ? done.error : tryAgain);
  }
  return { busy, error, setError, save };
}

export function AskFamily({ school, studentId, field, note: start, label, words: w }: Child & { field: AskField; note: string; label: string; words: Omit<BoardCopy["fix"], "askLabel"> }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState(start);
  const { busy, error, setError, save } = useSave(w.tryAgain);
  if (!open) {
    return (
      <SecondaryButton type="button" aria-label={label} onClick={() => setOpen(true)} className="mt-2">
        {w.ask}
      </SecondaryButton>
    );
  }
  return (
    <form
      noValidate
      aria-label={label}
      className={FORM}
      onSubmit={(e) => {
        e.preventDefault();
        void save(() => askFamilyToCheck(school, { studentId, field, note }));
      }}
    >
      <TextAreaField
        id={`ask-${studentId}-${field}`}
        label={w.note}
        hint={w.noteHint}
        rows={3}
        maxLength={NOTE_LONGEST}
        width="w-full"
        autoFocus
        value={note}
        readOnly={busy}
        onChange={(e) => setNote(e.target.value)}
      />
      <FormMessage error={error} />
      <div className="flex gap-3">
        <PrimaryButton type="submit" busy={busy}>
          {w.send}
        </PrimaryButton>
        <TextButton
          type="button"
          busy={busy}
          onClick={() => {
            setOpen(false);
            setNote(start);
            setError(null);
          }}
        >
          {w.cancel}
        </TextButton>
      </div>
    </form>
  );
}

export function AddApaarId({ school, studentId, offered, label }: Child & { offered: string | null; label: string }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState(offered ?? "");
  const { busy, error, setError, save } = useSave(W.errors.tryAgain);
  if (!open) {
    return (
      <SecondaryButton type="button" aria-label={label} onClick={() => setOpen(true)} className="mt-2">
        {W.add}
      </SecondaryButton>
    );
  }
  return (
    <form
      noValidate
      aria-label={label}
      className={FORM}
      onSubmit={(e) => {
        e.preventDefault();
        // The record reads an empty number as "take it off", and a colleague may have added one since this page loaded.
        if (typed.trim() === "") {
          setError(W.errors.format.apaar);
          return;
        }
        void save(() => saveChildId(school, { studentId, kind: "apaar", value: typed }));
      }}
    >
      <TextField
        id={`apaar-${studentId}`}
        label={W.label.apaar}
        hint={W.hint.apaar}
        error={error}
        inputMode="numeric"
        autoComplete="off"
        autoFocus
        value={typed}
        readOnly={busy}
        width={WIDTH.name}
        className="tabular-nums"
        onChange={(e) => setTyped(e.target.value)}
      />
      <div className="flex gap-3">
        <PrimaryButton type="submit" busy={busy}>
          {W.save}
        </PrimaryButton>
        <TextButton
          type="button"
          busy={busy}
          onClick={() => {
            setOpen(false);
            setTyped(offered ?? "");
            setError(null);
          }}
        >
          {W.cancel}
        </TextButton>
      </div>
    </form>
  );
}
