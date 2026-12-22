/**
 * Words a teacher typed in a remark box and has not saved yet. Change and New
 * remark, and the subjects at the top, each open a fresh box, so without this
 * Mrs Sharma's four unsaved lines about Aarav's English were gone the moment
 * she pressed Change on her remark of 10 December (review of #1614,
 * 22 December 2026). Now they wait under the box they belong to and are back
 * in it when she returns to it; a save or a delete of that remark clears them,
 * and a save or a delete elsewhere takes her to the box where words still
 * wait, not away from them (RemarkWriter.tsx).
 *
 * They are kept only in the page's memory, never in the browser's storage, so
 * reloading the page or signing out lets them go, and nothing about a child
 * stays on a shared school computer. The key names the teacher too, so a
 * colleague signed in later in the same tab never gets them. On the server
 * (the first drawing of a page) there are never any: the memory there is
 * shared by every school's requests.
 */

export type DraftBox = {
  /** The teacher writing. */
  staffId: string;
  studentId: string;
  /** null for a remark about the child as a whole. */
  subjectId: string | null;
  /** The remark open with Change; null for a new one. */
  remarkId: string | null;
};

export type Drafts = Map<string, { box: DraftBox; words: string }>;

export function draftKey(box: DraftBox): string {
  return [box.staffId, box.studentId, box.subjectId ?? "whole", box.remarkId ?? "new"].join(":");
}

const PAGE_MEMORY: Drafts = new Map();

/** The page's own memory, shared by every remark box it opens; none on the server. */
export function remarkDrafts(): Drafts | null {
  return typeof window === "undefined" ? null : PAGE_MEMORY;
}

/** The unsaved words for this box, or null when there are none or they are only what is saved. */
export function readDraft(drafts: Drafts | null, box: DraftBox, saved: string): string | null {
  const words = drafts?.get(draftKey(box))?.words;
  return words === undefined || words === saved ? null : words;
}

/**
 * Keeps the box's words while they differ from what is saved. Words that match
 * the saved ones again, or a box left blank, are forgotten: a blank box only
 * ever goes back to what is saved.
 */
export function keepDraft(drafts: Drafts | null, box: DraftBox, words: string, saved: string): void {
  if (!drafts) return;
  const key = draftKey(box);
  if (words === saved || words.trim() === "") drafts.delete(key);
  else drafts.set(key, { box, words });
}

/** After a save or a delete of this box's remark: those words are no longer waiting. */
export function dropDraft(drafts: Drafts | null, box: DraftBox): void {
  drafts?.delete(draftKey(box));
}

/** Whether a box holds words this teacher has not saved (the marks beside Change and New remark). */
export function hasDraft(drafts: Drafts | null, box: DraftBox): boolean {
  return drafts?.has(draftKey(box)) ?? false;
}

/**
 * A box about the same child where this teacher's unsaved words still wait,
 * other than the one just saved or deleted: the one she left first, so she
 * meets them in the order she left them. Null when none wait.
 */
export function waitingBox(drafts: Drafts | null, from: DraftBox): DraftBox | null {
  if (!drafts) return null;
  const here = draftKey(from);
  for (const [key, { box }] of drafts) {
    if (key !== here && box.staffId === from.staffId && box.studentId === from.studentId) return box;
  }
  return null;
}

/** The address of a box on the child's remark page, keeping where Save leads back to. */
export function boxHref(slug: string, box: DraftBox, back: string): string {
  return `/${slug}/remarks/children/${box.studentId}?subject=${box.subjectId ?? "whole"}${box.remarkId ? `&remark=${box.remarkId}` : ""}&back=${encodeURIComponent(back)}`;
}
