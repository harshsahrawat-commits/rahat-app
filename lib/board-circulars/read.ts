/**
 * The board's circulars for the signed-in person (docs/board-circulars.md,
 * "Who receives them"): each circular Rahat kept with its reading, the newest
 * first. Row-level security answers whose they are: a CBSE school's
 * principal, vice principal and admin, and whoever else holds "Receive the
 * board's circulars" for the whole school (boards_i_follow()); anyone else
 * reads none.
 *
 * Read by the Board circulars page, "Waiting for you" and "For your
 * information" (lib/board-circulars/items.ts), and the principal's home tile.
 * A failed read throws (readData), never an empty list that would tell a
 * principal CBSE sent nothing.
 *
 * Server-only.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { readData } from "@/lib/supabase/read-guard";
import type { Action, Stage } from "./judgments";

export type CircularReading = {
  /** The two plain lines, joined by a line break. */
  summary: string;
  action: Action;
  /** YYYY-MM-DD, only when `action` is "by_date". */
  actBy: string | null;
  stages: Stage[];
  everyClass: boolean;
  aboutAssessment: boolean;
};

export type BoardCircular = {
  id: string;
  board: "cbse";
  title: string;
  /** The date CBSE's list gives it, YYYY-MM-DD, or null. */
  publishedOn: string | null;
  /** When Rahat kept it, an ISO time. */
  foundAt: string;
  /** Whether Rahat holds its copy; a link that is not a PDF is shown by its title alone. */
  hasCopy: boolean;
  /** Null until it is read, and for good when it could not be. */
  reading: CircularReading | null;
};

/** The most circulars any read returns: a school year of CBSE's is about a hundred and fifty. */
export const MOST_CIRCULARS = 300;

/**
 * The person's circulars, the newest first: since `since` (an ISO time) when
 * given, at most `limit`.
 */
export async function readBoardCirculars(
  supabase: SupabaseClient<Database>,
  { since = null, limit = MOST_CIRCULARS }: { since?: string | null; limit?: number } = {},
): Promise<BoardCircular[]> {
  let q = supabase
    .from("board_circulars")
    .select("id, board, title, published_on, found_at, file_path, board_circular_readings(summary, action, act_by, stages, every_class, about_assessment, read_at)")
    .order("found_at", { ascending: false })
    .order("id", { ascending: true })
    .limit(Math.min(limit, MOST_CIRCULARS));
  if (since) q = q.gte("found_at", since);
  const rows = readData(await q) ?? [];
  return rows.map((r) => {
    // Write-once: a circular is read once; were there ever two, the first stands.
    const reading = [...(r.board_circular_readings ?? [])].sort((a, b) => a.read_at.localeCompare(b.read_at))[0];
    return {
      id: r.id,
      board: r.board as "cbse",
      title: r.title,
      publishedOn: r.published_on,
      foundAt: r.found_at,
      hasCopy: r.file_path !== null,
      reading: reading
        ? {
            summary: reading.summary,
            action: reading.action as Action,
            actBy: reading.act_by,
            stages: reading.stages as Stage[],
            everyClass: reading.every_class,
            aboutAssessment: reading.about_assessment,
          }
        : null,
    };
  });
}

/** The watcher's last check of the board's page, for "Rahat couldn't check CBSE today"; null before the first. */
export type LastCheck = { checkedAt: string; failed: boolean };

/** The newest row of board_checks the person may read (the same receivers as the circulars). */
export async function readLastBoardCheck(supabase: SupabaseClient<Database>): Promise<LastCheck | null> {
  const rows = readData(await supabase.from("board_checks").select("checked_at, outcome").order("checked_at", { ascending: false }).limit(1)) ?? [];
  const last = rows[0];
  return last ? { checkedAt: last.checked_at, failed: last.outcome === "failed" } : null;
}

/** Whether the words are found in the circular's title or its lines: the page's search, case aside. */
export function circularMatches(c: Pick<BoardCircular, "title" | "reading">, words: string): boolean {
  const terms = words.toLowerCase().split(/\s+/).filter((t) => t !== "");
  const text = `${c.title}\n${c.reading?.summary ?? ""}`.toLowerCase();
  return terms.every((t) => text.includes(t));
}
