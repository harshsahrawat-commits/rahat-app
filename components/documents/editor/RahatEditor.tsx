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
 */

import "./editor.css";
import { useEffect, useRef, useState, type ReactNode } from "react";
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
import { fontStack, type DocumentFont } from "@/lib/documents/fonts";
import { LETTERHEAD_CSS, letterheadHtml, type LetterheadView } from "@/lib/documents/look";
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

export default function RahatEditor({ body, editable, font, letterhead, label, onChange, highlights, places, onReady, toolbarExtra }: Props) {
  // The latest callbacks, so the editor is made once and still calls the newest.
  const changed = useRef(onChange);
  changed.current = onChange;

  const editor = useEditor({
    // The letterhead is drawn as the page opened; a change in School set-up shows on the next opening.
    extensions: [...documentExtensions({ letterheadHtml: letterhead ? letterheadHtml(letterhead) : null }), CommentHighlights, PlaceMarks, NoRecordWords, RahatHold],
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
    </div>
  );
}
