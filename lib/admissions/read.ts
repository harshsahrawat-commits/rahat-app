/**
 * What the office's "Admit a child" page needs to offer (docs/admissions.md,
 * step 1): the school's Classes, the Sections of this session and any later
 * one with their seats, the next roll number in each, and the next admission
 * number in the school's sequence. Every member of staff may read these
 * rows; the page itself is only for whoever holds pupils.admit.
 *
 * Reads go through readData, so a failed read throws to the page's "couldn't
 * load" screen rather than offering a half-empty form. Lists that can grow
 * past PostgREST's row cap (children, places) are read page by page, as
 * lib/register.ts explains.
 */

import { nextAdmissionNo } from "@/lib/admission-no";
import { nextRollNo, type SectionSeats } from "@/lib/admissions/sections";
import { sectionLabel } from "@/lib/school/labels";
import type { StaffActor } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";

const PAGE = 1000;

export type AdmitClass = { id: string; name: string };
export type AdmitSession = { id: string; name: string; current: boolean };
export type AdmitSection = SectionSeats & { classLevelId: string; sessionId: string; nextRoll: string };

export type AdmitContext = {
  classes: AdmitClass[];
  sessions: AdmitSession[];
  sections: AdmitSection[];
  suggestedAdmissionNo: string | null;
};

/** Reads every row a query returns, a page at a time, stopping on an empty page. */
async function readAll<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; ) {
    const got = readData(await page(from, from + PAGE - 1)) ?? [];
    if (got.length === 0) return rows;
    rows.push(...got);
    from += got.length;
  }
}

/** Reads what admitting needs; only the person's own client and the school are used. */
export async function readAdmitContext(actor: Pick<StaffActor, "supabase" | "schoolId">): Promise<AdmitContext> {
  const { supabase, schoolId } = actor;
  const [school, classRows, sessionRows] = await Promise.all([
    supabase.from("schools").select("current_session_id").eq("id", schoolId).maybeSingle(),
    supabase.from("class_levels").select("id, name, short_name, sort_order").eq("school_id", schoolId).order("sort_order"),
    supabase
      .from("academic_sessions")
      .select("id, name, starts_on, archived_at")
      .eq("school_id", schoolId)
      .is("archived_at", null)
      .order("starts_on"),
  ]);
  const currentId = readData(school)?.current_session_id ?? null;
  const allSessions = readData(sessionRows) ?? [];
  const current = allSessions.find((s) => s.id === currentId) ?? null;
  // This session and any later one: a child is admitted into the year that
  // is running, or ahead into next year's Sections once they exist.
  const offered = allSessions.filter((s) => !current || s.starts_on >= current.starts_on);
  const sessions: AdmitSession[] = offered.map((s) => ({ id: s.id, name: s.name, current: s.id === currentId }));
  const classes = (readData(classRows) ?? []).map((c) => ({ id: c.id, name: c.name }));

  const sectionRows =
    offered.length === 0
      ? []
      : (readData(
          await supabase
            .from("sections")
            .select("id, name, capacity, class_level_id, session_id, class_levels(name, short_name)")
            .eq("school_id", schoolId)
            .in(
              "session_id",
              offered.map((s) => s.id),
            ),
        ) ?? []);

  const ids = sectionRows.map((s) => s.id);
  const places =
    ids.length === 0
      ? []
      : await readAll<{ section_id: string; roll_no: string | null }>((from, to) =>
          supabase
            .from("enrollments")
            .select("section_id, roll_no")
            .eq("school_id", schoolId)
            .in("section_id", ids)
            .is("valid_to", null)
            .order("id")
            .range(from, to),
        );
  const bySection = new Map<string, (string | null)[]>();
  for (const p of places) bySection.set(p.section_id, [...(bySection.get(p.section_id) ?? []), p.roll_no]);
  // A child planned to move into a Section on a later day has its seat and roll number there spoken for.
  const joining =
    ids.length === 0
      ? []
      : (readData(
          await supabase.from("section_move_plans").select("to_section_id, roll_no").eq("school_id", schoolId).eq("status", "waiting").in("to_section_id", ids),
        ) ?? []);
  for (const p of joining) if (p.to_section_id) bySection.set(p.to_section_id, [...(bySection.get(p.to_section_id) ?? []), p.roll_no]);

  const sections: AdmitSection[] = sectionRows
    .map((s) => {
      const rolls = bySection.get(s.id) ?? [];
      const klass = s.class_levels as unknown as { name: string; short_name: string } | null;
      return {
        id: s.id,
        label: klass ? sectionLabel({ name: klass.name, shortName: klass.short_name }, s.name) : (s.name ?? ""),
        capacity: s.capacity,
        children: rolls.length,
        classLevelId: s.class_level_id,
        sessionId: s.session_id,
        nextRoll: nextRollNo(rolls),
      };
    })
    .sort((a, b) => a.label.localeCompare(b.label, "en", { numeric: true }));

  const numbers = await readAll<{ admission_no: string | null }>((from, to) =>
    supabase
      .from("students")
      .select("admission_no")
      .eq("school_id", schoolId)
      .not("admission_no", "is", null)
      .order("created_at", { ascending: false })
      .order("id")
      .range(from, to),
  );

  return {
    classes,
    sessions,
    sections,
    suggestedAdmissionNo: nextAdmissionNo(numbers.map((n) => n.admission_no)),
  };
}
