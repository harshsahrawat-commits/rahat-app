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

const QUIET: readonly string[] = Object.values(FILL_WORDS);

/**
 * The grey for each of the filled card's own words in italics. They are
 * found inside a run of italic text, not only as the whole run, because a
 * chip the admin set in italics, or beside italic words, joins them into one.
 */
export function noRecordDecorations(doc: PmNode): DecorationSet {
  const decorations: Decoration[] = [];
  doc.descendants((node, pos) => {
    if (!node.isText || !node.text || !node.marks.some((m) => m.type.name === "italic")) return true;
    for (const quiet of QUIET) {
      for (let at = node.text.indexOf(quiet); at !== -1; at = node.text.indexOf(quiet, at + quiet.length)) {
        decorations.push(Decoration.inline(pos + at, pos + at + quiet.length, { class: "rahat-no-record" }));
      }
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
