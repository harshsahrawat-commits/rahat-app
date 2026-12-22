"use client";

/**
 * The worksheets and photos on the homework form (the owner, 22 December
 * 2026): up to five PDFs or photos, each sent as it is chosen, straight from
 * the browser to the teacher's own upload folder, then checked by Rahat's
 * server (homeworkFileLink(), keepHomeworkFile()). They go on the homework,
 * and one taken off here comes off it, only when the form is saved.
 *
 * Several chosen at once are sent one after another, so they keep the order
 * they were chosen in; one that is refused says why and the rest still go.
 */

import { useId, useState, type Dispatch, type SetStateAction } from "react";
import { homeworkFileLink, keepHomeworkFile } from "@/app/actions/homework";
import { TextButton } from "@/app/[school]/admin/ui/buttons";
import { FormMessage } from "@/app/[school]/admin/ui/fields";
import { WORKSPACE_BUCKET } from "@/lib/documents/rules";
import { FAMILY_FILE_ACCEPT, familyFileProblem, familyFileTypeOf } from "@/lib/documents/signing/family-file-rules";
import { HOMEWORK_FILES_MAX } from "@/lib/homework/rules";
import { createClient } from "@/lib/supabase/client";
import { HOMEWORK_COPY } from "./copy";

const COPY = HOMEWORK_COPY.form;
const words = HOMEWORK_COPY.refusals;

/** A worksheet on the form: the upload, and its name. */
export type FormFile = { fileId: string; name: string };

/** Sends one file and has it checked; what it is kept as, or why not. */
async function send(slug: string, file: File): Promise<{ ok: true; file: FormFile } | { ok: false; error: string }> {
  const type = familyFileTypeOf(file);
  const problem = familyFileProblem(type, file.size);
  if (type === null || problem) return { ok: false, error: problem === "size" ? words.fileSize : words.fileType };
  try {
    const link = await homeworkFileLink(slug, { type, size: file.size });
    if (!link.ok) return link;
    const sent = await createClient().storage.from(WORKSPACE_BUCKET).uploadToSignedUrl(link.path, link.token, file, { contentType: type });
    if (sent.error) return { ok: false, error: words.fileFailed };
    const kept = await keepHomeworkFile(slug, { fileId: link.fileId, type, name: file.name });
    return kept.ok ? { ok: true, file: { fileId: kept.fileId, name: kept.name } } : kept;
  } catch {
    return { ok: false, error: words.fileFailed };
  }
}

export default function HomeworkFiles({
  slug,
  files,
  onChange,
  adding,
  onAdding,
  saved,
  readOnly,
}: {
  slug: string;
  files: FormFile[];
  onChange: Dispatch<SetStateAction<FormFile[]>>;
  /** While a file is on its way the form is not saved, so none is left behind. */
  adding: boolean;
  onAdding: (adding: boolean) => void;
  /** The uploads families see now. */
  saved: readonly string[];
  readOnly: boolean;
}) {
  const id = useId();
  const [error, setError] = useState<string | null>(null);
  const off = adding || readOnly;
  const full = files.length >= HOMEWORK_FILES_MAX;

  async function add(chosen: File[]) {
    if (off || chosen.length === 0) return;
    setError(null);
    if (files.length + chosen.length > HOMEWORK_FILES_MAX) return setError(words.tooManyFiles);
    onAdding(true);
    for (const file of chosen) {
      const result = await send(slug, file);
      if (result.ok) onChange((all) => [...all, result.file]);
      else setError(`${file.name}: ${result.error}`);
    }
    onAdding(false);
  }

  return (
    <div role="group" aria-labelledby={`${id}-label`} aria-describedby={`${id}-hint`}>
      <p id={`${id}-label`} className="text-[15px] font-medium text-text">
        {COPY.files}
      </p>
      <p id={`${id}-hint`} className="mt-1 text-[15px] leading-[1.5] text-muted">
        {COPY.filesHint}
      </p>
      {files.length > 0 ? (
        <ul className="mt-2 divide-y divide-border rounded-md border border-border">
          {files.map((f) => (
            <li key={f.fileId} className="flex items-center gap-4 px-4 py-1">
              <span className="min-w-0 flex-1 break-words text-[16px] text-text">{f.name}</span>
              {/* delete-confirm-allow: takes the file off the form; nothing changes until Save. */}
              <TextButton
                type="button"
                aria-label={COPY.removeFileAria(f.name)}
                busy={off}
                onClick={() => {
                  setError(null);
                  onChange((all) => all.filter((x) => x.fileId !== f.fileId));
                }}
              >
                {COPY.removeFile}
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
          {adding ? COPY.addingFile : COPY.addFile}
          <input
            type="file"
            multiple
            accept={FAMILY_FILE_ACCEPT}
            aria-label={COPY.addFileAria}
            disabled={off}
            className="sr-only"
            onChange={(e) => {
              const chosen = [...(e.target.files ?? [])];
              e.target.value = "";
              void add(chosen);
            }}
          />
        </label>
      )}
      {saved.some((s) => !files.some((f) => f.fileId === s)) ? <p className="mt-2 text-[15px] text-muted">{COPY.removedFile}</p> : null}
      <div className={error ? "mt-2" : undefined}>
        <FormMessage error={error} />
      </div>
    </div>
  );
}
