/**
 * A small reader of the XML inside an uploaded PowerPoint file, for making a
 * Rahat presentation from it (./import.ts; the slides plan, pull request 7).
 * A PowerPoint file's parts are XML written by an app, so this reads
 * elements, their attributes and their words, and nothing else: no DOCTYPE,
 * no entities beyond XML's own five and numbered characters, no fetching of
 * anything a file names. A part that is not well formed reads as null.
 *
 * Elements keep their prefixed names as written (p:sp, a:t), as PowerPoint
 * writes the same prefixes in every file. Pure.
 */

export type XmlElement = { name: string; attrs: Record<string, string>; kids: XmlNode[] };
export type XmlNode = XmlElement | string;

const ENTITIES: Record<string, string> = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };

/** XML's escaped characters, back to themselves; a number that is no character is dropped. */
export function unescapeXml(s: string): string {
  return s.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|lt|gt|amp|quot|apos);/g, (_, e: string) => {
    if (e[0] !== "#") return ENTITIES[e]!;
    const code = e[1] === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
  });
}

const TOKEN = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<!DOCTYPE[^>]*>|<\/([^\s>]+)\s*>|<([^\s/>!?]+)((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
const ATTR = /([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

/** A part's XML as its root element, or null when its tags do not open and close in order. */
export function parseXml(xml: string): XmlElement | null {
  const root: XmlElement = { name: "", attrs: {}, kids: [] };
  const stack: XmlElement[] = [root];
  let used = 0;
  for (const m of xml.matchAll(TOKEN)) {
    if (m.index !== used) return null;
    used = m.index + m[0].length;
    const top = stack[stack.length - 1]!;
    if (m[1] !== undefined) {
      top.kids.push(m[1]);
    } else if (m[2] !== undefined) {
      if (stack.length < 2 || top.name !== m[2]) return null;
      stack.pop();
    } else if (m[3] !== undefined) {
      const attrs: Record<string, string> = {};
      for (const a of m[4]!.matchAll(ATTR)) attrs[a[1]!] = unescapeXml(a[2] ?? a[3] ?? "");
      const el: XmlElement = { name: m[3], attrs, kids: [] };
      top.kids.push(el);
      if (!m[5]) stack.push(el);
    } else if (m[6] !== undefined) {
      if (stack.length > 1) top.kids.push(unescapeXml(m[6]));
      else if (m[6].trim() !== "") return null;
    }
  }
  if (used !== xml.length || stack.length !== 1) return null;
  const first = root.kids.find((k): k is XmlElement => typeof k !== "string");
  return first ?? null;
}

/** An element's child elements, all or of one name. */
export function kids(el: XmlElement | null | undefined, name?: string): XmlElement[] {
  if (!el) return [];
  return el.kids.filter((k): k is XmlElement => typeof k !== "string" && (name === undefined || k.name === name));
}

/** An element's first child of a name, or a path of names one inside the next. */
export function kid(el: XmlElement | null | undefined, ...path: string[]): XmlElement | null {
  let at: XmlElement | null = el ?? null;
  for (const name of path) {
    if (!at) return null;
    at = kids(at, name)[0] ?? null;
  }
  return at;
}

/** Every element of a name anywhere inside an element, in document order. */
export function descendants(el: XmlElement | null | undefined, name: string): XmlElement[] {
  const out: XmlElement[] = [];
  const walk = (e: XmlElement) => {
    for (const k of kids(e)) {
      if (k.name === name) out.push(k);
      walk(k);
    }
  };
  if (el) walk(el);
  return out;
}

/** The words directly inside an element. */
export function textOf(el: XmlElement | null | undefined): string {
  if (!el) return "";
  return el.kids.filter((k): k is string => typeof k === "string").join("");
}

/** An attribute read as a whole number, or null. */
export function intAttr(el: XmlElement | null | undefined, name: string): number | null {
  const v = el?.attrs[name];
  if (v === undefined || !/^-?\d+$/.test(v)) return null;
  return Number(v);
}
