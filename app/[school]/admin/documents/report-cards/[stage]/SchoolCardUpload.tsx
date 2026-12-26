"use client";

/**
 * "Show Rahat your card", in the panel of a stage's report card page (the
 * documents' core, pull request 8): the admin chooses the school's own card
 * (a PDF, a photo of its page, or a Word file), it goes straight to storage
 * through a one-time link, and Rahat reads it into a new draft of the stage's
 * card (app/actions/setup-examples.ts). The action refreshes School set-up's
 * pages, so the stage page redraws with the draft open; this panel says how
 * many records were placed and how many places are left for the admin.
 *
 * On one of the school's other documents' pages ("Show Rahat your
 * document") the same panel reads a new copy of that document, of its kind
 * and under its name, into a new draft of it.
 */

import { useId, useState } from "react";
import { exampleUploadLink, readSchoolCard, readSchoolDocument } from "@/app/actions/setup-examples";
import { EXAMPLE_ACCEPT, exampleProblem, exampleTypeOf } from "@/lib/documents/example";
import type { HpcStage } from "@/lib/documents/hpc";
import type { SchoolDocumentKind } from "@/lib/documents/school-documents";
import { fileAs, WORKSPACE_BUCKET } from "@/lib/documents/rules";
import { createClient } from "@/lib/supabase/client";
import { PrimaryButton, SecondaryButton } from "../../../ui/buttons";
import { useSetupAction } from "../../../ui/useSetupAction";
import { documentsCopy } from "../../copy";

/** What the upload is read as: a stage's report card, or a new copy of one of the school's documents. */
export type UploadTarget = { type: "stage"; stage: HpcStage } | { type: "document"; kind: SchoolDocumentKind; name: string };

export default function SchoolCardUpload({ school, target, hasDraft, onRead }: { school: string; target: UploadTarget; hasDraft: boolean; onRead: () => void }) {
  const words = target.type === "stage" ? documentsCopy().cards.example : documentsCopy().schoolDocuments.editor.example;
  const action = useSetupAction();
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [step, setStep] = useState<"uploading" | "reading" | null>(null);
  const inputId = useId();
  const hintId = useId();

  function read() {
    if (!file) {
      action.setError(words.errors.none);
      return;
    }
    const type = exampleTypeOf(file);
    const problem = type ? exampleProblem({ type, size: file.size }) : "type";
    if (!type || problem) {
      action.setError(words.errors[problem ?? "type"]);
      return;
    }
    action.run(
      async () => {
        setStep("uploading");
        const link = await exampleUploadLink(school, { type, size: file.size });
        if (!link.ok) {
          setStep(null);
          return link;
        }
        try {
          const { error } = await createClient().storage.from(WORKSPACE_BUCKET).uploadToSignedUrl(link.path, link.token, fileAs(file, type), { contentType: type });
          if (error) throw error;
        } catch {
          setStep(null);
          return { ok: false as const, error: words.errors.uploadFailed };
        }
        setStep("reading");
        const done =
          target.type === "stage"
            ? await readSchoolCard(school, { stage: target.stage, fileId: link.fileId, type, name: file.name })
            : await readSchoolDocument(school, { kind: target.kind, name: target.name, fileId: link.fileId, type, fileName: file.name });
        setStep(null);
        return done;
      },
      {
        doneMessage: (done) => words.done(done.placed, done.unplaced),
        onDone: () => {
          setOpen(false);
          setFile(null);
          onRead();
        },
      },
    );
  }

  const label = step === "uploading" ? words.uploading : step === "reading" ? words.readingShort : words.read;

  return (
    <div className="mt-2 flex flex-col items-start gap-3">
      <p className="text-[15px] leading-[1.5] text-muted">{words.intro}</p>
      {open ? (
        <div className="flex w-full flex-col gap-3 rounded-md border border-edge bg-bg p-4">
          <label htmlFor={inputId} className="text-[15px] font-medium text-text">
            {words.choose}
          </label>
          <p id={hintId} className="text-[15px] leading-[1.5] text-muted">
            {words.hint}
          </p>
          <input
            id={inputId}
            type="file"
            accept={EXAMPLE_ACCEPT}
            aria-describedby={hintId}
            disabled={action.pending}
            onChange={(e) => {
              setFile(e.target.files?.[0] ?? null);
              action.setError(null);
            }}
            className="max-w-full text-[15px] text-text file:mr-4 file:rounded-md file:border file:border-edge file:bg-surface file:px-4 file:py-2 file:text-text"
          />
          {hasDraft ? <p className="text-[15px] leading-[1.5] text-muted">{words.draftNote}</p> : null}
          <div className="flex flex-wrap items-center gap-2">
            <PrimaryButton type="button" busy={action.pending} onClick={read}>
              {label}
            </PrimaryButton>
            <SecondaryButton
              type="button"
              busy={action.pending}
              onClick={() => {
                setOpen(false);
                setFile(null);
                action.setError(null);
              }}
            >
              {words.cancel}
            </SecondaryButton>
          </div>
        </div>
      ) : (
        <SecondaryButton
          type="button"
          onClick={() => {
            setOpen(true);
            action.setError(null);
          }}
        >
          {words.open}
        </SecondaryButton>
      )}
      {step === "reading" ? (
        <p role="status" className="text-[15px] leading-[1.5] text-text">
          {words.reading}
        </p>
      ) : null}
      {/* A reading's lines show once it ends: the last reading's would otherwise stay on screen while the next runs (#509). */}
      {!action.pending && action.error ? (
        <p role="alert" className="text-[15px] leading-[1.5] text-primary-hover">
          {action.error}
        </p>
      ) : null}
      {!action.pending && action.done ? (
        <p role="status" className="text-[15px] leading-[1.5] text-text">
          {action.done}
        </p>
      ) : null}
    </div>
  );
}
