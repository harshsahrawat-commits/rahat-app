/**
 * An uploaded PowerPoint file (.pptx) read as a list of its slides, each
 * with its title and its words, in the order the deck shows them (the
 * documents' core, pull request 6; docs/documents-plan.md, "Reading files").
 * The look of a slide (its pictures, colours and layout) is the file's, one
 * click away ("Open the file").
 *
 * A .pptx is a zip of XML parts: ppt/presentation.xml lists the slides in
 * order, its relationships name each slide's part, and each slide's words
 * sit in <a:t> runs inside <a:p> paragraphs (ECMA-376, PresentationML), in
 * text boxes, tables and groups alike. Only those parts are unpacked, within
 * limits (lib/documents/reading/zip.ts). Server only.
 */

import { strFromU8 } from "fflate";
import { LINES_PER_SLIDE, SLIDES_SHOWN, type PreviewProblem, type SlideView } from "./kinds";
import { unzipWithinLimits } from "./zip";

export type SlidesReading = { ok: true; slides: SlideView[]; moreSlides: number } | { ok: false; problem: PreviewProblem };

const ENTITIES: Record<string, string> = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };

/** XML's escaped characters, back to themselves. */
function unescapeXml(s: string): string {
  return s.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|lt|gt|amp|quot|apos);/g, (_, e: string) => {
    if (e[0] !== "#") return ENTITIES[e]!;
    const code = e[1] === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
  });
}

/** The words of each paragraph in a piece of slide XML, a line break kept as a space. */
function paragraphs(xml: string): string[] {
  const lines: string[] = [];
  for (const p of xml.matchAll(/<a:p\b[^>]*>([\s\S]*?)<\/a:p>/g)) {
    const words = [...p[1]!.matchAll(/<a:t>([\s\S]*?)<\/a:t>|<a:t\/>|<a:br\b[^>]*\/>/g)]
      .map((m) => (m[0].startsWith("<a:br") ? " " : unescapeXml(m[1] ?? "")))
      .join("")
      .replace(/\s+/g, " ")
      .trim();
    if (words) lines.push(words);
  }
  return lines;
}

/** The slide's title placeholder, if it has one: its words, and its XML. */
function titleOf(xml: string): { title: string | null; shape: string } | null {
  for (const sp of xml.matchAll(/<p:sp\b[\s\S]*?<\/p:sp>/g)) {
    if (/<p:ph\b[^>]*type="(title|ctrTitle)"/.test(sp[0])) {
      return { title: paragraphs(sp[0]).join(" ") || null, shape: sp[0] };
    }
  }
  return null;
}

/** The slides' parts in the order the deck shows them. */
function slideOrder(parts: Record<string, Uint8Array>): string[] {
  const all = Object.keys(parts)
    .filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
    .sort((a, b) => Number(a.match(/(\d+)\.xml$/)![1]) - Number(b.match(/(\d+)\.xml$/)![1]));
  const presentation = parts["ppt/presentation.xml"];
  const rels = parts["ppt/_rels/presentation.xml.rels"];
  if (!presentation || !rels) return all;
  const targets = new Map<string, string>();
  for (const r of strFromU8(rels).matchAll(/<Relationship\b[^>]*>/g)) {
    const id = r[0].match(/\bId="([^"]+)"/)?.[1];
    const target = r[0].match(/\bTarget="([^"]+)"/)?.[1];
    if (id && target) targets.set(id, `ppt/${target.replace(/^\/?ppt\//, "").replace(/^\//, "")}`);
  }
  const listed = [...strFromU8(presentation).matchAll(/<p:sldId\b[^>]*\br:id="([^"]+)"/g)]
    .map((m) => targets.get(m[1]!))
    .filter((n): n is string => !!n && n in parts);
  return listed.length > 0 ? listed : all;
}

/** One slide's title and its other words. */
function slideView(parts: Record<string, Uint8Array>, name: string, i: number): SlideView {
  const xml = strFromU8(parts[name]!);
  const found = titleOf(xml);
  // The title is shown once, above the slide's other words.
  return { number: i + 1, title: found?.title ?? null, lines: paragraphs(found ? xml.replace(found.shape, "") : xml) };
}

const SLIDE_PART = /^ppt\/slides\/slide\d+\.xml$/;

export function readSlides(file: Uint8Array): SlidesReading {
  const parts = unzipWithinLimits(file, (name) => name === "ppt/presentation.xml" || name === "ppt/_rels/presentation.xml.rels" || SLIDE_PART.test(name));
  if (!parts || !parts["ppt/presentation.xml"]) return { ok: false, problem: "unreadable" };
  const order = slideOrder(parts);
  const slides = order.slice(0, SLIDES_SHOWN).map((name, i): SlideView => {
    const view = slideView(parts, name, i);
    return { ...view, lines: view.lines.slice(0, LINES_PER_SLIDE) };
  });
  return { ok: true, slides, moreSlides: Math.max(0, order.length - SLIDES_SHOWN) };
}

/** A slide with all its words and its speaker notes' words. */
export type SlideWords = SlideView & { notes: string[] };

/**
 * The speaker notes of a slide: the notes page its relationships name
 * (ppt/slides/_rels/slideN.xml.rels, a relationship of type notesSlide), and
 * the words of that page's body placeholder.
 */
function notesOf(parts: Record<string, Uint8Array>, slide: string): string[] {
  // Only the file's own parts: a name such as "__proto__" in a crafted file must not reach the object's prototype.
  const own = (name: string) => (Object.hasOwn(parts, name) ? parts[name]! : null);
  const rels = own(slide.replace(/^ppt\/slides\//, "ppt/slides/_rels/") + ".rels");
  if (!rels) return [];
  for (const r of strFromU8(rels).matchAll(/<Relationship\b[^>]*>/g)) {
    if (!/\bType="[^"]*\/notesSlide"/.test(r[0])) continue;
    const target = r[0].match(/\bTarget="([^"]+)"/)?.[1];
    if (!target) continue;
    const part = target.startsWith("/") ? target.slice(1) : `ppt/${target.replace(/^(\.\.\/)+/, "")}`;
    const notes = own(part);
    const xml = notes ? strFromU8(notes) : "";
    return [...xml.matchAll(/<p:sp\b[\s\S]*?<\/p:sp>/g)].filter((sp) => /<p:ph\b[^>]*type="body"/.test(sp[0])).flatMap((sp) => paragraphs(sp[0]));
  }
  return [];
}

/**
 * Every slide of an uploaded PowerPoint file with all its words and its
 * speaker notes, with none of the Workspace's limits on what it shows, for
 * Rahat's sort of a leaver's working files (lib/leaving/file-sort-input.ts);
 * null when the file cannot be read.
 */
export function readSlideWords(file: Uint8Array): SlideWords[] | null {
  const parts = unzipWithinLimits(
    file,
    (name) =>
      name === "ppt/presentation.xml" ||
      name === "ppt/_rels/presentation.xml.rels" ||
      SLIDE_PART.test(name) ||
      /^ppt\/slides\/_rels\/slide\d+\.xml\.rels$/.test(name) ||
      /^ppt\/notesSlides\/notesSlide\d+\.xml$/.test(name),
  );
  if (!parts || !parts["ppt/presentation.xml"]) return null;
  return slideOrder(parts).map((name, i) => ({ ...slideView(parts, name, i), notes: notesOf(parts, name) }));
}
