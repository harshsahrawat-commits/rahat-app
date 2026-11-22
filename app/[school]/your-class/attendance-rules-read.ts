/**
 * A Section's children against the attendance rules of its Class this school
 * year, for the Class teacher's Your Class and "Waiting for you"
 * (docs/attendance-rules.md; the owner's answer 2a of 22 November 2026).
 *
 * The days come from attendance_rule_counts(), run as the person with the
 * Section named, so the register's own read rule decides which marks count
 * and the other Sections' children never come back as children with no days
 * (the reviewer's note on #975). The leaves told, the warnings given and the
 * school calendar complete the count in lib/attendance-rules/section.ts. A
 * failed read throws (readData; #75).
 *
 * Server-only.
 */

import type { DatedCalendar } from "@/lib/calendar/days";
import { schoolDayIn } from "@/lib/calendar/days";
import { sitsBoardExam } from "@/lib/attendance-rules/setup";
import { sectionRules, type SectionRule } from "@/lib/attendance-rules/section";
import { sectionLabel } from "@/lib/school/labels";
import type { StaffActor } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";

export type SectionRules = {
  label: string;
  className: string;
  /** Whether the Class sits the Board exams (Class 10 or 12, by its number). */
  boardExam: boolean;
  rules: SectionRule[];
};

export async function readSectionRules(
  actor: StaffActor,
  sectionId: string,
  today: string,
  calendars: readonly DatedCalendar[],
): Promise<SectionRules | null> {
  const { supabase, schoolId } = actor;
  const section = readData(
    await supabase
      .from("sections")
      .select("id, name, session_id, class_level_id, class_levels(name, short_name, standard_level), academic_sessions(starts_on, ends_on)")
      .eq("school_id", schoolId)
      .eq("id", sectionId)
      .maybeSingle(),
  );
  if (!section?.class_levels || !section.academic_sessions) return null;
  const label = sectionLabel({ name: section.class_levels.name, shortName: section.class_levels.short_name }, section.name);
  const base = { label, className: section.class_levels.name, boardExam: sitsBoardExam(section.class_levels.standard_level) };

  const rules =
    readData(
      await supabase
        .from("attendance_rules")
        .select("id, set_by, min_percent, counted_until, close_days, source")
        .eq("school_id", schoolId)
        .eq("session_id", section.session_id)
        .eq("class_level_id", section.class_level_id)
        .is("removed_at", null),
    ) ?? [];
  if (rules.length === 0) return { ...base, rules: [] };

  const places =
    readData(
      await supabase
        .from("enrollments")
        .select("student_id, students(full_name)")
        .eq("school_id", schoolId)
        .eq("section_id", sectionId)
        .lte("valid_from", today)
        .or(`valid_to.is.null,valid_to.gte.${today}`),
    ) ?? [];
  const children = places.map((p) => ({ studentId: p.student_id, name: p.students?.full_name ?? "" }));
  const ids = children.map((c) => c.studentId);
  if (ids.length === 0) return { ...base, rules: sectionRules({ ...input(), counts: new Map(), markedToday: new Set(), leaves: [], warnings: [] }) };

  const [counts, marks, leaves, warnings] = await Promise.all([
    Promise.all(rules.map(async (r) => [r.id, readData(await supabase.rpc("attendance_rule_counts", { p_rule: r.id, p_section: sectionId })) ?? []] as const)),
    supabase.from("attendance").select("student_id").eq("school_id", schoolId).eq("day", today).in("student_id", ids),
    supabase
      .from("student_leaves")
      .select("student_id, starts_on, ends_on, withdrawn_at")
      .eq("school_id", schoolId)
      .in("student_id", ids)
      .gte("ends_on", today)
      .is("withdrawn_at", null),
    supabase
      .from("attendance_warnings")
      .select("rule_id, student_id, band, sent_at")
      .eq("school_id", schoolId)
      .in("rule_id", rules.map((r) => r.id))
      .in("student_id", ids),
  ]);

  return {
    ...base,
    rules: sectionRules({
      ...input(),
      counts: new Map(counts),
      markedToday: new Set((readData(marks) ?? []).map((m) => m.student_id)),
      leaves: readData(leaves) ?? [],
      warnings: readData(warnings) ?? [],
    }),
  };

  function input() {
    const session = section!.academic_sessions!;
    return {
      className: base.className,
      sessionStarts: session.starts_on,
      sessionEnds: session.ends_on,
      rules,
      children,
      open: (day: string) => schoolDayIn(calendars, day, section!.class_level_id).open,
      today,
    };
  }
}
