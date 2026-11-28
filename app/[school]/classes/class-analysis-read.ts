/**
 * What a Class's page in Classes reads to set its Sections side by side
 * (Harsh, 27 November 2026, proposal 3; lib/marks/class-analytics.ts): each
 * Section's published results, as its own "How it is doing" pages read them
 * (readSectionResults), and its children's attendance over the same stretch,
 * counted as its "Attendance this term" page counts it (termAttendanceOf).
 *
 * The stretch is a term that has begun, or the whole session (analysisScope),
 * the same choice as on a Section's pages, so a figure here matches the page
 * it opens. Over the whole session attendance runs from the session's first
 * day to today. A Section whose register the person doesn't read
 * (registersRead: a principal in charge of other Classes, or one the admin
 * took attendance away from for that Section) is said to be so, without a
 * reason, rather than shown as a register never taken. Every read goes through the person's own sign-in, so
 * row-level security decides what comes back; a failed read throws
 * (readData), so the page shows "couldn't load", never a quiet zero.
 * Server-only.
 */

import { classComparison, type ClassComparison, type ClassSectionInput } from "@/lib/marks/class-analytics";
import { forChildren } from "@/lib/documents/section-cards";
import type { StaffActor } from "@/lib/school/staff-actor";
import { readSectionResults } from "../marks/results";
import { registersRead } from "./attendance-rules-read";
import type { ClassView } from "./read";
import { analysisScope, readSessionStart, readSessionTerms, termAttendanceOf, type Term } from "./section-parts";

export type ClassAnalysis = {
  comparison: ClassComparison;
  term: Term | null;
  /** The terms begun, to choose from. */
  begun: Term[];
};

/** The Class's Sections compared over the stretch asked for; null when the Class has no Section this session. */
export async function readClassAnalysis(
  actor: StaffActor,
  view: ClassView,
  today: string,
  asked: string | null,
  passMark: number | null,
): Promise<ClassAnalysis | null> {
  if (!view.sessionId || view.sections.length === 0) return null;
  const { supabase: db, schoolId } = actor;
  const [terms, sessionStart, readable] = await Promise.all([
    readSessionTerms(actor, view.sessionId),
    readSessionStart(actor, view.sessionId),
    registersRead(actor),
  ]);
  const { term, begun } = analysisScope(terms, today, asked);
  const from = term ? term.startsOn : sessionStart;
  const until = term && term.endsOn < today ? term.endsOn : today;

  const sections = await Promise.all(
    view.sections.map(async (s): Promise<ClassSectionInput | null> => {
      const results = await readSectionResults(actor, s.id, { averages: false });
      if (!results) return null;
      if (readable !== "all" && !readable.has(s.id)) return { id: s.id, label: s.label, results, attendance: null };
      const children = results.children.map((c) => ({ ...c, status: null }));
      const rows =
        from === null || from > until
          ? []
          : await forChildren(
              children.map((c) => c.studentId),
              (piece, a, b) =>
                db
                  .from("attendance")
                  .select("id, student_id, day, status")
                  .eq("school_id", schoolId)
                  .in("student_id", piece)
                  .gte("day", from)
                  .lte("day", until)
                  .order("id")
                  .range(a, b),
            );
      const counted = termAttendanceOf(children, rows);
      return { id: s.id, label: s.label, results, attendance: { percent: counted.percent, days: counted.days } };
    }),
  );
  const found = sections.filter((s): s is ClassSectionInput => s !== null);
  return { comparison: classComparison(found, term, passMark), term, begun };
}
