/**
 * What a child's memory page shows from Rahat (the owner, 14 December 2026):
 * "What colleagues know", Rahat's short lines repeating notes for the record,
 * each naming the note it comes from, with Wrong; and "What the numbers
 * show", pattern lines worded from their numbers and dates, each naming the
 * records behind it, with Not useful. The database hands each reader only the
 * rows they may read (child_note_lines and child_patterns, migration
 * 20261214030000), so this reads and words, and decides nothing.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { readData } from "@/lib/supabase/read-guard";
import { patternLine, type FoundPattern } from "./patterns";

type Db = SupabaseClient<Database>;

export const RAHAT_LINES_COPY = {
  colleaguesHeading: "What colleagues know",
  colleaguesHint: (first: string) => `Rahat repeats what colleagues wrote for the record about ${first}, in fewer words. Press Wrong if a line does not say what the note says: it goes for everyone.`,
  numbersHeading: "What the numbers show",
  numbersHint: (first: string) => `Found each night in ${first}'s marks and attendance. A line goes by itself once it is no longer true.`,
  rahat: "Rahat",
  wrong: "Wrong",
  notUseful: "Not useful",
  wrongDone: "Hidden for everyone",
  hiddenDone: "Hidden for you",
  noneYet: "Nothing yet.",
} as const;

export type RahatLineView = { id: string; text: string; from: string };
/** href: where the records behind it are, when they are on the child's page (the marks table). */
export type PatternView = { id: string; text: string; proof: string; href?: string };

/** The child's marks table on the same page (app/[school]/marks/ChildMarks.tsx). */
export const CHILD_MARKS_ANCHOR = "child-marks";

/** Every kind the nightly checks write (lib/memory/patterns.ts); a kind left out here would vanish from the page in silence. */
const SHOWN_KINDS = ["marks_falling", "weekday_absence", "long_absence", "attendance_below_rule"] as const satisfies readonly FoundPattern["kind"][];

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"];

function short(isoDay: string): string {
  const d = new Date(`${isoDay}T00:00:00Z`);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

/** The records behind a pattern, in a few words. */
function proofOf(kind: FoundPattern["kind"], facts: Record<string, unknown>): string {
  if (kind === "marks_falling") return `Tests on ${(facts.dates as string[]).map(short).join(", ")}`;
  if (kind === "weekday_absence") {
    const dates = facts.dates as string[];
    return `${WEEKDAYS[facts.weekday as number]} from ${short(dates[0])} to ${short(dates[dates.length - 1])}`;
  }
  if (kind === "attendance_below_rule") return `${facts.marked as number} school days marked to ${short(facts.until as string)}`;
  return `School days from ${short(facts.from as string)} to ${short(facts.to as string)}`;
}

export async function readChildPageLines(
  supabase: Db,
  schoolId: string,
  studentId: string,
  first: string,
): Promise<{ lines: RahatLineView[]; patterns: PatternView[] }> {
  const [lines, patterns] = await Promise.all([
    supabase
      .from("child_note_lines")
      .select("id, body, note_id, record_notes(writer_name, about_on)")
      .eq("school_id", schoolId)
      .eq("student_id", studentId)
      .order("made_at", { ascending: true }),
    supabase
      .from("child_patterns")
      .select("id, kind, facts, found_on")
      .eq("school_id", schoolId)
      .eq("student_id", studentId)
      .order("found_on", { ascending: false }),
  ]);
  const lineRows = readData(lines) ?? [];
  const patternRows = readData(patterns) ?? [];
  return {
    lines: lineRows.map((l) => {
      const note = (Array.isArray(l.record_notes) ? l.record_notes[0] : l.record_notes) as { writer_name: string; about_on: string } | null;
      return { id: l.id, text: l.body, from: note ? `From ${note.writer_name}'s note of ${short(note.about_on)}` : "From a note" };
    }),
    patterns: patternRows
      .filter((p) => (SHOWN_KINDS as readonly string[]).includes(p.kind))
      .map((p) => {
        const kind = p.kind as FoundPattern["kind"];
        const facts = (p.facts ?? {}) as Record<string, unknown>;
        const view: PatternView = { id: p.id, text: patternLine({ kind, facts }, first), proof: proofOf(kind, facts) };
        // The marks behind a falling line are in the table below; the attendance register has no one-child view yet.
        if (kind === "marks_falling") view.href = `#${CHILD_MARKS_ANCHOR}`;
        return view;
      }),
  };
}
