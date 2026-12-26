/**
 * Reading a notice's families in a big school whole. The database's web
 * interface answers at most 1,000 rows for one request (max_rows in
 * supabase/config.toml) and leaves the rest out without saying so, and it
 * refuses an address that names too many ids ("URI too long", #442). NextGen
 * alone has 3,500 children, so a whole-school notice's slips, signed copies
 * and names are read here a page at a time, in a fixed order so no page
 * repeats or skips a row, and ids go in pieces small enough for one address
 * (as app/[school]/cover/read.ts and lib/documents/section-cards.ts do).
 */

import { readData } from "@/lib/supabase/read-guard";

/** The most rows one request answers (supabase/config.toml, max_rows). */
const PAGE_SIZE = 1000;

/** Ids one request names: a short enough address (#442, #456). */
export const IDS_PER_READ = 50;

/**
 * Every row of a read, page by page: `page` builds the same ordered query for
 * the rows from..to. A failed page throws (readData()).
 */
export async function everyPage<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; ) {
    const got = readData(await page(from, from + PAGE_SIZE - 1)) ?? [];
    rows.push(...got);
    if (got.length < PAGE_SIZE) return rows;
    from += got.length;
  }
}

/** A list cut into pieces of at most `size`. */
export function inPieces<T>(list: readonly T[], size = IDS_PER_READ): T[][] {
  const pieces: T[][] = [];
  for (let i = 0; i < list.length; i += size) pieces.push(list.slice(i, i + size));
  return pieces;
}
