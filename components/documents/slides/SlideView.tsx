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
 * A table is drawn as a grid of equal columns, its words at the size
 * lib/slides/fit.ts works out for the whole table, each row as tall as its
 * tallest cell and the rows sharing what room is left, its lines on the
 * cells' edges as PowerPoint draws them. A picture is drawn whole, never
 * stretched, from a short-lived link to its file (SlidePictures); a chart by
 * the sheet's own drawing, from the numbers the deck keeps (lib/slides/
 * chart.ts), in the theme's colours. A deck in the school's own theme also carries the school's logo
 * and name (BrandMarks, placed by brandPlaces in lib/slides/look.ts).
 */

import "./slides.css";
import { createContext, memo, useContext, useMemo, type CSSProperties, type ReactNode } from "react";
import { BarChart3, ImageIcon } from "lucide-react";
import { CELL_PAD_X_PT, CELL_PAD_Y_PT, fitSize, fitTableSize, INSET_X_PT, INSET_Y_PT, SLIDE_H_PT, SLIDE_W_PT } from "@/lib/slides/fit";
import { anchorOf, BRAND_NAME_SIZE, brandPlaces, isBoldRole, isHeading, PLACE_HINTS, type SchoolBrand, type ThemeLook } from "@/lib/slides/look";
import SheetChart from "@/components/documents/sheet/SheetChart";
import { drawnChart } from "@/lib/slides/chart";
import type { Box, Slide, SlideChart, TableBox, TextBox } from "@/lib/slides/model";
import { isTextEmpty, textParagraphs } from "@/lib/slides/text";

/**
 * The links to a deck's pictures, which are files in the school's store: the
 * slide editor fetches them after the person's own read (slidePictureLinks)
 * and hands them down here, and asks again for one whose link has run out.
 */
export type PictureLinks = { src: (fileId: string) => string | null; expired: (fileId: string) => void };
export const SlidePictures = createContext<PictureLinks>({ src: () => null, expired: () => {} });

/** A slide's height for its width: 16:9. */
export const slideHeight = (width: number) => (width * 9) / 16;

/** The size a text box's words are drawn at, in points, before the slide is scaled to the screen. */
export function textBoxSize(box: TextBox): number {
  return fitSize(textParagraphs(box.text), { w: (box.w / 100) * SLIDE_W_PT, h: (box.h / 100) * SLIDE_H_PT }, box.size);
}

/** The size a table's words are drawn at, in points, before the slide is scaled to the screen. */
export function tableBoxSize(box: TableBox): number {
  return fitTableSize(box.cells, { w: (box.w / 100) * SLIDE_W_PT, h: (box.h / 100) * SLIDE_H_PT }, box.size);
}

/** A table's grid at a scale: equal columns, rows as tall as their words and sharing the room left over, its words' size and colour. */
export function tableStyle(box: TableBox, look: ThemeLook, scale: number): CSSProperties {
  return {
    display: "grid",
    gridTemplateColumns: `repeat(${box.cells[0]?.length ?? 1}, minmax(0, 1fr))`,
    gridTemplateRows: `repeat(${box.cells.length}, auto)`,
    width: "100%",
    height: "100%",
    fontSize: `${tableBoxSize(box) * scale}px`,
    lineHeight: 1.2,
    color: look.text,
  };
}

/** One cell of a table at a scale: its padding, its lines drawn on its edges (they take no room, as in PowerPoint) and a heading's look. */
export function cellStyle(box: TableBox, r: number, look: ThemeLook, scale: number): CSSProperties {
  // One point wide, as in the PowerPoint download, at the slide's scale: the slide list shows a
  // small copy of the slide, not lines kept a pixel wide while everything else shrinks (#801).
  const line = scale;
  const heading = box.header && r === 0;
  return {
    padding: `${CELL_PAD_Y_PT * scale}px ${CELL_PAD_X_PT * scale}px`,
    outline: `${line}px solid ${look.accent}`,
    outlineOffset: `${-line / 2}px`,
    whiteSpace: "pre-wrap",
    overflowWrap: "anywhere",
    minWidth: 0,
    fontWeight: heading ? 700 : 400,
    color: heading ? look.heading : undefined,
  };
}

/** Where a box sits on its slide, as a style. */
export function boxPlace(box: Pick<Box, "x" | "y" | "w" | "h">): CSSProperties {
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
        <div style={tableStyle(box, look, scale)}>
          {box.cells.flatMap((row, r) =>
            row.map((cell, c) => (
              <div key={`${r}-${c}`} data-cell={`${r}-${c}`} style={cellStyle(box, r, look, scale)}>
                {cell}
              </div>
            )),
          )}
        </div>
      );
    case "picture":
      return <PictureContents box={box} look={look} scale={scale} />;
    case "chart":
      return box.chart ? <ChartContents box={box} chart={box.chart} look={look} scale={scale} /> : <PlaceContents kind="chart" words="Chart" look={look} scale={scale} />;
  }
}

/**
 * A chart, drawn by the sheet's own drawing at the box's size in the slide's
 * points and scaled with the slide, so its words keep their size on the slide
 * as a text box's do, in the theme's colours.
 */
function ChartContents({ box, chart, look, scale }: { box: Extract<Box, { kind: "chart" }>; chart: SlideChart; look: ThemeLook; scale: number }) {
  const data = useMemo(() => drawnChart(chart), [chart]);
  const w = (box.w / 100) * SLIDE_W_PT;
  const h = (box.h / 100) * SLIDE_H_PT;
  const colours = {
    "--color-text": look.text,
    "--color-muted": `color-mix(in srgb, ${look.text} 78%, ${look.background})`,
    "--color-border": `color-mix(in srgb, ${look.text} 18%, ${look.background})`,
    "--color-edge": `color-mix(in srgb, ${look.text} 45%, ${look.background})`,
    "--chart-paper": look.background,
  } as CSSProperties;
  return (
    <div style={{ width: "100%", height: "100%", overflow: "hidden", pointerEvents: "none" }}>
      <div className="rahat-slide-chart" style={{ ...colours, width: w, height: h, transform: `scale(${scale})`, transformOrigin: "0 0", color: look.text }}>
        <SheetChart chart={chart} data={data} />
      </div>
    </div>
  );
}

/** A place still waiting for its picture or chart, or one whose picture can't be shown. */
function PlaceContents({ kind, words, look, scale }: { kind: "picture" | "chart"; words: string; look: ThemeLook; scale: number }) {
  const Icon = kind === "picture" ? ImageIcon : BarChart3;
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

/** A picture, whole and never stretched, from its file's link; its place until the link comes. */
function PictureContents({ box, look, scale }: { box: Extract<Box, { kind: "picture" }>; look: ThemeLook; scale: number }) {
  const links = useContext(SlidePictures);
  const src = box.file ? links.src(box.file) : null;
  if (!box.file || !src) return <PlaceContents kind="picture" words={box.alt ?? "Picture"} look={look} scale={scale} />;
  const file = box.file;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- a short-lived link to the school's own file, not the image optimiser
    <img
      src={src}
      alt={box.alt ?? ""}
      draggable={false}
      onError={() => links.expired(file)}
      style={{ display: "block", width: "100%", height: "100%", objectFit: "contain", pointerEvents: "none" }}
    />
  );
}

/** The school's logo and name where the school's own theme puts them (brandPlaces), under the slide's boxes. */
export function BrandMarks({ slide, brand, look, scale }: { slide: Slide; brand: SchoolBrand; look: ThemeLook; scale: number }) {
  const places = brandPlaces(slide.layout, brand);
  return (
    <>
      {places.logo && brand.logo ? (
        // eslint-disable-next-line @next/next/no-img-element -- the school's logo as a data address (lib/documents/look-read.ts), not the image optimiser
        <img
          src={brand.logo}
          alt=""
          aria-hidden="true"
          draggable={false}
          style={{
            ...boxPlace(places.logo),
            objectFit: "contain",
            objectPosition: places.logo.corner ? "right bottom" : "center",
            pointerEvents: "none",
          }}
        />
      ) : null}
      {places.name ? (
        <div
          aria-hidden="true"
          style={{
            ...boxPlace(places.name),
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: `${BRAND_NAME_SIZE * scale}px`,
            lineHeight: 1.2,
            color: look.heading,
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
            pointerEvents: "none",
          }}
        >
          {brand.name}
        </div>
      ) : null}
    </>
  );
}

/** A whole slide at a width in pixels, in its theme and the deck's font. */
function SlideViewInner({
  slide,
  look,
  width,
  font,
  hints = false,
  brand = null,
  label,
}: {
  slide: Slide;
  look: ThemeLook;
  width: number;
  font: string;
  hints?: boolean;
  /** The school's marks, for a deck in the school's own theme; null in a plain one. */
  brand?: SchoolBrand | null;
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
      {brand ? <BrandMarks slide={slide} brand={brand} look={look} scale={scale} /> : null}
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
