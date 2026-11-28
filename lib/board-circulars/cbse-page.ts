/**
 * Reading CBSE's "Latest @ CBSE" list off its home page
 * (https://www.cbse.gov.in/cbsenew/cbse.html; docs/board-circulars.md): the
 * one place CBSE posts each new circular. The list is plain HTML in the page,
 * one `<li>` per entry, newest first (mostly), with older entries left in
 * HTML comments. Each live entry holds a link (usually a PDF), the title as
 * its words with the file's size in brackets, and the date as dd/mm/yyyy,
 * mostly just after the link and sometimes inside it; a few carry no date,
 * and a few carry a second link ("Click here to apply").
 *
 * An entry is known by its first link: CBSE gives no other key. Relative
 * links are resolved against the page's own address.
 *
 * Pure: no fetch, no Supabase.
 */

export const CBSE_PAGE_URL = "https://www.cbse.gov.in/cbsenew/cbse.html";

export type ListEntry = {
  /** The entry's first link, absolute: how Rahat knows the circular. */
  url: string;
  /** The link's words, without the file size or the date. */
  title: string;
  /** The date beside the entry, YYYY-MM-DD, or null when it has none. */
  publishedOn: string | null;
  /** Whether the link is a PDF Rahat can keep a copy of. */
  isPdf: boolean;
};

const NAMED: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
};

/** The page's entities as characters: &amp;, &nbsp;, &#8217; and the like. */
export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (whole, name: string) => {
    if (name[0] === "#") {
      const code = name[1] === "x" || name[1] === "X" ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    }
    return NAMED[name.toLowerCase()] ?? whole;
  });
}

/** Tags out, entities decoded, spaces collapsed. */
function plainText(html: string): string {
  return decodeEntities(html.replace(/<[^>]*>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

const DATE = /\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/;

/** The first dd/mm/yyyy in the words as YYYY-MM-DD, or null when there is none or it is no real day. */
export function dateIn(text: string): string | null {
  const m = DATE.exec(text);
  if (!m) return null;
  const [day, month, year] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null;
  return d.toISOString().slice(0, 10);
}

/** The link's words as a title: no file size "(1.36 MB)", no date, no trailing dash or bar. */
function cleanTitle(words: string): string {
  return words
    .replace(new RegExp(DATE.source, "g"), " ")
    .replace(/\(\s*\d+(?:\.\d+)?\s*(?:KB|MB|GB)\s*\)/gi, " ")
    .replace(/\s+/g, " ")
    .replace(/[\s|:–—-]+$/u, "")
    .trim();
}

/**
 * The list's live entries, in the page's order, each link once. Empty when the
 * page no longer carries the list, which the watcher reports as a failure: a
 * changed page must never look like a quiet day.
 */
export function parseLatest(html: string, pageUrl = CBSE_PAGE_URL): ListEntry[] {
  const heading = html.search(/Latest\s*@\s*CBSE/i);
  if (heading < 0) return [];
  const open = html.indexOf("<ul", heading);
  if (open < 0) return [];
  const close = html.indexOf("</ul>", open);
  const list = (close < 0 ? html.slice(open) : html.slice(open, close)).replace(/<!--[\s\S]*?-->/g, "");

  const entries: ListEntry[] = [];
  const seen = new Set<string>();
  for (const item of list.split(/<li\b/i).slice(1)) {
    const link = /<a\b[^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i.exec(item);
    if (!link) continue;
    let url: string;
    try {
      url = new URL(decodeEntities(link[1]!.trim()), pageUrl).toString();
    } catch {
      continue;
    }
    if (!/^https?:\/\//i.test(url) || seen.has(url)) continue;
    const words = plainText(link[2]!);
    const title = cleanTitle(words);
    if (title === "") continue;
    seen.add(url);
    entries.push({
      url,
      title: title.slice(0, 500),
      // The date sits after the link mostly, inside it sometimes: the entry's first.
      publishedOn: dateIn(plainText(item)),
      isPdf: /\.pdf$/i.test(new URL(url).pathname),
    });
  }
  return entries;
}
