/**
 * The words a comment is about, tinted on the page (the owner's answer 2a,
 * 2 November 2026): a comment keeps its place outside the document as the
 * block it starts in and the words quoted (lib/documents/rules.ts,
 * CommentAnchor), and this finds those words again and marks them, without
 * changing the document. Words that were since changed or removed are simply
 * not marked; the comment still names them.
 */

import { Extension } from "@tiptap/core";
import type { Node as PmNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

export type Highlight = { id: string; block?: string; quote: string };

type State = { highlights: Highlight[]; set: DecorationSet };

export const highlightsKey = new PluginKey<State>("rahatCommentHighlights");

/** The words inside one paragraph or heading standing at this position, as document positions, or null. */
export function findInBlock(block: PmNode, pos: number, quote: string): { from: number; to: number } | null {
  // Each character's position; a field chip or line break takes a place but no character.
  const places: number[] = [];
  let text = "";
  block.forEach((inline, offset) => {
    if (inline.isText && inline.text) {
      for (let i = 0; i < inline.text.length; i++) places.push(pos + 1 + offset + i);
      text += inline.text;
    }
  });
  const at = text.indexOf(quote);
  return at >= 0 ? { from: places[at]!, to: places[at + quote.length - 1]! + 1 } : null;
}

/** Where these words first stand inside this node, whose content starts at `start`, or null. */
export function findIn(node: PmNode, start: number, quote: string): { from: number; to: number } | null {
  let found: { from: number; to: number } | null = null;
  node.descendants((child, pos) => {
    if (found) return false;
    if (!child.isTextblock) return true;
    found = findInBlock(child, start + pos, quote);
    return false;
  });
  return found;
}

/** The tints for these comments on this document. */
export function highlightDecorations(doc: PmNode, highlights: Highlight[]): DecorationSet {
  const decorations: Decoration[] = [];
  for (const h of highlights) {
    const quote = h.quote.trim();
    if (!quote) continue;
    let range: { from: number; to: number } | null = null;
    let blockSeen = false;
    if (h.block) {
      doc.descendants((node, pos) => {
        if (blockSeen) return false;
        if (node.attrs.id !== h.block) return true;
        blockSeen = true;
        range = node.isTextblock ? findInBlock(node, pos, quote) : findIn(node, pos + 1, quote);
        return false;
      });
    }
    // The block was split or merged since: the words' first place in the document.
    range ??= findIn(doc, 0, quote);
    if (range) decorations.push(Decoration.inline(range.from, range.to, { class: "rahat-commented", "data-comment": h.id }));
  }
  return DecorationSet.create(doc, decorations);
}

/**
 * The editor's part: the page passes the open comments with setHighlights,
 * and the tints follow the document as it changes.
 */
export const CommentHighlights = Extension.create({
  name: "commentHighlights",
  addProseMirrorPlugins() {
    return [
      new Plugin<State>({
        key: highlightsKey,
        state: {
          init: () => ({ highlights: [], set: DecorationSet.empty }),
          apply(tr, old) {
            const next = tr.getMeta(highlightsKey) as Highlight[] | undefined;
            if (next) return { highlights: next, set: highlightDecorations(tr.doc, next) };
            if (tr.docChanged) return { highlights: old.highlights, set: highlightDecorations(tr.doc, old.highlights) };
            return old;
          },
        },
        props: {
          decorations: (state) => highlightsKey.getState(state)?.set ?? DecorationSet.empty,
        },
      }),
    ];
  },
});
