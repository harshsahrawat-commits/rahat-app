/**
 * The editor's half of Rahat changing the document the person is editing
 * (lib/documents/rahat-writes.ts holds the page's): its words held still
 * while Rahat answers, and Rahat's new version taken in as one step.
 *
 * Held, the editor refuses every change to its words but Rahat's own, so
 * nothing typed, pasted or pressed in the toolbar while Rahat writes can be
 * saved over Rahat's version or lost under it. It is held for the few
 * seconds of an answer, on the page the question was asked on.
 *
 * Rahat's version comes in as one transaction marked RAHAT_CHANGE: only the
 * blocks that differ are replaced (changedSpan), so the cursor stays where
 * the person left it when it is elsewhere, Ctrl+Z takes the whole change
 * back in one step, and the page does not count it as the person's typing,
 * since it is saved already (components/documents/editor/RahatEditor.tsx).
 */

import { Extension } from "@tiptap/core";
import { Fragment, type Node as PmNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, type EditorState, type Transaction } from "@tiptap/pm/state";

/** The meta a transaction of Rahat's carries: let through while held, and not the person's typing. */
export const RAHAT_CHANGE = "rahatChange";

export const holdKey = new PluginKey<boolean>("rahatHold");

/**
 * The run of blocks that differ between two lists, from the first that
 * differs to the last: [start, endA) of the old list becomes [start, endB)
 * of the new one. Null when they are the same.
 */
export function changedSpan<T>(a: readonly T[], b: readonly T[], same: (x: T, y: T) => boolean): { start: number; endA: number; endB: number } | null {
  let start = 0;
  while (start < a.length && start < b.length && same(a[start]!, b[start]!)) start++;
  if (start === a.length && start === b.length) return null;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && same(a[endA - 1]!, b[endB - 1]!)) {
    endA--;
    endB--;
  }
  return { start, endA, endB };
}

/** The transaction that turns the editor's document into `next`, replacing only the blocks that differ; null when nothing differs. */
export function takeTransaction(state: EditorState, next: PmNode): Transaction | null {
  const a: PmNode[] = [];
  const b: PmNode[] = [];
  state.doc.forEach((n) => a.push(n));
  next.forEach((n) => b.push(n));
  const span = changedSpan(a, b, (x, y) => x.eq(y));
  if (!span) return null;
  let from = 0;
  for (let i = 0; i < span.start; i++) from += a[i]!.nodeSize;
  let to = from;
  for (let i = span.start; i < span.endA; i++) to += a[i]!.nodeSize;
  return state.tr.replaceWith(from, to, Fragment.from(b.slice(span.start, span.endB))).setMeta(RAHAT_CHANGE, true);
}

/** Whether the editor's words are held now. */
export const isHeld = (state: EditorState) => holdKey.getState(state) === true;

/** Holding and letting go: a transaction with holdKey's meta set to true or false. */
export function holdPlugin(): Plugin<boolean> {
  return new Plugin<boolean>({
    key: holdKey,
    state: {
      init: () => false,
      apply: (tr, held) => {
        const next = tr.getMeta(holdKey);
        return typeof next === "boolean" ? next : held;
      },
    },
    // Held: no change to the words but Rahat's own.
    filterTransaction: (tr, state) => !(isHeld(state) && tr.docChanged && tr.getMeta(RAHAT_CHANGE) !== true),
  });
}

export const RahatHold = Extension.create({
  name: "rahatHold",
  addProseMirrorPlugins() {
    return [holdPlugin()];
  },
});
