"use client";

/**
 * Whether the family has confirmed the child's details this session, on his
 * page (the families plan, P5, reading 4; check 6 and 7): "Confirmed by
 * Sunita Mehta (mother), 2 April 2027" or "Unconfirmed", the reason the
 * school gave when it asked again, and the details the office asked the
 * family to check that still wait. Whoever admits children asks the family to
 * check one detail, or to confirm every detail again, with "Ask family"
 * (app/actions/family-confirm.ts); the family finds it in their Waiting for
 * you. Unconfirmed blocks nothing.
 */

import { useState } from "react";
import { askFamilyToCheck, askFamilyToConfirm } from "@/app/actions/family-confirm";
import { CHECK_FIELDS, checkLabel, NOTE_LONGEST, REASON_LONGEST } from "@/lib/parent/confirmation";
import { PrimaryButton, TextButton } from "../../admin/ui/buttons";
import { SelectField, TextAreaField, WIDTH } from "../../admin/ui/fields";
import { CONFIRM_COPY as w } from "./copy";

const H2 = "font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight";
const ALERT = "rounded-md bg-error px-4 py-3 text-[15px] text-on-error";

export type OpenCheck = { id: string; label: string; by: string; note: string | null };

export default function FamilyConfirmation({
  school,
  studentId,
  line,
  reason,
  checks,
  mayAsk,
}: {
  school: string;
  studentId: string;
  /** "Confirmed by Sunita Mehta (mother), 2 April 2027" or "Unconfirmed". */
  line: string;
  /** The school's reason, while it waits for the family. */
  reason: string | null;
  checks: OpenCheck[];
  /** Whether the person admits children for this child (pupils.admit) and he is at the school; the database decides it again. */
  mayAsk: boolean;
}) {
  const [asking, setAsking] = useState(false);
  return (
    <section aria-labelledby="confirmation-heading" className="mt-10">
      <h2 id="confirmation-heading" className={H2}>
        {w.heading}
      </h2>
      <p className="mt-2 text-[15px] text-muted">{w.hint}</p>
      <p className="mt-3 text-text text-[18px]">{line}</p>
      {reason ? (
        <p className="mt-1 text-[15px] text-muted">
          {w.askedFor}
          {reason}
        </p>
      ) : null}
      {checks.length > 0 ? (
        <>
          <h3 className="mt-5 text-muted text-[15px]">{w.openChecks}</h3>
          <ul aria-label={w.openChecks} className="mt-2 flex flex-col gap-2 max-w-[70ch]">
            {checks.map((c) => (
              <li key={c.id} className="text-[15px] leading-[1.5]">
                <span className="block text-text">{w.checkLine(c.label, c.by)}</span>
                {c.note ? <span className="block text-muted whitespace-pre-line break-words">{c.note}</span> : null}
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {mayAsk ? (
        asking ? (
          <AskForm school={school} studentId={studentId} onCancel={() => setAsking(false)} />
        ) : (
          <TextButton type="button" onClick={() => setAsking(true)} className="mt-3 !px-0">
            {w.ask}
          </TextButton>
        )
      ) : null}
    </section>
  );
}

/** "Every detail" in the pick, beside the details one by one. */
const EVERY = "every";

function AskForm({ school, studentId, onCancel }: { school: string; studentId: string; onCancel: () => void }) {
  const [field, setField] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const every = field === EVERY;

  async function send(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    if (!field) return setError(w.errors.field);
    setBusy(true);
    setError(null);
    const done = await (every ? askFamilyToConfirm(school, { studentId, reason: note }) : askFamilyToCheck(school, { studentId, field, note })).catch(() => null);
    if (done?.ok) {
      // A plain reload, not a refresh: Next.js 15.5 can keep a page's old content after a server action's refresh (#252).
      window.location.reload();
      return;
    }
    setBusy(false);
    setError(done && !done.ok ? done.error : w.errors.tryAgain);
  }

  return (
    <form noValidate onSubmit={(e) => void send(e)} className="mt-4 flex flex-col gap-3 max-w-[70ch] rounded-md border border-edge bg-bg p-4">
      <p className="text-[15px] text-muted">{w.askHint}</p>
      <SelectField id="confirm-field" label={w.field} width={WIDTH.name} value={field} disabled={busy} onChange={(e) => {
        setField(e.target.value);
        setError(null);
      }}>
        <option value="">—</option>
        <option value={EVERY}>{w.every}</option>
        {CHECK_FIELDS.map((f) => (
          <option key={f} value={f}>
            {checkLabel(f)}
          </option>
        ))}
      </SelectField>
      <TextAreaField
        id="confirm-note"
        label={every ? w.reason : w.note}
        hint={every ? w.reasonHint : w.noteHint}
        rows={2}
        maxLength={every ? REASON_LONGEST : NOTE_LONGEST}
        width={WIDTH.wide}
        value={note}
        readOnly={busy}
        onChange={(e) => setNote(e.target.value)}
      />
      {error ? (
        <p role="alert" className={ALERT}>
          {error}
        </p>
      ) : null}
      <div className="flex gap-3">
        <PrimaryButton type="submit" disabled={busy}>
          {w.send}
        </PrimaryButton>
        <TextButton type="button" onClick={onCancel} disabled={busy}>
          {w.cancel}
        </TextButton>
      </div>
    </form>
  );
}
