/**
 * Typing "@" and a colleague's name in a Rahat document (audit F-272,
 * decided by Harsh on 5 December 2026, option a): "@" picks the person from
 * the school's current staff, and a share step asks first, so the colleague
 * cannot open the document until its owner confirms (the page's half,
 * lib/documents/mention-share.ts and the document page).
 *
 * This is the editor's half: where an "@" being typed stands (mentionAt),
 * whom the list offers for the words after it (colleaguesMatching, the same
 * rule as the Share box's), and the words a pick leaves on the page
 * (mentionText). A pick leaves plain words, "@Ritu Sharma", so the page's
 * schema, its PDF, Word and Markdown, and Rahat reading it stay as they are.
 *
 * MentionWatch keeps the "@" being typed in the editor's state and lends the
 * keyboard to the list while it is open (the arrows, Enter or Tab to pick,
 * Escape to close it until the "@" is typed again); a pick (pickMention)
 * closes it the same way. The list itself is drawn by
 * components/documents/editor/RahatEditor.tsx.
 */

import { Extension } from "@tiptap/core";
import type { Node as PmNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, type EditorState, type Transaction } from "@tiptap/pm/state";

/** The "@" being typed: from the "@" to the cursor, and the words after the "@". */
export type MentionAt = { from: number; to: number; query: string };

/** A colleague the list can offer. */
export type MentionPerson = { userId: string; name: string };

/** A name is at most this long after the "@", in up to three words; longer, and it is not a name being typed. */
const QUERY_MAX = 40;
const WORDS_MAX = 3;
/** How many names the list offers at once; typing more narrows it, as in the Share box. */
export const SHOWN_AT_ONCE = 8;
/** What may stand just before the "@": the line's start, a space, an opening bracket or quote, or one of the page's chips. */
const OPENS_AFTER = /[\s([{"'\u2018\u201C\uFFFC]/;
/** What stands for an inline node that is not words (a field chip, a line break): one place on the page, one character here. */
const NOT_WORDS = "\uFFFC";

/**
 * The words of a line from `start` to `end` (offsets inside the line), one
 * character for each place on the page: a chip or a line break counts once,
 * whatever words it shows, so a character's index is its place.
 */
function lineText(line: PmNode, start: number, end: number): string {
  let out = "";
  line.forEach((child, offset) => {
    if (offset + child.nodeSize <= start || offset >= end) return;
    out += child.isText ? (child.text ?? "").slice(Math.max(0, start - offset), end - offset) : NOT_WORDS;
  });
  return out;
}

/** The "@" being typed just before the cursor, or null when none is. */
export function mentionAt(state: EditorState): MentionAt | null {
  const selection = state.selection;
  if (!selection.empty) return null;
  const $at = selection.$from;
  if (!$at.parent.isTextblock) return null;
  const end = $at.parentOffset;
  const start = Math.max(0, end - QUERY_MAX - 2);
  const before = lineText($at.parent, start, end);
  const sign = before.lastIndexOf("@");
  if (sign < 0) return null;
  // The "@" is the line's own first character, or stands after a space or the like (never inside ritu@school.in).
  if (sign === 0 ? start > 0 : !OPENS_AFTER.test(before[sign - 1]!)) return null;
  const query = before.slice(sign + 1);
  if (query.length > QUERY_MAX || query.includes(NOT_WORDS) || /^\s/.test(query) || /\s\s/.test(query)) return null;
  if (query.split(/\s/).length > WORDS_MAX) return null;
  return { from: $at.pos - query.length - 1, to: $at.pos, query };
}

/** The colleagues whose name holds every word typed, in the order given (by name), at most eight. */
export function colleaguesMatching<P extends MentionPerson>(people: readonly P[], query: string, limit = SHOWN_AT_ONCE): P[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return people.filter((p) => words.every((w) => p.name.toLowerCase().includes(w))).slice(0, limit);
}

/** The words a pick leaves on the page: the name after an "@", and a space to type on after it. */
export function mentionText(name: string): string {
  return `@${name} `;
}

type State = { at: MentionAt | null; dismissed: number | null };

export const mentionKey = new PluginKey<State>("rahatMention");

/** The meta that closes the list (Escape) until the "@" is typed again. */
export const MENTION_DISMISS = "dismiss";

/** The "@" the list is open for, or null: none is being typed, or Escape closed it. */
export function openMention(state: EditorState): MentionAt | null {
  const s = mentionKey.getState(state);
  return s?.at && s.dismissed !== s.at.from ? s.at : null;
}

/**
 * A pick: the "@" and the words typed after it become "@Ritu Sharma ", and the
 * list stays shut for that "@" (as Escape shuts it), so Enter or Tab after a
 * pick starts a line or moves on instead of picking the same name again.
 */
export function pickMention(state: EditorState, at: MentionAt, name: string): Transaction {
  return state.tr.insertText(mentionText(name), at.from, at.to).setMeta(mentionKey, MENTION_DISMISS);
}

/**
 * The plugin that keeps the "@" being typed in the editor's state and lends
 * the keyboard to the list while it is open. `onKey` is the list's: it
 * answers true for a key it took (the arrows, Enter, Tab, Escape while names
 * are offered).
 */
export function mentionPlugin(onKey: (event: KeyboardEvent) => boolean): Plugin<State> {
  return new Plugin<State>({
    key: mentionKey,
    state: {
      init: (_config, state) => ({ at: mentionAt(state), dismissed: null }),
      apply(tr, old, _before, state) {
        const at = mentionAt(state);
        if (!at) return { at, dismissed: null };
        if (tr.getMeta(mentionKey) === MENTION_DISMISS) return { at, dismissed: at.from };
        return { at, dismissed: old.dismissed === at.from ? old.dismissed : null };
      },
    },
    props: {
      handleKeyDown: (view, event) => (view.editable && openMention(view.state) ? onKey(event) : false),
    },
  });
}

/**
 * The editor's part (mentionPlugin). The extension runs before the editor's
 * own keys, so Enter picks a name rather than starting a new line.
 */
export const MentionWatch = Extension.create<{ onKey: (event: KeyboardEvent) => boolean }>({
  name: "mentionWatch",
  priority: 1000,
  addOptions() {
    return { onKey: () => false };
  },
  addProseMirrorPlugins() {
    return [mentionPlugin(this.options.onKey)];
  },
});
