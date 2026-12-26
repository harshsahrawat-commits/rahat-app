"use client";

/**
 * Uploading files into the Workspace (the documents' core, pull request 6;
 * docs/documents-plan.md, decision 21): up to ten files at a time, each up to
 * 25 MB, of the kinds Rahat takes. Each file goes from the browser straight
 * to the private bucket with a one-time link (so 25 MB never passes through
 * Rahat's server), and is then recorded: Rahat's server fingerprints the
 * stored bytes and puts the file in the person's My documents
 * (app/actions/documents.ts). A file that fails is named with the reason;
 * the others are kept. The Upload button and dropping files on the list
 * both come here.
 */

import { useState } from "react";
import { recordWorkspaceUploads, workspaceUploadLinks } from "@/app/actions/documents";
import { createClient } from "@/lib/supabase/client";
import { WORKSPACE_BUCKET, fileAs, uploadProblem, uploadTypeOf, type UploadType } from "@/lib/documents/rules";
import { DOCUMENTS_WORDS, FILE_WORDS } from "@/lib/documents/words";

export type UploadState = {
  busy: boolean;
  /** "Uploading 2 of 5…" while it runs. */
  progress: string | null;
  /** What was uploaded, once done. */
  done: string | null;
  /** What went wrong: the whole upload, or one line per file that failed. */
  problems: string[];
};

const IDLE: UploadState = { busy: false, progress: null, done: null, problems: [] };

export function useUploads(school: string) {
  const [state, setState] = useState<UploadState>(IDLE);

  async function upload(chosen: File[]) {
    if (state.busy) return;
    const files = chosen.map((file) => ({ file, type: uploadTypeOf(file) }));
    const problem = uploadProblem(files.map((f) => ({ type: f.type ?? "", size: f.file.size })));
    if (problem) {
      setState({ ...IDLE, problems: [DOCUMENTS_WORDS.upload[problem]] });
      return;
    }
    const typed = files as { file: File; type: UploadType }[];
    setState({ ...IDLE, busy: true, progress: FILE_WORDS.uploading(0, typed.length) });

    const start = await workspaceUploadLinks(school, { files: typed.map((f) => ({ type: f.type, size: f.file.size })) });
    if (!start.ok) {
      setState({ ...IDLE, problems: [start.error] });
      return;
    }
    const storage = createClient().storage.from(WORKSPACE_BUCKET);
    const arrived: { fileId: string; type: UploadType; name: string }[] = [];
    const problems: string[] = [];
    for (const [i, link] of start.value.entries()) {
      const { file: chosen, type } = typed[i]!;
      const file = fileAs(chosen, type);
      try {
        const { error } = await storage.uploadToSignedUrl(link.path, link.token, file, { contentType: type });
        if (error) throw error;
        arrived.push({ fileId: link.fileId, type, name: file.name });
      } catch {
        problems.push(FILE_WORDS.failedFile(file.name, DOCUMENTS_WORDS.uploadArrived));
      }
      setState((s) => ({ ...s, progress: FILE_WORDS.uploading(i + 1, typed.length) }));
    }

    if (arrived.length === 0) {
      setState({ ...IDLE, problems });
      return;
    }
    const recorded = await recordWorkspaceUploads(school, { files: arrived });
    if (!recorded.ok) {
      setState({ ...IDLE, problems: [...problems, recorded.error] });
      return;
    }
    const names = new Map(arrived.map((a) => [a.fileId, a.name]));
    for (const f of recorded.value.failed) problems.push(FILE_WORDS.failedFile(names.get(f.fileId) ?? "", f.error));
    setState({ ...IDLE, done: recorded.value.added.length > 0 ? FILE_WORDS.uploaded(recorded.value.added.length) : null, problems });
  }

  return { state, upload, clear: () => setState(IDLE) };
}
