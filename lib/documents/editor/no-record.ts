/**
 * The words a filled card prints where Rahat has no record yet, or where the
 * record waits for the issue (lib/documents/fill.ts, FILL_WORDS), shown grey
 * on the page so the admin tells them from the child's records at a glance
 * (the brief for pull request 9: "No record yet" in grey). The filled page
 * carries them in italics; the grey is a decoration, so it is the editor's
 * view alone and never enters a saved page, a download or a print.
 */

import { Extension } from "@tiptap/core";
import type { Node as PmNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { FILL_WORDS } from "../fill";

const QUIET = new Set<string>(Object.values(FILL_WORDS));

/** The grey for each run of italic words that is exactly one of the filled card's own. */
export function noRecordDecorations(doc: PmNode): DecorationSet {
  const decorations: Decoration[] = [];
  doc.descendants((node, pos) => {
    if (node.isText && node.text && QUIET.has(node.text) && node.marks.some((m) => m.type.name === "italic")) {
      decorations.push(Decoration.inline(pos, pos + node.nodeSize, { class: "rahat-no-record" }));
    }
    return true;
  });
  return DecorationSet.create(doc, decorations);
}

const key = new PluginKey<DecorationSet>("rahatNoRecord");

export const NoRecordWords = Extension.create({
  name: "noRecordWords",
  addProseMirrorPlugins() {
    return [
      new Plugin<DecorationSet>({
        key,
        state: {
          init: (_, state) => noRecordDecorations(state.doc),
          apply: (tr, old) => (tr.docChanged ? noRecordDecorations(tr.doc) : old),
        },
        props: { decorations: (state) => key.getState(state) ?? DecorationSet.empty },
      }),
    ];
  },
});
