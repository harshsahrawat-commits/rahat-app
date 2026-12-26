"use client";

/**
 * "Finish" on a visit still open: back to class or sent home, when, and
 * anything more that was given, added after what was written first. The visit
 * may be of an earlier day that nobody finished; its time is then unknown
 * unless the nurse says it (finish_medical_visit(), 20261223200000).
 */

import { useId, useState } from "react";
import { finishMedicalVisit } from "@/app/actions/medical-visits";
import { PrimaryButton, SecondaryButton, TextButton } from "../admin/ui/buttons";
import { ChoiceGroup, FormMessage, TextAreaField, TextField, WIDTH } from "../admin/ui/fields";
import { MEDICAL_ROOM_COPY } from "./copy";
import { halfTyped } from "./half-typed";
import { useHoldPage } from "./hold-page";
import SavedVisit from "./SavedVisit";

const w = MEDICAL_ROOM_COPY.form;
const h = MEDICAL_ROOM_COPY.here;

export default function FinishVisit({ school, visitId, child, isToday }: { school: string; visitId: string; child: string; isToday: boolean }) {
  // The same visit can be on the page twice: in the picked child's card and under "Not finished".
  const id = useId();
  const [open, setOpen] = useState(false);
  const [ending, setEnding] = useState("");
  const [given, setGiven] = useState("");
  const [leftAt, setLeftAt] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // A search, or another child's save, loads the page again: the medicine typed here and not saved asks first.
  const letGo = useHoldPage(open && Boolean(ending || given || leftAt));

  if (saved) return <SavedVisit />;
  if (!open) {
    return (
      <SecondaryButton type="button" aria-label={`${h.finish}: ${child}`} onClick={() => setOpen(true)}>
        {h.finish}
      </SecondaryButton>
    );
  }

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    if (halfTyped(e.currentTarget, `left-${id}`)) {
      setError(MEDICAL_ROOM_COPY.errors.halfTime);
      return;
    }
    setBusy(true);
    setError(null);
    const done = await finishMedicalVisit(school, { visitId, outcome: ending, given, leftAt }).catch(() => null);
    if (done?.ok) {
      letGo();
      setSaved(true);
      // A full page load, as NewVisit does (#252).
      window.location.assign(`/${school}/medical-room`);
      return;
    }
    setBusy(false);
    setError(done && !done.ok ? done.error : MEDICAL_ROOM_COPY.errors.tryAgain);
  }

  return (
    <form noValidate onSubmit={(e) => void save(e)} aria-label={`${h.finish}: ${child}`} className="flex w-full flex-col gap-4 rounded-md border border-edge bg-bg p-4">
      <ChoiceGroup
        name={`ending-${id}`}
        legend={h.ending}
        options={[
          { value: "back_to_class", label: w.backToClass },
          { value: "sent_home", label: w.sentHome },
        ]}
        value={ending}
        onChange={setEnding}
        readOnly={busy}
      >
        {ending === "sent_home" ? <p className="mt-2 text-[15px] text-text">{w.phone}</p> : null}
      </ChoiceGroup>
      <TextField
        id={`left-${id}`}
        type="time"
        label={w.leftAt}
        hint={isToday ? w.leftNow : w.leftUnknown}
        width={WIDTH.date}
        value={leftAt}
        readOnly={busy}
        onChange={(e) => setLeftAt(e.target.value)}
      />
      <TextAreaField id={`given-${id}`} label={h.more} rows={2} maxLength={500} value={given} readOnly={busy} onChange={(e) => setGiven(e.target.value)} />
      <div className="flex flex-wrap items-center gap-4">
        <PrimaryButton type="submit" busy={busy}>
          {busy ? w.saving : w.save}
        </PrimaryButton>
        <TextButton type="button" busy={busy} onClick={() => setOpen(false)}>
          {h.cancel}
        </TextButton>
        <FormMessage error={error} />
      </div>
    </form>
  );
}
