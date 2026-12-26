"use client";

/**
 * "Read paper", in the Letterhead card of School set-up ›
 * Documents (the documents' core, pull request 8, part 2): the admin chooses
 * a page that carries the school's letterhead, and Rahat fills in the form
 * below it (the layout, the name, the lines, the logos and the font) for the
 * admin to check and Save (app/actions/setup-examples.ts, readSchoolLetterhead).
 *
 * Rahat reads a picture, because the logo is cut out of the very picture it
 * reads. A photo goes as it is. A PDF's first page is drawn here, in the
 * browser, with the PDF.js the Workspace's viewer already uses (react-pdf's
 * copy, loaded only when a PDF is chosen), about 2,000 pixels on its long
 * side on white, and sent as a JPEG. Either goes straight to storage through
 * a one-time link, as "Show Rahat your card" does.
 */

import { useId, useState } from "react";
import { exampleUploadLink, readSchoolLetterhead, type SchoolLetterheadResult } from "@/app/actions/setup-examples";
import { exampleProblem, exampleTypeOf, isLetterheadPictureType, LETTERHEAD_ACCEPT } from "@/lib/documents/example";
import { fileAs, WORKSPACE_BUCKET } from "@/lib/documents/rules";
import { createClient } from "@/lib/supabase/client";
import { PrimaryButton, SecondaryButton } from "../ui/buttons";
import { useSetupAction } from "../ui/useSetupAction";
import { documentsCopy } from "./copy";

export type LetterheadFound = Extract<SchoolLetterheadResult, { ok: true }>;

/** The long side, in pixels, a PDF's first page is drawn at: sharp enough to cut a logo from, well inside what Rahat reads. */
const PAGE_LONG_SIDE = 2000;

/** A PDF's first page as a JPEG picture on white, or null when PDF.js cannot open it. */
async function firstPage(file: File): Promise<File | null> {
  try {
    const { pdfjs } = await import("react-pdf");
    // As the Workspace's viewer sets it (PdfView.tsx): the worker built from the package, so nothing loads from another site.
    pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
    const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
    try {
      const pdf = await task.promise;
      const page = await pdf.getPage(1);
      const natural = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: PAGE_LONG_SIDE / Math.max(natural.width, natural.height) });
      const canvas = document.createElement("canvas");
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      await page.render({ canvas, viewport, background: "#ffffff" }).promise;
      const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.9));
      if (!blob) return null;
      return new File([blob], `${file.name.replace(/\.pdf$/i, "") || "letterhead"}, page 1.jpg`, { type: "image/jpeg" });
    } finally {
      void task.destroy();
    }
  } catch {
    return null;
  }
}

export default function LetterheadRead({ school, onRead }: { school: string; onRead: (found: LetterheadFound) => void }) {
  const words = documentsCopy().letterhead.read;
  const action = useSetupAction();
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [step, setStep] = useState<"preparing" | "uploading" | "reading" | null>(null);
  const inputId = useId();
  const hintId = useId();

  function read() {
    if (!file) {
      action.setError(words.errors.none);
      return;
    }
    const chosen = exampleTypeOf(file);
    if (chosen !== "application/pdf" && !isLetterheadPictureType(chosen)) {
      action.setError(words.errors.type);
      return;
    }
    const problem = exampleProblem({ type: chosen, size: file.size });
    if (problem) {
      action.setError(words.errors[problem]);
      return;
    }
    action.run(
      async () => {
        let picture: File = file;
        if (chosen === "application/pdf") {
          setStep("preparing");
          const drawn = await firstPage(file);
          if (!drawn) {
            setStep(null);
            return { ok: false as const, error: words.errors.pdf };
          }
          picture = drawn;
        }
        const type = chosen === "application/pdf" ? "image/jpeg" : chosen;
        setStep("uploading");
        const link = await exampleUploadLink(school, { type, size: picture.size });
        if (!link.ok) {
          setStep(null);
          return link;
        }
        try {
          const { error } = await createClient().storage.from(WORKSPACE_BUCKET).uploadToSignedUrl(link.path, link.token, fileAs(picture, type), { contentType: type });
          if (error) throw error;
        } catch {
          setStep(null);
          return { ok: false as const, error: words.errors.uploadFailed };
        }
        setStep("reading");
        const done = await readSchoolLetterhead(school, { fileId: link.fileId, type, name: picture.name });
        setStep(null);
        return done;
      },
      {
        doneMessage: (found) =>
          words.done({ lines: found.lines.length, logo: found.logo !== null, boardLogo: found.boardLogo !== null, twoLogos: found.preset === "two_logos" }),
        onDone: (found) => {
          setOpen(false);
          setFile(null);
          onRead(found);
        },
      },
    );
  }

  const label = step === "preparing" ? words.preparing : step === "uploading" ? words.uploading : step === "reading" ? words.readingShort : words.read;

  return (
    <div className="flex flex-col items-start gap-3">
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
            accept={LETTERHEAD_ACCEPT}
            aria-describedby={hintId}
            disabled={action.pending}
            onChange={(e) => {
              setFile(e.target.files?.[0] ?? null);
              action.setError(null);
            }}
            className="max-w-full text-[15px] text-text file:mr-4 file:rounded-md file:border file:border-edge file:bg-surface file:px-4 file:py-2 file:text-text"
          />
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
