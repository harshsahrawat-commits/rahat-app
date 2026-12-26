"use client";

/**
 * The saving line on the document page (the documents' core brief, pull
 * request 3): while the person edits under their lock, changes are saved as
 * they type and the lock is renewed (lib/documents/saving.ts), through the
 * document's own address (lib/documents/leaving-send.ts), so that a save
 * sent while leaving arrives. Leaving the page saves what is left and lets go of
 * the lock; hiding the tab saves at once; closing it with unsaved changes
 * asks first.
 *
 * The page turns it on (`active`) only after its own lock succeeded, and
 * off when the person is done editing or saving stopped; each turn on starts
 * from the version the page passes then.
 */

import { useEffect, useRef, useState } from "react";
import type { lockWorkspaceDocument, saveWorkspaceDocument, unlockWorkspaceDocument } from "@/app/actions/documents";
import { sendFromEditor } from "@/lib/documents/leaving-send";
import { DocumentSaver, type SavingState } from "@/lib/documents/saving";

// Each document's last leaving (its last save and letting go of the lock), by its id. Kept outside the page,
// so that coming back at once waits for it, rather than opening the words from before it.
const leavings = new Map<string, Promise<void>>();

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
  /** Told after each save, the last one of a turn included: the version now on screen. */
  onSaved?: (versionNo: number, at: Date) => void;
};

export function useDocumentSaving({ slug, documentId, versionNo, savedAt, active, body, onSaved }: Options) {
  const [state, setState] = useState<SavingState>({ kind: "saved", at: savedAt ? new Date(savedAt) : null });
  const saver = useRef<DocumentSaver | null>(null);
  // The latest values, so the line is made once per turn of editing.
  const latest = useRef({ body, versionNo, savedAt, onSaved });
  latest.current = { body, versionNo, savedAt, onSaved };

  useEffect(() => {
    if (!active) return;
    const start = latest.current;
    const url = `/api/documents/${documentId}/editing`;
    const send = <T extends (...args: never[]) => Promise<{ ok: boolean }>>(op: string, rest: object = {}) =>
      sendFromEditor<Awaited<ReturnType<T>>>(url, { school: slug, op, ...rest });
    // The words as they stood when this turn ended, read at once: the last save may run after the editor is gone.
    let last: { body: unknown } | null = null;
    const line = new DocumentSaver(
      {
        body: () => (last ? last.body : latest.current.body()),
        save: (input) => send<typeof saveWorkspaceDocument>("save", input),
        lock: () => send<typeof lockWorkspaceDocument>("lock"),
        unlock: () => send<typeof unlockWorkspaceDocument>("unlock"),
        onState: (next) => {
          if (next.kind === "saved" && next.at) latest.current.onSaved?.(line.seenVersion, next.at);
          setState(next);
        },
      },
      { versionNo: start.versionNo, savedAt: start.savedAt ? new Date(start.savedAt) : null },
    );
    saver.current = line;
    // A new turn starts saved, whatever the last one ended with.
    setState(line.state);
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
      // Leaving through a link or the side menu saves what is left, as Done editing does. The words are read even
      // when a save is on its way: should that one fail, they are sent again after the editor is gone.
      last = { body: latest.current.body() };
      leavings.set(documentId, line.leave());
    };
  }, [active, slug, documentId]);

  return {
    state,
    /** Hand this to the editor's onChange. */
    changed: () => saver.current?.changed(),
    /** "Save now", or a named version. Answers whether it is saved. */
    saveNow: (name: string | null = null) => saver.current?.saveNow(name) ?? Promise.resolve(false),
    /** Rahat saved the next version (lib/documents/rahat-writes.ts): the next save builds on it. False when this turn moved on. */
    // Its "saved" state tells onSaved the new version, as a save of the person's does.
    adopt: (from: number, to: number, at: Date) => saver.current?.adopt(from, to, at) ?? false,
    /** The version the next save builds on, for "Save as a copy" and the versions list. */
    seenVersion: () => saver.current?.seenVersion ?? versionNo,
    /** Settles once the last turn of editing has saved what was left and let go of the lock. */
    settled: () => leavings.get(documentId) ?? Promise.resolve(),
    /**
     * Ends this turn of editing now: saves what is left and lets go of the
     * lock, settling once both are done. The page turns `active` off as well;
     * that answers the same leaving.
     */
    finish: () => {
      const line = saver.current;
      if (line) leavings.set(documentId, line.leave());
      return leavings.get(documentId) ?? Promise.resolve();
    },
  };
}
