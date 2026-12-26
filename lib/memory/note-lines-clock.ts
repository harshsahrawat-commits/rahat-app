/**
 * Rahat's lines repeating notes for the record on Rahat's clock (the child's
 * memory page, the owner 14 December 2026; lib/memory/note-lines.ts): each
 * hour, the current notes on a child not yet read (child_notes_to_read(),
 * oldest first) go through the reader, and child_note_lines_record() keeps
 * what passed, or records that the note had nothing to repeat, so a note is
 * read once. OFF until the reader passes its bank (noteLinesEnabled()).
 *
 * Only the note's words and its writer's name are sent (noteForLines()); the
 * child is "the child", so no child's name leaves Rahat for this. Counts
 * only, never a name, a word of a note or an id. Nothing here throws. A note
 * Claude answers with nothing readable (a refusal, an answer cut short) is
 * recorded as read with no lines, so it never comes back and never holds up
 * the notes after it; a note whose call failed (the service down, a timeout)
 * is counted and stays unread for the next hour.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { noteClaudeFailure } from "@/lib/claude-credit";
import { noteForLines, UnreadableLines, type NoteLinesRead, type NoteLinesReader } from "./note-lines";

type Db = SupabaseClient<Database>;

/** Notes one run reads: a few model calls, well inside the run. */
export const NOTES_PER_RUN = 20;

export type NoteLinesClockCounts = {
  /** Notes read and recorded, lines kept, lines the code dropped, notes that failed. */
  read: number;
  lines: number;
  dropped: number;
  failed: number;
  /** Notes Claude answered with nothing readable, recorded with no lines. */
  unreadable: number;
  /** The list of notes could not be read. */
  listFailed: boolean;
  usd: number;
};

export type NoteLinesClockOptions = {
  reader: NoteLinesReader;
  now?: () => number;
  /** No note starts at or after this moment (ms). */
  stopBy?: number;
  /** No answer is waited for past this moment (ms), so the run can be recorded before the function is stopped. */
  endBy?: number;
};

/** The reader's answer, or "late" once endBy passes; the call itself is left to its own timeout. */
function answerBefore(endBy: number | undefined, reading: Promise<NoteLinesRead>): Promise<NoteLinesRead | "late"> {
  if (endBy === undefined) return reading;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<"late">((resolve) => {
    timer = setTimeout(() => resolve("late"), Math.max(0, endBy - Date.now()));
  });
  return Promise.race([reading, late]).finally(() => clearTimeout(timer));
}

export async function runNoteLinesClock(db: Db, options: NoteLinesClockOptions): Promise<NoteLinesClockCounts> {
  const now = options.now ?? Date.now;
  const counts: NoteLinesClockCounts = { read: 0, lines: 0, dropped: 0, failed: 0, unreadable: 0, listFailed: false, usd: 0 };
  const { data, error } = await db.rpc("child_notes_to_read", { p_limit: NOTES_PER_RUN });
  if (error) {
    counts.listFailed = true;
    console.error("[clock] child_notes_to_read failed:", error.code, error.message);
    return counts;
  }
  for (const note of data ?? []) {
    if (now() >= (options.stopBy ?? Infinity)) return counts;
    try {
      const answer = await answerBefore(options.endBy, options.reader.read(noteForLines(note)));
      if (answer === "late") {
        counts.failed += 1;
        console.error("[clock] a note's lines came too late for this run");
        return counts;
      }
      counts.usd += answer.usd;
      const recorded = await db.rpc("child_note_lines_record", { p_note: note.note_id, p_lines: answer.lines, p_model: answer.model });
      if (recorded.error) throw new Error(`${recorded.error.code} ${recorded.error.message}`);
      counts.read += 1;
      counts.lines += answer.lines.length;
      counts.dropped += answer.dropped;
    } catch (e) {
      if (e instanceof UnreadableLines) {
        // Read once, with no lines: asking again would cost the same and hold up the notes after it.
        const recorded = await db.rpc("child_note_lines_record", { p_note: note.note_id, p_lines: [], p_model: "unreadable" });
        if (!recorded.error) {
          counts.unreadable += 1;
          continue;
        }
      }
      noteClaudeFailure(e);
      counts.failed += 1;
      console.error("[clock] a note's lines failed:", e instanceof Error ? e.message : "unknown error");
    }
  }
  return counts;
}

/** The run's outcome for clock_runs. */
export function noteLinesOutcome(counts: NoteLinesClockCounts): "ok" | "partial" | "failed" {
  if (counts.listFailed || (counts.failed > 0 && counts.read === 0)) return "failed";
  return counts.failed > 0 ? "partial" : "ok";
}
