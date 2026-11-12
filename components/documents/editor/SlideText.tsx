"use client";

/**
 * The words of one text box on a slide, being typed in (the slides plan,
 * section 9 of docs/documents-plan.md, pull request 2), and the buttons that
 * format them: bold, italic, underline, points, numbered points and the three
 * alignments, as PowerPoint's Home tab has. It is the document editor's
 * engine cut down to a slide's text box (lib/documents/editor/slide-text.ts):
 * the same schema the server checks each save against, kept within the box's
 * limits as it is typed in. It lives here because every Tiptap import in
 * Rahat sits in this folder (one-module.test.ts); the slide editor
 * (components/documents/slides/SlidesEditor.tsx) draws every other box
 * without it.
 *
 * Tab makes a point a sub-point and Shift+Tab takes it back, as in
 * PowerPoint (Tiptap's list keys). Undo while typing is the box's own;
 * outside a box, Ctrl+Z is the slide editor's.
 */

import { useEffect, useRef, type CSSProperties } from "react";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import { AlignCenter, AlignLeft, AlignRight, Bold, Italic, List, ListOrdered, Underline } from "lucide-react";
import { slideTextEditorExtensions } from "@/lib/documents/editor/slide-text";
import { plainBody } from "@/lib/documents/editor/plain-body";
import { Divider, ICON, ToolButton } from "./Toolbar";

/** The box being typed in, for the formatting buttons. */
export type SlideTextEditor = Editor;

type Props = {
  /** The words the box opens with; later changes are the person's typing. */
  text: Record<string, unknown>;
  /** The box's name, so a screen reader says which box it is. */
  label: string;
  /** Called with the box's words after each change. */
  onChange: (text: Record<string, unknown>) => void;
  /** The editor once it is made, and null once it is gone, for the formatting buttons. */
  onEditor?: (editor: SlideTextEditor | null) => void;
  /** Escape leaves the box. */
  onLeave?: () => void;
  className?: string;
  style?: CSSProperties;
};

export default function SlideText({ text, label, onChange, onEditor, onLeave, className, style }: Props) {
  // The latest callbacks, so the editor is made once and still calls the newest.
  const changed = useRef(onChange);
  changed.current = onChange;
  const leave = useRef(onLeave);
  leave.current = onLeave;

  const editor = useEditor({
    extensions: slideTextEditorExtensions(),
    content: text,
    // Next.js renders on the server first; the editor starts in the browser.
    immediatelyRender: false,
    shouldRerenderOnTransaction: false,
    autofocus: "end",
    editorProps: {
      attributes: { class: "rahat-slide-doc", role: "textbox", "aria-multiline": "true", "aria-label": label, spellcheck: "true" },
      handleKeyDown: (_view, event) => {
        if (event.key !== "Escape") return false;
        leave.current?.();
        return true;
      },
    },
    // A plain copy: ProseMirror's attributes cannot be sent to a server action as they are.
    onUpdate: ({ editor: e }) => changed.current(plainBody(e.getJSON()) as Record<string, unknown>),
  });

  const announce = useRef(onEditor);
  announce.current = onEditor;
  useEffect(() => {
    announce.current?.(editor ?? null);
    return () => announce.current?.(null);
  }, [editor]);

  return <EditorContent editor={editor} className={className} style={style} />;
}

const ALIGNS = [
  { value: "left", label: "Left", icon: <AlignLeft {...ICON} /> },
  { value: "center", label: "Centre", icon: <AlignCenter {...ICON} /> },
  { value: "right", label: "Right", icon: <AlignRight {...ICON} /> },
] as const;

/** The formatting buttons for the box being typed in. */
export function SlideTextTools({ editor }: { editor: SlideTextEditor }) {
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      underline: e.isActive("underline"),
      bullets: e.isActive("bulletList"),
      numbers: e.isActive("orderedList"),
      align: (["center", "right"] as const).find((a) => e.isActive({ textAlign: a })) ?? "left",
    }),
  });
  const run = (go: (chain: ReturnType<Editor["chain"]>) => ReturnType<Editor["chain"]>) => go(editor.chain().focus()).run();
  return (
    <>
      <ToolButton icon={<Bold {...ICON} />} label="Bold" active={state.bold} onClick={() => run((c) => c.toggleBold())} />
      <ToolButton icon={<Italic {...ICON} />} label="Italic" active={state.italic} onClick={() => run((c) => c.toggleItalic())} />
      <ToolButton icon={<Underline {...ICON} />} label="Underline" active={state.underline} onClick={() => run((c) => c.toggleUnderline())} />
      <Divider />
      <ToolButton icon={<List {...ICON} />} label="Points" active={state.bullets} onClick={() => run((c) => c.toggleBulletList())} />
      <ToolButton icon={<ListOrdered {...ICON} />} label="Numbered" active={state.numbers} onClick={() => run((c) => c.toggleOrderedList())} />
      <Divider />
      {ALIGNS.map((a) => (
        <ToolButton key={a.value} icon={a.icon} label={a.label} active={state.align === a.value} onClick={() => run((c) => c.setTextAlign(a.value))} />
      ))}
    </>
  );
}
