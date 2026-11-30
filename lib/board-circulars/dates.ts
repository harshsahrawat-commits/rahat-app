/**
 * The date a circular asks schools to act by, read in code from the circular's
 * own words (docs/board-circulars.md, "The reader"): the reader quotes the
 * sentence that gives the last date, word for word, and this finds the date
 * in it. A model never works the date out: "by 30.11.2026" is read here, and
 * a quote with no date in it gives none.
 *
 * CBSE writes its dates as 30.11.2026, 30/11/2026, 30-11-2026, 30th November
 * 2026, 30 November, 2026 or November 30, 2026. When the quote gives several
 * ("from 01.12.2026 to 15.12.2026"), the last day is the one to act by.
 *
 * Pure.
 */

const MONTHS: Record<string, number> = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4, may: 5, jun: 6, june: 6,
  jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, october: 10,
  nov: 11, november: 11, dec: 12, december: 12,
};

function iso(year: number, month: number, day: number): string | null {
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null;
  return d.toISOString().slice(0, 10);
}

/** Every real date in the words, as YYYY-MM-DD, in no particular order. */
export function datesIn(words: string): string[] {
  const found: string[] = [];
  const add = (d: string | null) => d && found.push(d);
  for (const m of words.matchAll(/\b(\d{1,2})[./-](\d{1,2})[./-](\d{4})\b/g)) add(iso(Number(m[3]), Number(m[2]), Number(m[1])));
  const month = Object.keys(MONTHS).join("|");
  for (const m of words.matchAll(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${month})\\.?,?\\s+(\\d{4})\\b`, "gi"))) {
    add(iso(Number(m[3]), MONTHS[m[2]!.toLowerCase()]!, Number(m[1])));
  }
  for (const m of words.matchAll(new RegExp(`\\b(${month})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})\\b`, "gi"))) {
    add(iso(Number(m[3]), MONTHS[m[1]!.toLowerCase()]!, Number(m[2])));
  }
  return found;
}

/**
 * The day to act by from the quoted sentence: its latest date, when that falls
 * after the circular's own date (a deadline is never before the circular) and
 * within a year of it. Null otherwise.
 */
export function actByFrom(quote: string | null, publishedOn: string | null): string | null {
  if (!quote) return null;
  const dates = datesIn(quote).sort();
  const last = dates[dates.length - 1];
  if (!last) return null;
  if (publishedOn) {
    if (last < publishedOn) return null;
    const yearLater = `${Number(publishedOn.slice(0, 4)) + 1}${publishedOn.slice(4)}`;
    if (last > yearLater) return null;
  }
  return last;
}
