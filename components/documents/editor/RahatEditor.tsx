"use client";

/**
 * Rahat's document editor (docs/documents-plan.md, decisions 3 and 6; the
 * documents' core brief, pull request 3): an A4 page in the school's
 * document font, with a toolbar whose icons carry words, on Tiptap's free
 * core. The page's schema is lib/documents/editor/schema.ts, the same one the
 * server checks each save against.
 *
 * The editor holds no rules of its own about who may edit, the lock or
 * saving: the document page (pull request 4) passes `editable`, and hands
 * `onChange` to the saving line (useDocumentSaving.ts), which saves through
 * app/actions/documents.ts. Paste from Word
 * keeps its lists (lib/documents/editor/paste.ts); paste from Google Docs and
 * Hindi typing through Windows' or Google's input tools are the browser's
 * own and need nothing here. Undo is the editor's own (Ctrl+Z, and the
 * toolbar's Undo).
 *
 * Given `mention`, typing "@" opens a list of colleagues to pick from
 * (audit F-272; lib/documents/editor/mention.ts, MentionList.tsx): a pick
 * leaves "@Ritu Sharma" on the page and tells the page, which asks the owner
 * whether to share (lib/documents/mention-share.ts).
 */

import "./editor.css";
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { EditorContent, useEditor, type Editor, type JSONContent } from "@tiptap/react";
import { Node as PmNode } from "@tiptap/pm/model";
import { documentExtensions } from "@/lib/documents/editor/schema";
import { CommentHighlights, highlightsKey, type Highlight } from "@/lib/documents/editor/highlights";
import { NoRecordWords } from "@/lib/documents/editor/no-record";
import { PlaceMarks, placeRange, placesKey, type PlaceMark } from "@/lib/documents/editor/places";
import { openingSelection } from "@/lib/documents/editor/opening";
import { cleanWordHtml } from "@/lib/documents/editor/paste";
import { plainBody } from "@/lib/documents/editor/plain-body";
import { holdKey, RAHAT_CHANGE, RahatHold, takeTransaction } from "@/lib/documents/editor/hold";
import {
  colleaguesMatching,
  MENTION_DISMISS,
  mentionKey,
  pickMention,
  MentionWatch,
  openMention,
  type MentionAt,
  type MentionPerson,
} from "@/lib/documents/editor/mention";
import { fontStack, type DocumentFont } from "@/lib/documents/fonts";
import { LETTERHEAD_CSS, letterheadHtml, type LetterheadView } from "@/lib/documents/look";
import MentionList from "./MentionList";
import Toolbar from "./Toolbar";

/** An A4 page's width on screen: 210 mm at 96 dots to the inch. */
const A4_WIDTH_PX = (210 / 25.4) * 96;

/** What the document page may ask of the editor. */
export type EditorHandle = {
  /** The document as Rahat's JSON, as it stands. */
  getBody: () => JSONContent;
  /** Shows another body (an older version, or the newest after someone else saved), leaving undo empty. */
  setBody: (body: JSONContent) => void;
  /**
   * Takes in the version Rahat saved: only the blocks that differ, as one
   * step Ctrl+Z takes back, not counted as the person's typing (it is saved
   * already). Answers false when it could not be read.
   */
  takeBody: (body: JSONContent) => boolean;
  /** Holds the words still while Rahat writes (lib/documents/editor/hold.ts), or lets go. */
  hold: (on: boolean) => void;
  /** The selected words and the block they start in, for a comment; null when nothing is selected. */
  selection: () => { block?: string; quote: string } | null;
  focus: () => void;
  /** Puts a field chip (a record a layout names, lib/documents/fields.ts) where the cursor is. */
  insertField: (field: { key: string; label: string }) => void;
  /** Brings a marked place into view, with the cursor just after its words when the page can be changed; false when it is not on the page. */
  showPlace: (id: string) => boolean;
};

type Props = {
  /** The body the editor opens with. Later changes come through setBody. */
  body: JSONContent | null;
  editable: boolean;
  font: DocumentFont;
  /** The school's letterhead, drawn where the document places it (School set-up › Documents). */
  letterhead?: LetterheadView | null;
  /** The document's title, so a screen reader names the page. */
  label: string;
  /** Called after each change the person makes; the page reads the body through the handle when it saves. */
  onChange?: () => void;
  /** The open comments' words, tinted on the page. */
  highlights?: Highlight[];
  /** The places Rahat left on a draft it rebuilt from an upload, marked on the page until each is settled. */
  places?: PlaceMark[];
  onReady?: (handle: EditorHandle) => void;
  /** A page's own control at the end of the toolbar's first row, shown while the page can be changed. */
  toolbarExtra?: ReactNode;
  /**
   * "@" and a colleague's name (audit F-272): whom the list offers, the
   * list's name for a screen reader, and what the page does once one is
   * picked. Given when the editor is made; left out, "@" is only a letter.
   */
  mention?: { people: MentionPerson[]; label: string; onPick: (person: MentionPerson) => void };
};

/**
 * The cursor at the start of the page's first line of text, never on the
 * letterhead: one selected as the page opens is replaced by the first letter
 * typed before the browser reports a click (lib/documents/editor/opening.ts).
 */
function openAtFirstLine(editor: Editor) {
  const at = openingSelection(editor.state.doc);
  if (at) editor.view.dispatch(editor.state.tr.setSelection(at).setMeta("addToHistory", false));
}

function handleFor(editor: Editor): EditorHandle {
  return {
    // A plain copy: ProseMirror's attributes cannot be sent to a server action as they are.
    getBody: () => plainBody(editor.getJSON()),
    setBody: (body) => {
      editor.commands.setContent(body, { emitUpdate: false });
      openAtFirstLine(editor);
    },
    takeBody: (body) => {
      let next;
      try {
        next = PmNode.fromJSON(editor.schema, body);
      } catch {
        return false;
      }
      const tr = takeTransaction(editor.state, next);
      if (tr) editor.view.dispatch(tr);
      return true;
    },
    hold: (on) => {
      if (!editor.isDestroyed) editor.view.dispatch(editor.state.tr.setMeta(holdKey, on).setMeta("addToHistory", false));
    },
    selection: () => {
      const { from, to, empty } = editor.state.selection;
      if (empty) return null;
      const quote = editor.state.doc.textBetween(from, to, " ").trim().slice(0, 500);
      if (!quote) return null;
      let block: string | undefined;
      editor.state.doc.nodesBetween(from, from + 1, (node) => {
        if (block === undefined && typeof node.attrs.id === "string" && node.isBlock) block = node.attrs.id;
      });
      return { quote, ...(block ? { block } : {}) };
    },
    focus: () => {
      editor.commands.focus();
    },
    insertField: ({ key, label }) => {
      editor.chain().focus().insertContent({ type: "field", attrs: { key, label } }).run();
    },
    showPlace: (id) => {
      const place = placesKey.getState(editor.state)?.places.find((p) => p.id === id);
      const range = place ? placeRange(editor.state.doc, place) : null;
      if (!range) return false;
      if (editor.isEditable && !range.whole) editor.chain().focus(undefined, { scrollIntoView: false }).setTextSelection(range.to).run();
      const at = editor.view.domAtPos(range.whole ? range.from + 1 : range.from);
      const element = at.node instanceof Element ? at.node : at.node.parentElement;
      element?.scrollIntoView({ block: "center", behavior: "smooth" });
      return true;
    },
  };
}

export default function RahatEditor({ body, editable, font, letterhead, label, onChange, highlights, places, onReady, toolbarExtra, mention }: Props) {
  // The latest callbacks, so the editor is made once and still calls the newest.
  const changed = useRef(onChange);
  changed.current = onChange;
  // The list's keys (the arrows, Enter, Tab, Escape), read afresh at each key from the newest render.
  const mentionKeys = useRef<(event: KeyboardEvent) => boolean>(() => false);
  const [withMention] = useState(mention !== undefined);

  const editor = useEditor({
    // The letterhead is drawn as the page opened; a change in School set-up shows on the next opening.
    extensions: [
      ...documentExtensions({ letterheadHtml: letterhead ? letterheadHtml(letterhead) : null }),
      CommentHighlights,
      PlaceMarks,
      NoRecordWords,
      RahatHold,
      ...(withMention ? [MentionWatch.configure({ onKey: (event: KeyboardEvent) => mentionKeys.current(event) })] : []),
    ],
    content: body ?? { type: "doc", content: [] },
    editable,
    // Next.js renders on the server first; the editor starts in the browser.
    immediatelyRender: false,
    // The toolbar follows the selection through useEditorState instead.
    shouldRerenderOnTransaction: false,
    editorProps: {
      attributes: {
        class: "rahat-page-content",
        role: "textbox",
        "aria-multiline": "true",
        "aria-label": label,
        spellcheck: "true",
      },
      transformPastedHTML: cleanWordHtml,
    },
    onCreate: ({ editor: made }) => openAtFirstLine(made),
    // Rahat's own change is saved already: not the person's typing.
    onUpdate: ({ transaction }) => {
      if (transaction.getMeta(RAHAT_CHANGE) !== true) changed.current?.();
    },
  });

  useEffect(() => {
    if (editor && editor.isEditable !== editable) editor.setEditable(editable, false);
  }, [editor, editable]);

  useEffect(() => {
    if (editor && !editor.isDestroyed) editor.view.dispatch(editor.state.tr.setMeta(highlightsKey, highlights ?? []).setMeta("addToHistory", false));
  }, [editor, highlights]);

  useEffect(() => {
    if (editor && !editor.isDestroyed) editor.view.dispatch(editor.state.tr.setMeta(placesKey, places ?? []).setMeta("addToHistory", false));
  }, [editor, places]);

  // A laptop beside the menu and the side panel has less room than an A4
  // page: the page is drawn smaller to fit (never larger), and every line
  // still breaks where it will print.
  const desk = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  useEffect(() => {
    const el = desk.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const fit = () => setZoom(Math.min(1, Math.max(0.6, (el.clientWidth - 16) / A4_WIDTH_PX)));
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  // The "@" being typed, and where it stands on the screen, while the page has the cursor.
  const listId = useId();
  const [typing, setTyping] = useState<{ at: MentionAt; where: { left: number; top: number; bottom: number } } | null>(null);
  const [active, setActive] = useState(0);
  // The words after the "@" when the list last moved: new words start the list at its first name.
  const lastQuery = useRef<string | null>(null);
  useEffect(() => {
    if (!editor || !withMention) return;
    const follow = () => {
      const at = !editor.isDestroyed && editor.isEditable && editor.view.hasFocus() ? openMention(editor.state) : null;
      if (at && lastQuery.current !== at.query) setActive(0);
      lastQuery.current = at?.query ?? null;
      if (!at) {
        setTyping(null);
        return;
      }
      const c = editor.view.coordsAtPos(at.from);
      setTyping({ at, where: { left: c.left, top: c.top, bottom: c.bottom } });
    };
    editor.on("transaction", follow);
    editor.on("focus", follow);
    editor.on("blur", follow);
    window.addEventListener("scroll", follow, true);
    window.addEventListener("resize", follow);
    return () => {
      editor.off("transaction", follow);
      editor.off("focus", follow);
      editor.off("blur", follow);
      window.removeEventListener("scroll", follow, true);
      window.removeEventListener("resize", follow);
    };
  }, [editor, withMention]);
  const offered = useMemo(() => (typing && mention ? colleaguesMatching(mention.people, typing.at.query) : []), [typing, mention]);

  function pick(person: MentionPerson) {
    if (!editor || !typing) return;
    // The name goes on the page and the list stays shut for this "@" (pickMention).
    editor.view.dispatch(pickMention(editor.state, typing.at, person.name));
    editor.commands.focus();
    setTyping(null);
    mention?.onPick(person);
  }
  mentionKeys.current = (event) => {
    if (!editor || offered.length === 0) return false;
    if (event.key === "ArrowDown") setActive((a) => Math.min(a + 1, offered.length - 1));
    else if (event.key === "ArrowUp") setActive((a) => Math.max(a - 1, 0));
    else if (event.key === "Enter" || event.key === "Tab") pick(offered[Math.min(active, offered.length - 1)]!);
    else if (event.key === "Escape") editor.view.dispatch(editor.state.tr.setMeta(mentionKey, MENTION_DISMISS).setMeta("addToHistory", false));
    else return false;
    return true;
  };

  const announced = useRef(false);
  useEffect(() => {
    if (editor && onReady && !announced.current) {
      announced.current = true;
      onReady(handleFor(editor));
    }
  }, [editor, onReady]);

  return (
    <div className="flex flex-col gap-4">
      <style>{LETTERHEAD_CSS}</style>
      {editable && editor ? <Toolbar editor={editor} extra={toolbarExtra} /> : null}
      <div className="rahat-desk" ref={desk}>
        <div className="rahat-page" style={{ fontFamily: fontStack(font), zoom: zoom < 1 ? zoom : undefined }}>
          <EditorContent editor={editor} />
        </div>
      </div>
      {typing && mention && editable ? (
        <MentionList id={listId} label={mention.label} people={offered} active={active} where={typing.where} onPick={pick} onHover={setActive} />
      ) : null}
    </div>
  );
}
