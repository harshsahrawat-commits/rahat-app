/**
 * What a child's memory page shows from Rahat (the owner, 14 December 2026):
 * "What colleagues know", Rahat's short lines repeating notes for the record,
 * each naming the note it comes from, with Wrong; and "What the numbers
 * show", pattern lines worded from their numbers and dates, each naming the
 * records behind it, with Not useful. The database hands each reader only the
 * rows they may read (child_note_lines and child_patterns, migration
 * 20261214030000), so this reads and words, and decides nothing. A pattern
 * line the family was told about says who told them and when, and one Rahat
 * sent on its own can be marked "shouldn't have gone" (pattern_tellings,
 * migration 20261214070000, read under the same rule as the line).
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { readData } from "@/lib/supabase/read-guard";
import { dayWithWeekday } from "@/lib/school/dates";
import { addDays, todayInIndia } from "@/lib/attendance/register";
import { INFO_DAYS } from "@/lib/waiting/information";
import { patternLine, type FoundPattern } from "./patterns";
import { childAttendanceHref, isAttendanceLine } from "./child-attendance";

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
  /** Under a pattern line the child's family was told about: who told them and when. */
  toldByTeacher: (who: string, when: string) => `${who} told the family on ${when}.`,
  toldByRahat: (section: string | null, when: string) =>
    section ? `Rahat told the family on ${when}, for ${section}'s school team.` : `Rahat told the family on ${when}, for the school team.`,
  toldWrong: (when: string) => `Marked "shouldn't have gone" on ${when}. Rahat no longer tells families at this school on its own; a teacher is asked first.`,
  // button-words-allow: the same action and words as on a note the family was told about (components/memory/copy.ts), so one name for one action
  wrongTold: "Shouldn't have gone",
  wrongToldAria: "Mark what Rahat told the family as something that shouldn't have gone",
  wrongToldQuestion:
    "Mark this as something the family shouldn't have been told? They keep what they read, but from now on Rahat no longer tells families at this school on its own: a teacher is asked first.",
  wrongToldConfirm: "Mark it",
  wrongTolding: "Marking…",
  cancel: "Cancel",
  /** Lines the family was told about whose pattern is no longer on the page (it ended, or this reader hid it). */
  toldHeading: "Told the family",
  toldHint: "Lines the family was told about in the last 30 days that are no longer shown above.",
} as const;

export type RahatLineView = { id: string; text: string; from: string };
/** What the child's family was told about a pattern line: Rahat's own send or the Class teacher's, and whether it was marked "shouldn't have gone". */
export type PatternTold = { tellingId: string; byRahat: boolean; sentByName: string | null; sectionLabel: string | null; sentAt: string; wrongAt: string | null };

/** href: where the records behind it are: the marks table on the child's page, or the child's attendance page. told: the family was told about it. */
export type PatternView = { id: string; text: string; proof: string; href?: string; told?: PatternTold };

/** A line the family was told about whose pattern is no longer shown: the words they read, and who told them. */
export type ToldView = { words: string; told: PatternTold };


const dayOf = (iso: string) => {
  const d = todayInIndia(new Date(iso));
  return dayWithWeekday(d) ?? d;
};

/** The line under a pattern line the family was told about, in words. */
export function patternToldLine(told: PatternTold): string {
  const on = dayOf(told.sentAt);
  return told.byRahat ? RAHAT_LINES_COPY.toldByRahat(told.sectionLabel, on) : RAHAT_LINES_COPY.toldByTeacher(told.sentByName ?? "The Class teacher", on);
}

/** The line once Rahat's send was marked "shouldn't have gone", in words; null until then. */
export function patternWrongLine(told: PatternTold): string | null {
  return told.wrongAt ? RAHAT_LINES_COPY.toldWrong(dayOf(told.wrongAt)) : null;
}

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
  now: Date = new Date(),
  /** The school's address, for the link from an attendance line to the child's attendance page. */
  slug?: string,
): Promise<{ lines: RahatLineView[]; patterns: PatternView[]; told: ToldView[] }> {
  const [lines, patterns, tellings] = await Promise.all([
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
    supabase
      .from("pattern_tellings")
      .select("id, pattern_id, words, sent_as, sent_by_name, section_label, sent_at, wrong_at")
      .eq("school_id", schoolId)
      .eq("student_id", studentId)
      .eq("state", "sent")
      .order("sent_at", { ascending: false }),
  ]);
  const lineRows = readData(lines) ?? [];
  const patternRows = readData(patterns) ?? [];
  // A line is told to a family once, so at most one sent telling per pattern.
  const toldOf = new Map<string, PatternTold>();
  const toldRows: { patternId: string | null; words: string; told: PatternTold }[] = [];
  for (const t of readData(tellings) ?? []) {
    if (!t.sent_at) continue;
    const told: PatternTold = {
      tellingId: t.id,
      byRahat: t.sent_as === "rahat",
      sentByName: t.sent_by_name,
      sectionLabel: t.section_label,
      sentAt: t.sent_at,
      wrongAt: t.wrong_at,
    };
    if (t.pattern_id) toldOf.set(t.pattern_id, told);
    toldRows.push({ patternId: t.pattern_id, words: t.words, told });
  }
  const keptFrom = addDays(todayInIndia(now), -(INFO_DAYS - 1));
  const shown = new Set(patternRows.filter((p) => (SHOWN_KINDS as readonly string[]).includes(p.kind)).map((p) => p.id));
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
        // The marks behind a falling line are in the table below; the days
        // behind an attendance line are on the child's attendance page (Harsh, 16 December 2026).
        if (kind === "marks_falling") view.href = `#${CHILD_MARKS_ANCHOR}`;
        else if (slug && isAttendanceLine(kind)) view.href = childAttendanceHref(slug, studentId, p.id);
        const told = toldOf.get(p.id);
        if (told) view.told = told;
        return view;
      }),
    // What the family read stays in reach of "Shouldn't have gone" after its
    // line ends or this reader hides it, for as long as the family's list keeps it.
    told: toldRows
      // The family's own rule (toldItems() in lib/waiting/told-items.ts): sent on one of the last INFO_DAYS days in India.
      .filter((t) => !(t.patternId && shown.has(t.patternId)) && todayInIndia(new Date(t.told.sentAt)) >= keptFrom)
      .map((t) => ({ words: t.words, told: t.told })),
  };
}
