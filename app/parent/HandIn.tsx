"use client";

/**
 * "Hand in", under a piece of homework on the family's page of the child,
 * where the school takes finished homework online too (Harsh, 22 December
 * 2026; docs/homework.md). It opens in place: the family adds up to five
 * photos or PDFs, each sent as it is chosen, straight to the parent's own
 * upload folder, and "Hand in" gives them to the teacher together. Once
 * handed in the button reads "Change", which puts other files in their place.
 *
 * Nothing here says a piece is missing: a child may hand it in on paper, and
 * the note under the photos says so.
 *
 * Several chosen at once are sent one after another, so they keep the order
 * they were chosen in; one that is refused says why and the rest still go.
 */

import { useEffect, useId, useRef, useState } from "react";
import { PrimaryButton, SecondaryButton, TextButton } from "@/app/[school]/admin/ui/buttons";
import { FAMILY_FILE_ACCEPT, familyFileProblem, familyFileTypeOf } from "@/lib/documents/signing/family-file-rules";
import { HAND_IN_WORDS as COPY } from "@/lib/homework/hand-in-words";
import { HOMEWORK_FILES_MAX } from "@/lib/homework/rules";
import { askHandInLink, handInHomework, keepHandInFile, sendFileBytes, UNREACHABLE } from "./parent-api";
import { readyToHandIn } from "./hand-in-photo";

/** A file on the form: its upload, and its name. */
type FormFile = { fileId: string; name: string };

export default function HandIn({
  studentId,
  homeworkId,
  piece,
  handedIn,
  onDone,
}: {
  studentId: string;
  homeworkId: string;
  /** What the buttons name it as to a screen reader: "Hindi homework due Thursday 7 January". */
  piece: string;
  /** The files handed in before; none when nothing was. */
  handedIn: readonly FormFile[];
  /** Read the homework again. */
  onDone: () => Promise<void>;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [files, setFiles] = useState<readonly FormFile[]>([]);
  const [busy, setBusy] = useState<"adding" | "sending" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [news, setNews] = useState<string | null>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const closed = useRef(false);
  const again = handedIn.length > 0;

  // The keyboard goes back to the button that opened the form once it closes.
  useEffect(() => {
    if (!open && closed.current) opener.current?.focus();
    closed.current = open;
  }, [open]);

  async function sendOne(file: File): Promise<{ ok: true; file: FormFile } | { ok: false; error: string }> {
    const chosen = familyFileTypeOf(file);
    if (chosen === null) return { ok: false, error: COPY.errors.type };
    const ready = await readyToHandIn(file, chosen);
    const problem = familyFileProblem(ready.type, ready.blob.size);
    if (problem) return { ok: false, error: COPY.errors[problem] };
    const link = await askHandInLink(studentId, homeworkId, { type: ready.type, size: ready.blob.size });
    if (!link.ok) return link;
    const sent = await sendFileBytes(link.value.url, ready.blob, ready.type);
    if (!sent.ok) return sent;
    const kept = await keepHandInFile(studentId, homeworkId, { fileId: link.value.fileId, type: ready.type, name: ready.name });
    return kept.ok ? { ok: true, file: kept.value } : kept;
  }

  async function add(chosen: File[]) {
    if (busy || chosen.length === 0) return;
    setError(null);
    if (files.length + chosen.length > HOMEWORK_FILES_MAX) return setError(COPY.errors.tooMany);
    setBusy("adding");
    for (const file of chosen) {
      let result: Awaited<ReturnType<typeof sendOne>>;
      try {
        result = await sendOne(file);
      } catch {
        result = { ok: false, error: UNREACHABLE };
      }
      if (result.ok) {
        const added = result.file;
        setFiles((all) => [...all, added]);
      } else setError(`${file.name}: ${result.error}`);
    }
    setBusy(null);
  }

  async function send() {
    if (busy) return;
    setError(null);
    if (files.length === 0) return setError(COPY.errors.none);
    setBusy("sending");
    const done = await handInHomework(studentId, homeworkId, files.map((f) => f.fileId));
    if (done.ok) {
      await onDone();
      setNews(COPY.done);
      setOpen(false);
    } else setError(done.error);
    setBusy(null);
  }

  return (
    <div className="mt-3">
      <p role="status" className="sr-only">
        {news}
      </p>
      {!open ? (
        <SecondaryButton
          ref={opener}
          type="button"
          aria-label={again ? COPY.changeAria(piece) : COPY.openAria(piece)}
          onClick={() => {
            setFiles(handedIn);
            setError(null);
            setNews(null);
            setOpen(true);
          }}
        >
          {again ? COPY.change : COPY.open}
        </SecondaryButton>
      ) : (
        <div role="group" aria-labelledby={`${id}-label`} aria-describedby={`${id}-hint`} className="rounded-md border border-border bg-surface p-4">
          <p id={`${id}-label`} className="text-[15px] font-medium text-text">
            {COPY.files}
          </p>
          <p id={`${id}-hint`} className="mt-1 text-[15px] leading-[1.5] text-muted">
            {COPY.hint}
          </p>
          {files.length > 0 ? (
            <ul className="mt-2 divide-y divide-border rounded-md border border-border bg-bg">
              {files.map((f) => (
                <li key={f.fileId} className="flex items-center gap-4 px-4 py-1">
                  <span className="min-w-0 flex-1 text-[16px] text-text [overflow-wrap:anywhere]">{f.name}</span>
                  {/* delete-confirm-allow: takes the file off the form; the teacher's copy changes only with Hand in. */}
                  <TextButton
                    type="button"
                    aria-label={COPY.removeAria(f.name)}
                    busy={busy !== null}
                    onClick={() => {
                      setError(null);
                      setFiles((all) => all.filter((x) => x.fileId !== f.fileId));
                    }}
                  >
                    {COPY.remove}
                  </TextButton>
                </li>
              ))}
            </ul>
          ) : null}
          {files.length < HOMEWORK_FILES_MAX ? (
            <label
              aria-disabled={busy !== null || undefined}
              className="mt-3 inline-flex min-h-[44px] cursor-pointer items-center rounded-md border border-edge bg-sheet px-4 text-[16px] font-medium text-text hover:bg-text/[0.04] focus-within:outline-2 focus-within:outline-primary focus-within:outline-offset-2 aria-disabled:cursor-default aria-disabled:opacity-70"
            >
              {busy === "adding" ? COPY.adding : COPY.add}
              <input
                type="file"
                multiple
                accept={FAMILY_FILE_ACCEPT}
                aria-label={COPY.addAria}
                disabled={busy !== null}
                autoFocus
                className="sr-only"
                onChange={(e) => {
                  const chosen = [...(e.target.files ?? [])];
                  e.target.value = "";
                  void add(chosen);
                }}
              />
            </label>
          ) : null}
          <div className="mt-4 flex flex-wrap items-center gap-4">
            <PrimaryButton type="button" busy={busy !== null} onClick={() => void send()}>
              {busy === "sending" ? COPY.sending : COPY.send}
            </PrimaryButton>
            <TextButton type="button" busy={busy !== null} onClick={() => setOpen(false)}>
              {COPY.cancel}
            </TextButton>
          </div>
          {error ? (
            <p role="alert" className="mt-3 text-[15px] leading-[1.5] text-primary-hover">
              {error}
            </p>
          ) : null}
        </div>
      )}
    </div>
  );
}
