"use client";

/**
 * The worksheets and photos on the homework form (the owner, 22 December
 * 2026): up to five PDFs or photos (components/documents/AddFiles.tsx). They
 * go on the homework, and one taken off here comes off it, only when the form
 * is saved; until then the form says that families still see it.
 */

import type { Dispatch, SetStateAction } from "react";
import { homeworkFileLink, keepHomeworkFile } from "@/app/actions/homework";
import AddFiles, { type AddedFile, type AddFilesWords } from "@/components/documents/AddFiles";
import { HOMEWORK_FILES_MAX } from "@/lib/homework/rules";
import { HOMEWORK_COPY } from "./copy";

const COPY = HOMEWORK_COPY.form;
const refusals = HOMEWORK_COPY.refusals;
const words: AddFilesWords = {
  label: COPY.files,
  hint: COPY.filesHint,
  add: COPY.addFile,
  addAria: COPY.addFileAria,
  adding: COPY.addingFile,
  remove: COPY.removeFile,
  removeAria: COPY.removeFileAria,
  tooMany: refusals.tooManyFiles,
  type: refusals.fileType,
  size: refusals.fileSize,
  empty: refusals.fileEmpty,
  failed: refusals.fileFailed,
};

export default function HomeworkFiles({
  slug,
  saved,
  files,
  ...form
}: {
  slug: string;
  files: AddedFile[];
  onChange: Dispatch<SetStateAction<AddedFile[]>>;
  adding: boolean;
  onAdding: (adding: boolean) => void;
  /** The uploads families see now. */
  saved: readonly string[];
  readOnly: boolean;
}) {
  return (
    <AddFiles
      {...form}
      words={words}
      max={HOMEWORK_FILES_MAX}
      link={(input) => homeworkFileLink(slug, input)}
      keep={(input) => keepHomeworkFile(slug, input)}
      files={files}
    >
      {saved.some((s) => !files.some((f) => f.fileId === s)) ? <p className="mt-2 text-[15px] text-muted">{COPY.removedFile}</p> : null}
    </AddFiles>
  );
}
