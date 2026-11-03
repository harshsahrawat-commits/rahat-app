/**
 * The places Rahat left on a draft it rebuilt from the school's own card,
 * marked on the page (the documents' core, pull request 9, the admin's
 * review). Each place the reading could not give a record keeps what the card
 * calls it and the block it sits in (lib/documents/example-layout.ts,
 * Unplaced): the words are marked where they stand in that block, or the
 * whole block when its words were since changed, and pressing the place in
 * For you to place brings it into view. The marks are decorations, so they
 * never enter the saved page, a download or a print, and a place settled with
 * Done loses its mark at once.
 */

import { Extension } from "@tiptap/core";
import type { Node as PmNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { findIn, findInBlock } from "./highlights";

export type PlaceMark = { id: string; block: string | null; label: string };

type State = { places: PlaceMark[]; set: DecorationSet };

export const placesKey = new PluginKey<State>("rahatPlaceMarks");

/** Where a place stands now: the words it is called by, or its whole block; null when neither is on the page. */
export function placeRange(doc: PmNode, place: PlaceMark): { from: number; to: number; whole: boolean } | null {
  const label = place.label.trim();
  let found: { from: number; to: number; whole: boolean } | null = null;
  if (place.block) {
    let seen = false;
    doc.descendants((node, pos) => {
      if (seen) return false;
      if (node.attrs.id !== place.block) return true;
      seen = true;
      const words = label ? (node.isTextblock ? findInBlock(node, pos, label) : findIn(node, pos + 1, label)) : null;
      found = words ? { ...words, whole: false } : { from: pos, to: pos + node.nodeSize, whole: true };
      return false;
    });
  }
  if (found) return found;
  // The block was split or merged since: the words' first place on the page.
  const words = label ? findIn(doc, 0, label) : null;
  return words ? { ...words, whole: false } : null;
}

/** The marks for these places on this page. */
export function placeDecorations(doc: PmNode, places: PlaceMark[]): DecorationSet {
  const decorations: Decoration[] = [];
  for (const place of places) {
    const range = placeRange(doc, place);
    if (!range) continue;
    decorations.push(
      range.whole
        ? Decoration.node(range.from, range.to, { class: "rahat-to-place-block", "data-place": place.id })
        : Decoration.inline(range.from, range.to, { class: "rahat-to-place", "data-place": place.id }),
    );
  }
  return DecorationSet.create(doc, decorations);
}

/** The editor's part: the page passes the places still to settle, and the marks follow the page as it changes. */
export const PlaceMarks = Extension.create({
  name: "placeMarks",
  addProseMirrorPlugins() {
    return [
      new Plugin<State>({
        key: placesKey,
        state: {
          init: () => ({ places: [], set: DecorationSet.empty }),
          apply(tr, old) {
            const next = tr.getMeta(placesKey) as PlaceMark[] | undefined;
            if (next) return { places: next, set: placeDecorations(tr.doc, next) };
            if (tr.docChanged) return { places: old.places, set: placeDecorations(tr.doc, old.places) };
            return old;
          },
        },
        props: {
          decorations: (state) => placesKey.getState(state)?.set ?? DecorationSet.empty,
        },
      }),
    ];
  },
});
