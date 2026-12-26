"use client";

/**
 * A new visit, for the child already picked: a tap for why he came, what was
 * given, a tap for where he is now, Save (Harsh, 22 December 2026). Left alone,
 * the visit is of now and the family is told; only a child the school allows a
 * private visit has a tick for it. The medical room's alone; the database
 * decides (app/actions/medical-visits.ts).
 */

import { useEffect, useRef, useState } from "react";
import { addMedicalVisit } from "@/app/actions/medical-visits";
import { REASON_WORDS, VISIT_REASONS } from "@/lib/medical-room/visits";
import CheckChip from "../admin/ui/CheckChip";
import { PrimaryButton } from "../admin/ui/buttons";
import { ChoiceGroup, FormMessage, TextAreaField, TextField, WIDTH } from "../admin/ui/fields";
import { MEDICAL_ROOM_COPY } from "./copy";
import { halfTyped } from "./half-typed";

const w = MEDICAL_ROOM_COPY.form;
const HERE = "here";

export default function NewVisit({
  school,
  studentId,
  mayBePrivate,
}: {
  school: string;
  studentId: string;
  /** Whether this visit may be kept from the family, as the database answers it. */
  mayBePrivate: boolean;
}) {
  const [reason, setReason] = useState("");
  const [details, setDetails] = useState("");
  const [given, setGiven] = useState("");
  const [cameAt, setCameAt] = useState("");
  const [ending, setEnding] = useState(HERE);
  const [leftAt, setLeftAt] = useState("");
  const [tellFamily, setTellFamily] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // One key for this form, so a second press after the connection dropped finds the visit the first one saved.
  const key = useRef<string | null>(null);
  const left = ending !== HERE;

  // The list below finishes other children's visits with a full page load, so words typed here and not saved ask first.
  const saved = useRef(false);
  const typed = Boolean(reason || details || given || cameAt || left || !tellFamily);
  useEffect(() => {
    if (!typed) return;
    const hold = (e: BeforeUnloadEvent) => {
      if (!saved.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", hold);
    return () => window.removeEventListener("beforeunload", hold);
  }, [typed]);

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    if (["visit-came", "visit-left"].some((id) => halfTyped(e.currentTarget, id))) {
      setError(MEDICAL_ROOM_COPY.errors.halfTime);
      return;
    }
    setBusy(true);
    setError(null);
    key.current ??= crypto.randomUUID();
    const done = await addMedicalVisit(school, {
      studentId,
      reason,
      details,
      given,
      cameAt,
      outcome: left ? ending : "",
      leftAt: left ? leftAt : "",
      // What the page says is what is sent: with no box to tick, the family is told.
      tellFamily: mayBePrivate ? tellFamily : true,
      key: key.current,
    }).catch(() => null);
    if (done?.ok) {
      saved.current = true;
      // A full page load: Next.js 15.5 can keep a page's old content after a server action (#252).
      window.location.assign(`/${school}/medical-room`);
      return;
    }
    setBusy(false);
    setError(done && !done.ok ? done.error : MEDICAL_ROOM_COPY.errors.tryAgain);
  }

  return (
    <form noValidate onSubmit={(e) => void save(e)} aria-labelledby="new-visit" className="flex flex-col gap-6">
      <h2 id="new-visit" className="font-heading font-semibold text-text text-[22px] leading-tight">
        {w.heading}
      </h2>
      <fieldset>
        <legend className="text-[15px] font-medium text-text">{w.reason}</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {VISIT_REASONS.map((r) => (
            <label
              key={r}
              className={`inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-[15px] transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-primary has-[:focus-visible]:outline-offset-2 ${
                reason === r ? "border-text bg-text text-bg" : "border-edge bg-bg text-text hover:border-muted"
              }`}
            >
              <input
                type="radio"
                name="visit-reason"
                value={r}
                checked={reason === r}
                onChange={() => {
                  if (!busy) setReason(r);
                }}
                className="h-4 w-4 accent-primary"
              />
              {REASON_WORDS[r]}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-6 lg:grid-cols-2">
        <TextAreaField
          id="visit-details"
          label={w.details}
          hint={reason === "other" ? w.detailsNeeded : w.detailsHint}
          rows={2}
          maxLength={500}
          value={details}
          readOnly={busy}
          onChange={(e) => setDetails(e.target.value)}
        />
        <TextAreaField id="visit-given" label={w.given} hint={w.givenHint} rows={2} maxLength={500} value={given} readOnly={busy} onChange={(e) => setGiven(e.target.value)} />
      </div>
      <ChoiceGroup
        name="visit-ending"
        legend={w.ending}
        options={[
          { value: HERE, label: w.here },
          { value: "back_to_class", label: w.backToClass },
          { value: "sent_home", label: w.sentHome },
        ]}
        value={ending}
        onChange={setEnding}
        readOnly={busy}
      >
        {ending === "sent_home" ? <p className="mt-2 text-[15px] text-text">{w.phone}</p> : null}
      </ChoiceGroup>
      <div className="flex flex-wrap gap-6">
        <TextField id="visit-came" type="time" label={w.cameAt} hint={w.cameAtHint} width={WIDTH.date} value={cameAt} readOnly={busy} onChange={(e) => setCameAt(e.target.value)} />
        {left ? (
          <TextField
            id="visit-left"
            type="time"
            label={w.leftAt}
            hint={cameAt ? w.leftUnknown : w.leftNow}
            width={WIDTH.date}
            value={leftAt}
            readOnly={busy}
            onChange={(e) => setLeftAt(e.target.value)}
          />
        ) : null}
      </div>
      {mayBePrivate ? (
        <div>
          <CheckChip checked={tellFamily} onChange={() => setTellFamily((t) => !t)} readOnly={busy}>
            {w.tell}
          </CheckChip>
          <p className="mt-2 text-[15px] text-muted">{w.tellHint}</p>
        </div>
      ) : (
        <p className="text-[15px] text-muted">{w.tellAlways}</p>
      )}
      <div className="flex flex-wrap items-center gap-4">
        <PrimaryButton type="submit" busy={busy}>
          {busy ? w.saving : w.save}
        </PrimaryButton>
        <FormMessage error={error} />
      </div>
    </form>
  );
}
