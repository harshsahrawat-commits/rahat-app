"use client";

/**
 * One slide, drawn (the slides plan, section 9 of docs/documents-plan.md,
 * pull request 2): its boxes where the deck puts them, in hundredths of the
 * slide, at any width, with each text box's words at the size lib/slides/
 * fit.ts works out, so the slides list, the slide being edited, an older
 * version and later a show all draw it alike. The words are drawn from the
 * deck's own JSON here, without the editor, in the same shape the editor
 * draws them (slides.css).
 *
 * Pictures, tables and charts get their own drawing with the slides plan's
 * pull request 3; until then a table shows its cells and a picture or a chart
 * its place.
 */

import "./slides.css";
import { memo, type CSSProperties, type ReactNode } from "react";
import { BarChart3, ImageIcon } from "lucide-react";
import { fitSize, INSET_X_PT, INSET_Y_PT, SLIDE_H_PT, SLIDE_W_PT } from "@/lib/slides/fit";
import { anchorOf, isBoldRole, isHeading, PLACE_HINTS, type ThemeLook } from "@/lib/slides/look";
import type { Box, Slide, TextBox } from "@/lib/slides/model";
import { isTextEmpty, textParagraphs } from "@/lib/slides/text";

/** A slide's height for its width: 16:9. */
export const slideHeight = (width: number) => (width * 9) / 16;

/** The size a text box's words are drawn at, in points, before the slide is scaled to the screen. */
export function textBoxSize(box: TextBox): number {
  return fitSize(textParagraphs(box.text), { w: (box.w / 100) * SLIDE_W_PT, h: (box.h / 100) * SLIDE_H_PT }, box.size);
}

/** Where a box sits on its slide, as a style. */
export function boxPlace(box: Box): CSSProperties {
  return { position: "absolute", left: `${box.x}%`, top: `${box.y}%`, width: `${box.w}%`, height: `${box.h}%` };
}

/** How a text box's words are drawn at a scale (pixels to a point): their size, colour, weight, insets and where they sit. */
export function textStyle(box: TextBox, look: ThemeLook, scale: number): CSSProperties {
  return {
    fontSize: `${textBoxSize(box) * scale}px`,
    color: isHeading(box.role) ? look.heading : look.text,
    fontWeight: isBoldRole(box.role) ? 700 : 400,
    padding: `${INSET_Y_PT * scale}px ${INSET_X_PT * scale}px`,
    display: "flex",
    flexDirection: "column",
    justifyContent: anchorOf(box.role) === "middle" ? "center" : "flex-start",
    width: "100%",
    height: "100%",
  };
}

type Json = { type?: unknown; text?: unknown; attrs?: Record<string, unknown>; marks?: { type?: unknown }[]; content?: unknown[] };
const asJson = (v: unknown): Json | null => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Json) : null);
const kids = (n: Json): Json[] => (Array.isArray(n.content) ? n.content.map(asJson).filter((c): c is Json => c !== null) : []);

function leaf(n: Json, key: number): ReactNode {
  if (n.type === "hardBreak") return <br key={key} />;
  if (n.type !== "text" || typeof n.text !== "string") return null;
  let out: ReactNode = n.text;
  const marks = new Set((n.marks ?? []).map((m) => m?.type));
  if (marks.has("underline")) out = <u>{out}</u>;
  if (marks.has("italic")) out = <em>{out}</em>;
  if (marks.has("bold")) out = <strong>{out}</strong>;
  return <span key={key}>{out}</span>;
}

function block(n: Json, key: number): ReactNode {
  switch (n.type) {
    case "paragraph": {
      const align = n.attrs?.textAlign;
      const inner = kids(n).map(leaf);
      return (
        <p key={key} style={align === "center" || align === "right" ? { textAlign: align } : undefined}>
          {inner.length > 0 ? inner : <br />}
        </p>
      );
    }
    case "bulletList":
      return <ul key={key}>{kids(n).map(block)}</ul>;
    case "orderedList": {
      const start = typeof n.attrs?.start === "number" ? n.attrs.start : 1;
      return (
        <ol key={key} start={start}>
          {kids(n).map(block)}
        </ol>
      );
    }
    case "listItem":
      return <li key={key}>{kids(n).map(block)}</li>;
    default:
      return null;
  }
}

/** A text box's words as the editor would draw them, without the editor. */
export function SlideWords({ text }: { text: unknown }) {
  const doc = asJson(text);
  return <div className="rahat-slide-doc">{doc ? kids(doc).map(block) : null}</div>;
}

/** A box's contents at a scale; an empty place says what goes there only when `hints` is set (the editor's slide). */
export function BoxContents({ box, look, scale, hints }: { box: Box; look: ThemeLook; scale: number; hints: boolean }) {
  switch (box.kind) {
    case "text":
      return (
        <div style={textStyle(box, look, scale)}>
          {isTextEmpty(box.text) ? (
            hints ? (
              <p className="rahat-slide-doc" style={{ color: look.hint, textAlign: textParagraphs(box.text)[0]?.align ?? "left" }}>
                {PLACE_HINTS[box.role]}
              </p>
            ) : null
          ) : (
            <SlideWords text={box.text} />
          )}
        </div>
      );
    case "table":
      return (
        <table className="h-full w-full border-collapse" style={{ fontSize: `${box.size * scale}px`, color: look.text, lineHeight: 1.2 }}>
          <tbody>
            {box.cells.map((row, r) => (
              <tr key={r} style={box.header && r === 0 ? { fontWeight: 700, color: look.heading } : undefined}>
                {row.map((cell, c) => (
                  <td key={c} style={{ border: `${Math.max(1, scale)}px solid ${look.accent}`, padding: `${4 * scale}px ${6 * scale}px`, verticalAlign: "top" }}>
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      );
    case "picture":
    case "chart": {
      const Icon = box.kind === "picture" ? ImageIcon : BarChart3;
      const words = box.kind === "picture" ? (box.alt ?? "Picture") : (box.chart?.title ?? "Chart");
      return (
        <div
          className="flex h-full w-full flex-col items-center justify-center gap-1 overflow-hidden text-center"
          style={{ border: `${Math.max(1, scale * 1.5)}px dashed ${look.hint}`, color: look.hint, fontSize: `${Math.max(10, 18 * scale)}px` }}
        >
          <Icon aria-hidden="true" style={{ width: 48 * scale, height: 48 * scale }} />
          {scale > 0.3 ? <span>{words}</span> : null}
        </div>
      );
    }
  }
}

/** A whole slide at a width in pixels, in its theme and the deck's font. */
function SlideViewInner({
  slide,
  look,
  width,
  font,
  hints = false,
  label,
}: {
  slide: Slide;
  look: ThemeLook;
  width: number;
  font: string;
  hints?: boolean;
  /** What a screen reader says the slide is; a picture of a slide in a list is left unnamed. */
  label?: string;
}) {
  const scale = width / SLIDE_W_PT;
  return (
    <div
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className="relative overflow-hidden"
      style={{ width, height: slideHeight(width), background: look.background, fontFamily: font }}
    >
      {slide.boxes.map((box) => (
        <div key={box.id} style={boxPlace(box)}>
          <BoxContents box={box} look={look} scale={scale} hints={hints} />
        </div>
      ))}
    </div>
  );
}

const SlideView = memo(SlideViewInner);
export default SlideView;
