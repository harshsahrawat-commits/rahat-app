/**
 * A Section's children against the attendance rules of its Class this school
 * year, for the Class teacher's Your Class and "Waiting for you", and for
 * the Rahat bar (docs/attendance-rules.md; the owner's answer 2a of 22
 * November 2026).
 *
 * The days come from attendance_rule_counts(), run as the person, so the
 * register's own read rule decides which marks count. Until the rule's day it
 * is asked with the Section named, so the other Sections' children never come
 * back as children with no days (the reviewer's note on #975). Once the day
 * has passed it is asked for the whole Class, the children placed in it on
 * that day, and only the rows of the children in this Section today are kept:
 * a child who moved Section after the rule's day is counted here, where their
 * Class teacher today can warn the family, and a child who joined the Class
 * after it is not counted at all.
 *
 * Every save of a rule is a new row (save_attendance_rule()), so the warnings
 * kept under the earlier rows of the same kind for the same Class and school
 * year are filed under the rule in force: they count for it while the rule is
 * unchanged, and once its line, its day or its "close" days changed they are
 * kept apart as given before the change, so the Class teacher is asked again
 * (warningsBelongTo; audit F-050). The leaves told, the warnings given and the school
 * calendar complete the count in lib/attendance-rules/section.ts. A failed
 * read throws (readData; #75).
 *
 * Server-only.
 */

import type { DatedCalendar } from "@/lib/calendar/days";
import { schoolDayIn } from "@/lib/calendar/days";
import { sitsBoardExam } from "@/lib/attendance-rules/setup";
import { sectionRules, warningsBelongTo, type SectionRule } from "@/lib/attendance-rules/section";
import { sectionLabel } from "@/lib/school/labels";
import type { StaffActor } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";

export type SectionRules = {
  label: string;
  className: string;
  /** The Section's Class, whose calendar says which days are school days for it. */
  classLevelId: string;
  /** Whether the Class sits the Board exams (Class 10 or 12, by its number). */
  boardExam: boolean;
  rules: SectionRule[];
};

export async function readSectionRules(
  actor: Pick<StaffActor, "supabase" | "schoolId">,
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
  const base = { label, className: section.class_levels.name, classLevelId: section.class_level_id, boardExam: sitsBoardExam(section.class_levels.standard_level) };

  // Every row of the Class's rules this school year, the replaced and removed ones too, for the warnings
  // kept under them; the rules in force are the ones not removed.
  const allRows =
    readData(
      await supabase
        .from("attendance_rules")
        .select("id, set_by, min_percent, counted_until, close_days, source, removed_at")
        .eq("school_id", schoolId)
        .eq("session_id", section.session_id)
        .eq("class_level_id", section.class_level_id),
    ) ?? [];
  const rules = allRows.filter((r) => r.removed_at === null);
  if (rules.length === 0) return { ...base, rules: [] };
  // The warnings kept under any row of a kind are filed under that kind's rule in force.
  const belong = warningsBelongTo(allRows, (r) => r.set_by, section.academic_sessions.ends_on);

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
  const here = new Set(ids);
  const sessionEnds = section.academic_sessions.ends_on;
  if (ids.length === 0) return { ...base, rules: sectionRules({ ...input(), counts: new Map(), markedToday: new Set(), leaves: [], warnings: [] }) };

  const [counts, marks, leaves, warnings] = await Promise.all([
    Promise.all(
      rules.map(async (r) => {
        const final = today > (r.counted_until ?? sessionEnds);
        // The whole Class's rows are narrowed to this Section's children by the server, so a large Class is
        // never cut at the API's thousand rows.
        const rows =
          readData(
            await (final
              ? supabase.rpc("attendance_rule_counts", { p_rule: r.id }).in("student_id", ids)
              : supabase.rpc("attendance_rule_counts", { p_rule: r.id, p_section: sectionId })),
          ) ?? [];
        return [r.id, final ? rows.filter((row) => here.has(row.student_id)) : rows] as const;
      }),
    ),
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
      .in("rule_id", [...belong.keys()])
      .in("student_id", ids),
  ]);

  return {
    ...base,
    rules: sectionRules({
      ...input(),
      counts: new Map(counts),
      markedToday: new Set((readData(marks) ?? []).map((m) => m.student_id)),
      leaves: readData(leaves) ?? [],
      warnings: (readData(warnings) ?? []).flatMap((w) => {
        const to = belong.get(w.rule_id);
        return to ? [{ ...w, rule_id: to.ruleId, before_change: to.beforeChange }] : [];
      }),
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
