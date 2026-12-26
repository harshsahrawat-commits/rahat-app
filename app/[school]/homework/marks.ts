/**
 * The "Not done" marks tapped in this tab (HomeworkChildren.tsx), kept outside
 * the list that shows them for as long as the tab keeps Rahat loaded. A tap
 * may still be on its way when the teacher opens another page and comes back,
 * and the browser's Back brings a page back as it was first drawn
 * (lib/attendance/register.ts, firstSeenAt()). Kept here, a page opened again
 * goes on with the same taps, shows the marks they left, and says why one
 * could not be kept, also when that came while she was away.
 *
 * What Rahat said last stands: each mark knows when Rahat held it, by Rahat's
 * own clock, so a page drawn before that never takes it off the screen, and
 * one drawn after it shows what a colleague changed since.
 *
 * Only a tap writes here, so the server, which many people share, holds none.
 */

import { sendFromEditor } from "@/lib/documents/leaving-send";
import { HOMEWORK_COPY } from "./copy";
import type { HomeworkChild } from "./read";
import { readAgain } from "./read-again";

type Mark = {
  /** How the box stands: as the last tap left it. */
  notDone: boolean;
  /** What Rahat holds; null while an answer that never came leaves it unknown. */
  kept: boolean | null;
  /** Rahat's moment of that. */
  at: number;
  onItsWay: boolean;
  /** Why the last tap could not be kept, for beside the child. */
  reason: string | null;
};
type Marks = { byChild: ReadonlyMap<string, Mark>; /** Whether every tap was kept, once none is on its way. */ saved: boolean };
type Piece = {
  marks: Marks;
  /** The children whose last tap could not be kept, since the list was last at rest or left the screen. */
  refused: Set<string>;
  someKept: boolean;
  /** Saves that wait until no tap is on its way. */
  waiting: ((allKept: boolean) => void)[];
};

/** How long to wait before a tap nobody answered is sent again, each time it is. */
const AGAIN_AFTER_MS = [1_000, 3_000];

export const NO_MARKS: Marks = { byChild: new Map(), saved: false };
const pieces = new Map<string, Piece>();
const lists = new Set<() => void>();

/** For the lists on the screen: called after every change here. */
export function onMarks(drawAgain: () => void): () => void {
  lists.add(drawAgain);
  return () => void lists.delete(drawAgain);
}

export const marksOf = (homeworkId: string): Marks => pieces.get(homeworkId)?.marks ?? NO_MARKS;

export const isSaving = (marks: Marks): boolean => [...marks.byChild.values()].some((m) => m.onItsWay);

function change(piece: Piece, marks: Partial<Marks>) {
  piece.marks = { ...piece.marks, ...marks };
  lists.forEach((drawAgain) => drawAgain());
}

/** A child's mark on a page drawn at a moment: the page's own, or the one here when Rahat said that later or it is on its way. */
export function markShown(marks: Marks, child: HomeworkChild, drawnAt: number): Mark {
  const asDrawn = { notDone: child.notDone, kept: child.notDone, at: drawnAt, onItsWay: false };
  const mark = marks.byChild.get(child.id);
  if (!mark) return { ...asDrawn, reason: null };
  if (mark.onItsWay || drawnAt <= mark.at) return mark;
  // The reason goes when the page shows that the tap was kept after all.
  return { ...asDrawn, reason: mark.notDone === child.notDone ? mark.reason : null };
}

/** Whether Rahat came to hold every mark now on its way, answered once none is; at once, and true, when none is. */
export async function marksKept(homeworkId: string): Promise<boolean> {
  const piece = pieces.get(homeworkId);
  if (!piece || !isSaving(piece.marks)) return true;
  return new Promise((answer) => piece.waiting.push(answer));
}

/**
 * The list left the screen: what it said was read. The refusals go with their
 * reasons, so only one she can still read stops a Save. A tap still on its way
 * goes on, and says its own when the page is opened again.
 */
export function leaveMarks(homeworkId: string) {
  const piece = pieces.get(homeworkId);
  if (!piece) return;
  piece.refused.clear();
  change(piece, { byChild: new Map([...piece.marks.byChild].map(([id, mark]) => [id, { ...mark, reason: null }])), saved: false });
}

/** One tap beside a child: turns the box at once, and sends the mark until Rahat holds what the last tap left, or it can't. */
export async function tapNotDone(
  of: { slug: string; homeworkId: string; child: HomeworkChild; drawnAt: number },
  readPages: () => void,
): Promise<void> {
  const { homeworkId, child } = of;
  const piece = pieces.get(homeworkId) ?? { marks: NO_MARKS, refused: new Set(), someKept: false, waiting: [] };
  pieces.set(homeworkId, piece);
  if (!isSaving(piece.marks)) {
    piece.refused.clear();
    piece.someKept = false;
  }
  piece.refused.delete(child.id);
  const before = markShown(piece.marks, child, of.drawnAt);
  put(piece, child.id, { ...before, notDone: !before.notDone, onItsWay: true, reason: null }, false);
  // The sending under way sees this tap once it is answered.
  if (before.onItsWay) return;
  await keep(piece, of);
  const others = [...piece.marks.byChild].some(([id, mark]) => id !== child.id && mark.onItsWay);
  const allKept = piece.refused.size === 0;
  put(piece, child.id, { ...piece.marks.byChild.get(child.id)!, onItsWay: false }, !others && allKept);
  if (others) return;
  piece.waiting.splice(0).forEach((answer) => answer(allKept));
  // A child's page opened before this one would come back without the mark too: every page is read again. With nothing kept there is nothing to read.
  if (piece.someKept) readAgain(readPages);
}

function put(piece: Piece, id: string, mark: Mark, saved = piece.marks.saved) {
  change(piece, { byChild: new Map(piece.marks.byChild).set(id, mark), saved });
}

async function keep(piece: Piece, { slug, homeworkId, child: { id } }: { slug: string; homeworkId: string; child: HomeworkChild }) {
  const now = () => piece.marks.byChild.get(id)!;
  let lost = 0;
  while (now().kept !== now().notDone) {
    const { notDone } = now();
    const result = await send(homeworkId, { school: slug, studentId: id, notDone });
    if (result?.ok) {
      put(piece, id, { ...now(), kept: notDone, at: result.at });
      piece.someKept = true;
      continue;
    }
    if (result === null) {
      put(piece, id, { ...now(), kept: null });
      const pause = AGAIN_AFTER_MS[lost++];
      if (pause !== undefined) {
        await new Promise((done) => setTimeout(done, pause));
        continue;
      }
    }
    // Tapped again meanwhile: what this tap came to no longer matters.
    if (now().notDone !== notDone) continue;
    piece.refused.add(id);
    // The request itself failed: said beside the child, never as the app's error page (#1016).
    put(piece, id, { ...now(), notDone: !notDone, reason: result?.error ?? HOMEWORK_COPY.refusals.tryAgain });
    return;
  }
}

/** Rahat's answer to one tap, or null when none came. */
async function send(homeworkId: string, tap: { school: string; studentId: string; notDone: boolean }) {
  try {
    return await sendFromEditor<{ ok: true; at: number } | { ok: false; error: string }>(`/api/homework/${homeworkId}/not-done`, tap);
  } catch {
    return null;
  }
}
