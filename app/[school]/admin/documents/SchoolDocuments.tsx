"use client";

/**
 * School set-up › Documents › The school's documents ("Show Rahat your
 * document", after the documents' core pull request 9; the owner's answers
 * 1a 2a 3a of 3 November 2026): each document the school has shown Rahat,
 * with what it is and whether it is in use, and Show Rahat a document. The
 * admin chooses the file (a PDF, a photo of its page or a Word file), says
 * what it is (a certificate, a letter, a circular, a form or something else)
 * and names it; it goes straight to storage through a one-time link, and
 * Rahat reads it into a draft of that kind and name
 * (app/actions/setup-examples.ts, readSchoolDocument). Once read, the
 * document's own page opens (school-documents/[layoutId]), where the admin
 * checks Rahat's page beside the school's and puts it in use.
 */

import { useId, useState } from "react";
import { exampleUploadLink, readSchoolDocument } from "@/app/actions/setup-examples";
import { EXAMPLE_ACCEPT, exampleProblem, exampleTypeOf } from "@/lib/documents/example";
import { fileAs, WORKSPACE_BUCKET } from "@/lib/documents/rules";
import { DOCUMENT_NAME_MAX, documentName, SCHOOL_DOCUMENT_KINDS, type SchoolDocumentKind } from "@/lib/documents/school-documents";
import { createClient } from "@/lib/supabase/client";
import { PrimaryButton, SecondaryButton } from "../ui/buttons";
import { ChoiceGroup, TextField, WIDTH } from "../ui/fields";
import { useSetupAction } from "../ui/useSetupAction";
import { documentsCopy } from "./copy";

/** One document for the list: its page, what it is, and where it stands. */
export type SchoolDocumentCard = { id: string; name: string; kind: SchoolDocumentKind; status: string };

const LINK =
  "inline-flex items-center justify-center min-h-[44px] px-5 py-3 rounded-md text-[15px] font-medium bg-bg text-text border border-edge hover:border-muted focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2";

export default function SchoolDocuments({ school, documents }: { school: string; documents: SchoolDocumentCard[] }) {
  const copy = documentsCopy().schoolDocuments;
  const words = copy.show;
  const action = useSetupAction();
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [kind, setKind] = useState<SchoolDocumentKind | "">("");
  const [name, setName] = useState("");
  const [step, setStep] = useState<"uploading" | "reading" | null>(null);
  const inputId = useId();
  const hintId = useId();

  function close() {
    setOpen(false);
    setFile(null);
    setKind("");
    setName("");
    action.setError(null);
  }

  function read() {
    if (!file) return action.setError(words.errors.none);
    const type = exampleTypeOf(file);
    const problem = type ? exampleProblem({ type, size: file.size }) : "type";
    if (!type || problem) return action.setError(words.errors[problem ?? "type"]);
    if (!kind) return action.setError(words.errors.kind);
    const named = documentName(name);
    if (!named) return action.setError(words.errors.name);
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
        const done = await readSchoolDocument(school, { kind, name: named, fileId: link.fileId, type, fileName: file.name });
        setStep(null);
        return done;
      },
      {
        doneMessage: (done) => words.done(done.placed, done.unplaced),
        // The document's own page, where the admin checks Rahat's page beside the school's.
        // A plain move: Next.js 15.5 can stall an in-app move from a long page (#252).
        onDone: (done) => window.location.assign(`/${school}/admin/documents/school-documents/${done.layoutId}`),
      },
    );
  }

  const label = step === "uploading" ? words.uploading : step === "reading" ? words.readingShort : words.read;

  return (
    <section aria-labelledby="school-documents" className="mt-16 border-t border-divider pt-10">
      <h2 id="school-documents" className="font-heading font-semibold text-text text-[24px] leading-[1.2]">
        {copy.heading}
      </h2>
      <p className="mt-3 max-w-[72ch] text-muted text-[16px] leading-[1.55]">{copy.intro}</p>

      <div className="@container mt-6">
        {documents.length === 0 ? (
          <p className="text-[15px] leading-[1.5] text-text">{copy.none}</p>
        ) : (
          <ul className="grid grid-cols-1 gap-4 @min-[36rem]:grid-cols-2 @min-[68rem]:grid-cols-4">
            {documents.map((d) => (
              <li key={d.id} className="flex flex-col rounded-md border border-edge bg-bg p-5">
                <h3 className="font-heading font-semibold text-text text-[18px] leading-[1.3]">{d.name}</h3>
                <p className="mt-1 text-muted text-[15px]">{copy.kinds[d.kind]}</p>
                <p className="mt-4 flex-1 text-text text-[15px] leading-[1.5]">{d.status}</p>
                <div className="mt-5">
                  <a href={`/${school}/admin/documents/school-documents/${d.id}`} className={LINK}>
                    {copy.look}
                  </a>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="mt-6 flex flex-col items-start gap-3">
        {open ? (
          <div className={`flex w-full flex-col gap-5 rounded-md border border-edge bg-bg p-5 ${WIDTH.wide}`}>
            <h3 className="font-heading font-semibold text-text text-[18px] leading-[1.3]">{words.heading}</h3>
            <div className="flex flex-col gap-1.5">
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
                className="mt-1 max-w-full text-[15px] text-text file:mr-4 file:rounded-md file:border file:border-edge file:bg-surface file:px-4 file:py-2 file:text-text"
              />
            </div>
            <ChoiceGroup
              name="school-document-kind"
              legend={words.kind}
              layout="column"
              options={SCHOOL_DOCUMENT_KINDS.map((k) => ({ value: k, label: copy.kinds[k] }))}
              value={kind}
              onChange={(v) => {
                setKind(v as SchoolDocumentKind);
                action.setError(null);
              }}
              readOnly={action.pending}
            />
            <TextField
              id="school-document-name"
              label={words.name}
              hint={words.nameHint}
              value={name}
              maxLength={DOCUMENT_NAME_MAX}
              disabled={action.pending}
              onChange={(e) => {
                setName(e.target.value);
                action.setError(null);
              }}
              after={words.sameName}
            />
            <div className="flex flex-wrap items-center gap-2">
              <PrimaryButton type="button" busy={action.pending} onClick={read}>
                {label}
              </PrimaryButton>
              <SecondaryButton type="button" busy={action.pending} onClick={close}>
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
    </section>
  );
}
