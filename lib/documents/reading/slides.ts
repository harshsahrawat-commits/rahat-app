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

// The XML is scanned with indexOf, not with patterns such as /<p:sp\b[\s\S]*?<\/p:sp>/g:
// a crafted file whose tags never close made each pattern rescan to the end of
// the part from every opening tag, so a few MB held the server for minutes (#1347).
// Here a missing ">" or closing tag ends the search at once.

/** Whether a `<name` tag (not `<namePr`) starts exactly at `at`. */
function opensAt(xml: string, name: string, at: number): boolean {
  if (!xml.startsWith(`<${name}`, at)) return false;
  const after = xml[at + name.length + 1];
  return after === undefined || after === ">" || after === "/" || /\s/.test(after);
}

/** Where the next `<name` tag starts at or after `from`, or -1. */
function nextOpen(xml: string, name: string, from: number): number {
  const start = `<${name}`;
  for (let at = xml.indexOf(start, from); at !== -1; at = xml.indexOf(start, at + start.length)) {
    if (opensAt(xml, name, at)) return at;
  }
  return -1;
}

/** Each opening (or empty) `<name …>` tag, whole. */
function openTags(xml: string, name: string): string[] {
  const tags: string[] = [];
  for (let at = nextOpen(xml, name, 0); at !== -1; ) {
    const end = xml.indexOf(">", at);
    if (end === -1) break;
    tags.push(xml.slice(at, end + 1));
    at = nextOpen(xml, name, end + 1);
  }
  return tags;
}

/** Each `<name …>…</name>` element, whole, up to its first closing tag; an empty `<name/>` is left out. */
function elements(xml: string, name: string): string[] {
  const close = `</${name}>`;
  const found: string[] = [];
  for (let at = nextOpen(xml, name, 0); at !== -1; ) {
    const open = xml.indexOf(">", at);
    if (open === -1) break;
    if (xml[open - 1] === "/") {
      at = nextOpen(xml, name, open + 1);
      continue;
    }
    const end = xml.indexOf(close, open);
    if (end === -1) break;
    found.push(xml.slice(at, end + close.length));
    at = nextOpen(xml, name, end + close.length);
  }
  return found;
}

/** The words of one paragraph's runs, a line break kept as a space. */
function runWords(p: string): string {
  let words = "";
  for (let at = p.indexOf("<a:"); at !== -1; ) {
    if (p.startsWith("<a:t>", at)) {
      const end = p.indexOf("</a:t>", at + 5);
      if (end === -1) break;
      words += unescapeXml(p.slice(at + 5, end));
      at = p.indexOf("<a:", end + 6);
    } else if (opensAt(p, "a:br", at)) {
      const end = p.indexOf(">", at);
      if (end === -1) break;
      if (p[end - 1] === "/") words += " ";
      at = p.indexOf("<a:", end + 1);
    } else {
      at = p.indexOf("<a:", at + 3);
    }
  }
  return words;
}

/** The words of each paragraph in a piece of slide XML, a line break kept as a space. */
function paragraphs(xml: string): string[] {
  const lines: string[] = [];
  for (const p of elements(xml, "a:p")) {
    const words = runWords(p.slice(p.indexOf(">") + 1)).replace(/\s+/g, " ").trim();
    if (words) lines.push(words);
  }
  return lines;
}

/** Whether a shape is a placeholder of one of these types. */
function placeholderIs(shape: string, types: RegExp): boolean {
  return openTags(shape, "p:ph").some((tag) => types.test(tag));
}

/** The slide's title placeholder, if it has one: its words, and its XML. */
function titleOf(xml: string): { title: string | null; shape: string } | null {
  for (const sp of elements(xml, "p:sp")) {
    if (placeholderIs(sp, /type="(title|ctrTitle)"/)) {
      return { title: paragraphs(sp).join(" ") || null, shape: sp };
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
  for (const r of openTags(strFromU8(rels), "Relationship")) {
    const id = r.match(/\bId="([^"]+)"/)?.[1];
    const target = r.match(/\bTarget="([^"]+)"/)?.[1];
    if (id && target) targets.set(id, `ppt/${target.replace(/^\/?ppt\//, "").replace(/^\//, "")}`);
  }
  const listed = openTags(strFromU8(presentation), "p:sldId")
    .map((tag) => targets.get(tag.match(/\br:id="([^"]+)"/)?.[1] ?? ""))
    .filter((n): n is string => !!n && Object.hasOwn(parts, n));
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
  for (const r of openTags(strFromU8(rels), "Relationship")) {
    if (!/\bType="[^"]*\/notesSlide"/.test(r)) continue;
    const target = r.match(/\bTarget="([^"]+)"/)?.[1];
    if (!target) continue;
    const part = target.startsWith("/") ? target.slice(1) : `ppt/${target.replace(/^(\.\.\/)+/, "")}`;
    const notes = own(part);
    const xml = notes ? strFromU8(notes) : "";
    return elements(xml, "p:sp")
      .filter((sp) => placeholderIs(sp, /type="body"/))
      .flatMap((sp) => paragraphs(sp));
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
