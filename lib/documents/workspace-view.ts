/**
 * What the Workspace's list shows on each row (the owner's answer 1a, 2
 * November 2026: one list with three tabs), kept out of the components so a
 * test can read it: which tab the address asks for, the "last changed" and
 * "shared with" words, and the search by name.
 */

import type { Workspace, WorkspaceItem } from "./reads";
import type { UploadType } from "./rules";
import { WORKSPACE_WORDS as w, whenInWords } from "./words";

export type WorkspaceTab = "mine" | "shared" | "deleted";

export const WORKSPACE_TABS: readonly WorkspaceTab[] = ["mine", "shared", "deleted"];

/** The tab in the address (?tab=shared), My documents by default. */
export function workspaceTab(raw: string | string[] | undefined): WorkspaceTab {
  const v = Array.isArray(raw) ? raw[0] : raw;
  return v === "shared" || v === "deleted" ? v : "mine";
}

export function tabHref(school: string, tab: WorkspaceTab): string {
  return tab === "mine" ? `/${school}/workspace` : `/${school}/workspace?tab=${tab}`;
}

/** One row as the list shows it. */
export type WorkspaceRow = {
  id: string;
  title: string;
  isUpload: boolean;
  /** A Rahat sheet (migration 20261110090000). */
  isSheet: boolean;
  /** A Rahat presentation (migration 20261112200000). */
  isSlides: boolean;
  /** An upload's kind in words ("Excel file", "PDF"), "Sheet" for a Rahat sheet, "Presentation" for a Rahat presentation, or null for a Rahat document. */
  fileKind: string | null;
  isTemplate: boolean;
  /** "Meena is editing", or null. */
  editing: string | null;
  /** The middle column: when it last changed (and by whom), or when it was deleted. */
  when: string;
  /** The third column: who it is shared with (mine), or whose it is (shared and deleted). */
  people: string;
  peopleMuted: boolean;
  canShare: boolean;
  canDelete: boolean;
  canRestore: boolean;
};

const lower = (name: string) => (name === "You" ? "you" : name);

/** "Today, 10:42 am, by you": when something was saved, and by whom. */
export function savedByWords(at: string, name: string, now: Date = new Date()): string {
  return `${whenInWords(at, now)}, by ${lower(name)}`;
}

/** Every kind of file the Workspace takes (UPLOAD_TYPES), in words. */
const KINDS: Record<string, string> = {
  "application/pdf": "PDF",
  "image/jpeg": "Picture",
  "image/png": "Picture",
  "image/webp": "Picture",
  "application/msword": "Word file",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "Word file",
  "application/vnd.ms-excel": "Excel file",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "Excel file",
  "application/vnd.ms-powerpoint": "PowerPoint file",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "PowerPoint file",
  "text/plain": "Text file",
  "text/csv": "CSV file",
} satisfies Record<UploadType, string>;

/** An uploaded file's kind in words ("Excel file", "PDF"); "File" for one the Workspace does not name. */
export function fileKindWords(contentType: string): string {
  return KINDS[contentType] ?? "File";
}

/** "PDF, 240 KB": an uploaded file's kind and size. */
export function fileWords(contentType: string, sizeBytes: number): string {
  const kind = fileKindWords(contentType);
  const size =
    sizeBytes >= 1_048_576 ? `${(sizeBytes / 1_048_576).toFixed(1).replace(/\.0$/, "")} MB` : `${Math.max(1, Math.round(sizeBytes / 1024))} KB`;
  return `${kind}, ${size}`;
}

export function editingWords(name: string | null): string | null {
  if (!name) return null;
  return name === "You" ? "You are editing" : `${name} is editing`;
}

export function rowFor(item: WorkspaceItem, tab: WorkspaceTab, now: Date = new Date()): WorkspaceRow {
  const changed = item.savedAt && item.savedByName ? savedByWords(item.savedAt, item.savedByName, now) : whenInWords(item.updatedAt, now);
  let people = "";
  let peopleMuted = false;
  if (tab === "mine") {
    people = item.sharedWith.length > 0 ? item.sharedWith.map((s) => `${s.name}, ${w.access[s.access].toLowerCase()}`).join("; ") : w.notShared;
    peopleMuted = item.sharedWith.length === 0;
  } else if (tab === "shared") {
    people = `${item.ownerName}; you ${w.access[item.access === "edit" ? "edit" : "view"].toLowerCase()}`;
  } else {
    people = item.ownerName;
  }
  return {
    id: item.id,
    title: item.title,
    isUpload: item.kind === "upload",
    isSheet: item.kind === "sheet",
    isSlides: item.kind === "slides",
    fileKind:
      item.kind === "upload"
        ? ((item.fileType ? KINDS[item.fileType] : undefined) ?? w.upload)
        : item.kind === "sheet"
          ? w.sheet
          : item.kind === "slides"
            ? w.presentation
            : null,
    isTemplate: item.isTemplate,
    editing: tab === "deleted" ? null : editingWords(item.editingBy),
    when: tab === "deleted" && item.deletedAt ? whenInWords(item.deletedAt, now) : changed,
    people,
    peopleMuted,
    canShare: tab === "mine",
    canDelete: tab === "mine",
    canRestore: tab === "deleted" && item.access === "own",
  };
}

export function rowsFor(workspace: Workspace, tab: WorkspaceTab, now: Date = new Date()): WorkspaceRow[] {
  return workspace[tab].map((item) => rowFor(item, tab, now));
}

/** The rows whose name holds every word typed, in any order and case. */
export function findRows(rows: WorkspaceRow[], typed: string): WorkspaceRow[] {
  const words = typed.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return rows;
  return rows.filter((r) => words.every((word) => r.title.toLowerCase().includes(word)));
}
