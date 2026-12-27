"use client";

/**
 * "Signed on paper" beside a family under "Families who haven't done it"
 * (should-have a80; Harsh, 22 December 2026, option a): the family returned
 * the printed slip signed in ink, so the member of staff who follows their
 * answer chooses a photo or scan of it and the answer ticked on it, and
 * Rahat records it on the notice (app/actions/paper-forms.ts). The family
 * then counts as done, so the page redraws without them, and the slip shows
 * in the notice's answers and on the child's page. Opened beside a family's
 * answer there (again), it records the slip once more, to correct an answer
 * saved wrong; the newest slip counts (#1779, migration 20261224175500).
 */

import { useId, useState } from "react";
import { paperSlipLink, recordPaperForm } from "@/app/actions/paper-forms";
import { FAMILY_FILE_ACCEPT, familyFileProblem, familyFileTypeOf } from "@/lib/documents/signing/family-file-rules";
import type { PaperAnswer } from "@/lib/documents/signing/paper-forms";
import { COULDNT_REACH, PAPER_FORM_WORDS as w } from "@/lib/documents/words";
import { createClient } from "@/lib/supabase/client";
import { WORKSPACE_BUCKET } from "@/lib/documents/rules";
import { PrimaryButton, SecondaryButton } from "../admin/ui/buttons";
import { ChoiceGroup, FormMessage } from "../admin/ui/fields";

export default function PaperSlip({
  school,
  noticeId,
  studentId,
  name,
  about,
  again = false,
}: {
  school: string;
  noticeId: string;
  studentId: string;
  name: string;
  /** What the button is said aloud to be about, where the child's name would not tell several apart (a child's page lists a slip per form). */
  about?: string;
  /** Beside a slip that stands, to record it again with the right answer. */
  again?: boolean;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [answer, setAnswer] = useState<PaperAnswer | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  async function save() {
    if (busy) return;
    if (!file) return setError(w.errors.noPhoto);
    if (!answer) return setError(w.errors.noAnswer);
    // The browser's word for the type, or the file's ending where browsers differ.
    const type = familyFileTypeOf(file);
    const problem = familyFileProblem(type, file.size);
    if (problem) return setError(w.errors[problem]);
    setBusy(true);
    setError(null);
    try {
      const link = await paperSlipLink(school, { type: type!, size: file.size });
      if (!link.ok) return setError(link.error);
      const sent = await createClient().storage.from(WORKSPACE_BUCKET).uploadToSignedUrl(link.path, link.token, file, { contentType: type! });
      if (sent.error) return setError(w.errors.failed);
      const kept = await recordPaperForm(school, { noticeId, studentId, fileId: link.fileId, type: type!, answer });
      if (!kept.ok) return setError(kept.error);
      // Say it is in, then a plain page load redraws the list without the family (a router refresh could stall, #252).
      setDone(again ? w.savedAgain(name) : w.saved(name));
      setOpen(false);
      window.location.reload();
    } catch {
      setError(COULDNT_REACH);
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <>
        {done ? null : (
          <SecondaryButton type="button" aria-label={w.openAria(about ?? name)} onClick={() => setOpen(true)}>
            {w.open}
          </SecondaryButton>
        )}
        <FormMessage done={done} />
      </>
    );
  }
  return (
    <div role="group" aria-labelledby={`${id}-heading`} className="flex w-full basis-full flex-col gap-4 rounded-md border border-edge bg-bg p-3 sm:p-4">
      <p id={`${id}-heading`} className="text-[16px] font-semibold text-text">
        {w.heading(name)}
      </p>
      {again ? <p className="text-[15px] leading-[1.5] text-muted">{w.againHint}</p> : null}
      <div className="flex flex-col gap-1">
        <label htmlFor={`${id}-photo`} className="text-[15px] font-medium text-text">
          {w.photo}
        </label>
        <p id={`${id}-photo-hint`} className="text-[15px] leading-[1.5] text-muted">
          {w.photoHint}
        </p>
        <input
          id={`${id}-photo`}
          type="file"
          accept={FAMILY_FILE_ACCEPT}
          aria-describedby={`${id}-photo-hint`}
          disabled={busy}
          onChange={(e) => {
            setFile(e.target.files?.[0] ?? null);
            setError(null);
          }}
          className="text-[15px] text-text file:mr-3 file:min-h-[44px] file:rounded-md file:border file:border-edge file:bg-sheet file:px-4 file:text-[15px] file:font-medium file:text-text"
        />
      </div>
      <ChoiceGroup
        name={`${id}-answer`}
        legend={w.answer}
        hint={w.twoAnswers}
        options={[
          { value: "consent", label: w.consent },
          { value: "no_consent", label: w.noConsent },
        ]}
        value={answer ?? ""}
        onChange={(v) => {
          setAnswer(v === "consent" || v === "no_consent" ? v : null);
          setError(null);
        }}
      />
      <div className="flex flex-wrap items-center gap-2">
        <SecondaryButton
          type="button"
          busy={busy}
          onClick={() => {
            if (busy) return;
            // The photo box opens empty next time, so nothing chosen here may be saved later unseen.
            setOpen(false);
            setFile(null);
            setAnswer(null);
            setError(null);
          }}
        >
          {w.cancel}
        </SecondaryButton>
        <PrimaryButton type="button" busy={busy} onClick={() => void save()}>
          {busy ? w.saving : w.save}
        </PrimaryButton>
      </div>
      <FormMessage error={error} />
    </div>
  );
}
