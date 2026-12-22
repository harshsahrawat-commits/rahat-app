"use client";

/**
 * The editor's toolbar (docs/documents-plan.md, decision 6): every icon has
 * its word beside it, as the design system asks (docs/product-look.md,
 * "Icons"). The table's own actions appear in a second row while the cursor
 * is in a table, so the first row stays short. Letterhead puts the school's
 * letterhead (School set-up › Documents) at the top of the page, once.
 * Signature puts a signature place where the cursor is: where a signer's
 * stamp lands when the document is sent for signing.
 */

import { useRef, useState, type ReactNode } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import {
  BetweenHorizontalEnd,
  BetweenVerticalEnd,
  Bold,
  Columns3,
  ImagePlus,
  Italic,
  Landmark,
  List,
  ListOrdered,
  Minus,
  Redo2,
  Rows3,
  SeparatorHorizontal,
  Signature,
  Table,
  TableCellsMerge,
  TableCellsSplit,
  Trash,
  Underline,
  Undo2,
} from "lucide-react";
import { useDeleteConfirm } from "@/components/app/ConfirmDelete";
import { PICTURE_TYPES, preparePicture } from "./picture";

type Style = "paragraph" | "h1" | "h2" | "h3";
type Align = "left" | "center" | "right" | "justify";

const STYLES: { value: Style; label: string }[] = [
  { value: "paragraph", label: "Normal text" },
  { value: "h1", label: "Heading 1" },
  { value: "h2", label: "Heading 2" },
  { value: "h3", label: "Heading 3" },
];

const ALIGNS: { value: Align; label: string }[] = [
  { value: "left", label: "Align left" },
  { value: "center", label: "Centre" },
  { value: "right", label: "Align right" },
  { value: "justify", label: "Justify" },
];

export function ToolButton({
  icon,
  label,
  onClick,
  active,
  disabled,
}: {
  icon: ReactNode;
  label: string;
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      // The editor keeps its selection while a toolbar button is pressed.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active === undefined ? undefined : active}
      className={`inline-flex items-center gap-1 rounded-md px-1.5 min-h-[44px] text-[15px] text-text transition-colors duration-150 cursor-pointer hover:bg-text/6 active:bg-text/12 disabled:opacity-50 disabled:cursor-not-allowed ${
        active ? "bg-primary-tint font-medium" : ""
      }`}
    >
      <span aria-hidden="true" className="inline-flex">
        {icon}
      </span>
      {label}
    </button>
  );
}

export const Divider = () => <span aria-hidden="true" className="mx-0.5 h-6 w-px bg-border" />;

export const ICON = { size: 20, strokeWidth: 2 } as const;

/** The toolbar; `extra` is a page's own control at the end of the first row (a report card's Put a record here). */
export default function Toolbar({ editor, extra }: { editor: Editor; extra?: ReactNode }) {
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      canUndo: e.can().undo(),
      canRedo: e.can().redo(),
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      underline: e.isActive("underline"),
      bullets: e.isActive("bulletList"),
      numbers: e.isActive("orderedList"),
      style: (e.isActive("heading", { level: 1 })
        ? "h1"
        : e.isActive("heading", { level: 2 })
          ? "h2"
          : e.isActive("heading", { level: 3 })
            ? "h3"
            : "paragraph") as Style,
      align: ((["center", "right", "justify"] as const).find((a) => e.isActive({ textAlign: a })) ?? "left") as Align,
      inTable: e.isActive("table"),
      // The letterhead heads the page once; Rahat puts it at the top.
      hasLetterhead: (() => {
        let found = false;
        e.state.doc.forEach((n) => {
          if (n.type.name === "letterhead") found = true;
        });
        return found;
      })(),
      canMerge: e.can().mergeCells(),
      canSplit: e.can().splitCell(),
    }),
  });
  const pictureInput = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const { askDelete, deleteDialog } = useDeleteConfirm();

  const chain = () => editor.chain().focus();
  /** A table's row, column or whole table goes only once the person says so. */
  const ask = (what: string, onConfirm: () => void) => askDelete({ what, note: "Undo brings it back.", onConfirm });

  const setStyle = (style: Style) => {
    if (style === "paragraph") chain().setParagraph().run();
    else chain().setHeading({ level: Number(style.slice(1)) as 1 | 2 | 3 }).run();
  };

  const addPicture = async (file: File | undefined) => {
    setProblem(null);
    if (!file) return;
    const picture = await preparePicture(file);
    if (!picture.ok) {
      setProblem(picture.error);
      return;
    }
    chain()
      .insertContent({ type: "image", attrs: { src: picture.src, alt: file.name.replace(/\.[^.]+$/, ""), width: picture.width } })
      .run();
  };

  const select = "rounded-md border border-edge bg-bg px-2 min-h-[44px] text-[15px] text-text cursor-pointer";

  return (
    <div role="toolbar" aria-label="Formatting" className="sticky top-0 z-10 flex flex-col gap-1 rounded-xl border border-border bg-surface p-2">
      <div className="flex flex-wrap items-center gap-1">
        <ToolButton icon={<Undo2 {...ICON} />} label="Undo" onClick={() => chain().undo().run()} disabled={!state.canUndo} />
        <ToolButton icon={<Redo2 {...ICON} />} label="Redo" onClick={() => chain().redo().run()} disabled={!state.canRedo} />
        <Divider />
        <label className="sr-only" htmlFor="rahat-style">
          Text style
        </label>
        <select id="rahat-style" className={select} value={state.style} onChange={(e) => setStyle(e.target.value as Style)}>
          {STYLES.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
        <ToolButton icon={<Bold {...ICON} />} label="Bold" active={state.bold} onClick={() => chain().toggleBold().run()} />
        <ToolButton icon={<Italic {...ICON} />} label="Italic" active={state.italic} onClick={() => chain().toggleItalic().run()} />
        <ToolButton icon={<Underline {...ICON} />} label="Underline" active={state.underline} onClick={() => chain().toggleUnderline().run()} />
        <Divider />
        <ToolButton icon={<List {...ICON} />} label="Bullets" active={state.bullets} onClick={() => chain().toggleBulletList().run()} />
        <ToolButton icon={<ListOrdered {...ICON} />} label="Numbers" active={state.numbers} onClick={() => chain().toggleOrderedList().run()} />
        <label className="sr-only" htmlFor="rahat-align">
          Alignment
        </label>
        <select id="rahat-align" className={select} value={state.align} onChange={(e) => chain().setTextAlign(e.target.value).run()}>
          {ALIGNS.map((a) => (
            <option key={a.value} value={a.value}>
              {a.label}
            </option>
          ))}
        </select>
        <Divider />
        <ToolButton icon={<Table {...ICON} />} label="Table" onClick={() => chain().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()} />
        <ToolButton icon={<ImagePlus {...ICON} />} label="Picture" onClick={() => pictureInput.current?.click()} />
        <ToolButton icon={<Minus {...ICON} />} label="Divider" onClick={() => chain().setHorizontalRule().run()} />
        <ToolButton icon={<SeparatorHorizontal {...ICON} />} label="Page break" onClick={() => chain().insertContent({ type: "pageBreak" }).run()} />
        <ToolButton icon={<Signature {...ICON} />} label="Signature" onClick={() => chain().insertContent({ type: "signaturePlace" }).run()} />
        <ToolButton
          icon={<Landmark {...ICON} />}
          label="Letterhead"
          // The cursor stays where it was, so the next letter typed is not put in the letterhead's place.
          onClick={() => chain().insertContentAt(0, { type: "letterhead" }, { updateSelection: false }).run()}
          disabled={state.hasLetterhead}
        />
        {extra ? (
          <>
            <Divider />
            {extra}
          </>
        ) : null}
        <input
          ref={pictureInput}
          type="file"
          accept={PICTURE_TYPES.join(",")}
          className="hidden"
          onChange={(e) => {
            void addPicture(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </div>
      {state.inTable ? (
        <div className="flex flex-wrap items-center gap-1 border-t border-border pt-1" aria-label="Table">
          <span className="px-2 text-[15px] text-muted">Table</span>
          <ToolButton icon={<BetweenHorizontalEnd {...ICON} />} label="Add row" onClick={() => chain().addRowAfter().run()} />
          <ToolButton icon={<BetweenVerticalEnd {...ICON} />} label="Add column" onClick={() => chain().addColumnAfter().run()} />
          <ToolButton icon={<TableCellsMerge {...ICON} />} label="Merge cells" onClick={() => chain().mergeCells().run()} disabled={!state.canMerge} />
          <ToolButton icon={<TableCellsSplit {...ICON} />} label="Split cell" onClick={() => chain().splitCell().run()} disabled={!state.canSplit} />
          <ToolButton icon={<Rows3 {...ICON} />} label="Delete row" onClick={() => ask("the selected row", () => chain().deleteRow().run())} />
          <ToolButton icon={<Columns3 {...ICON} />} label="Delete column" onClick={() => ask("the selected column", () => chain().deleteColumn().run())} />
          <ToolButton icon={<Trash {...ICON} />} label="Delete table" onClick={() => ask("this table", () => chain().deleteTable().run())} />
        </div>
      ) : null}
      {problem ? (
        <p role="alert" className="rounded-md bg-error px-3 py-2 text-[15px] text-on-error">
          {problem}
        </p>
      ) : null}
      {deleteDialog}
    </div>
  );
}
