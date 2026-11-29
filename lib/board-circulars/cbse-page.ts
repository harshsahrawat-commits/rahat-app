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

/** The last dd/mm/yyyy in the words, as dateIn reads it. */
function lastDateIn(text: string): string | null {
  const all = text.match(new RegExp(DATE.source, "g"));
  return all ? dateIn(all[all.length - 1]!) : null;
}

/**
 * The link's words as a title: no file size "(1.36 MB)", no trailing dash or
 * bar, and no date when the date is the whole tail of the link (the posting
 * date put inside it); a date within the words ("till 15/12/2026 for ...") stays.
 */
function cleanTitle(words: string): string {
  return words
    .replace(new RegExp(`(?:${DATE.source}[\\s|:–—-]*)+$`, "u"), " ")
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
  // Comments out first, from the whole page: old markup CBSE leaves in them
  // can hold a <ul> or a </ul> that would cut the live list short.
  const live = html.replace(/<!--[\s\S]*?-->/g, "");
  const heading = live.search(/Latest\s*@\s*CBSE/i);
  if (heading < 0) return [];
  const open = live.indexOf("<ul", heading);
  if (open < 0) return [];
  const close = live.indexOf("</ul>", open);
  const list = close < 0 ? live.slice(open) : live.slice(open, close);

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
      // Whole characters, trimmed after the cut: the table refuses a title with a space at either end.
      title: Array.from(title).slice(0, 500).join("").trim(),
      // The date sits after the links mostly, at the end of the first link
      // sometimes. Outside every link first (a second link, "Admit Card
      // 12/10/2026", carries its own date), then the first link's last date,
      // so a last date in the title ("till 15/12/2026") is not taken for the
      // day it was posted.
      publishedOn: dateIn(plainText(item.replace(/<a\b[\s\S]*?<\/a>/gi, " "))) ?? lastDateIn(words),
      isPdf: /\.pdf$/i.test(new URL(url).pathname),
    });
  }
  return entries;
}
