"use client";

/**
 * "Admitted by mistake?" on a child's record (#575). Whoever admits children
 * (the office by default) takes back an admission entered in error, within
 * seven days of entering it or before the child's first day
 * (lib/admissions/entered-in-error.ts): the page shows the part only while
 * that holds. "Entered in error…" says what it does and asks once, with an
 * optional note on what went wrong, because it cannot be undone
 * (app/actions/entered-in-error.ts). Done, the office lands on the
 * application the child was accepted from, to decide it again, or stays on
 * the record, which then says the admission was entered in error; either
 * page says whether the Class teacher was emailed the correction.
 */

import { useState } from "react";
import { enterAdmissionInError } from "@/app/actions/entered-in-error";
import Button from "@/components/ui/Button";
import { ERROR_DAYS, ERROR_NOTE_MAX } from "@/lib/admissions/entered-in-error";
import { COULDNT_REACH } from "@/lib/documents/words";
import { TextButton } from "../../admin/ui/buttons";
import { TextField, WIDTH } from "../../admin/ui/fields";
import { ERROR_COPY as w } from "./copy";

const H2 = "font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight";
const ALERT = "rounded-md bg-error px-4 py-3 text-[15px] text-on-error";

export default function EnteredInError({
  school,
  studentId,
  first,
  place,
}: {
  school: string;
  studentId: string;
  first: string;
  /** The child's Class and Section today, such as "8-A"; null when in none. */
  place: string | null;
}) {
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function takeBack(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const done = await enterAdmissionInError(school, { studentId, note }).catch(() => null);
    if (done?.ok) {
      // A plain move, not a refresh: Next.js 15.5 can keep a page's old content after a server action's refresh (#252).
      // The record opens without its query, so "the Class teacher was told" from admitting is not said again.
      // How the Class teacher's correction went rides in the address as one word, as "told" does after admitting.
      const corrected = done.teacher ? `?corrected=${done.teacher}` : "";
      if (done.applicationId) window.location.assign(`/${school}/admissions/${done.applicationId}${corrected}`);
      else window.location.assign(`${window.location.pathname}${corrected}`);
      return;
    }
    setBusy(false);
    setError(done ? done.error : COULDNT_REACH);
  }

  return (
    <section aria-labelledby="child-entered-in-error" className="mt-10">
      <h2 id="child-entered-in-error" className={H2}>
        {w.heading}
      </h2>
      <p className="mt-2 max-w-[70ch] text-[15px] leading-[1.55] text-muted">{w.intro(first, ERROR_DAYS)}</p>
      {asking ? (
        <form noValidate onSubmit={(e) => void takeBack(e)} className="mt-4 flex max-w-[44rem] flex-col gap-4 rounded-md border border-edge bg-bg p-4">
          <ul className="flex list-disc flex-col gap-1.5 pl-5 text-[15px] leading-[1.5] text-text">
            {w.does(first, place).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <TextField
            id="entered-in-error-note"
            label={w.note}
            hint={w.noteHint}
            value={note}
            maxLength={ERROR_NOTE_MAX}
            onChange={(e) => {
              setNote(e.target.value);
              setError(null);
            }}
            readOnly={busy}
            width={WIDTH.wide}
          />
          <p className="text-[15px] leading-[1.5] text-text">{w.sure}</p>
          {error ? (
            <p role="alert" className={ALERT}>
              {error}
            </p>
          ) : null}
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" busy={busy}>
              {busy ? w.working : w.yes}
            </Button>
            <TextButton
              type="button"
              disabled={busy}
              onClick={() => {
                setAsking(false);
                setError(null);
              }}
            >
              {w.cancel}
            </TextButton>
          </div>
        </form>
      ) : (
        <div className="mt-4">
          <Button type="button" variant="secondary" onClick={() => setAsking(true)}>
            {w.open}
          </Button>
        </div>
      )}
    </section>
  );
}
