"use client";

/**
 * PDFs or photos on a form a member of staff fills in for families: homework's
 * worksheets, and the files on a notice (the owner, 22 December 2026). Each is
 * sent as it is chosen, straight from the browser to the person's own upload
 * folder, then checked by Rahat's server (`link` and `keep`, the form's own
 * server actions; lib/documents/staff-files.ts). They reach families, and one
 * taken off here comes off, only when the form is saved or sent.
 *
 * Several chosen at once are sent one after another, so they keep the order
 * they were chosen in; each one refused says why and the rest still go.
 *
 * The keyboard keeps its place (app/[school]/admin/ui/buttons.tsx, KEEPING THE
 * KEYBOARD'S PLACE): Add is never disabled, it ignores presses while a file is
 * on its way, and when a row or Add itself goes the focus moves to the words
 * above the files.
 */

import { useId, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import { TextButton } from "@/app/[school]/admin/ui/buttons";
import { FormMessage } from "@/app/[school]/admin/ui/fields";
import { WORKSPACE_BUCKET } from "@/lib/documents/rules";
import { FAMILY_FILE_ACCEPT, familyFileProblem, familyFileTypeOf } from "@/lib/documents/signing/family-file-rules";
import { createClient } from "@/lib/supabase/client";

/** A file on the form: the upload, and its name. */
export type AddedFile = { fileId: string; name: string };

export type AddFilesWords = {
  label: string;
  /** Said beside the label where the form's other fields say it too. */
  optional?: string;
  hint: string;
  add: string;
  addAria: string;
  adding: string;
  remove: string;
  removeAria: (name: string) => string;
  /** Refusals said before anything is sent. */
  tooMany: string;
  type: string;
  size: string;
  empty: string;
  /** The file never arrived, or couldn't be checked. */
  failed: string;
};

type Answer<T> = Promise<({ ok: true } & T) | { ok: false; error: string }>;

export default function AddFiles({
  id: anchor,
  words,
  max,
  link,
  keep,
  files,
  onChange,
  adding,
  onAdding,
  readOnly,
  error: refused = null,
  children,
}: {
  /** For the form to move the keyboard here when the files are why it was refused. */
  id?: string;
  words: AddFilesWords;
  /** How many the form takes. */
  max: number;
  /** A one-time link for one file. */
  link: (input: { type: string; size: number }) => Answer<{ fileId: string; path: string; token: string }>;
  /** Checks and keeps the file that arrived. */
  keep: (input: { fileId: string; type: string; name: string }) => Answer<AddedFile>;
  files: AddedFile[];
  onChange: Dispatch<SetStateAction<AddedFile[]>>;
  /** While a file is on its way the form is neither saved nor sent, so none is left behind. */
  adding: boolean;
  onAdding: (adding: boolean) => void;
  readOnly: boolean;
  /** Why the form was refused, when the files are why. */
  error?: string | null;
  /** A line under the files that only this form needs. */
  children?: ReactNode;
}) {
  const id = useId();
  const heading = useRef<HTMLParagraphElement>(null);
  const box = useRef<HTMLInputElement>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const off = adding || readOnly;
  const full = files.length >= max;

  /** Sends one file and has it checked; what it is kept as, or why not. */
  async function send(file: File): Answer<{ file: AddedFile }> {
    const type = familyFileTypeOf(file);
    const problem = familyFileProblem(type, file.size);
    if (type === null || problem === "type") return { ok: false, error: words.type };
    if (problem) return { ok: false, error: file.size === 0 ? words.empty : words.size };
    try {
      const to = await link({ type, size: file.size });
      if (!to.ok) return to;
      // The type goes with the file itself, never in the options beside it, which are left unread for a file: a PDF
      // the browser gives no type, or another name for one, would be refused by the store every time.
      const typed = file.type === type ? file : new File([file], file.name, { type });
      const sent = await createClient().storage.from(WORKSPACE_BUCKET).uploadToSignedUrl(to.path, to.token, typed);
      if (sent.error) return { ok: false, error: words.failed };
      const kept = await keep({ fileId: to.fileId, type, name: file.name });
      return kept.ok ? { ok: true, file: { fileId: kept.fileId, name: kept.name } } : kept;
    } catch {
      return { ok: false, error: words.failed };
    }
  }

  async function add(chosen: File[]) {
    if (off || chosen.length === 0) return;
    setErrors([]);
    if (files.length + chosen.length > max) return setErrors([words.tooMany]);
    onAdding(true);
    let there = files.length;
    for (const file of chosen) {
      const result = await send(file);
      if (result.ok) {
        // The last one the form takes takes Add away with it; someone writing elsewhere by then is left there.
        if (++there >= max && document.activeElement === box.current) heading.current?.focus();
        onChange((all) => [...all, result.file]);
      } else setErrors((all) => [...all, `${file.name}: ${result.error}`]);
    }
    onAdding(false);
  }

  const wrong = errors.length > 0 ? errors : refused ? [refused] : [];
  return (
    <div id={anchor} tabIndex={anchor ? -1 : undefined} role="group" aria-labelledby={`${id}-label`} aria-describedby={`${id}-hint`} className="focus:outline-none">
      <p id={`${id}-label`} ref={heading} tabIndex={-1} className="rounded text-[15px] font-medium text-text focus:outline-none">
        {words.label}
        {words.optional ? <span className="ml-2 font-normal text-muted">{words.optional}</span> : null}
      </p>
      <p id={`${id}-hint`} className="mt-1 text-[15px] leading-[1.5] text-muted">
        {words.hint}
      </p>
      {files.length > 0 ? (
        <ul className="mt-2 divide-y divide-border rounded-md border border-border">
          {files.map((f) => (
            <li key={f.fileId} className="flex items-center gap-4 px-4 py-1">
              <span className="min-w-0 flex-1 break-words text-[16px] text-text">{f.name}</span>
              {/* delete-confirm-allow: takes the file off the form; nothing changes until it is saved or sent. */}
              <TextButton
                type="button"
                aria-label={words.removeAria(f.name)}
                busy={off}
                onClick={() => {
                  setErrors([]);
                  heading.current?.focus();
                  onChange((all) => all.filter((x) => x.fileId !== f.fileId));
                }}
              >
                {words.remove}
              </TextButton>
            </li>
          ))}
        </ul>
      ) : null}
      {full ? null : (
        <label
          aria-disabled={off || undefined}
          className="mt-3 inline-flex min-h-[44px] cursor-pointer items-center rounded-md border border-edge bg-sheet px-4 text-[16px] font-medium text-text hover:bg-text/[0.04] focus-within:outline-2 focus-within:outline-primary focus-within:outline-offset-2 aria-disabled:cursor-default aria-disabled:opacity-70"
        >
          {adding ? words.adding : words.add}
          <input
            ref={box}
            type="file"
            multiple
            accept={FAMILY_FILE_ACCEPT}
            aria-label={words.addAria}
            aria-disabled={off || undefined}
            onClick={(e) => {
              if (off) e.preventDefault();
            }}
            className="sr-only"
            onChange={(e) => {
              const chosen = [...(e.target.files ?? [])];
              e.target.value = "";
              void add(chosen);
            }}
          />
        </label>
      )}
      {children}
      <div className={wrong.length > 0 ? "mt-2" : undefined}>
        {wrong.length > 0 ? wrong.map((line, i) => <FormMessage key={i} error={line} />) : <FormMessage />}
      </div>
    </div>
  );
}
