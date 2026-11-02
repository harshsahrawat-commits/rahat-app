"use client";

/**
 * The saving line on the document page (the documents' core brief, pull
 * request 3): while the person edits under their lock, changes are saved as
 * they type and the lock is renewed (lib/documents/saving.ts), through the
 * Workspace's actions. Leaving the page saves what is left and lets go of
 * the lock; hiding the tab saves at once; closing it with unsaved changes
 * asks first.
 *
 * The page turns it on (`active`) only after its own lock succeeded.
 */

import { useEffect, useRef, useState } from "react";
import { lockWorkspaceDocument, saveWorkspaceDocument, unlockWorkspaceDocument } from "@/app/actions/documents";
import { DocumentSaver, type SavingState } from "@/lib/documents/saving";

type Options = {
  slug: string;
  documentId: string;
  /** The version on screen and when it was saved, read when saving turns on. */
  versionNo: number;
  savedAt: string | null;
  /** True while the person holds the lock and edits. */
  active: boolean;
  /** The editor's body as it stands (EditorHandle.getBody). */
  body: () => unknown;
};

export function useDocumentSaving({ slug, documentId, versionNo, savedAt, active, body }: Options) {
  const [state, setState] = useState<SavingState>({ kind: "saved", at: savedAt ? new Date(savedAt) : null });
  const saver = useRef<DocumentSaver | null>(null);
  // The latest values, so the line is made once per turn of editing.
  const latest = useRef({ body, versionNo, savedAt });
  latest.current = { body, versionNo, savedAt };

  useEffect(() => {
    if (!active) return;
    const start = latest.current;
    const line = new DocumentSaver(
      {
        body: () => latest.current.body(),
        save: ({ seenVersion, body: next, name }) => saveWorkspaceDocument(slug, { documentId, seenVersion, body: next, name }),
        lock: () => lockWorkspaceDocument(slug, { documentId }),
        unlock: () => unlockWorkspaceDocument(slug, { documentId }),
        onState: setState,
      },
      { versionNo: start.versionNo, savedAt: start.savedAt ? new Date(start.savedAt) : null },
    );
    saver.current = line;
    void line.renewLock();
    line.keepLock();

    const onHide = () => {
      if (document.visibilityState === "hidden") void line.saveNow();
    };
    const onClose = (event: BeforeUnloadEvent) => {
      if (line.hasUnsaved) event.preventDefault();
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("beforeunload", onClose);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("beforeunload", onClose);
      saver.current = null;
      void line.leave();
    };
  }, [active, slug, documentId]);

  return {
    state,
    /** Hand this to the editor's onChange. */
    changed: () => saver.current?.changed(),
    /** "Save now", or a named version. Answers whether it is saved. */
    saveNow: (name: string | null = null) => saver.current?.saveNow(name) ?? Promise.resolve(false),
    /** The version the next save builds on, for "Save as a copy" and the versions list. */
    seenVersion: () => saver.current?.seenVersion ?? versionNo,
  };
}
