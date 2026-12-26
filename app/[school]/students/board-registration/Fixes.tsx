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
 * page's old content after a server action's refresh (#252). So one box is
 * open at a time (one-box.ts), and the page comes back at the height it was: a
 * child put right moves down the list, and the next one stands in its place.
 */

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { saveChildId } from "@/app/actions/child-ids";
import { askFamilyToCheck } from "@/app/actions/family-confirm";
import { CHILD_ID_WORDS as W, holdsNoNumber } from "@/lib/admissions/child-ids";
import { NOTE_LONGEST } from "@/lib/parent/confirmation";
import { PrimaryButton, SecondaryButton, TextButton } from "../../admin/ui/buttons";
import { FormMessage, TextAreaField, TextField, WIDTH } from "../../admin/ui/fields";
import type { BoardCopy } from "./copy";
import { NO_BOX, opened, saving, wrote, type OneBox } from "./one-box";
import type { AskField } from "./rows";

const FORM = "mt-2 flex flex-col gap-3 rounded-md border border-edge bg-bg p-4";

type Child = { school: string; studentId: string };

type Change = (change: (now: OneBox) => OneBox) => void;
const Boxes = createContext<{ now: OneBox; change: Change }>({ now: NO_BOX, change: () => {} });

/** Round the page's list, so that its boxes know of each other. */
export function OneBoxAtATime({ children }: { children: ReactNode }) {
  const [now, change] = useState(NO_BOX);
  const boxes = useMemo(() => ({ now, change }), [now]);
  return <Boxes.Provider value={boxes}>{children}</Boxes.Provider>;
}

/** One box, by its field's id: whether it is open, and whether another was pressed while it holds the person's words. */
function useBox(id: string) {
  const { now, change } = useContext(Boxes);
  const isOpen = now.open === id;
  const finishFirst = isOpen ? now.finishFirst : 0;
  // Another box's button was pressed: back to this one, which says why.
  useEffect(() => {
    if (finishFirst > 0) document.getElementById(id)?.focus();
  }, [finishFirst, id]);
  return {
    isOpen,
    finishFirst: finishFirst > 0,
    open: () => change((n) => opened(n, id)),
    close: () => change(() => NO_BOX),
    wrote: (own: boolean) => change((n) => wrote(n, own)),
    saving: useCallback((busy: boolean) => change((n) => saving(n, busy)), [change]),
  };
}

/** Sends one save, says why it was refused, and loads the page afresh when it was kept. */
function useSave(tryAgain: string, tellBox: (busy: boolean) => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Says why nothing was saved, in place of "Save or cancel this first." */
  function refuse(why: string) {
    tellBox(false);
    setError(why);
  }
  async function save(action: () => Promise<{ ok: true } | { ok: false; error: string }>) {
    if (busy) return;
    setBusy(true);
    tellBox(true);
    setError(null);
    const done = await action().catch(() => null);
    if (done?.ok) {
      // Without the #section the address names from Open, which would bring the office back to the top of the Section.
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
      window.location.reload();
      return;
    }
    setBusy(false);
    refuse(done ? done.error : tryAgain);
  }
  return { busy, error, setError, refuse, save };
}

export function AskFamily({ school, studentId, field, note: start, label, words: w }: Child & { field: AskField; note: string; label: string; words: Omit<BoardCopy["fix"], "askLabel"> }) {
  const id = `ask-${studentId}-${field}`;
  const box = useBox(id);
  const [note, setNote] = useState(start);
  const { busy, error, setError, save } = useSave(w.tryAgain, box.saving);
  if (!box.isOpen) {
    return (
      <SecondaryButton type="button" aria-label={label} onClick={box.open} className="mt-2">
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
        id={id}
        label={w.note}
        hint={w.noteHint}
        rows={3}
        maxLength={NOTE_LONGEST}
        width="w-full"
        autoFocus
        value={note}
        readOnly={busy}
        onChange={(e) => {
          setNote(e.target.value);
          box.wrote(e.target.value !== start);
        }}
      />
      <FormMessage error={box.finishFirst ? w.finishFirst : error} />
      <div className="flex gap-3">
        <PrimaryButton type="submit" busy={busy}>
          {w.send}
        </PrimaryButton>
        <TextButton
          type="button"
          busy={busy}
          onClick={() => {
            box.close();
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

export function AddApaarId({ school, studentId, offered, label, finishFirst }: Child & { offered: string | null; label: string; finishFirst: string }) {
  const id = `apaar-${studentId}`;
  const box = useBox(id);
  const [typed, setTyped] = useState(offered ?? "");
  const { busy, error, setError, refuse, save } = useSave(W.errors.tryAgain, box.saving);
  if (!box.isOpen) {
    return (
      <SecondaryButton type="button" aria-label={label} onClick={box.open} className="mt-2">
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
        // The record reads no number, or only a dash, as "take it off", and a colleague may have added one since this page loaded.
        if (holdsNoNumber(typed)) {
          refuse(W.errors.format.apaar);
          return;
        }
        void save(() => saveChildId(school, { studentId, kind: "apaar", value: typed }));
      }}
    >
      <TextField
        id={id}
        label={W.label.apaar}
        hint={W.hint.apaar}
        error={box.finishFirst ? finishFirst : error}
        inputMode="numeric"
        autoComplete="off"
        autoFocus
        value={typed}
        readOnly={busy}
        width={WIDTH.name}
        className="tabular-nums"
        onChange={(e) => {
          setTyped(e.target.value);
          box.wrote(e.target.value !== (offered ?? ""));
        }}
      />
      <div className="flex gap-3">
        <PrimaryButton type="submit" busy={busy}>
          {W.save}
        </PrimaryButton>
        <TextButton
          type="button"
          busy={busy}
          onClick={() => {
            box.close();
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
